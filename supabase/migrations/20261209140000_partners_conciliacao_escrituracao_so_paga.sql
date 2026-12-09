-- Partners · Conciliação bancária: o custo de escrituração só aparece depois de pago na Tesouraria.
-- Hoje partner_bank_recon lista como "A pagar" todo item de _treasury_items (exceto operação) ainda pendente, inclusive escrituracao.
-- Muda só o filtro desse ramo: exclui kind = 'escrituracao'. O ramo dos itens PAGOS (fund_payments.status = 'paid') não muda.
-- Aplicação por substituição de texto sobre o corpo de produção (falha se o trecho não existir exatamente uma vez).
-- APLICADA em produção em 07/12/2026 com OK do Yuri. Reversão: supabase/rollback/20261209_conciliacao_escrituracao_reverter.sql
do $mig$
declare d text; v_old constant text := $q$where t.kind <> 'operacao' and t.amount > 0 and coalesce(p.status, t.state) in ('pending', 'failed')$q$;
  v_new constant text := $q$where t.kind not in ('operacao', 'escrituracao') and t.amount > 0 and coalesce(p.status, t.state) in ('pending', 'failed')$q$;
begin
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'partner_bank_recon' and pronargs = 1;
  if d is null or (length(d) - length(replace(d, v_old, ''))) <> length(v_old) then raise exception 'partner_bank_recon: trecho esperado não encontrado exatamente uma vez'; end if;
  execute replace(d, v_old, v_new);
end $mig$;
