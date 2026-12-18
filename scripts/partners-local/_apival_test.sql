set client_min_messages = notice;
\set a '00000000-0000-0000-0000-00000000000a'
\set b '00000000-0000-0000-0000-00000000000b'
\set c '00000000-0000-0000-0000-00000000000c'
select public.t_chk(public._api_updated_values(:'a', array['00000000-0000-0000-0000-0000000000a1']::uuid[]) -> '00000000-0000-0000-0000-0000000000a1' ->> 'value' = '100', 'fundo A (só membros multi-fundo): devolve o valor da op de A');
select public.t_chk(public._api_updated_values(:'b', array['00000000-0000-0000-0000-0000000000b1']::uuid[]) -> '00000000-0000-0000-0000-0000000000b1' ->> 'value' = '200', 'fundo B: devolve o valor da op de B');
select public.t_chk(public._api_updated_values(:'a', array['00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000c1']::uuid[]) = '{}'::jsonb, 'isolamento: pedir op de B/C na chave de A não devolve nada');
select public.t_chk(public._api_updated_values(:'c', array['00000000-0000-0000-0000-0000000000c1']::uuid[]) -> '00000000-0000-0000-0000-0000000000c1' ->> 'value' = '300', 'fundo C (membro único): igual a antes');
select public.t_chk(public._api_updated_values(:'a', array['00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1']::uuid[]) ? '00000000-0000-0000-0000-0000000000a1' and not (public._api_updated_values(:'a', array['00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1']::uuid[]) ? '00000000-0000-0000-0000-0000000000b1'), 'lista mista: só a op do fundo da chave aparece');
select public.t_chk(coalesce(current_setting('request.jwt.claim.sub', true), '') = '', 'a identidade da sessão é restaurada ao fim');
select public.t_chk(public._api_updated_values(:'a', '{}') = '{}'::jsonb and public._api_updated_values(:'a', null) = '{}'::jsonb, 'lista vazia/nula = {}');
update public.funder_members set active = false where funder_id = :'a';
select public.t_chk(public._api_updated_values(:'a', array['00000000-0000-0000-0000-0000000000a1']::uuid[]) = '{}'::jsonb, 'fundo sem membro ativo: {} (sem erro)');
select public.t_chk(has_function_privilege('service_role','public._api_updated_values(uuid,uuid[])','execute') and not has_function_privilege('authenticated','public._api_updated_values(uuid,uuid[])','execute') and not has_function_privilege('anon','public._api_updated_values(uuid,uuid[])','execute'), 'ACL intacta (só service_role)');
