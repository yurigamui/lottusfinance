-- 20261201121000_sign_p2_env_page.sql   (M2 da Parte 2 do Lottus Sign)
-- Plataforma: Lottus Sign, Parte 2 (Envio e acompanhamento), etapa 2.0 (banco). Desenho: docs/agente/sign/parte-2-arquitetura-migracao.md
-- Estado: PRONTA, NAO APLICADA. Testada so no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em producao (e nao deve ser sem OK do Yuri).
--
-- O que faz:
--   1. Indice novo sign_envelopes_owner_created_id_idx (owner, created_at desc, id desc), para a paginacao por cursor; remove o indice
--      sign_envelopes_owner_idx (owner, created_at desc), que vira prefixo redundante do novo.
--   2. sign_env_page(p_limit, p_after_created, p_after_id, p_status, p_q): RPC nova, pagina por cursor (created_at desc, id desc), filtro de estado e busca
--      no servidor, retorno {items, next, total, counts}. Sem pg_trgm (ver o desenho, secao 1: gatilho de criacao = p95 da busca com 10 mil envelopes > 150 ms).
--      Erros: aal2_required (1o comando), not_authenticated, email_not_confirmed, invalid_cursor, invalid_status.
--      O cursor e (created_at, id) do ultimo item; o front deve devolver next.created_at como STRING OPACA (passar por Date do JS trunca os microssegundos).
--      CONTRATO (A-04 da verificacao): next.created_at e uma STRING OPACA. O front deve devolve-la EXATAMENTE como veio, sem passar por Date, parse ou toISOString:
--      o JS trunca para milissegundos e o cursor passa a pular linhas da mesma ms (provado em t-p2-db.cjs). Quem nao a toca nao precisa de nenhum cuidado extra.
--      total e counts so vem na 1a pagina (sem cursor); nas seguintes vem null. counts e do total do dono (sem busca); total respeita estado e busca.
--
-- ORDEM DE APLICACAO: depois da M1 (20261201120000). Seguem M3 a M6.
-- Aplicar com:  psql -v ON_ERROR_STOP=1 --single-transaction -f <arquivo>   (com backup antes; sem \set/begin/commit na migracao).
-- ATENCAO (indice): create index sem CONCURRENTLY trava ESCRITAS em sign_envelopes durante a construcao (a migracao roda em transacao). Rode a Verificacao 0
--   do desenho (select count(*) from public.sign_envelopes). Se a tabela for grande, crie o indice a mao, FORA de transacao, com CONCURRENTLY e o mesmo nome:
--   o "if not exists" abaixo o reaproveita.
-- Como reverter: arquivo gerado ANTES de aplicar por scripts/sign-local/gerar-reversao-p2.sh (reversao-p2-m2.sql): remove sign_env_page, recria
--   sign_envelopes_owner_idx e remove o indice novo. ORDEM DE REVERSAO: M6, M5, M4, M3, M2, M1 (M2 antes da M1).
-- O que NAO reverte: o tempo de bloqueio da construcao dos indices (na ida e na volta). Nenhum dado e gravado ou apagado.
--
-- Idempotente: 2a execucao nao muda nada.

do $pre$
begin
  if to_regprocedure('public._sign_env_item(uuid)') is null or to_regprocedure('public._sign_env_state(text, timestamptz, boolean, boolean)') is null
     or to_regprocedure('public._sign_norm_q(text)') is null or to_regprocedure('public._sign_aal_ok()') is null or to_regprocedure('public._sign_me()') is null
  then
    raise exception 'pre-condicao: aplique a 20261201120000 (M1, helpers) antes da 20261201121000';
  end if;
end $pre$;

create index if not exists sign_envelopes_owner_created_id_idx on public.sign_envelopes (owner, created_at desc, id desc);
drop index if exists public.sign_envelopes_owner_idx;

create or replace function public.sign_env_page(p_limit integer default 50, p_after_created timestamptz default null,
  p_after_id uuid default null, p_status text default null, p_q text default null)
returns jsonb
language plpgsql volatile security definer -- C2-04 (A-3): VOLATILE (era STABLE) para o PostgREST nao a expor por GET com o filtro e a busca na URL; editada no lugar (nunca aplicada fora do local)
set search_path = ''
set plan_cache_mode = force_custom_plan
as $f$
declare
  v_uid uuid := auth.uid();
  v_lim integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_st text := nullif(btrim(coalesce(p_status, '')), '');
  v_q text := nullif(left(btrim(regexp_replace(coalesce(p_q, ''), '\s+', ' ', 'g')), 100), '');
  v_like text; v_items jsonb; v_next jsonb; v_more boolean; v_total integer; v_counts jsonb;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  if (p_after_created is null) <> (p_after_id is null) then raise exception 'invalid_cursor'; end if;
  if v_st is not null and v_st <> all (array['enviado','aguardando','assinado','recusado','expirado','cancelado']) then raise exception 'invalid_status'; end if;
  if v_q is not null then
    v_like := '%' || replace(replace(replace(public._sign_norm_q(v_q), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with k as (
    select e.id, e.created_at, row_number() over (order by e.created_at desc, e.id desc) as rn
      from public.sign_envelopes e
      cross join lateral (
        select coalesce(bool_or(s.status = 'declined'), false) as dec,
               coalesce(bool_or(s.status = 'signed'), false) as sig,
               coalesce(bool_or(v_like is not null and public._sign_norm_q(s.name || ' ' || s.email) like v_like escape '\'), false) as hit
          from public.sign_env_signers s where s.envelope_id = e.id) g
     where e.owner = v_uid
       and (p_after_created is null or (e.created_at, e.id) < (p_after_created, p_after_id))
       and (v_st is null or public._sign_env_state(e.status, e.expires_at, g.dec, g.sig) = v_st)
       and (v_like is null or g.hit or public._sign_norm_q(e.name) like v_like escape '\')
     order by e.created_at desc, e.id desc
     limit v_lim + 1)
  select coalesce(jsonb_agg(public._sign_env_item(k.id) order by k.rn) filter (where k.rn <= v_lim), '[]'::jsonb),
         count(*) > v_lim,
         (array_agg(jsonb_build_object('created_at', k.created_at, 'id', k.id) order by k.rn) filter (where k.rn = v_lim))[1]
    into v_items, v_more, v_next
    from k;
  if not v_more then v_next := null; end if;

  if p_after_created is null then   -- total e counts so na 1a pagina (uma varredura do dono, sem montar JSON)
    select count(*) filter (where (v_st is null or c.st = v_st) and (v_like is null or c.hit)),
           jsonb_build_object('enviado', count(*) filter (where c.st = 'enviado'), 'aguardando', count(*) filter (where c.st = 'aguardando'),
             'assinado', count(*) filter (where c.st = 'assinado'), 'recusado', count(*) filter (where c.st = 'recusado'),
             'expirado', count(*) filter (where c.st = 'expirado'), 'cancelado', count(*) filter (where c.st = 'cancelado'))
      into v_total, v_counts
      from (select public._sign_env_state(e.status, e.expires_at, g.dec, g.sig) as st,
                   (g.hit or public._sign_norm_q(e.name) like v_like escape '\') as hit
              from public.sign_envelopes e
              cross join lateral (
                select coalesce(bool_or(s.status = 'declined'), false) as dec,
                       coalesce(bool_or(s.status = 'signed'), false) as sig,
                       coalesce(bool_or(v_like is not null and public._sign_norm_q(s.name || ' ' || s.email) like v_like escape '\'), false) as hit
                  from public.sign_env_signers s where s.envelope_id = e.id) g
             where e.owner = v_uid) c;
  end if;
  return jsonb_build_object('items', v_items, 'next', v_next, 'total', v_total, 'counts', v_counts);
end $f$;

revoke all on function public.sign_env_page(integer, timestamptz, uuid, text, text) from public, anon;
grant execute on function public.sign_env_page(integer, timestamptz, uuid, text, text) to authenticated;
