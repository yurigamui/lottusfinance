-- Partners · Conciliação bancária: comissões, resgates e movimentações avulsas só aparecem em "Lançado na Lottus" depois de pagos na Tesouraria
-- (mesma regra já aplicada à escrituração em 20261209140000). Operações pendentes NÃO mudam (fluxo principal, fora do pedido).
-- Muda dois trechos de partner_bank_recon, por substituição de texto sobre o corpo de produção (falha se algum não existir exatamente uma vez):
--  1) ramo dos itens da Tesouraria pendentes: exclui também comissao_operacao, comissao_integralizacao e resgate;
--  2) ramo de avulso pendente: desligado (o avulso PAGO continua aparecendo pelo ramo dos pagamentos pagos, que não muda).
-- APLICADA em produção em 07/12/2026 com OK do Yuri. Reversão: supabase/rollback/20261209_conciliacao_so_apos_pago_reverter.sql
do $mig$
declare d text;
  v_old1 constant text := $q$where t.kind not in ('operacao', 'escrituracao') and t.amount > 0 and coalesce(p.status, t.state) in ('pending', 'failed')$q$;
  v_new1 constant text := $q$where t.kind not in ('operacao', 'escrituracao', 'comissao_operacao', 'comissao_integralizacao', 'resgate') and t.amount > 0 and coalesce(p.status, t.state) in ('pending', 'failed')$q$;
  v_old2 constant text := $q$where p.funder_id = m.funder_id and p.kind = 'avulso' and p.status = 'pending'$q$;
  v_new2 constant text := $q$where p.funder_id = m.funder_id and p.kind = 'avulso' and p.status = 'pending' and false$q$;
begin
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'partner_bank_recon' and pronargs = 1;
  if d is null or (length(d) - length(replace(d, v_old1, ''))) <> length(v_old1) or (length(d) - length(replace(d, v_old2, ''))) <> length(v_old2) then
    raise exception 'partner_bank_recon: trecho esperado não encontrado exatamente uma vez';
  end if;
  execute replace(replace(d, v_old1, v_new1), v_old2, v_new2);
end $mig$;
