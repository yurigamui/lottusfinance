# Migração da Parte 2 do Lottus Sign (Envio e acompanhamento): desenho do Arquiteto

Nada foi gravado em arquivo e nada foi executado no banco. Li o esquema exportado (`/root/sign-schema.sql`, datado de 24/11), as migrações 20261130120000, 130000 e 140000 e o código de `apps/sign`. Não consultei o Supabase real. Tudo sobre produção abaixo vem do export e das migrações do repositório e está marcado "não verificado em produção".

## 0. Fatos que mudam o desenho

1. **Funções já existentes que reaproveito (procurei antes de criar).**
   - `_senv_mask(text)` já devolve `***.456.789-**`.
   - `_sign_name_norm(text)` já colapsa espaços.
   - `_sign_name_ok` e `_cpf_ok` já existem.
   - `sign_me` já devolve `profile_complete`.
   - `_w_norm` existe, mas é do Wealth. Não acoplo o Sign a ela e crio `_sign_norm_q`.
2. **Não existe `sign_envelopes.updated_at`.** Existem `created_at`, `completed_at` e `cancelled_at`. Também não existe `declined_at`: a recusa só está em `sign_env_events` (kind `declined`) e em `sign_env_public_decline`, que seta `cancelled_at`. Por isso derivo `updated_at` (e `declined_at`) dos eventos, sem coluna nova. Os eventos já são a fonte única da linha do tempo (RN21).
3. **Armadilha de desempenho.** Passar a linha inteira de `sign_envelopes` (`e`) como argumento de função ou como tipo composto detoasta `pdf_b64` (até 14,5 MB por linha). Toda função auxiliar recebe `id` ou colunas escalares, nunca `e`.
4. **A paginação por cursor tem duas armadilhas.**
   - O predicado `p_after is null or (created_at,id) < (…)` não vira condição de índice num plano genérico do plpgsql. A função leva `set plan_cache_mode = force_custom_plan`.
   - `created_at` tem microssegundos. O front deve devolver o `next.created_at` como string opaca. Passar por `Date` do JS trunca para ms e pula ou repete linhas.
5. **`sign_env_create` não é concorrência-segura.** O `count(*)` do `daily_limit` e o `_sign_quota_check` rodam sem trava, então chamadas paralelas furam o limite. É o mesmo padrão do A15-M1, que foi resolvido com `pg_advisory_xact_lock`. O lock por usuário resolve o limite e a idempotência de uma vez.
6. **`sign_env_public_decline` e `sign_env_public_submit` têm grant para `public, anon, authenticated`.** O `create or replace` preserva os grants. Na migração do R1 não se faz `revoke` nelas, senão o link de assinatura público quebra.
7. **Convenção das internas.** Toda função `_` nova leva `revoke all … from public, anon, authenticated` e `grant execute … to service_role`. O `t-seg-db` falha se uma `_*` fora da lista de funções puras ficar executável por `authenticated`. Funções DEFINER chamam internas sem grant ao chamador.
8. **Chamadores de `sign_env_*`.** Só `apps/sign` (`documentos.js`, `status.js`, `api.js`, `construcao.js`). Busquei no repositório e não há chamador em Admin, Partners, Wealth ou site, nem função de outra plataforma que leia `sign_envelopes`. Em produção, chamador fora do repositório: não verificado.

## 1. Decisão por item

| # | Item | Decisão |
|---|---|---|
| 1 | `sign_env_page` | RPC nova com cursor `(created_at desc, id desc)`, retorno `{items,next,total,counts}`. Estado derivado no servidor por uma função interna única. Índice novo `(owner, created_at desc, id desc)`. **Sem pg_trgm.** `sign_env_list` fica compatível (só acrescenta chaves). `_sign_me()` nas duas. |
| 2 | Campos novos | `updated_at` (último evento exceto `cpf_mismatch`), `cancelled_at` (coluna), `declined_at` (evento) no envelope. Por signatário: `last_remind_at` e `declined_at`. O motivo da recusa só em `sign_env_get` (já existe `decline_reason`). A lista/página não carrega o texto livre de terceiros (minimização e payload). |
| 3 | CPF de terceiros | `sign_env_get` passa a devolver `cpf` mascarado (`***.456.789-**`). RPC nova `sign_env_signer_cpf(p_signer)` devolve o CPF completo só ao dono, só quando ele pede ("Mostrar"). Nenhum chamador atual lê `cpf` de `get`. |
| 4 | Nome de signatário (PD-10) | `_sign_text_safe` (só a lista de caracteres proibidos, a mesma de `_sign_name_ok`) e `_sign_signer_name_ok` (3 a 140 caracteres, pelo menos uma letra, sem exigir 2 palavras). O mesmo `_sign_text_safe` vale para `role`. Mesmo código de erro, `invalid_signer`, agora com `detail` = índice do signatário. |
| 5 | ON-1 | `sign_env_create` exige perfil completo depois de `identity_required`. Erro novo `profile_incomplete`, que a tela leva a `#/conta/perfil`. Helper `_sign_profile_complete(uuid)`. |
| 6 | P2-R1 | Helper `_senv_detail_url(uuid)` e `create or replace` das duas RPCs públicas só para trocar o literal. |
| 7 | Idempotência (P2-02) | A chave vai **dentro do jsonb** (`p->>'idem'`, uuid opcional), não como parâmetro. Motivo: um overload `sign_env_create(jsonb, uuid default null)` gera ambiguidade no PostgREST e "muda assinatura". Tabela mínima `sign_env_idem(owner, idem)`. Retenção de 24 h, com limpeza preguiçosa na própria função e rede de segurança por cron. O replay devolve o mesmo envelope sem consumir cota nem reenviar e-mails. |
| 8 | 2.9 Storage | Fica para o fim. Duas etapas (expandir e depois contrair). Exige Edge Functions, que não existem no repositório (seção 6). |

### Por que não pg_trgm
O universo da busca é o das linhas de um único dono, que já entra por `owner`. O teto de criação é 30 envelopes por 24 h, então são ~11 mil por ano no limite máximo. Um `ilike '%x%'` sobre essas linhas é varredura de dezenas de milhares de strings curtas, não de uma tabela global. Um GIN em `name` não se combina com `owner` sem `btree_gin`. A busca por signatário também varre `sign_env_signers`, que teria de ter outro GIN. A busca é por texto normalizado (acentos), o que exigiria índice de expressão sobre `_sign_norm_q`. Isso acopla o índice à função e encarece cada insert numa tabela de baixo volume de escrita. **Não crio agora.** Gatilho para criar: p95 da busca com 10 mil envelopes acima de 150 ms medido no EXPLAIN. A busca é `like` sobre texto normalizado com `\`, `%` e `_` escapados, equivalente ao `ilike` escapado pedido.

## 2. Migrações, ordem e dependências

Cada arquivo é idempotente, tem cabeçalho "o que NÃO reverte", "ordem de aplicação" e "como reverter", e começa com pré-condição por `to_regprocedure`. Os arquivos de migração **não** levam `begin/commit` nem `\set` (executor de migrações do Supabase). Aplicação: `psql -v ON_ERROR_STOP=1 --single-transaction -f`, com backup (PD-20). Reversão: arquivo gerado por `scripts/sign-local/gerar-reversao-p2.sh`, salvo **fora do repositório**, que começa com `\set ON_ERROR_STOP on` e `begin;`, termina com `commit;` e recusa rodar (exceção no início, sem alterar nada) se uma migração posterior ainda depender do que ele remove.

| Nº | Arquivo | Conteúdo | Depende de |
|---|---|---|---|
| M1 | `20261201120000_sign_p2_helpers.sql` | Funções internas puras e de leitura. Zero mudança de comportamento. | 130000/140000, 1.2 (`_sign_name_ok`), `_senv_mask` |
| M2 | `20261201121000_sign_p2_env_page.sql` | Índice novo, `sign_env_page`. | M1 |
| M3 | `20261201122000_sign_p2_env_leitura.sql` | `sign_env_list` e `sign_env_get` redefinidas, `sign_env_signer_cpf` nova. | M1 (M2 para o índice) |
| M4 | `20261201123000_sign_p2_idem_tabela.sql` | Tabela de idempotência, purga. Aditiva. | nenhuma além das pré-condições |
| M5 | `20261201124000_sign_p2_env_create.sql` | `sign_env_create` com trava, ON-1, PD-10 e idempotência. | M1, M4 |
| M6 | `20261201125000_sign_p2_links_email.sql` | Correção dos links dos e-mails (R1). | M1 |
| M7a/b | `20261202120000_…storage_expandir.sql` e `20261202130000_…storage_contrair.sql` | 2.9. Só esboço (seção 6), não escrever agora. | M5 |

**Ordem de reversão:** M6, M5, M4, M3, M2, M1 (M1 por último, porque as demais usam seus helpers). O arquivo de reversão do M1 recusa se `pg_proc.prosrc` de qualquer outra função ainda citar os helpers. As migrações 130000/140000 não são tocadas, mas M3 e M5 redefinem funções que a 140000 definiu. O arquivo de reversão da 140000 (`gerar-reversao-1-6b.sh`) só pode ser usado **depois** de reverter M3 e M5, senão desfaz as mudanças da Parte 2 pela metade. Cada função redefinida mantém `if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;` como primeiro comando.

### Verificação 0 (leitura, antes de aplicar em qualquer ambiente; nenhuma foi executada)
```sql
select to_regprocedure('public._sign_aal_ok()'), to_regprocedure('public._sign_name_ok(text)'), to_regprocedure('public._senv_mask(text)');
select count(*) from public.sign_envelopes;  select count(*) from public.sign_env_signers;      -- decide se o create index sem CONCURRENTLY é aceitável
select datcollate, pg_encoding_to_char(encoding) from pg_database where datname = current_database();   -- [[:alpha:]], como na 1.2
select count(distinct e.owner) from public.sign_envelopes e                                      -- impacto do ON-1 (quem deixa de poder enviar)
  where not public._sign_profile_complete_probe(e.owner);   -- na prática: not (_sign_name_ok(p.full_name) and _cpf_ok(p.cpf)) com left join profiles
select proname from pg_proc where prosrc like '%app.html#/doc/%';                                 -- deve listar só as 2 públicas
select proname, proacl from pg_proc where proname in ('sign_env_public_decline','sign_env_public_submit');
select extname from pg_extension where extname = 'pg_cron';
```
Também conferir, comparando com `pg_get_functiondef`, se as definições vigentes de `sign_env_create/get/list` e das duas públicas em produção ainda são as do export (ele é de 24/11).

### M1: helpers (internas)
```sql
do $pre$ begin
  if to_regprocedure('public._sign_aal_ok()') is null or to_regprocedure('public._sign_name_ok(text)') is null
     or to_regprocedure('public._sign_name_norm(text)') is null or to_regprocedure('public._senv_mask(text)') is null
  then raise exception 'pré-condição: aplique 20261130130000/140000 e as migrações 1.x antes desta'; end if;
end $pre$;

-- estado exibido (RN4 da 2.1, mesma precedência de lib/status.js). Pura (só now()).
create or replace function public._sign_env_state(p_status text, p_expires timestamptz, p_declined boolean, p_signed boolean)
returns text language sql stable set search_path = '' as $$
  select case
    when coalesce(p_declined, false) then 'recusado'
    when p_status = 'completed' then 'assinado'
    when p_status = 'cancelled' then 'cancelado'
    when p_status = 'expired' or (p_status = 'open' and p_expires is not null and p_expires < now()) then 'expirado'
    when p_status = 'open' and coalesce(p_signed, false) then 'aguardando'
    when p_status = 'open' then 'enviado' end $$;

-- texto de busca: NFC, espaços colapsados, minúsculas, sem acento (Latin-1 + comuns)
create or replace function public._sign_norm_q(p text) returns text language sql immutable set search_path = '' as $$
  select lower(translate(public._sign_name_norm(normalize(coalesce(p, ''), nfc)),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')) $$;

-- PD-10: só as categorias proibidas (Cc, Cf, Cs, Co, Cn, Zs exceto U+0020, Zl, Zp, Mn, Mc, Me, U+00AA, U+00BA, 4 letras invisíveis).
-- A classe de caracteres é IDÊNTICA à de _sign_name_ok (20261130120000), gerada pelo mesmo script, em escapes \uXXXX (nenhum invisível literal).
create or replace function public._sign_text_safe(p text) returns boolean language sql immutable set search_path = '' as $$
  select p is not null and normalize(p, nfc) !~ '[<<classe de 777 faixas: copiar do gerador de t-ciclo2-12-db, não colar aqui>>]' $$;

create or replace function public._sign_signer_name_ok(p text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(public._sign_text_safe(p)
    and char_length(public._sign_name_norm(normalize(p, nfc))) between 3 and 140
    and public._sign_name_norm(normalize(p, nfc)) ~ '[[:alpha:]]', false) $$;

-- ON-1: a mesma regra de sign_me.profile_complete. sign_me e sign_onboarding_done continuam com a regra inline (dívida P2-16).
create or replace function public._sign_profile_complete(p_uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select public._sign_name_ok(p.full_name) and public._cpf_ok(p.cpf) from public.profiles p where p.id = p_uid), false) $$;

create or replace function public._senv_detail_url(p_id uuid) returns text language sql immutable set search_path = '' as $$
  select 'https://sign.lottusfinance.com.br/#/documentos/' || p_id::text $$;

-- item da lista/página: UMA definição para list e page. Recebe o id (nunca a linha: detoastaria pdf_b64).
create or replace function public._sign_env_item(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'name', e.name,
    'status', case when e.status = 'open' and e.expires_at < now() then 'expired' else e.status end,      -- legado, igual ao de hoje
    'state', public._sign_env_state(e.status, e.expires_at, g.dec, g.sig),                                 -- novo
    'created_at', e.created_at,
    'updated_at', coalesce((select v.at from public.sign_env_events v where v.envelope_id = e.id and v.kind <> 'cpf_mismatch' order by v.id desc limit 1), e.created_at),
    'completed_at', e.completed_at, 'cancelled_at', e.cancelled_at,
    'declined_at', case when g.dec then (select min(v.at) from public.sign_env_events v where v.envelope_id = e.id and v.kind = 'declined') end,
    'expires_at', e.expires_at, 'sequential', e.sequential, 'code', left(e.sha256, 24),
    'signers', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'email', s.email, 'status', s.status, 'signed_at', s.signed_at,
        'last_remind_at', s.last_remind_at,
        'declined_at', case when s.status = 'declined' then (select v.at from public.sign_env_events v where v.envelope_id = e.id and v.signer_id = s.id and v.kind = 'declined' order by v.id desc limit 1) end)
        order by s.sort), '[]'::jsonb) from public.sign_env_signers s where s.envelope_id = e.id))
  from public.sign_envelopes e,
       lateral (select coalesce(bool_or(s.status = 'declined'), false) as dec, coalesce(bool_or(s.status = 'signed'), false) as sig
                  from public.sign_env_signers s where s.envelope_id = e.id) g
  where e.id = p_id $$;
-- internas: revoke e grant explícitos (todas as 7)
revoke all on function public._sign_env_state(text, timestamptz, boolean, boolean), public._sign_norm_q(text), public._sign_text_safe(text),
  public._sign_signer_name_ok(text), public._sign_profile_complete(uuid), public._senv_detail_url(uuid), public._sign_env_item(uuid) from public, anon, authenticated;
grant execute on function public._sign_env_state(text, timestamptz, boolean, boolean), public._sign_norm_q(text), public._sign_text_safe(text),
  public._sign_signer_name_ok(text), public._sign_profile_complete(uuid), public._senv_detail_url(uuid), public._sign_env_item(uuid) to service_role;
```
`_sign_env_item` não filtra por dono: só é chamada por funções DEFINER que já filtraram (por isso sem grant ao cliente).

### M2: `sign_env_page` e índice
```sql
do $pre$ begin if to_regprocedure('public._sign_env_item(uuid)') is null then raise exception 'pré-condição: aplique a M1'; end if; end $pre$;

-- sem CONCURRENTLY (a migração roda em transação). Só se a Verificação 0 mostrar tabela pequena; senão criar à mão fora da migração e deixar o "if not exists".
create index if not exists sign_envelopes_owner_created_id_idx on public.sign_envelopes (owner, created_at desc, id desc);
drop index if exists public.sign_envelopes_owner_idx;      -- prefixo redundante; a reversão o recria

create or replace function public.sign_env_page(p_limit integer default 50, p_after_created timestamptz default null,
  p_after_id uuid default null, p_status text default null, p_q text default null)
returns jsonb language plpgsql stable security definer set search_path = '' set plan_cache_mode = force_custom_plan
as $f$
declare v_uid uuid := auth.uid(); v_lim integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_st text := nullif(btrim(coalesce(p_status, '')), ''); v_q text := nullif(left(btrim(regexp_replace(coalesce(p_q, ''), '\s+', ' ', 'g')), 100), '');
  v_like text; v_items jsonb; v_next jsonb; v_more boolean; v_total integer; v_counts jsonb;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  if (p_after_created is null) <> (p_after_id is null) then raise exception 'invalid_cursor'; end if;
  if v_st is not null and v_st <> all (array['enviado','aguardando','assinado','recusado','expirado','cancelado']) then raise exception 'invalid_status'; end if;
  if v_q is not null then v_like := '%' || replace(replace(replace(public._sign_norm_q(v_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'; end if;

  with k as (
    select e.id, e.created_at, row_number() over (order by e.created_at desc, e.id desc) as rn
      from public.sign_envelopes e
      cross join lateral (select coalesce(bool_or(s.status = 'declined'), false) as dec, coalesce(bool_or(s.status = 'signed'), false) as sig,
          coalesce(bool_or(v_like is not null and public._sign_norm_q(s.name || ' ' || s.email) like v_like escape '\'), false) as hit
        from public.sign_env_signers s where s.envelope_id = e.id) g
     where e.owner = v_uid
       and (p_after_created is null or (e.created_at, e.id) < (p_after_created, p_after_id))
       and (v_st is null or public._sign_env_state(e.status, e.expires_at, g.dec, g.sig) = v_st)
       and (v_like is null or g.hit or public._sign_norm_q(e.name) like v_like escape '\')
     order by e.created_at desc, e.id desc
     limit v_lim + 1)
  select coalesce(jsonb_agg(public._sign_env_item(k.id) order by k.rn) filter (where k.rn <= v_lim), '[]'::jsonb), count(*) > v_lim,
         (array_agg(jsonb_build_object('created_at', k.created_at, 'id', k.id) order by k.rn) filter (where k.rn = v_lim))[1]
    into v_items, v_more, v_next from k;
  if not v_more then v_next := null; end if;

  if p_after_created is null then      -- total e counts só na 1ª página (uma varredura do dono, sem montar JSON)
    select count(*) filter (where (v_st is null or c.st = v_st) and (v_like is null or c.hit)),
           jsonb_build_object('enviado', count(*) filter (where c.st = 'enviado'), 'aguardando', count(*) filter (where c.st = 'aguardando'),
             'assinado', count(*) filter (where c.st = 'assinado'), 'recusado', count(*) filter (where c.st = 'recusado'),
             'expirado', count(*) filter (where c.st = 'expirado'), 'cancelado', count(*) filter (where c.st = 'cancelado'))
      into v_total, v_counts
      from (select public._sign_env_state(e.status, e.expires_at, g.dec, g.sig) as st,
                   (g.hit or public._sign_norm_q(e.name) like v_like escape '\') as hit
              from public.sign_envelopes e
              cross join lateral (select coalesce(bool_or(s.status = 'declined'), false) as dec, coalesce(bool_or(s.status = 'signed'), false) as sig,
                  coalesce(bool_or(v_like is not null and public._sign_norm_q(s.name || ' ' || s.email) like v_like escape '\'), false) as hit
                from public.sign_env_signers s where s.envelope_id = e.id) g
             where e.owner = v_uid) c;
  end if;
  return jsonb_build_object('items', v_items, 'next', v_next, 'total', v_total, 'counts', v_counts);
end $f$;
revoke all on function public.sign_env_page(integer, timestamptz, uuid, text, text) from public, anon;
grant execute on function public.sign_env_page(integer, timestamptz, uuid, text, text) to authenticated;
```
- Os `counts` são do total do dono, sem busca (decisão 4 da 2.1). O `total` respeita status e busca.
- Em páginas seguintes `total` e `counts` vêm `null` e a tela guarda os da 1ª página.
- Os erros de cursor e status são `invalid_cursor` e `invalid_status`. O front deve tratá-los como erro geral.

### M3: `sign_env_list`, `sign_env_get`, `sign_env_signer_cpf`
```sql
create or replace function public.sign_env_list() returns jsonb language plpgsql stable security definer set search_path = '' as $f$
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if public._sign_me() is null then raise exception 'email_not_confirmed'; end if;                 -- P2.1-08 / B-03
  return coalesce((select jsonb_agg(public._sign_env_item(e.id) order by e.created_at desc, e.id desc)
                     from public.sign_envelopes e where e.owner = auth.uid()), '[]'::jsonb);
end $f$;
```
`sign_env_get`: corpo da 140000 e as mudanças abaixo (assinatura `(p_id uuid) returns jsonb` igual):
- Acrescenta no envelope `updated_at`, `cancelled_at`, `declined_at` e `state`, com as mesmas expressões de `_sign_env_item`.
- No signatário, troca `'cpf', s.cpf` por `'cpf', public._senv_mask(s.cpf)` e acrescenta `'last_remind_at', s.last_remind_at` e `'declined_at', <evento declined do signatário>`. Mantém `decline_reason`, `hash`, `ip`, `user_agent`, `notified_at`, `viewed_at` e `signed_at`.
- Mantém `events` e todas as chaves atuais.
- Substitui `select * into e` por colunas explícitas, para não carregar `pdf_b64`.
- Não acrescenta `_sign_me()` em `get` (ver pendência P2-21).

```sql
create or replace function public.sign_env_signer_cpf(p_signer uuid) returns text language plpgsql stable security definer set search_path = '' as $f$
declare v text;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  select s.cpf into v from public.sign_env_signers s join public.sign_envelopes e on e.id = s.envelope_id
   where s.id = p_signer and e.owner = auth.uid();
  if not found then raise exception 'not_found'; end if;        -- igual a "não existe", inclusive para quem é o próprio signatário
  return v;
end $f$;
revoke all on function public.sign_env_list(), public.sign_env_get(uuid), public.sign_env_signer_cpf(uuid) from public, anon;
grant execute on function public.sign_env_list(), public.sign_env_get(uuid), public.sign_env_signer_cpf(uuid) to authenticated;
```
Sobre o item 3:
- O CPF completo já é dado do próprio dono (ele o digitou). A mudança reduz exposição por padrão (tela, log, captura) e fecha o vazamento em massa pelo `get`.
- Não grava evento `cpf_viewed` em `sign_env_events`. Essa tabela é a cadeia de evidência e aparece no relatório público de `verify_envelope_pdf`.
- Trilha de acesso ao CPF para LGPD: decisão do Yuri/DPO (pendência P2-14).
- Fora desta migração: `sign_contacts_list` (CPF de contatos, Parte 6) e o oráculo `cpf_in_use`. O PD-14 só fecha pela metade aqui.

### M4: tabela de idempotência
```sql
create table if not exists public.sign_env_idem (
  owner uuid not null references auth.users(id),
  idem uuid not null,
  envelope_id uuid not null references public.sign_envelopes(id),
  created_at timestamptz not null default now(),
  primary key (owner, idem));
create index if not exists sign_env_idem_env_idx on public.sign_env_idem (envelope_id);          -- FK
create index if not exists sign_env_idem_created_idx on public.sign_env_idem (created_at);       -- purga
alter table public.sign_env_idem enable row level security;                                         -- sem policy: só via RPC DEFINER
revoke all on public.sign_env_idem from public, anon, authenticated;                              -- o Supabase concede por default privileges

create or replace function public._sign_env_idem_purge() returns integer language plpgsql security definer set search_path = '' as $f$
declare n integer;
begin delete from public.sign_env_idem where created_at < now() - interval '48 hours'; get diagnostics n = row_count; return n; end $f$;
revoke all on function public._sign_env_idem_purge() from public, anon, authenticated;
grant execute on function public._sign_env_idem_purge() to service_role;
do $c$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then
  begin perform cron.unschedule('lottus-sign-env-idem-purge'); exception when others then null; end;
  execute $q$select cron.schedule('lottus-sign-env-idem-purge', '17 3 * * *', 'select public._sign_env_idem_purge()')$q$;
end if; end $c$;     -- mesmo padrão da purga do outbox (A15-M2); sem pg_cron nada acontece
```
- A tabela não guarda PDF nem dado de pessoa: só ids e data.
- A função de criação ignora e apaga, por dono, linhas com mais de 24 h. O cron é só rede de segurança e a regra não depende dele.
- Reversão: `cron.unschedule` condicional, `drop table`, `drop function`.

### M5: `sign_env_create`
Corpo da 140000 com as mudanças marcadas. Mantém assinatura `(p jsonb) returns jsonb` e todas as mensagens de erro atuais.
```sql
create or replace function public.sign_env_create(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_uid uuid := auth.uid(); v_email text := public._sign_me(); v_name text := trim(coalesce(p->>'name', ''));
  v_b64 text := regexp_replace(coalesce(p->>'pdf_b64', ''), '\s', '', 'g'); v_raw bytea; v_id uuid; v_sig jsonb; x jsonb; i int := 0;
  v_seq boolean := coalesce((p->>'sequential')::boolean, false); v_days int := least(greatest(coalesce((p->>'expires_days')::int, 30), 1), 90);
  v_emails text[] := '{}'; v_em text; v_first uuid; v_sid uuid; v_idem uuid; v_prev public.sign_env_idem; v_sha text; v_role text;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or v_email is null then raise exception 'email_not_confirmed'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sign_env_create:' || v_uid::text, 0));           -- NOVO: serializa por usuário (limite diário, cota, idempotência)
  if char_length(v_name) < 1 or char_length(v_name) > 140 or not public._sign_text_safe(v_name) then raise exception 'invalid_name'; end if;   -- _sign_text_safe: 4b (opcional)
  if not exists (select 1 from public.sign_identity i where i.user_id = v_uid and (i.phone_verified_at is not null
      or (i.cert_verified_at is not null and i.cert_chain_ok and i.cert_not_after > now()))) then raise exception 'identity_required'; end if;
  if not public._sign_profile_complete(v_uid) then raise exception 'profile_incomplete'; end if;   -- NOVO: ON-1
  if nullif(p->>'idem', '') is not null then                                                      -- NOVO: idempotência (antes dos limites)
    if (p->>'idem') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid_idem'; end if;
    v_idem := (p->>'idem')::uuid;
    delete from public.sign_env_idem where owner = v_uid and created_at < now() - interval '24 hours';
    select * into v_prev from public.sign_env_idem where owner = v_uid and idem = v_idem;
    if found then
      begin v_sha := encode(sha256(decode(v_b64, 'base64')), 'hex'); exception when others then raise exception 'invalid_pdf'; end;
      if v_sha is distinct from (select sha256 from public.sign_envelopes where id = v_prev.envelope_id) then raise exception 'idem_mismatch'; end if;
      return jsonb_build_object('id', v_prev.envelope_id, 'sha256', v_sha, 'replayed', true);    -- sem cota, sem e-mail
    end if;
  end if;
  if (select count(*) from public.sign_envelopes where owner = v_uid and created_at > now() - interval '24 hours') >= 30 then raise exception 'daily_limit'; end if;
  perform public._sign_quota_check(v_uid);
  -- … pdf_b64: validações idênticas às da 140000 (invalid_pdf, 10 MB, '%PDF-') …
  v_sig := coalesce(p->'signers', '[]'::jsonb);
  if jsonb_typeof(v_sig) <> 'array' or jsonb_array_length(v_sig) < 1 or jsonb_array_length(v_sig) > 10 then raise exception 'invalid_signers'; end if;
  for x in select * from jsonb_array_elements(v_sig) loop
    i := i + 1; v_em := lower(trim(coalesce(x->>'email', ''))); v_role := nullif(left(trim(coalesce(x->>'role', '')), 60), '');
    if not public._sign_signer_name_ok(x->>'name') or v_em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or not public._cpf_ok(x->>'cpf')
       or (v_role is not null and not public._sign_text_safe(v_role))
      then raise exception 'invalid_signer' using detail = i::text; end if;                   -- detail = posição do signatário
    if v_em = any (v_emails) then raise exception 'duplicate_signer' using detail = i::text; end if;
    v_emails := v_emails || v_em;
  end loop;
  -- insert em sign_envelopes, evento 'created', insert dos signatários e notificações: idênticos à 140000, exceto:
  --   o nome gravado do signatário é public._sign_name_norm(normalize(x->>'name', nfc))   (NFC, espaços colapsados)
  if v_idem is not null then insert into public.sign_env_idem (owner, idem, envelope_id) values (v_uid, v_idem, v_id); end if;
  return jsonb_build_object('id', v_id, 'sha256', encode(sha256(v_raw), 'hex'), 'replayed', false);
end $f$;
revoke all on function public.sign_env_create(jsonb) from public, anon;
grant execute on function public.sign_env_create(jsonb) to authenticated;
```
Pontos de decisão do M5:
- A ordem `identity_required` antes de `profile_incomplete` preserva o comportamento atual de quem chama hoje.
- O replay vem antes de `daily_limit` e `plan_limit`, para a repetição legítima nunca falhar justamente no limite que a primeira chamada acabou de atingir.
- O corpo de `p` pode ter até 14,5 MB. O replay decodifica o PDF só para conferir o sha256 contra o original. Custo aceitável, porque só ocorre na repetição.
- Se a tela guardar a chave só em memória, o F5 durante o envio gera chave nova e o replay não protege. O front deve guardar a chave em `sessionStorage`, ligada ao sha256 do arquivo e à lista de signatários (sem PDF), e só gerar outra depois de um resultado conhecido.
- O item 4b (nome do documento por `_sign_text_safe`) é extensão minha, fora do PD-10. O nome vai no assunto e no corpo dos e-mails (escapado, mas bidi/invisíveis enganam). Decisão do Maestro.

### M6: links dos e-mails (R1)
- Cria `create or replace` de `sign_env_public_decline` e `sign_env_public_submit`, copiando o corpo do export e trocando **só** o literal `'https://sign.lottusfinance.com.br/app.html#/doc/' || e.id` por `public._senv_detail_url(e.id)`. São 2 ocorrências em `submit` e 1 em `decline`. O de `completed` (`verificar.html?c=`) não muda.
- Sem `revoke` nem `grant`: os grants públicos atuais ficam como estão. O teste confere `has_function_privilege('anon', …)` igual antes e depois.
- Risco de ordem com a Parte 3 (T-04 reescreve `submit` e `get`): a Parte 3 deve partir do corpo do M6. Registrado em `decisoes.md`.
- Teste de guarda: nenhuma função em `pg_proc` com `prosrc like '%app.html#/doc%'`. Se a Parte 3 sobrescrever com o texto antigo, o teste falha.
- Efeito no front: o e-mail abre `#/documentos/<id>`. Sem sessão, o roteador manda a `#/entrar`, e `#/documentos/<id>` não está na lista branca do `de=`. Depois do login a pessoa cai em `#/documentos`. A 2.2 resolve (P2.1-03).

## 3. Impacto nos chamadores

| Mudança | `apps/sign` | Admin / Partners / Wealth |
|---|---|---|
| `sign_env_page` nova | `api.envPage` novo. `documentos.js` passa a usar cursor, `counts` e `total` do servidor e busca no servidor. O `next.created_at` vai como string opaca. O `statusDe` do cliente fica como espelho (teste de paridade). | Nenhum chamador |
| `sign_env_list` | Compatível: chaves novas, `status` legado intacto. Ganha `email_not_confirmed`, e o ramo já existe na tela. | Nenhum |
| `sign_env_get` | Ainda não é chamado. A 2.2 consome `cpf` mascarado, `last_remind_at`, `declined_at`, `updated_at`, `decline_reason`. "Mostrar CPF" chama `sign_env_signer_cpf` (nunca em log, URL ou toast). | Nenhum |
| `sign_env_create` | A 2.3 a 2.5 passam a mandar `idem`. Novos erros: `profile_incomplete` (leva a `#/conta/perfil`), `invalid_idem`, `idem_mismatch`. `detail` traz a posição do signatário. | Nenhum |
| Links dos e-mails | Rota `#/documentos/<id>` (2.2). | Nenhum |
| Testes | Atualizar `fake-sign.cjs` (`sign_env_page`, `sign_env_signer_cpf`), `t-docs-db` (o "ACHADO" do e-mail não confirmado vira asserção; EXPLAIN com o índice novo), `t-seg-db` (as duas RPCs novas entram em `RPCS`, total de 29 para 31 com portão), `t-status` (paridade). | Nenhum |

O comportamento de **ON-1** bloqueia envio de quem hoje envia com perfil incompleto. Isso é decisão de produto, então a Verificação 0 conta quantos donos de envelope reprovam em `profile_complete`. Se houver, decidir com o Yuri antes de aplicar. A regra de nome é a da 1.2, ainda não aplicada em produção (PD-8: TAB/quebra de linha no nome).

## 4. Riscos

| ID | Risco | Mitigação |
|---|---|---|
| a | Contagem para `counts`/`total` varre todo o dono (lateral por envelope). Com 10 mil é a parte cara. Não medi. | Medir. Se passar de 100 ms, cachear `counts` ou denormalizar (`has_declined`, `has_signed` por trigger em `sign_env_signers`). |
| b | Status derivado no SQL e no JS divergem. | Teste de paridade sobre a grade completa e pendência para só o servidor derivar quando a lista migrar. |
| c | `create index` sem CONCURRENTLY trava escritas em `sign_envelopes` durante a construção. | Aceitável se a Verificação 0 mostrar tabela pequena. Senão, criar fora da transação. |
| d | `plan_cache_mode` no `SET` da função. | Se o ambiente recusar, usar dois ramos (1ª página e com cursor) com SQL separado. |
| e | Lock por usuário em `sign_env_create` segura a transação durante o decode e a fila de e-mails. | Aceito (criação é rara). Medir o tempo de lock com PDF de 10 MB. |
| f | `[[:alpha:]]` depende do locale de produção (já é o risco da 1.2, não testado). | Verificação 0 do `datcollate`. |
| g | `app.html#/doc` pode existir em outras funções em produção. | Query da Verificação 0. |
| h | Sem trilha de leitura de CPF completo. | P2-14 (Yuri/DPO). |
| i | `sign_env_events.signer_id` (FK) não tem índice. Não é usado por `delete`, mas o advisor do Supabase vai apontar. | Registrado, fora da migração. |

## 5. Plano de teste

Tudo em banco local isolado (`reset.sh`), nunca em produção. Os testes vão em `t-p2-db.cjs`, que roda `t-seg-db`, `t-docs-db`, `t-status`, `t-docs` e `t-ciclo2-12-db` de regressão.

**IDOR com 3 usuários (mais um extra).** ana (dona do envelope A, que tem bruno e carla como signatários), bruno (dono do envelope B e signatário de A), carla, davi (e-mail não confirmado).
- `page`: cada um vê só os seus. Um cursor com `created_at` e `id` de A, usado por bruno, devolve só itens de bruno. Um `p_q` com e-mail de signatário de outro dono não devolve nada.
- `get(A)` por bruno ou carla dá `not_found`. `signer_cpf` de um signatário de A por bruno (que é signatário e não dono) dá `not_found`.
- `create`: a mesma chave `idem` usada por ana e por bruno cria dois envelopes distintos (a chave é por dono).
- davi: `list` e `page` dão `email_not_confirmed`. JWT `anon` dá permission denied. Sem `sub` dá `not_authenticated`. aal1 com fator verificado dá `aal2_required` (o portão é a 1ª linha, conferida por regex no `prosrc`).
- Entradas hostis: `p_q` com `%`, `_`, `\`, `'`, 100 e 101 caracteres. `p_limit` 0, -1, 1000. `p_status` inválido. Cursor pela metade.

**Grants e forma.** Para cada função nova ou redefinida: `anon` sem execute (menos as 2 públicas), `authenticated` executa, `_*` sem execute para `authenticated`, `prosecdef`, `proconfig = {search_path=""}`. A lista fechada de puras do `t-seg-db` não cresce. `sign_env_idem`: RLS ligada, sem grant a `anon`/`authenticated`.

**Contrato.** Compatibilidade de `sign_env_list` (as chaves antigas presentes, a mais). Nenhum `cpf` em `page` e `list`. `get` sem CPF completo (nenhum valor de 11 dígitos no JSON). `_sign_env_state` contra `statusDe` do `lib/status.js` na grade completa. `declined_at`/`updated_at` corretos nos 6 estados.

**Funcional.**
- Cursor: sem repetição nem pulo, incluindo linhas com mesmo `created_at` até o ms e o caso de ida e volta pelo JSON.
- Filtros: status e busca combinados, busca com acento e caixa, escape de `%` e `_`.
- Idempotência: 5 chamadas paralelas com a mesma chave criam 1 envelope e consomem 1 cota (os e-mails em `net.http_calls` saem uma vez). Reutilizar a chave com PDF diferente dá `idem_mismatch`. Depois de 24 h simuladas, a mesma chave cria de novo.
- **Prova do problema, antes de aplicar (decisão de 24/11):** rodar o mesmo paralelismo contra a `sign_env_create` atual e registrar que cria N envelopes e fura o `daily_limit` e a cota.
- 30 criações paralelas com contador em 25 não passam de 30 (lock).
- ON-1: perfil incompleto dá `profile_incomplete`. Perfil completo sem identidade continua `identity_required`.
- PD-10: nome de 1 palavra ou razão social passa. Nome com U+202E, U+200B ou tag Unicode dá `invalid_signer`. Varredura de todos os pontos de código provando que `_sign_text_safe` recusa exatamente o conjunto recusado por `_sign_name_ok`.
- R1: nenhum `prosrc` com `app.html#/doc`. O corpo do e-mail de recusa e o de progresso trazem `#/documentos/<uuid>`.

**EXPLAIN (1.000 e 10.000).** `explain (analyze, buffers)` com o papel `authenticated`, `jwt.claims` setado, cache quente e frio, 3 signatários por envelope, PDF de ~40 kB e também PDF de 10 MB em 50 linhas.
- Dois cenários de dados: dono com ~10% da tabela (outros 20 donos) e dono com 100% (o ciclo anterior caiu em Seq Scan quando o dono tinha 2/3).
- Para `page`, medir: 1ª página sem filtro, 1ª com `p_status`, 1ª com `p_q`, página funda (offset 5.000 por cursor), página com filtro raro (`recusado`).
- Esperado, a confirmar: `Index Scan` em `sign_envelopes_owner_created_id_idx` sem Sort; `shared hit/read` do TOAST de `sign_envelopes` igual a 0; tempo da página independente da profundidade.
- Para `list`: comparar com os 256 a 419 ms da auditoria com 10.000 e conferir que o `updated_at` por linha não degrada além de uma tolerância combinada.
- Para o custo de `counts`: medir isolado com 1.000 e 10.000.
- Medir p95 de 30 execuções, payload bruto e gzip. Metas: p95 ≤ 150 ms com 200 envelopes (meta do manual); `page` 50 itens com ordem de 25 kB bruto (a medir). Registrar o que passar do gatilho da seção 1 (busca).

**Reversão.** Aplicar M1–M6 e reverter em ordem inversa num banco com dados; comparar `pg_get_functiondef` e o conjunto de índices com o estado anterior; provar que o arquivo de reversão do M1 recusa enquanto M2/M3/M5 existirem e que roda sem erro depois. O que não reverte está nos cabeçalhos.

## 6. O que fica para a 2.9 (Storage) e a migração em duas etapas

Não é só SQL e depende de decisão do Yuri (custo e limite do plano gratuito do Storage, tamanho de requisição: P2-12, não medidos).
- **Etapa 1 (expandir, aditiva, M7a):**
  - `alter table sign_envelopes add column storage_path text, add column pdf_where text not null default 'db' check (pdf_where in ('db','storage'))`; `alter column pdf_b64 drop not null`.
  - Bucket privado `sign-docs` (limite 10 MB, só `application/pdf`). Policy de `select` só para `owner/<uid>/...`. Sem `insert`/`update`/`delete` para clientes.
  - RPC nova `sign_env_pdf_ref(p_id)` devolve `{via:'db'|'storage',...}`. `sign_env_pdf` continua e passa a dar `pdf_in_storage` para as linhas novas. Leitura dupla até a etapa 2.
  - Entra uma Edge Function de envio (verifica o JWT, o limite, `%PDF-` e calcula o sha256 no servidor, grava com service_role). SQL não consegue ler nem gravar objeto do Storage, então a conferência do hash que hoje o `sign_env_create` faz passa para essa função. Ela e a de URL assinada do signatário (a pessoa sem conta valida o token por RPC interna e recebe a URL de curta duração) **não estão no repositório** e precisam ser versionadas em `supabase/functions` (mesma pendência T-07 do `sign-messenger`).
  - `sign_env_public_get` devolve `pdf_ref` em vez de `pdf_b64` para as linhas em Storage (Partes 3/4).
- **Etapa 2 (contrair, M7b, só com OK e backup):**
  - Job em lotes copia `pdf_b64` para o Storage e confere o sha256 do objeto contra `sign_envelopes.sha256` antes de marcar `pdf_where='storage'`.
  - Depois `update … set pdf_b64 = null` em lotes. Por último `alter table … drop column pdf_b64` (ponto sem volta).
  - Reversão antes do `drop`: repovoar `pdf_b64` a partir do bucket (ainda existe).
  - Reversão depois do `drop`: só por backup.
- Reabre 2.3, 2.7, 3.1 e 4.3 (regra 14). Tem teste próprio: o signatário não lê PDF de outro envelope trocando o id.

## 7. Decisões e pendências a registrar

Para registrar em `decisoes.md` (técnicas, reversíveis): as decisões da seção 1, a ordem M1 a M7, "chave de idempotência dentro de `p`", "sem pg_trgm (gatilho: p95 da busca com 10 mil > 150 ms)", "nunca passar a linha de `sign_envelopes` a função".

Para o Yuri decidir antes da Fase 7:
- **Impacto do ON-1:** quantos remetentes atuais passam a ser recusados (resultado da Verificação 0).
- **P2-14:** trilha de acesso ao CPF completo (LGPD/DPO).

Pendências novas (propostas):

| ID | Descrição | Dono |
|---|---|---|
| P2-13 | Medir `counts` com 10 mil; decidir cache ou denormalização. | Arquiteto |
| P2-15 | `sign_contacts_list` e o oráculo `cpf_in_use`/`phone_in_use` (metade restante do PD-14), na Parte 6. | Arquiteto |
| P2-16 | Consolidar a classe de caracteres de `_sign_name_ok` e `_sign_text_safe` (hoje duplicadas, com teste de equivalência) e usar `_sign_profile_complete` em `sign_me` e `sign_onboarding_done`. | Desenvolvedor |
| P2-17 | Aposentar ou limitar `sign_env_list` (hoje sem teto: 7,7 MB com 10 mil) depois que a tela migrar para `page`. | Maestro |
| P2-18 | A Parte 3 deve partir do corpo do M6 para `sign_env_public_*` e passar `_senv_detail_url`. | Maestro |
| P2-19 | Front guarda a chave de idempotência em `sessionStorage` (sem PDF) e trata `next` como string opaca. | Desenvolvedor |
| P2-20 | Edge Functions da 2.9 versionadas no repositório; limite de Storage e de requisição medidos. | Yuri/time |
| P2-21 | Opcional: `_sign_me()` também em `get`, `pdf`, `cancel`, `remind` por consistência. | Arquiteto |

Fecham ou avançam: P2.1-01 (M1/M3), P2.1-08 (M3), P2-R5 (M3), P2-R1 (M6), ON-1 (M5), PD-10 (M5, parcial: contatos na Parte 6), PD-14 (M3, parcial), M-02 e P2.1-04/P2-05 (M2).

## 8. Não verificado

- Todo o comportamento em produção: grants reais, índices reais, definições vivas de `sign_env_*`, volume real de envelopes, se `pg_cron` e `pg_trgm` estão ativos. O export é de 24/11.
- Nenhum SQL deste texto foi executado, nem sequer em Postgres local. Os desempenhos citados são os da auditoria e verificação da 2.1; os do `page`, de `counts` e da busca são hipóteses até a medição da seção 5.
- A classe de caracteres de `_sign_text_safe` (777 faixas) não foi colada aqui. Vem do gerador existente.
- O PostgREST real (mensagens de `invalid_cursor`, `detail` em erros, `plan_cache_mode` no `SET` de função, overload) só em branch/staging.
- Edge Functions da 2.9 e o comportamento do Storage: só desenho.

Arquivos consultados: `/home/user/lottusfinance/docs/agente/sign/parte-2-envio-e-acompanhamento.md`, `secao-2-1-lista-de-documentos.md`, `auditoria-2-1-ciclo-1.md`, `verificacao-2-1-ciclo-1.md`, `pendencias.md`, `decisoes.md`, `mapa-de-vinculos.md`, `parte-1-arquitetura.md`, `/home/user/lottusfinance/supabase/migrations/20261130120000_sign_ciclo2_1_2.sql`, `20261130130000_sign_aal2.sql`, `20261130140000_sign_aal2_demais.sql`, `/home/user/lottusfinance/scripts/sign-local/testes/t-seg-db.cjs`, `/home/user/lottusfinance/apps/sign/js/lib/api.js` e `/root/sign-schema.sql` (somente leitura, nada copiado ao repositório).


## Nota C2b-4 (03/12/2026)
A M5 (`20261201124000_sign_p2_env_create.sql`, editada no lugar, não aplicada) passou a incluir `filename` normalizado (`left(coalesce(nullif(trim(p->>'filename'),''),'documento.pdf'),200)`) na impressão digital do `payload_hash`; o replay com o mesmo PDF e outro nome de arquivo agora dá `idem_mismatch`. Risco: um cliente antigo com chave guardada reenvia o mesmo conteúdo com nome diferente dentro da janela de 24 h e recebe `idem_mismatch` (o front traduz para "Não foi possível enviar agora. Tente de novo." com chave nova). Provado em t-p2-db (251/251).

## Nota M7 e edições no lugar da 2.6 (03/12/2026)
**M7 (`20261203120000_sign_2_6_acoes.sql`, não aplicada):** redefine `sign_env_remind` (trava o envelope e relê o signatário antes da regra de 6 h) e `_senv_notify` (`notified_at` só no convite). Sem alterar grants. Ordem: depois da M6. Reversão: `gerar-reversao-p2.sh` agora gera `reversao-p2-m7.sql` e o `tudo` começa por M7. `reset.sh`: rótulo `2.6`, modo `antes26`. **Edições no lugar (M2/M3/M5, nunca aplicadas fora do banco local; P2.2-I6):** A-1 sem `ip`/`hash`/`owner_*`; A-2 `_sign_text_safe` por caractere no filename; A-3 `sign_env_page`, `sign_env_list` e `sign_env_get` VOLATILE. `t-p2-db` segue em M1..M6 (251 casos).

