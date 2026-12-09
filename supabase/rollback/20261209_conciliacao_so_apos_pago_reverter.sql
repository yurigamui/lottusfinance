-- Reverte 20261209150000: volta a listar comissões, resgates e avulsos pendentes na Conciliação bancária.
do $rb$
declare d text;
  v_old1 constant text := $q$where t.kind not in ('operacao', 'escrituracao', 'comissao_operacao', 'comissao_integralizacao', 'resgate') and t.amount > 0 and coalesce(p.status, t.state) in ('pending', 'failed')$q$;
  v_new1 constant text := $q$where t.kind not in ('operacao', 'escrituracao') and t.amount > 0 and coalesce(p.status, t.state) in ('pending', 'failed')$q$;
  v_old2 constant text := $q$where p.funder_id = m.funder_id and p.kind = 'avulso' and p.status = 'pending' and false$q$;
  v_new2 constant text := $q$where p.funder_id = m.funder_id and p.kind = 'avulso' and p.status = 'pending'$q$;
begin
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'partner_bank_recon' and pronargs = 1;
  if d is null or (length(d) - length(replace(d, v_old1, ''))) <> length(v_old1) or (length(d) - length(replace(d, v_old2, ''))) <> length(v_old2) then raise exception 'trecho não encontrado'; end if;
  execute replace(replace(d, v_old1, v_new1), v_old2, v_new2);
end $rb$;
