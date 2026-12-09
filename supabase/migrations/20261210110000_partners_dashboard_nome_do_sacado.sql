-- Partners · Dashboard "Maiores sacados": mostra o nome do sacado em vez do CNPJ.
-- Hoje o nome vem só da nota (invoices.recipient_name); sem nome na nota o dashboard mostrava o CNPJ.
-- Nova ordem do nome: nota > cadastro de sacados do fundo (se o nome cadastrado não for o próprio CNPJ) > cadastro da empresa (quando o sacado é o próprio cedente) > CNPJ.
-- Muda só essa expressão, em partner_dashboard(p_months) e partner_dashboard_range(p_from, p_to); substituição de texto sobre o corpo de produção (falha se o trecho não existir exatamente uma vez).
-- APLICADA em produção em 09/12/2026 com OK do Yuri. Reversão: supabase/rollback/20261210_dashboard_nome_do_sacado_reverter.sql
do $mig$
declare d text; f record;
  v_old constant text := $q$coalesce(max(i.recipient_name), i.recipient_cnpj)$q$;
  v_new constant text := $q$coalesce(nullif(max(i.recipient_name), ''), (select p.legal_name from public.funder_parties p where p.funder_id = m.funder_id and p.kind = 'sacado' and p.cnpj = i.recipient_cnpj and p.legal_name <> p.cnpj limit 1), (select c.legal_name from public.companies c where c.cnpj = i.recipient_cnpj limit 1), i.recipient_cnpj)$q$;
begin
  for f in select oid from pg_proc where pronamespace = 'public'::regnamespace and proname in ('partner_dashboard', 'partner_dashboard_range') loop
    d := pg_get_functiondef(f.oid);
    if (length(d) - length(replace(d, v_old, ''))) <> length(v_old) then raise exception 'dashboard: trecho esperado não encontrado exatamente uma vez'; end if;
    execute replace(d, v_old, v_new);
  end loop;
end $mig$;
