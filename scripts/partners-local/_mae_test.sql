-- Suíte do contrato-mãe opcional (rodar com a migração aplicada)
create table if not exists public._mae_res (n serial, name text, ok boolean);
truncate public._mae_res;
create or replace function public._chk(p_name text, p_ok boolean) returns void language plpgsql as $$
begin insert into public._mae_res (name, ok) values (p_name, coalesce(p_ok, false));
  raise notice '% - %', case when coalesce(p_ok, false) then 'ok' else 'FALHA' end, p_name; end $$;
insert into public.funders (id, legal_name) values ('f1000000-0000-0000-0000-000000000001', 'Fundo 1'), ('f2000000-0000-0000-0000-000000000002', 'Fundo 2') on conflict do nothing;
insert into public.funder_members (id, funder_id, user_id, can_sign) values ('a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'b1000000-0000-0000-0000-000000000001', true) on conflict do nothing;
select set_config('test.uid', 'b1000000-0000-0000-0000-000000000001', false);

create or replace function public._mk(p_instr text) returns uuid language plpgsql as $$
declare c uuid; o uuid; begin
  insert into public.companies (legal_name, cnpj) values ('Cedente ' || coalesce(p_instr, 'legado'), left(md5(random()::text), 14)) returning id into c;
  insert into public.operations (company_id, funder_id, instrument) values (c, 'f1000000-0000-0000-0000-000000000001', p_instr) returning id into o; return o; end $$;
-- chama partner_op_mark_signed; devolve 'approved:true|false' ou 'mensagem|detalhe'
create or replace function public._try(p_op uuid, p jsonb) returns text language plpgsql as $$
declare r jsonb; d text; m text; begin
  r := public.partner_op_mark_signed(p_op, p); return 'approved:' || (r->>'approved');
exception when others then get stacked diagnostics m = message_text, d = pg_exception_detail; return m || '|' || coalesce(d, ''); end $$;
create or replace function public._tm(p text) returns jsonb language sql as $$ select jsonb_build_object('path', 'f1000000-0000-0000-0000-000000000001/' || p, 'name', p, 'signed_on', to_char(public._today_br(), 'YYYY-MM-DD')) $$;
create or replace function public._mev(p_op uuid) returns int language sql stable as $$ select count(*)::int from public.signature_evidence e join public.operations o on o.company_id = e.company_id where o.id = p_op and e.kind = 'master_agreement' $$;
create or replace function public._mrows(p_op uuid) returns int language sql stable as $$ select count(*)::int from public.operation_external_docs where operation_id = p_op and kind = 'master' $$;

-- (1) lista de documentos e faltantes
do $$ declare i text; o uuid; l jsonb; mi jsonb; mis jsonb; begin
  foreach i in array array['cessao','fluxo_futuro','nota_comercial','ccb','confissao_divida'] loop
    o := public._mk(i); l := public._operation_documents(o); mis := public._operation_documents_missing(o);
    mi := (select x from jsonb_array_elements(l) x where x->>'key' = 'master_agreement');
    if i in ('cessao','fluxo_futuro') then
      perform public._chk('1 ' || i || ': contrato-mãe listado', mi is not null);
      perform public._chk('1 ' || i || ': contrato-mãe não obrigatório', (mi->>'required')::boolean = false);
    else
      perform public._chk('1 ' || i || ': contrato-mãe NÃO listado', mi is null);
    end if;
    perform public._chk('1 ' || i || ': contrato-mãe fora dos faltantes', not exists (select 1 from jsonb_array_elements(mis) x where x->>'key' = 'master_agreement'));
    perform public._chk('1 ' || i || ': termo segue faltante', exists (select 1 from jsonb_array_elements(mis) x where x->>'key' = 'anticipation'));
  end loop;
  o := public._mk(null); l := public._operation_documents(o); mis := public._operation_documents_missing(o);
  mi := (select x from jsonb_array_elements(l) x where x->>'key' = 'master_agreement');
  perform public._chk('1 legado: contrato-mãe listado e obrigatório', mi is not null and (mi->>'required')::boolean);
  perform public._chk('1 legado: contrato-mãe é faltante', exists (select 1 from jsonb_array_elements(mis) x where x->>'key' = 'master_agreement'));
  perform public._chk('1 _master_applicable: cessao/fluxo true; demais e null false', public._master_applicable('cessao') and public._master_applicable('fluxo_futuro')
    and not public._master_applicable('ccb') and not public._master_applicable('nota_comercial') and not public._master_applicable('confissao_divida') and not public._master_applicable(null));
end $$;

-- (2) partner_operation_docs
do $$ declare i text; o uuid; r jsonb; begin
  foreach i in array array['cessao','fluxo_futuro','nota_comercial','ccb','confissao_divida'] loop
    o := public._mk(i); r := public.partner_operation_docs(o);
    perform public._chk('2 ' || i || ': master_applicable=' || (i in ('cessao','fluxo_futuro')), (r->>'applicable')::boolean and (r->>'master_applicable')::boolean = (i in ('cessao','fluxo_futuro')));
  end loop;
  o := public._mk(null); r := public.partner_operation_docs(o);
  perform public._chk('2 legado: applicable=false, sem master_applicable', (r->>'applicable')::boolean = false and not r ? 'master_applicable');
end $$;
-- chamada pelo papel authenticated
do $$ declare o uuid; v text; begin
  o := public._mk('ccb'); set local role authenticated;
  v := public.partner_operation_docs(o) ->> 'master_applicable';
  reset role; perform public._chk('2 authenticated executa partner_operation_docs', v = 'false'); end $$;

-- (3) partner_op_mark_signed
do $$ declare o uuid; r text; i text; d text := to_char(public._today_br() + 5, 'YYYY-MM-DD'); f text := 'f2000000-0000-0000-0000-000000000002/x.pdf'; st text;
  mok jsonb := public._tm('mae.pdf'); begin
  -- cessao
  for i in select unnest(array['cessao','fluxo_futuro']) loop
    o := public._mk(i); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf')));
    select status into st from public.operations where id = o;
    perform public._chk('3 ' || i || ': só termo aprova', r = 'approved:true' and st = 'approved' and public._mev(o) = 0 and public._mrows(o) = 0);
    o := public._mk(i); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf'), 'master', mok));
    perform public._chk('3 ' || i || ': termo + PDF mãe aprova e grava contrato-mãe', r = 'approved:true' and public._mev(o) = 1 and public._mrows(o) = 1 and (public._op_docs(o)->'master'->>'ok')::boolean);
    o := public._mk(i); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf'), 'master', mok || jsonb_build_object('signed_on', d)));
    select status into st from public.operations where id = o;
    perform public._chk('3 ' || i || ': data futura da mãe -> invalid_input|master e nada gravado', r = 'invalid_input|master' and st = 'requested' and public._mev(o) = 0
      and not exists (select 1 from public.operation_external_docs where operation_id = o) and (select funder_signed_at from public.operations where id = o) is null);
    o := public._mk(i); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf'), 'master', mok || jsonb_build_object('signed_on', '1999-12-31')));
    perform public._chk('3 ' || i || ': data < 2000 da mãe -> invalid_input|master', r = 'invalid_input|master');
    o := public._mk(i); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf'), 'master', mok || jsonb_build_object('signed_on', null)));
    perform public._chk('3 ' || i || ': mãe sem data -> invalid_input|master', r = 'invalid_input|master');
    o := public._mk(i); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf'), 'master', mok || jsonb_build_object('path', f)));
    select status into st from public.operations where id = o;
    perform public._chk('3 ' || i || ': caminho de outro fundo na mãe -> forbidden e nada gravado', r like 'forbidden|%' and st = 'requested' and public._mev(o) = 0 and not exists (select 1 from public.operation_external_docs where operation_id = o));
    o := public._mk(i); insert into public.signature_evidence (kind, ref_id, company_id) select 'master_agreement', company_id::text, company_id from public.operations where id = o;
    r := public._try(o, jsonb_build_object('term', public._tm('t.pdf'), 'master', mok));
    perform public._chk('3 ' || i || ': mãe já assinada + PDF não duplica', r = 'approved:true' and public._mrows(o) = 0 and public._mev(o) = 1);
  end loop;
  -- instrumentos sem mãe
  for i in select unnest(array['nota_comercial','ccb','confissao_divida']) loop
    o := public._mk(i); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf')));
    perform public._chk('3 ' || i || ': só termo aprova', r = 'approved:true');
    o := public._mk(i); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf'), 'master', mok));
    perform public._chk('3 ' || i || ': mãe enviada é ignorada (aprova, nada gravado)', r = 'approved:true' and public._mev(o) = 0 and public._mrows(o) = 0);
    o := public._mk(i); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf'), 'master', mok || jsonb_build_object('signed_on', d, 'path', f)));
    perform public._chk('3 ' || i || ': mãe inválida (data futura + outro fundo) também é ignorada', r = 'approved:true' and public._mev(o) = 0 and public._mrows(o) = 0);
  end loop;
  -- termo continua exigido
  o := public._mk('cessao'); r := public._try(o, '{}'::jsonb);
  perform public._chk('3 cessao: sem termo -> invalid_input|term', r = 'invalid_input|term');
  o := public._mk('cessao'); r := public._try(o, jsonb_build_object('term', public._tm('t.pdf') || jsonb_build_object('path', f)));
  perform public._chk('3 cessao: termo de outro fundo -> forbidden', r like 'forbidden|%');
  r := public._try(public._mk(null), jsonb_build_object('term', public._tm('t.pdf')));
  perform public._chk('3 legado: invalid_status', r like 'invalid_status|%');
end $$;

-- (4) _op_sig_state
do $$ declare i text; o uuid; s jsonb; begin
  foreach i in array array['cessao','fluxo_futuro','nota_comercial','ccb','confissao_divida'] loop
    o := public._mk(i); s := public._op_sig_state(o);
    perform public._chk('4 ' || i || ': master=true sem nada assinado, term=false', (s->>'master')::boolean and not (s->>'term')::boolean);
  end loop;
  o := public._mk(null); s := public._op_sig_state(o);
  perform public._chk('4 legado sem assinatura: master=false (= master.ok)', not (s->>'master')::boolean and (s->>'master')::boolean = (public._op_docs(o)->'master'->>'ok')::boolean);
  insert into public.signature_evidence (kind, ref_id, company_id) select 'master_agreement', company_id::text, company_id from public.operations where id = o;
  s := public._op_sig_state(o);
  perform public._chk('4 legado com contrato-mãe assinado: master=true (= master.ok)', (s->>'master')::boolean and (public._op_docs(o)->'master'->>'ok')::boolean);
end $$;

-- (5) grants e search_path
do $$ declare r record; begin
  perform public._chk('5 _master_applicable sem execute para anon/authenticated/public',
    not has_function_privilege('anon', 'public._master_applicable(text)', 'execute') and not has_function_privilege('authenticated', 'public._master_applicable(text)', 'execute')
    and not has_function_privilege('public', 'public._master_applicable(text)', 'execute'));
  perform public._chk('5 _master_applicable com search_path vazio', (select proconfig from pg_proc where proname = '_master_applicable') = array['search_path=""']);
  for r in select p.proname, p.proacl::text acl, p.proconfig::text cfg, s.acl sacl, s.cfg scfg from pg_proc p join public._mae_snap s on s.proname = p.proname join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public' loop
    perform public._chk('5 ' || r.proname || ': grants iguais aos de antes da migração', r.acl is not distinct from r.sacl);
    perform public._chk('5 ' || r.proname || ': search_path vazio', r.cfg is not distinct from r.scfg and r.cfg like '%search_path=%' and r.cfg not like '%public%');
  end loop;
  perform public._chk('5 partner_* executáveis só por authenticated', has_function_privilege('authenticated', 'public.partner_op_mark_signed(uuid,jsonb)', 'execute') and not has_function_privilege('anon', 'public.partner_op_mark_signed(uuid,jsonb)', 'execute')
    and has_function_privilege('authenticated', 'public.partner_operation_docs(uuid)', 'execute') and not has_function_privilege('anon', 'public.partner_operation_docs(uuid)', 'execute'));
  perform public._chk('5 internas seguem sem execute para authenticated', not has_function_privilege('authenticated', 'public._op_docs(uuid)', 'execute') and not has_function_privilege('authenticated', 'public._operation_documents(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public._op_sig_state(uuid)', 'execute') and not has_function_privilege('authenticated', 'public._op_doc_item(uuid,text,text)', 'execute'));
end $$;

do $$ declare n int; f int; begin select count(*), count(*) filter (where not ok) into n, f from public._mae_res;
  raise notice 'TOTAL: % verificações, % falhas', n, f; if f > 0 then raise exception 'há falhas'; end if; end $$;
