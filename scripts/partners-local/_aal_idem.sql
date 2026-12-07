select public.chk('(g) idempotência: corpo e ACL iguais após 2ª execução', (select (md5(prosrc)=s.src and proacl::text is not distinct from s.acl)::text from pg_proc, public.snap2 s where proname='_partner'), 'true');
select public.chk('(g) idempotência: ainda devolve membro', public.t('00000000-0000-0000-0000-0000000000a1','aal1'), '10000000-0000-0000-0000-000000000001');
