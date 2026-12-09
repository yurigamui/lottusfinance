-- Reverte 20261209140000: volta a listar a escrituração pendente na Conciliação bancária.
do $rb$
declare d text; v_old constant text := $q$where t.kind not in ('operacao', 'escrituracao') and t.amount > 0 and coalesce(p.status, t.state) in ('pending', 'failed')$q$;
  v_new constant text := $q$where t.kind <> 'operacao' and t.amount > 0 and coalesce(p.status, t.state) in ('pending', 'failed')$q$;
begin
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'partner_bank_recon' and pronargs = 1;
  if d is null or (length(d) - length(replace(d, v_old, ''))) <> length(v_old) then raise exception 'trecho não encontrado'; end if;
  execute replace(d, v_old, v_new);
end $rb$;
