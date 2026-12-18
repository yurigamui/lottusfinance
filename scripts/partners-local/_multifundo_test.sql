\set ON_ERROR_STOP off
create table public.t_r (n serial, ok boolean, msg text);
create function public.t_chk(c boolean, m text) returns void language plpgsql security definer as $$ begin insert into public.t_r (ok, msg) values (coalesce(c,false), m); end $$;
create function public.t_err(q text) returns text language plpgsql security invoker as $$ begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
create function public.t_cnt(q text) returns bigint language plpgsql security definer as $$ declare n bigint; begin execute q into n; return n; end $$;
grant execute on function public.t_chk(boolean,text), public.t_err(text), public.t_cnt(text) to public;
-- 1) grants e atributos
select public.t_chk(has_function_privilege('authenticated','public.partner_my_funders()','execute') and has_function_privilege('authenticated','public.partner_switch_funder(uuid)','execute')
  and has_function_privilege('authenticated','public.partner_add_funder(jsonb)','execute'), 'authenticated executa as 3 RPCs');
select public.t_chk(pg_get_functiondef('public.partner_switch_funder(uuid)'::regprocedure) like '%on conflict%' and (select count(*) from pg_proc where proname='partner_switch_funder') = 1, 'partner_switch_funder real intacta (não recriada)');
select public.t_chk(not has_function_privilege('anon','public.partner_my_funders()','execute') and not has_function_privilege('anon','public.partner_switch_funder(uuid)','execute')
  and not has_function_privilege('anon','public.partner_add_funder(jsonb)','execute'), 'anon não executa nenhuma das 3');
select public.t_chk(not has_function_privilege('authenticated','public._partner_max_funders()','execute') and has_function_privilege('service_role','public._partner_max_funders()','execute'), 'interna _ só service_role');
select public.t_chk((select bool_and(prosecdef and proconfig::text like '%search_path=%') from pg_proc where proname in ('partner_my_funders','partner_add_funder','_partner_max_funders')), 'SECURITY DEFINER com search_path fixo');
select public.t_chk((select count(*) from pg_proc where proname = '_partner' and pg_get_functiondef(oid) like '%partner_prefs%') = 1, '_partner() intacta (ainda lê partner_prefs)');
-- 2) anônimo
set role anon;
select public.t_chk(public.t_err('select public.partner_my_funders()') like 'permission denied%', 'anon: my_funders negado');
select public.t_chk(public.t_err($q$select public.partner_switch_funder('00000000-0000-0000-0000-0000000000f1')$q$) like 'permission denied%', 'anon: switch negado');
select public.t_chk(public.t_err($q$select public.partner_add_funder('{}'::jsonb)$q$) like 'permission denied%', 'anon: add negado');
reset role; set role authenticated;
-- authenticated SEM sessão válida (auth.uid() nulo)
select public.t_chk(public.t_err($q$select public.partner_switch_funder('00000000-0000-0000-0000-0000000000f1')$q$) = 'forbidden', 'sem uid: switch = forbidden (corpo real)');
select public.t_chk(public.t_err($q$select public.partner_add_funder('{}'::jsonb)$q$) = 'unauthorized', 'sem uid: add = unauthorized');
-- 3) usuário sem vínculo (u3), membro inativo (u4)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select public.t_chk(public.t_err('select public.partner_my_funders()') = 'forbidden', 'sem vínculo: my_funders = forbidden');
select public.t_chk(public.t_err($q$select public.partner_switch_funder('00000000-0000-0000-0000-0000000000f1')$q$) = 'forbidden', 'sem vínculo: switch = forbidden');
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"99","terms":true}'::jsonb)$q$) = 'forbidden', 'sem vínculo: add = forbidden (usa o cadastro aberto)');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c4';
select public.t_chk(public.t_err('select public.partner_my_funders()') = 'forbidden', 'membro inativo: my_funders = forbidden');
select public.t_chk(public.t_err($q$select public.partner_switch_funder('00000000-0000-0000-0000-0000000000f1')$q$) = 'forbidden', 'membro inativo: switch = forbidden');
-- 4) u1 em F1 e F2: lista, isolamento e troca
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.t_chk((public.partner_my_funders()->>'active')::uuid = '00000000-0000-0000-0000-0000000000f1', 'u1 sem preferência: em uso = F1 (mais antigo)');
select public.t_chk(jsonb_array_length(public.partner_my_funders()->'funders') = 2 and (public.partner_my_funders()->>'can_add')::boolean, 'u1 vê 2 fundos e pode adicionar');
select public.t_chk(public.partner_my_funders()::text not like '%11111111000100%' and public.partner_my_funders()::text not like '%33333333%', 'lista sem CNPJ e sem fundo alheio (F3)');
select public.t_chk((select string_agg(e->>'verification', ',' order by e->>'id') from jsonb_array_elements(public.partner_my_funders()->'funders') e) = 'approved,in_review', 'verificação: F1 approved, F2 in_review');
select public.t_chk(public.partner_ops_demo() = '[100, 101]'::jsonb, 'em F1 só vê as operações de F1');
select public.t_chk((public.partner_switch_funder('00000000-0000-0000-0000-0000000000f2')->>'ok')::boolean, 'troca para F2 ok');
select public.t_chk(public.partner_ops_demo() = '[200]'::jsonb, 'em F2 só vê as operações de F2 (nada de F1)');
select public.t_chk((public.partner_my_funders()->>'active')::uuid = '00000000-0000-0000-0000-0000000000f2', 'my_funders acompanha _partner(): em uso = F2');
select public.t_chk(public.t_cnt($q$select count(*) from public.partner_prefs where user_id='00000000-0000-0000-0000-0000000000c1'$q$) = 1, 'uma só linha em partner_prefs');
select public.partner_switch_funder('00000000-0000-0000-0000-0000000000f2');
select public.t_chk(public.t_cnt($q$select count(*) from public.partner_prefs where user_id='00000000-0000-0000-0000-0000000000c1'$q$) = 1, 'trocar para o mesmo fundo não duplica a preferência');
select public.partner_switch_funder('00000000-0000-0000-0000-0000000000f1');
select public.t_chk(public.partner_ops_demo() = '[100, 101]'::jsonb, 'volta a F1: isolamento nos dois sentidos');
-- 5) troca recusada: fundo alheio, inexistente, inativo, nulo
select public.t_chk(public.t_err($q$select public.partner_switch_funder('00000000-0000-0000-0000-0000000000f3')$q$) = 'forbidden', 'fundo alheio (F3): forbidden');
select public.t_chk(public.t_err($q$select public.partner_switch_funder('00000000-0000-0000-0000-00000000dead')$q$) = 'forbidden', 'fundo inexistente: mesma resposta forbidden (sem enumeração)');
select public.t_chk(public.t_err($q$select public.partner_switch_funder(null)$q$) = 'forbidden', 'nulo: forbidden (corpo real)');
select public.t_chk(public.partner_ops_demo() = '[100, 101]'::jsonb and (public.partner_my_funders()->>'active')::uuid = '00000000-0000-0000-0000-0000000000f1', 'após recusas, o fundo em uso não mudou');
-- u5: F4 foi desativado; u5 só entra em F1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c5';
select public.t_chk(jsonb_array_length(public.partner_my_funders()->'funders') = 1 and (public.partner_my_funders()->>'active')::uuid = '00000000-0000-0000-0000-0000000000f1', 'fundo desativado não aparece nem é eleito');
select public.t_chk(public.t_err($q$select public.partner_switch_funder('00000000-0000-0000-0000-0000000000f4')$q$) = 'forbidden', 'trocar para fundo desativado: forbidden');
-- u2 (só F3) nunca vê dados de u1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select public.t_chk(public.partner_ops_demo() = '[300]'::jsonb and jsonb_array_length(public.partner_my_funders()->'funders') = 1, 'u2: só F3, só os dados de F3');
select public.t_chk(public.t_err($q$select public.partner_switch_funder('00000000-0000-0000-0000-0000000000f1')$q$) = 'forbidden', 'u2 não troca para F1');
select public.t_chk(public.t_cnt($q$select count(*) from public.partner_prefs where user_id='00000000-0000-0000-0000-0000000000c2'$q$) = 0, 'recusa não grava preferência');
-- 6) adicionar fundo (u1: 2 -> 3)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.t_chk(public.t_err($q$select public.partner_add_funder('[]'::jsonb)$q$) = 'invalid', 'add: p não é objeto = invalid');
select public.t_chk(public.t_err($q$select public.partner_add_funder(null)$q$) = 'invalid', 'add: p nulo = invalid');
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"","terms":true}'::jsonb)$q$) = 'cnpj_invalid', 'add: erro de validação vem de partner_signup (cnpj_invalid)');
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"66666666000100"}'::jsonb)$q$) = 'terms_required', 'add: terms_required vem de partner_signup');
select public.t_chk(public.t_cnt('select count(*) from public.funders') = 5 and public.t_cnt($q$select count(*) from public.funder_members where user_id='00000000-0000-0000-0000-0000000000c1'$q$) = 2, 'erros não criaram nada');
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"11111111000100","terms":true,"legal_name":"Copia","kind":"fidc","funder_id":"00000000-0000-0000-0000-0000000000f3"}'::jsonb)$q$) = 'funder_exists', 'add: CNPJ já cadastrado = funder_exists (e funder_id enviado é ignorado)');
select public.t_chk(public.t_cnt('select count(*) from public.funders') = 5, 'funder_exists não criou fundo');
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"66666666000100","terms":true,"legal_name":"Fundo Seis SA","kind":"fidc","funder_id":"00000000-0000-0000-0000-0000000000f3"}'::jsonb)$q$) = 'OK', 'add: fundo novo criado');
select public.t_chk(public.t_cnt($q$select count(*) from public.funder_members m join public.funders f on f.id=m.funder_id where f.cnpj='66666666000100' and m.user_id='00000000-0000-0000-0000-0000000000c1' and m.is_admin and m.can_sign and m.active$q$) = 1, 'novo fundo: u1 é administrador ativo');
select public.t_chk(public.t_cnt($q$select count(*) from public.funder_members m join public.funders f on f.id=m.funder_id where f.cnpj='66666666000100'$q$) = 1, 'novo fundo: só u1 é membro');
select public.t_chk(public.t_cnt($q$select count(*) from public.funder_members where funder_id='00000000-0000-0000-0000-0000000000f3' and user_id='00000000-0000-0000-0000-0000000000c1'$q$) = 0, 'funder_id do cliente ignorado: u1 NÃO entrou em F3');
select public.t_chk(public.t_cnt($q$select count(*) from public.funders where cnpj='66666666000100' and routing = false and active$q$) = 1, 'novo fundo nasce routing=false (em análise)');
select public.t_chk(jsonb_array_length(public.partner_my_funders()->'funders') = 3, 'lista agora tem 3 fundos');
select public.t_chk((select e->>'verification' from jsonb_array_elements(public.partner_my_funders()->'funders') e where e->>'legal_name' = 'Fundo Seis SA') = 'in_review', 'novo fundo: verification = in_review');
select public.t_chk((select (e->>'in_use')::boolean from jsonb_array_elements(public.partner_my_funders()->'funders') e where e->>'legal_name' = 'Fundo Seis SA'), 'portal abre no fundo novo (preferência gravada)');
select public.t_chk(public.partner_ops_demo() = '[]'::jsonb, 'fundo novo está vazio: nada dos outros fundos vaza');
select public.t_chk(public.t_cnt($q$select count(*) from public.funder_changes c join public.funders f on f.id=c.funder_id where f.cnpj='66666666000100' and c.action='funder_added' and c.member_id is not null and c.details = '{"via":"add_funder"}'$q$) = 1, 'auditoria funder_added no fundo novo, sem dado pessoal');
select public.t_chk(public.t_cnt($q$select count(*) from public.funder_changes where action not in ('funder_added','signup')$q$) = 0, 'troca de fundo não gera auditoria');
-- u2 continua isolado depois
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select public.t_chk(jsonb_array_length(public.partner_my_funders()->'funders') = 1 and public.partner_ops_demo() = '[300]'::jsonb, 'u2 não vê o fundo criado por u1');
-- 7) trava de rajada (2 vínculos novos em 24 h) e teto de partner_signup (signup_limit, 3 por usuário)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"77777777000100","terms":true,"legal_name":"Fundo Sete","kind":"fidc"}'::jsonb)$q$) = 'OK', 'u1: 2ª criação em 24 h');
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"88888888000100","terms":true,"legal_name":"Fundo Oito","kind":"fidc"}'::jsonb)$q$) = 'rate_limited', 'u1: 3ª criação em 24 h = rate_limited');
select public.t_chk(public.t_cnt($q$select count(*) from public.funders where cnpj='88888888000100'$q$) = 0, 'rajada bloqueada não criou fundo');
select public.t_chk(jsonb_array_length(public.partner_my_funders()->'funders') = 4 and (public.partner_my_funders()->>'can_add')::boolean and (public.partner_my_funders()->>'max')::int = 5, 'u1 com 4 vínculos (2 antigos + 2 próprios): can_add, max = 5');
-- u1 passa 24 h: o 3º cadastro próprio passa; o 4º cai no teto de partner_signup
reset role; update public.funder_members set created_at = now() - interval '2 days' where user_id = '00000000-0000-0000-0000-0000000000c1'; set role authenticated;
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"88888888000100","terms":true,"legal_name":"Fundo Oito","kind":"fidc"}'::jsonb)$q$) = 'OK', 'u1: 3º cadastro próprio (no teto)');
select public.t_chk((public.partner_my_funders()->>'can_add')::boolean, 'com 3 cadastros próprios (teto 5): can_add = true');
reset role; update public.funder_members set created_at = now() - interval '2 days' where user_id = '00000000-0000-0000-0000-0000000000c1'; set role authenticated;
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"99999999000100","terms":true,"legal_name":"Fundo Nove","kind":"fidc"}'::jsonb)$q$) = 'OK', 'u1: 4º cadastro próprio passa (teto 5)');
reset role; update public.funder_members set created_at = now() - interval '2 days' where user_id = '00000000-0000-0000-0000-0000000000c1'; set role authenticated;
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"99999999000200","terms":true,"legal_name":"Fundo Dez","kind":"fidc"}'::jsonb)$q$) = 'OK', 'u1: 5º cadastro próprio (no teto)');
select public.t_chk(not (public.partner_my_funders()->>'can_add')::boolean, 'no teto: can_add = false');
reset role; update public.funder_members set created_at = now() - interval '2 days' where user_id = '00000000-0000-0000-0000-0000000000c1'; set role authenticated;
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"99999999000300","terms":true,"legal_name":"Fundo Onze","kind":"fidc"}'::jsonb)$q$) = 'signup_limit', 'u1: 6º cadastro = signup_limit (erro do partner_signup)');
select public.t_chk(public.t_cnt($q$select count(*) from public.funders where cnpj='99999999000300'$q$) = 0, 'teto não criou fundo');
-- u7: já tem 5 cadastros próprios
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c7';
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"10000000000199","terms":true,"legal_name":"U7","kind":"fidc"}'::jsonb)$q$) = 'signup_limit', 'u7: signup_limit');
select public.t_chk(not (public.partner_my_funders()->>'can_add')::boolean, 'u7: can_add = false');
-- u6: 1 fundo antigo, cria 2, a 3ª cai na rajada; isolado dos fundos de u1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c6';
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"10000000000101","terms":true,"legal_name":"U6 A","kind":"fidc"}'::jsonb)$q$) = 'OK', 'u6: 1ª criação');
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"10000000000102","terms":true,"legal_name":"U6 B","kind":"fidc"}'::jsonb)$q$) = 'OK', 'u6: 2ª criação');
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"10000000000103","terms":true,"legal_name":"U6 C","kind":"fidc"}'::jsonb)$q$) = 'rate_limited', 'u6: 3ª criação em 24 h = rate_limited');
select public.t_chk(public.partner_ops_demo() = '[]'::jsonb and public.t_cnt($q$select count(*) from public.funder_members where user_id='00000000-0000-0000-0000-0000000000c6'$q$) = 3, 'u6: 3 vínculos próprios; sem acesso aos de u1');
-- 8) add com partner_signup que não cria vínculo novo: tudo desfeito
reset role;
drop function public.partner_signup(jsonb); create function public.partner_signup(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$ begin return gen_random_uuid(); end $$;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select public.t_chk(public.t_err($q$select public.partner_add_funder('{"cnpj":"1","terms":true}'::jsonb)$q$) = 'add_failed', 'partner_signup sem vínculo novo = add_failed');
select public.t_chk(public.t_cnt($q$select count(*) from public.partner_prefs where user_id='00000000-0000-0000-0000-0000000000c2'$q$) = 0, 'add_failed não grava preferência');
reset role;
select '---';
select case when ok then 'ok    ' else 'FALHOU' end || ' ' || msg from public.t_r order by n;
select 'resumo: ' || count(*) filter (where ok) || ' de ' || count(*) || ' passaram' from public.t_r;
