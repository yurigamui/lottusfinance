-- Partners · lastro (série) da operação só para controle/filtro e trocável em QUALQUER situação da operação (pedido do Yuri, 14/12/2026).
-- NÃO APLICADA: aguarda o OK do Yuri. Reversão: supabase/rollback/20261219_lastro_troca_livre_reverter.sql · teste local: scripts/partners-local/lastro-run.sh.
-- O QUE MUDA em partner_set_operation_series(p_id, p_series):
--   1) deixa de recusar paid/settled/rejected/cancelled ('invalid_status'): a série pode ser trocada (ou limpa) em qualquer situação.
--   2) a conferência de capacidade ('series_full') só vale quando a operação conta na alocação da série (hoje: approved/paid) ou ainda vai contar
--      (requested/in_review); operações liquidadas, recusadas ou canceladas não ocupam a série, então não são barradas.
--   3) o registro de auditoria (funder_changes) passa a guardar a série anterior e a situação da operação.
-- Nada mais muda: juros da operação NÃO entram no P.U./valorização da debênture em nenhuma função de produção (conferido em 14/12/2026);
--   _series_allocated continua somando só o valor de face (gross_amount) para controle de capacidade.
do $c$ begin
  if to_regprocedure('public.partner_set_operation_series(uuid,uuid)') is null then raise exception 'pre_check: partner_set_operation_series não existe'; end if;
end $c$;
create or replace function pg_temp.patch_fn(p_sig text, p_old text, p_new text) returns void language plpgsql as $f$
declare v_def text; v_cnt int; v_acl_before text; v_acl_after text;
begin
  v_def := pg_get_functiondef(p_sig::regprocedure);
  select coalesce(proacl::text, '') into v_acl_before from pg_proc where oid = p_sig::regprocedure;
  v_cnt := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_cnt <> 1 then raise exception 'pre_check: patch %: trecho encontrado % vez(es) (esperado 1): %', p_sig, v_cnt, left(p_old, 100); end if;
  execute replace(v_def, p_old, p_new);
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = p_sig::regprocedure;
  if v_acl_before <> v_acl_after then raise exception 'patch %: ACL mudou (% -> %)', p_sig, v_acl_before, v_acl_after; end if;
end $f$;
select pg_temp.patch_fn('public.partner_set_operation_series(uuid,uuid)',
  $o$if o.status in ('paid','settled','rejected','cancelled') then raise exception 'invalid_status'; end if;$o$,
  $n$null; -- lastro trocável em qualquer situação da operação (só controle/filtro)$n$);
select pg_temp.patch_fn('public.partner_set_operation_series(uuid,uuid)',
  $o$if s.total_amount - public._series_allocated(s.id, o.id) < o.gross_amount then raise exception 'series_full'; end if;$o$,
  $n$if o.status not in ('settled','rejected','cancelled') and s.total_amount - public._series_allocated(s.id, o.id) < o.gross_amount then raise exception 'series_full'; end if;$n$);
select pg_temp.patch_fn('public.partner_set_operation_series(uuid,uuid)',
  $o$jsonb_build_object('operation_id', p_id, 'series_id', p_series)$o$,
  $n$jsonb_build_object('operation_id', p_id, 'series_id', p_series, 'previous_series_id', o.series_id, 'status', o.status)$n$);
