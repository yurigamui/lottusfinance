-- DEPOIS da migração
select public.chk('(b) depois: aal1 + require_mfa=true -> devolve membro', public.t('00000000-0000-0000-0000-0000000000a1','aal1'), '10000000-0000-0000-0000-000000000001');
select public.chk('(b) depois: sem aal no JWT -> devolve membro', public.t('00000000-0000-0000-0000-0000000000a1',''), '10000000-0000-0000-0000-000000000001');
select public.chk('(b) depois: aal2 continua devolvendo', public.t('00000000-0000-0000-0000-0000000000a1','aal2'), '10000000-0000-0000-0000-000000000001');
select public.chk('(b) depois: require_mfa ainda true (flag intocada)', (select require_mfa::text from public.backoffice_settings where id=1), 'true');
select public.chk('(c) depois: sem membro -> forbidden', public.t('00000000-0000-0000-0000-0000000000a2','aal1'), 'ERRO:forbidden');
select public.chk('(c) depois: sem membro, aal2 -> forbidden', public.t('00000000-0000-0000-0000-0000000000a2','aal2'), 'ERRO:forbidden');
select public.chk('(c) depois: sem login (uid vazio) -> forbidden', public.t('','aal1'), 'ERRO:forbidden');
select public.chk('(d) depois: fundo inativo -> forbidden', public.t('00000000-0000-0000-0000-0000000000a3','aal1'), 'ERRO:forbidden');
update public.funder_members set active=false where id='10000000-0000-0000-0000-000000000001';
select public.chk('(d) depois: membro inativo -> cai para outro fundo ativo (B)', public.t('00000000-0000-0000-0000-0000000000a1','aal1'), '10000000-0000-0000-0000-000000000002');
update public.funder_members set active=false where id='10000000-0000-0000-0000-000000000002';
select public.chk('(d) depois: todos inativos -> forbidden', public.t('00000000-0000-0000-0000-0000000000a1','aal1'), 'ERRO:forbidden');
update public.funder_members set active=true;
select public.chk('(e) depois: sem pref -> mais antigo', public.t('00000000-0000-0000-0000-0000000000a1','aal1'), '10000000-0000-0000-0000-000000000001');
select public.chk('(e) depois: pref por B -> membro de B', public.t('00000000-0000-0000-0000-0000000000a4','aal1'), '10000000-0000-0000-0000-000000000005');
-- (f) metadados e (h) _sign_aal_ok: comparação com o snapshot de antes
select public.chk('(f) _partner: prosecdef/volatile/search_path/ACL/retorno idênticos',
  (select count(*)::text from public.snap s join (select p.proname, p.prosecdef, p.provolatile, p.proconfig::text cfg, p.proacl::text acl, p.prorettype::regtype::text ret from pg_proc p where p.pronamespace='public'::regnamespace) n using (proname, prosecdef, provolatile, cfg, acl, ret) where proname='_partner'), '1');
select public.chk('(f) _partner: ACL esperada', (select proacl::text from pg_proc where proname='_partner'), (select acl from public.snap where proname='_partner'));
select public.chk('(f) _partner: o corpo MUDOU (sem mfa_required)', (select (prosrc not like '%mfa_required%')::text from pg_proc where proname='_partner'), 'true');
select public.chk('(h) _sign_aal_ok: definição e metadados intocados',
  (select (md5(p.prosrc) = s.src and p.prosecdef = s.prosecdef and p.provolatile = s.provolatile and p.proconfig::text = s.cfg and p.proacl::text is not distinct from s.acl)::text from pg_proc p join public.snap s on s.proname = p.proname where p.proname='_sign_aal_ok'), 'true');
create table public.snap2 as select md5(prosrc) src, proacl::text acl from pg_proc where proname='_partner';
