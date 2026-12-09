-- Comportamento após o rollback: legado e instrumento voltam a exigir contrato-mãe
create or replace function public._chk2(p_name text, p_ok boolean) returns void language plpgsql as $$
begin raise notice '% - %', case when coalesce(p_ok, false) then 'ok' else 'FALHA' end, p_name; if not coalesce(p_ok, false) then raise exception 'falha: %', p_name; end if; end $$;
select set_config('test.uid', 'b1000000-0000-0000-0000-000000000001', false);
do $$ declare i text; o uuid; mi jsonb; r text; r2 text; begin
  foreach i in array array['cessao','fluxo_futuro','nota_comercial','ccb','confissao_divida'] loop
    o := public._mk(i);
    mi := (select x from jsonb_array_elements(public._operation_documents(o)) x where x->>'key' = 'master_agreement');
    perform public._chk2('R ' || i || ': contrato-mãe listado e obrigatório', mi is not null and (mi->>'required')::boolean);
    perform public._chk2('R ' || i || ': contrato-mãe volta aos faltantes', exists (select 1 from jsonb_array_elements(public._operation_documents_missing(o)) x where x->>'key' = 'master_agreement'));
    perform public._chk2('R ' || i || ': sem master_applicable', not public.partner_operation_docs(o) ? 'master_applicable');
    r := public._try(o, jsonb_build_object('term', public._tm('t.pdf')));
    perform public._chk2('R ' || i || ': só termo -> invalid_input|master', r = 'invalid_input|master');
    o := public._mk(i); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf'), 'master', public._tm('m.pdf')));
    perform public._chk2('R ' || i || ': termo + mãe aprova', r = 'approved:true' and public._mev(o) = 1);
    perform public._chk2('R ' || i || ': _op_sig_state master=false sem mãe', not (public._op_sig_state(public._mk(i))->>'master')::boolean);
  end loop;
  o := public._mk(null);
  perform public._chk2('R legado: mãe obrigatória', exists (select 1 from jsonb_array_elements(public._operation_documents_missing(o)) x where x->>'key' = 'master_agreement'));
  perform public._chk2('R _master_applicable removida', to_regprocedure('public._master_applicable(text)') is null);
  perform public._chk2('R corpos e grants das 6 funções idênticos ao estado anterior à migração', (select count(*) from pg_proc p join public._mae_snap s on s.proname = p.proname and s.prosrc = p.prosrc and s.acl is not distinct from p.proacl::text and s.cfg is not distinct from p.proconfig::text
     join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public') = 6);
end $$;
