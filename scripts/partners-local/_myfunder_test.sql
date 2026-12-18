set client_min_messages = notice;
\set a '00000000-0000-0000-0000-00000000000a'
\set b '00000000-0000-0000-0000-00000000000b'
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.t_chk(public._my_funder_id() = :'a', 'u1 sem preferência: fundo mais antigo (A)');
insert into public.partner_prefs values ('00000000-0000-0000-0000-000000000001', :'b');
select public.t_chk(public._my_funder_id() = :'b', 'u1 com preferência por B: devolve B (fundo em uso)');
update public.partner_prefs set funder_id = :'a' where user_id = '00000000-0000-0000-0000-000000000001';
select public.t_chk(public._my_funder_id() = :'a', 'u1 volta a A: devolve A');
update public.funder_members set active = false where user_id = '00000000-0000-0000-0000-000000000001' and funder_id = :'a';
select public.t_chk(public._my_funder_id() = :'b', 'preferência por vínculo inativo: cai no ativo (B)');
update public.funders set active = false where id = :'b';
select public.t_chk(public._my_funder_id() is null, 'sem vínculo ativo em fundo ativo: nulo');
update public.funders set active = true where id = :'b';
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select public.t_chk(public._my_funder_id() = '00000000-0000-0000-0000-00000000000c', 'u2 com 1 fundo, sem preferência: igual a antes (C)');
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
insert into public.partner_prefs values ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000c');
select public.t_chk(public._my_funder_id() = :'a', 'preferência por fundo alheio (C) é ignorada: cai no mais antigo (A)');
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select public.t_chk(public._my_funder_id() is null, 'sem vínculo: nulo');
reset role;
select public.t_chk(has_function_privilege('authenticated','public._my_funder_id()','execute') and not has_function_privilege('anon','public._my_funder_id()','execute'), 'ACL intacta');
