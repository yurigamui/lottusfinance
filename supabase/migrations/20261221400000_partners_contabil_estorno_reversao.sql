-- Partners · Contabilidade C2: ESTORNO DO PAGAMENTO DA OPERAÇÃO GERA REVERSÃO DATADA · APLICADA em produção em 21/12/2026 com OK do Yuri.
-- Decisão do Yuri (18/12/2026, C2): ao estornar o pagamento de uma operação, manter o lançamento original e lançar a REVERSÃO na data do estorno.
-- Hoje: partner_operation_undo_payment volta a operação para 'approved' e o _acct_sync apaga o lançamento 'op:' (some do razão, sem rastro).
-- Depois: antes de voltar a operação, o estorno guarda uma FOTO do lançamento 'op:' (data, histórico, linhas) na tabela acct_op_reversals. O _acct_sync passa a manter
--   'oporig:<id>' (o lançamento original, na data original) e 'oprev:<id>' (as mesmas linhas com sinais invertidos, na data do estorno). Contas e eventos da foto são os do original.
--   Só há reversão quando existia lançamento 'op:' (sem evento parametrizado não havia lançamento, então não há o que reverter). Pagar de novo gera novo 'op:'; outro estorno gera nova foto.
-- Altera SÓ _acct_sync(uuid) e partner_operation_undo_payment(uuid), por patch exato (aborta se o trecho não ocorrer exatamente 1 vez; ACL conferida antes/depois). Cria a tabela acct_op_reversals (RLS ligado, sem políticas, sem grants).
-- Reversão: supabase/rollback/20261221_contabil_estorno_reversao_reverter.sql. Teste local: bash scripts/partners-local/estorno-run.sh
create table if not exists public.acct_op_reversals (
  id uuid primary key default gen_random_uuid(),
  funder_id uuid not null references public.funders(id),
  operation_id uuid not null,
  orig_date date not null, orig_history text not null, rev_history text not null,
  lines jsonb not null, reversed_on date not null, created_at timestamptz not null default now()
);
create index if not exists acct_op_reversals_funder_idx on public.acct_op_reversals (funder_id);
alter table public.acct_op_reversals enable row level security;
revoke all on public.acct_op_reversals from public, anon, authenticated;
do $$
declare
  v_oid1 oid := to_regprocedure('public._acct_sync(uuid)'); v_oid2 oid := to_regprocedure('public.partner_operation_undo_payment(uuid)');
  v_def text; v_acl1 text; v_acl2 text; v_acl1b text; v_acl2b text; v_n int;
  s_old text := $q$  analyze pg_temp._valid;$q$;
  s_new text := $q$  for r in select v.id, v.orig_date, v.orig_history, v.rev_history, v.lines, v.reversed_on from public.acct_op_reversals v where v.funder_id = f loop
    continue when r.orig_date < v_start;
    v_src := 'oporig:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.orig_date, r.orig_history, v_src, r.lines);
    continue when r.reversed_on < v_start;
    v_src := 'oprev:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.reversed_on, r.rev_history, v_src, (select jsonb_agg(jsonb_build_object('a', x ->> 'a', 's', -((x ->> 's')::numeric))) from jsonb_array_elements(r.lines) x));
  end loop;
  analyze pg_temp._valid;$q$;
  u_old text := $q$  update public.operations set status = 'approved', paid_at = null, payout_reference = null, updated_at = now() where id = p_op;$q$;
  u_new text := $q$  insert into public.acct_op_reversals (funder_id, operation_id, orig_date, orig_history, rev_history, lines, reversed_on)
  select e.funder_id, p_op, e.entry_date, e.history, 'Estorno do pagamento · ' || regexp_replace(e.history, '^Operação paga · ', ''),
         (select jsonb_agg(jsonb_build_object('a', l.account_id, 's', l.debit - l.credit) order by l.id) from public.acct_lines l where l.entry_id = e.id), public._today_br()
    from public.acct_entries e where e.funder_id = m.funder_id and e.source = 'op:' || p_op and exists (select 1 from public.acct_lines l2 where l2.entry_id = e.id);
  update public.operations set status = 'approved', paid_at = null, payout_reference = null, updated_at = now() where id = p_op;$q$;
begin
  if v_oid1 is null or v_oid2 is null then raise exception 'pre_check: funções não encontradas'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl1, v_def from pg_proc where oid = v_oid1;
  if position('acct_op_reversals' in v_def) > 0 then raise exception 'pre_check: patch já aplicado'; end if;
  v_n := (length(v_def) - length(replace(v_def, s_old, ''))) / length(s_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do _acct_sync ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, s_old, s_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl2, v_def from pg_proc where oid = v_oid2;
  v_n := (length(v_def) - length(replace(v_def, u_old, ''))) / length(u_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do estorno ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, u_old, u_new);
  select coalesce(proacl::text, '') into v_acl1b from pg_proc where oid = v_oid1;
  select coalesce(proacl::text, '') into v_acl2b from pg_proc where oid = v_oid2;
  if v_acl1 <> v_acl1b or v_acl2 <> v_acl2b then raise exception 'post_check: ACL mudou'; end if;
  if position('acct_op_reversals' in pg_get_functiondef(v_oid1)) = 0 or position('acct_op_reversals' in pg_get_functiondef(v_oid2)) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
