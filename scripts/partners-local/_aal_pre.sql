-- ANTES da migração (linha de base)
create function public.chk(p_name text, p_got text, p_want text) returns void language plpgsql as $$
begin if p_got is distinct from p_want then raise exception 'FALHOU %: obtido [%] esperado [%]', p_name, p_got, p_want; end if; raise notice 'ok  %', p_name; end $$;
select public.chk('(a) antes: aal1 + require_mfa=true -> mfa_required', public.t('00000000-0000-0000-0000-0000000000a1','aal1'), 'ERRO:mfa_required');
select public.chk('(a) antes: sem aal no JWT -> mfa_required', public.t('00000000-0000-0000-0000-0000000000a1',''), 'ERRO:mfa_required');
select public.chk('antes: aal2 devolve membro', public.t('00000000-0000-0000-0000-0000000000a1','aal2'), '10000000-0000-0000-0000-000000000001');
select public.chk('(c) antes: sem membro -> forbidden', public.t('00000000-0000-0000-0000-0000000000a2','aal2'), 'ERRO:forbidden');
select public.chk('(d) antes: fundo inativo -> forbidden', public.t('00000000-0000-0000-0000-0000000000a3','aal2'), 'ERRO:forbidden');
select public.chk('(e) antes: sem pref -> membro mais antigo', public.t('00000000-0000-0000-0000-0000000000a1','aal2'), '10000000-0000-0000-0000-000000000001');
select public.chk('(e) antes: pref por B -> membro de B', public.t('00000000-0000-0000-0000-0000000000a4','aal2'), '10000000-0000-0000-0000-000000000005');
