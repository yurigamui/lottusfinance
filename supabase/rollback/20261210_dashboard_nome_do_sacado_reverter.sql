-- Reverte 20261210110000: volta o nome do sacado do dashboard ao de antes (nota > CNPJ).
do $rb$
declare d text; f record;
  v_new constant text := $q$coalesce(max(i.recipient_name), i.recipient_cnpj)$q$;
  v_old constant text := $q$coalesce(nullif(max(i.recipient_name), ''), (select p.legal_name from public.funder_parties p where p.funder_id = m.funder_id and p.kind = 'sacado' and p.cnpj = i.recipient_cnpj and p.legal_name <> p.cnpj limit 1), (select c.legal_name from public.companies c where c.cnpj = i.recipient_cnpj limit 1), i.recipient_cnpj)$q$;
begin
  for f in select oid from pg_proc where pronamespace = 'public'::regnamespace and proname in ('partner_dashboard', 'partner_dashboard_range') loop
    d := pg_get_functiondef(f.oid);
    if (length(d) - length(replace(d, v_old, ''))) <> length(v_old) then raise exception 'trecho não encontrado'; end if;
    execute replace(d, v_old, v_new);
  end loop;
end $rb$;
