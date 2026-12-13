\set ON_ERROR_STOP off
create table public.t_r (n serial, ok boolean, msg text);
create function public.t_chk(c boolean, m text) returns void language plpgsql security definer as $$ begin insert into public.t_r (ok, msg) values (coalesce(c,false), m); end $$;
create function public.t_err(q text) returns text language plpgsql security invoker as $$ begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
create function public.t_hint(q text) returns text language plpgsql security invoker as $$ declare h text; begin execute q; return 'OK'; exception when others then get stacked diagnostics h = pg_exception_hint; return coalesce(h,''); end $$;
grant execute on function public.t_chk(boolean,text), public.t_err(text), public.t_hint(text) to public;
-- payload válido base (CNPJ 11.222.333/0001-81 é válido)
create function public.t_p(patch jsonb default '{}', drop_keys text[] default '{}') returns text language sql as $$
  select ('select public.partner_billing_profile_save(' || quote_literal(((jsonb_build_object('emails', jsonb_build_array('Fin@Fundo.com.br'), 'billing_name','Fundo A Ltda','billing_doc','11.222.333/0001-81','cep','01310-100',
    'logradouro','Av. Paulista','numero','1000','bairro','Bela Vista','cidade','São Paulo','uf','sp') || patch) - drop_keys)::text) || '::jsonb)') $$;
grant execute on function public.t_p(jsonb, text[]) to public;
-- 1) tabela e grants
select public.t_chk((select relrowsecurity from pg_class where oid='public.funder_billing_profile'::regclass), 'RLS ligado');
select public.t_chk((select count(*) from pg_policies where tablename='funder_billing_profile') = 0, 'sem políticas');
select public.t_chk(not has_table_privilege('authenticated','public.funder_billing_profile','select') and not has_table_privilege('anon','public.funder_billing_profile','select')
  and not has_table_privilege('authenticated','public.funder_billing_profile','insert') and not has_table_privilege('anon','public.funder_billing_profile','update'), 'sem grant de tabela a anon/authenticated');
select public.t_chk(has_function_privilege('authenticated','public.partner_billing_profile_save(jsonb)','execute') and not has_function_privilege('anon','public.partner_billing_profile_save(jsonb)','execute')
  and has_function_privilege('authenticated','public.partner_billing_profile_get()','execute') and not has_function_privilege('anon','public.partner_billing_profile_get()','execute'), 'grants partner_*: authenticated sim, anon não');
select public.t_chk(has_function_privilege('authenticated','public.bo_billing_profile_save(uuid,jsonb)','execute') and not has_function_privilege('anon','public.bo_billing_profile_save(uuid,jsonb)','execute')
  and has_function_privilege('authenticated','public.bo_billing_profile_get(uuid)','execute') and not has_function_privilege('anon','public.bo_billing_profile_get(uuid)','execute'), 'grants bo_*: authenticated sim, anon não');
select public.t_chk(not has_function_privilege('authenticated','public._billing_profile_clean(jsonb)','execute') and not has_function_privilege('authenticated','public._billing_profile_of(uuid)','execute')
  and not has_function_privilege('authenticated','public._billing_profile_write(uuid,uuid,jsonb,text,uuid)','execute') and not has_function_privilege('authenticated','public._bo_billing_guard(boolean)','execute')
  and has_function_privilege('service_role','public._billing_profile_clean(jsonb)','execute') and has_function_privilege('service_role','public._bo_billing_guard(boolean)','execute'), 'internas _ só service_role');
select public.t_chk((select bool_and(prosecdef and proconfig::text like '%search_path=%') from pg_proc where proname in ('partner_billing_profile_get','partner_billing_profile_save','bo_billing_profile_get','bo_billing_profile_save','_billing_profile_of','_billing_profile_write','_bo_billing_guard')), 'SECURITY DEFINER com search_path fixo');
-- 2) admin do fundo A: sem perfil
set test.uid = '00000000-0000-0000-0000-0000000000c1'; set role authenticated;
select public.t_chk((public.partner_billing_profile_get()->>'complete')::boolean = false and public.partner_billing_profile_get()->'emails' = '[]'::jsonb and (public.partner_billing_profile_get()->>'can_edit')::boolean, 'sem perfil: vazio, complete=false, can_edit');
select public.t_chk(public.partner_billing_profile_get()->'missing' = '["emails","billing_name","billing_doc","cep","logradouro","numero","bairro","cidade","uf"]'::jsonb, 'sem perfil: missing lista todos os obrigatórios');
-- validações
select public.t_chk(public.t_err(public.t_p('{"emails":["a@b.com","c@d.com","e@f.com","g@h.com","i@j.com","k@l.com"]}')) = 'too_many_emails', '6 e-mails recusados');
select public.t_chk(public.t_err(public.t_p('{"emails":["a@b.com","A@B.com","c@d.com","e@f.com","g@h.com","i@j.com"]}')) = 'OK', '6 itens com 1 duplicata = 5 únicos: aceito');
select public.t_chk(public.t_err(public.t_p('{"emails":["a@b.com","c@d.com","e@f.com","g@h.com","i@j.com"]}')) = 'OK', '5 e-mails aceitos');
select public.t_chk(jsonb_array_length(public.partner_billing_profile_get()->'emails') = 5, '5 e-mails persistidos');
select public.t_chk(public.t_err(public.t_p('{"emails":["semarroba"]}')) = 'invalid_email', 'e-mail inválido');
select public.t_chk(public.t_err(public.t_p('{"emails":["a@b.com","x y@z.com"]}')) = 'invalid_email', 'e-mail com espaço');
select public.t_chk(public.t_err(public.t_p('{"emails":[1]}')) = 'invalid_input' and public.t_hint(public.t_p('{"emails":[{}]}')) = 'emails', 'e-mail não-texto: invalid_input');
select public.t_chk(public.t_err(public.t_p('{"billing_name":{"a":1}}')) = 'invalid_input' and public.t_hint(public.t_p('{"billing_name":{"a":1}}')) = 'billing_name', 'texto como objeto: invalid_input (hint)');
select public.t_chk(public.t_err(public.t_p('{"logradouro":123}')) = 'invalid_input' and public.t_err(public.t_p('{"numero":["1"]}')) = 'invalid_input' and public.t_err(public.t_p('{"billing_doc":11222333000181}')) = 'invalid_input', 'texto como número/array: invalid_input');
select public.t_chk(public.t_err(public.t_p('{"billing_doc":"11.222.333/0001-81abc"}')) = 'invalid_cnpj' and public.t_err(public.t_p('{"billing_doc":"11222333000181x"}')) = 'invalid_cnpj', 'CNPJ com letras/símbolos: invalid_cnpj');
select public.t_chk(public.t_err(public.t_p('{"billing_doc":" 11.222.333/0001-81 "}')) = 'OK', 'CNPJ com pontuação padrão e espaços ok');
select public.t_chk(public.t_err(public.t_p('{"cep":"01310-100x"}')) = 'invalid_cep' and public.t_err(public.t_p('{"contact_phone":"11 9123a4567"}')) = 'invalid_phone', 'CEP/telefone com letras recusados');
select public.t_chk(public.t_err(public.t_p('{"emails":"a@b.com"}')) = 'invalid_input', 'emails não-array');
select public.t_chk(public.t_err(public.t_p('{"emails":[]}')) = 'required' and public.t_hint(public.t_p('{"emails":[]}')) = 'emails', 'sem e-mail: required (hint emails)');
select public.t_chk(public.t_err(public.t_p('{}','{emails}')) = 'required', 'emails ausente: required');
select public.t_chk(public.t_err(public.t_p('{"billing_doc":"11222333000182"}')) = 'invalid_cnpj', 'CNPJ com dígito verificador errado');
select public.t_chk(public.t_err(public.t_p('{"billing_doc":"11111111111111"}')) = 'invalid_cnpj', 'CNPJ repetido');
select public.t_chk(public.t_err(public.t_p('{"billing_doc":"123"}')) = 'invalid_cnpj', 'CNPJ curto');
select public.t_chk(public.t_err(public.t_p('{}','{billing_doc}')) = 'required', 'CNPJ ausente: required');
select public.t_chk(public.t_err(public.t_p('{"cep":"1234"}')) = 'invalid_cep', 'CEP curto');
select public.t_chk(public.t_err(public.t_p('{"uf":"XX"}')) = 'invalid_uf', 'UF inexistente');
select public.t_chk(public.t_err(public.t_p('{"uf":"SPP"}')) = 'invalid_uf', 'UF com 3 letras');
select public.t_chk(public.t_err(public.t_p('{"uf":""}')) = 'required', 'UF vazia: required');
select public.t_chk(public.t_hint(public.t_p('{}','{numero}')) = 'numero', 'numero ausente: required com hint');
select public.t_chk(public.t_err(public.t_p('{"billing_name":"<b>x</b>"}')) = 'invalid_name', 'HTML na razão social');
select public.t_chk(public.t_err(public.t_p('{"logradouro":"Rua <script>"}')) = 'invalid_text', 'HTML no logradouro');
select public.t_chk(public.t_err(public.t_p(jsonb_build_object('complemento', repeat('x', 61)))) = 'invalid_text', 'complemento > 60');
select public.t_chk(public.t_err(public.t_p('{"contact_phone":"123"}')) = 'invalid_phone', 'telefone curto');
select public.t_chk(public.t_err(public.t_p('{"x":1}')) = 'unknown_field', 'campo desconhecido');
select public.t_chk(public.t_err($q$select public.partner_billing_profile_save('[]')$q$) = 'invalid_input', 'payload não-objeto');
select public.t_chk(public.t_err($q$select public.partner_billing_profile_save(null)$q$) = 'invalid_input', 'payload nulo');
-- salva válido e normaliza
select public.t_chk(public.t_err(public.t_p('{"contact_name":"Maria","contact_phone":"(11) 91234-5678","billing_im":"123.456","complemento":"Sala 2"}')) = 'OK', 'salva válido');
select public.t_chk(public.partner_billing_profile_get()->>'uf' = 'SP', 'uf minúscula normalizada para SP');
select public.t_chk(public.partner_billing_profile_get()->'emails' = '["fin@fundo.com.br"]'::jsonb, 'e-mail normalizado (minúsculas) e lista substituída');
select public.t_chk(public.partner_billing_profile_get()->>'billing_doc' = '11222333000181' and public.partner_billing_profile_get()->>'cep' = '01310100' and public.partner_billing_profile_get()->>'contact_phone' = '11912345678', 'CNPJ/CEP/telefone só dígitos');
select public.t_chk((public.partner_billing_profile_get()->>'complete')::boolean and public.partner_billing_profile_get()->'missing' = '[]'::jsonb and (public.partner_billing_profile_get()->>'exists')::boolean, 'complete=true, missing vazio');
select public.t_chk(public.t_err(public.t_p('{}','{complemento,contact_name,contact_phone,billing_im}')) = 'OK', 'save sem opcionais');
select public.t_chk(public.partner_billing_profile_get()->>'complemento' is null and public.partner_billing_profile_get()->>'contact_phone' is null, 'opcionais ausentes viram nulo (substituição completa)');
select public.t_chk(public.t_err(public.t_p('{"billing_name":"Fundo A S.A."}')) = 'OK', 'segunda save');
select public.t_chk(public.partner_billing_profile_get()->>'billing_name' = 'Fundo A S.A.', 'segunda save atualiza (upsert)');
reset role;
select public.t_chk((select count(*) from public.funder_billing_profile) = 1, '1 linha por fundo (1:1)');
select public.t_chk(exists (select 1 from public.funder_changes where action='billing_profile_saved' and funder_id='00000000-0000-0000-0000-0000000000f1' and member_id='00000000-0000-0000-0000-0000000000a1' and details->>'source'='partners'), 'auditoria billing_profile_saved (membro, origem partners)');
select public.t_chk((select details->'fields' from public.funder_changes where action='billing_profile_saved' order by id desc limit 1) ? 'billing_name', 'auditoria lista o campo alterado');
select public.t_chk(not exists (select 1 from public.funder_changes where action='billing_profile_saved' and (details::text ilike '%fundo.com.br%' or details::text ilike '%11222333%' or details::text ilike '%91234%')), 'auditoria sem e-mail/CNPJ/telefone');
select public.t_chk((select count(*) from public.funder_changes where action='billing_profile_saved') = (select count(*) from public.funder_changes where action='billing_profile_saved' and funder_id='00000000-0000-0000-0000-0000000000f1'), 'saves recusadas não auditam');
-- 3) membro não-admin do A
set test.uid = '00000000-0000-0000-0000-0000000000c2'; set role authenticated;
select public.t_chk((public.partner_billing_profile_get()->>'can_edit')::boolean = false and public.partner_billing_profile_get()->>'billing_name' = 'Fundo A S.A.', 'membro lê, can_edit=false');
select public.t_chk(public.t_err(public.t_p()) = 'forbidden', 'membro não-admin não grava');
select public.t_chk(public.t_err($q$select * from public.funder_billing_profile$q$) like 'permission denied%', 'membro sem acesso direto à tabela');
reset role;
-- 4) admin do fundo B: isolamento
set test.uid = '00000000-0000-0000-0000-0000000000c3'; set role authenticated;
select public.t_chk(public.partner_billing_profile_get()->>'billing_name' is null and not (public.partner_billing_profile_get()->>'complete')::boolean, 'fundo B não vê o perfil do A');
select public.t_chk(public.t_err(public.t_p('{"billing_name":"Fundo B Ltda"}')) = 'OK', 'B grava o próprio');
select public.t_chk(public.t_err($q$select public.bo_billing_profile_get('00000000-0000-0000-0000-0000000000f1')$q$) = 'not_staff', 'membro de fundo não usa bo_get');
select public.t_chk(public.t_err($q$select public.bo_billing_profile_save('00000000-0000-0000-0000-0000000000f1','{}')$q$) = 'not_staff', 'membro de fundo não usa bo_save');
reset role;
select public.t_chk((select billing_name from public.funder_billing_profile where funder_id='00000000-0000-0000-0000-0000000000f1') = 'Fundo A S.A.', 'save do B não alterou o A');
-- usuário sem vínculo
set test.uid = '00000000-0000-0000-0000-0000000000ff'; set role authenticated;
select public.t_chk(public.t_err('select public.partner_billing_profile_get()') = 'not_partner', 'sem vínculo: not_partner (get)');
select public.t_chk(public.t_err(public.t_p()) = 'not_partner', 'sem vínculo: not_partner (save)');
reset role;
-- 5) Admin (staff)
set test.uid = '00000000-0000-0000-0000-0000000000e1'; set role authenticated;   -- analyst
select public.t_chk(public.t_err($q$select public.bo_billing_profile_get('00000000-0000-0000-0000-0000000000f1')$q$) = 'OK', 'analyst lê');
select public.t_chk(public.bo_billing_profile_get('00000000-0000-0000-0000-0000000000f1')->>'billing_name' = 'Fundo A S.A.', 'bo_get devolve o perfil do fundo pedido');
select public.t_chk(public.t_err($q$select public.bo_billing_profile_save('00000000-0000-0000-0000-0000000000f1','{}')$q$) = 'staff_forbidden', 'analyst não grava');
select public.t_chk(public.t_err($q$select public.partner_billing_profile_save('{}')$q$) = 'not_partner', 'staff sem vínculo não usa a RPC do Partners');
reset role;
set test.uid = '00000000-0000-0000-0000-0000000000e2'; set role authenticated;   -- approver
select public.t_chk(public.t_err($q$select public.bo_billing_profile_get('00000000-0000-0000-0000-0000000000aa')$q$) = 'funder_not_found', 'bo_get fundo inexistente');
select public.t_chk(public.t_err($q$select public.bo_billing_profile_save('00000000-0000-0000-0000-0000000000aa','{}')$q$) = 'funder_not_found', 'bo_save fundo inexistente');
select public.t_chk(public.t_err($q$select public.bo_billing_profile_save('00000000-0000-0000-0000-0000000000f1','{"emails":["a@b.com"],"billing_name":"Fundo","billing_doc":"1"}')$q$) = 'invalid_cnpj', 'bo_save usa o mesmo validador (CNPJ)');
select public.t_chk(public.t_err($q$select public.bo_billing_profile_save('00000000-0000-0000-0000-0000000000f1','{"emails":["a@b.com","c@d.com","e@f.com","g@h.com","i@j.com","k@l.com"],"billing_name":"x"}')$q$) = 'too_many_emails', 'bo_save usa o mesmo validador (6 e-mails)');
select public.t_chk(public.t_err($q$select public.bo_billing_profile_save('00000000-0000-0000-0000-0000000000f1','{"emails":["cob@fundo.com"],"billing_name":"Fundo A Admin","billing_doc":"11444777000161","cep":"20040-020","logradouro":"Rua A","numero":"S/N","bairro":"Centro","cidade":"Rio","uf":"rj"}')$q$) = 'OK', 'approver grava');
select public.t_chk(public.bo_billing_profile_get('00000000-0000-0000-0000-0000000000f1')->>'uf' = 'RJ' and (public.bo_billing_profile_get('00000000-0000-0000-0000-0000000000f1')->>'complete')::boolean, 'bo_save normaliza e fica complete');
reset role;
select public.t_chk(exists (select 1 from public.funder_changes where action='billing_profile_saved' and member_id is null and details->>'source'='admin' and funder_id='00000000-0000-0000-0000-0000000000f1'), 'auditoria da save do Admin (member_id nulo, source admin)');
select public.t_chk(exists (select 1 from public.funder_changes where action='billing_profile_saved' and details->>'source'='admin' and details->>'staff_id'='00000000-0000-0000-0000-0000000000e2') and not exists (select 1 from public.funder_changes where details->>'source'='partners' and details ? 'staff_id'), 'auditoria do Admin tem staff_id (approver); do Partners não');
select public.t_chk((select count(*) from public.funder_changes where action='billing_profile_saved' and details->'fields'='[]'::jsonb) = 0, 'nunca grava auditoria com fields vazio');
-- B2: save idêntica não audita
set test.uid = '00000000-0000-0000-0000-0000000000e2'; set role authenticated;
select public.t_chk(public.t_err($q$select public.bo_billing_profile_save('00000000-0000-0000-0000-0000000000f1','{"emails":["cob@fundo.com"],"billing_name":"Fundo A Admin","billing_doc":"11444777000161","cep":"20040-020","logradouro":"Rua A","numero":"S/N","bairro":"Centro","cidade":"Rio","uf":"rj"}')$q$) = 'OK', 'save idêntica ok');
reset role;
select public.t_chk((select count(*) from public.funder_changes where action='billing_profile_saved' and details->>'source'='admin') = 1, 'save idêntica não gera nova linha de auditoria');
-- 6) anon
set role anon;
select public.t_chk(public.t_err('select public.partner_billing_profile_get()') like 'permission denied%', 'anon negado (partner get)');
select public.t_chk(public.t_err($q$select public.partner_billing_profile_save('{}')$q$) like 'permission denied%', 'anon negado (partner save)');
select public.t_chk(public.t_err($q$select public.bo_billing_profile_get('00000000-0000-0000-0000-0000000000f1')$q$) like 'permission denied%', 'anon negado (bo get)');
select public.t_chk(public.t_err($q$select public.bo_billing_profile_save('00000000-0000-0000-0000-0000000000f1','{}')$q$) like 'permission denied%', 'anon negado (bo save)');
reset role;
-- 7) tabela: constraints diretas (defesa em profundidade)
select public.t_chk(public.t_err($q$insert into public.funder_billing_profile (funder_id,emails,billing_name,billing_doc,cep,logradouro,numero,bairro,cidade,uf) values ('00000000-0000-0000-0000-0000000000f2',array['a@b.com','A@b.com'],'Fundo','11222333000181','01310100','R','1','B','C','SP')$q$) like '%check%', 'tabela recusa e-mails duplicados');
select public.t_chk(public.t_err($q$insert into public.funder_billing_profile (funder_id,emails,billing_name,billing_doc,cep,logradouro,numero,bairro,cidade,uf) values ('00000000-0000-0000-0000-0000000000f2','{}','Fundo','11222333000181','01310100','R','1','B','C','SP')$q$) like '%check%', 'tabela recusa 0 e-mails');
select public.t_chk(public.t_err($q$insert into public.funder_billing_profile (funder_id,emails,billing_name,billing_doc,cep,logradouro,numero,bairro,cidade,uf) values ('00000000-0000-0000-0000-0000000000f2',array['a@b.com'],'Fundo','11222333000181','01310100','R','1','B','C','sp')$q$) like '%check%', 'tabela recusa uf minúscula');
select case when ok then '  ok  ' else '  FALHOU  ' end || msg from public.t_r order by n;
select 'TOTAL ' || count(*) || ' · falhas ' || count(*) filter (where not ok) from public.t_r;
