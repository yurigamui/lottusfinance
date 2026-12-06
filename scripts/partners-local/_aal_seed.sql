insert into public.funders values ('00000000-0000-0000-0000-00000000000a', true), ('00000000-0000-0000-0000-00000000000b', true), ('00000000-0000-0000-0000-00000000000c', false);
-- u1: membro ativo de A (antigo) e B (novo); u2: sem membro; u3: só fundo inativo C; u4: A e B com preferência por B
insert into public.funder_members (id, funder_id, user_id, created_at) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000a1', now() - interval '2 days'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-0000000000a1', now() - interval '1 day'),
 ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-0000000000a3', now()),
 ('10000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000a4', now() - interval '2 days'),
 ('10000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-0000000000a4', now() - interval '1 day');
insert into public.partner_prefs values ('00000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-00000000000b');
create table public.snap as
 select p.proname, p.prosecdef, p.provolatile, p.proconfig::text cfg, p.proacl::text acl, p.prorettype::regtype::text ret, md5(p.prosrc) src
 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_partner','_sign_aal_ok');
create function public.t(p_uid text, p_aal text) returns text language plpgsql as $$
begin
  perform set_config('test.uid', p_uid, false); perform set_config('test.aal', p_aal, false);
  return (select id::text from public._partner());
exception when others then return 'ERRO:' || sqlerrm;
end $$;
