\set ON_ERROR_STOP off
create table public.t_r (n serial, ok boolean, msg text);
create function public.t_chk(c boolean, m text) returns void language plpgsql security definer as $$ begin insert into public.t_r (ok, msg) values (coalesce(c,false), m); end $$;
create function public.t_err(q text) returns text language plpgsql security invoker as $$ begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
create function public.t_val(q text) returns text language plpgsql as $$ declare v text; begin execute q into v; return v; end $$;
grant execute on function public.t_chk(boolean,text), public.t_err(text), public.t_val(text) to public;
grant usage on schema storage to authenticated, anon; grant select, insert, delete on storage.objects to authenticated;
\set A '00000000-0000-0000-0000-0000000000f1'
-- objetos de logo
insert into storage.objects (bucket_id, name, metadata) values
 ('partner-brand','00000000-0000-0000-0000-0000000000f1/11111111-1111-1111-1111-111111111111.png','{"size":1000,"mimetype":"image/png"}'),
 ('partner-brand','00000000-0000-0000-0000-0000000000f1/22222222-2222-2222-2222-222222222222.png','{"size":600000,"mimetype":"image/png"}'),
 ('partner-brand','00000000-0000-0000-0000-0000000000f1/33333333-3333-3333-3333-333333333333.jpg','{"size":1000,"mimetype":"image/gif"}'),
 ('partner-brand','00000000-0000-0000-0000-0000000000f2/44444444-4444-4444-4444-444444444444.png','{"size":1000,"mimetype":"image/png"}'),
 ('partner-brand','00000000-0000-0000-0000-0000000000f1/77777777-7777-7777-7777-777777777777.png','{"size":300000,"mimetype":"image/png"}');
-- 1) tabela sem acesso direto
select public.t_chk((select relrowsecurity from pg_class where oid='public.funder_brand'::regclass), 'RLS ligado');
select public.t_chk(not has_table_privilege('authenticated','public.funder_brand','select') and not has_table_privilege('anon','public.funder_brand','select'), 'sem grant de tabela');
select public.t_chk(has_function_privilege('authenticated','public.partners_brand_save(jsonb)','execute') and not has_function_privilege('anon','public.partners_brand_save(jsonb)','execute'), 'grant save: authenticated sim, anon não');
select public.t_chk(not has_function_privilege('authenticated','public._brand_of(uuid)','execute') and has_function_privilege('service_role','public._brand_of(uuid)','execute'), '_brand_of só service_role');
-- 2) admin A
set test.uid = '00000000-0000-0000-0000-0000000000c1'; set role authenticated;
select public.t_chk((public.partners_brand_get()->>'is_default')::boolean and (public.partners_brand_get()->>'can_edit')::boolean, 'admin: vazio = padrão Lottus, can_edit');
select public.t_chk(public.partners_brand_get()->>'color_primary' = '#c73053', 'padrão #c73053');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"color_primary":"#f4c2cf"}')$q$) = 'low_contrast_primary', 'contraste baixo da primária bloqueia');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"color_accent":"#ffff00"}')$q$) = 'low_contrast_accent', 'contraste baixo do destaque bloqueia');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"color_primary_dark":"#222222"}')$q$) = 'low_contrast_dark', 'cor escura personalizada sem contraste bloqueia');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"color_primary_dark":"#e06783"}')$q$) = 'OK', 'cor escura válida aceita');
select public.t_chk((public.partners_brand_get()->>'dark_custom')::boolean and public.partners_brand_get()->>'funder_id' = '00000000-0000-0000-0000-0000000000f1', 'dark_custom e funder_id devolvidos');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"color_primary":"rojo"}')$q$) = 'invalid_color', 'cor inválida');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"color_primary":"#12345"}')$q$) = 'invalid_color', 'cor curta');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"x":1}')$q$) = 'unknown_field', 'campo desconhecido');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"display_name":"<script>"}')$q$) = 'invalid_name', 'HTML no nome');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"footer_text":"a<b"}')$q$) = 'invalid_footer', 'HTML no rodapé');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"website":"http://x.com"}')$q$) = 'invalid_website', 'site http recusado');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"website":"https://fundo.com.br"}')$q$) = 'OK', 'site https aceito');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"contact_email":"semarroba"}')$q$) = 'invalid_email', 'e-mail inválido');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"contact_phone":"123"}')$q$) = 'invalid_phone', 'telefone curto');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"email_from_name":"a\"b"}')$q$) = 'invalid_from_name', 'aspas no remetente');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"color_primary":"#c73053","color_accent":"red;} body{display:none"}')$q$) = 'invalid_color', 'injeção de CSS em cor');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"logo_light_path":"00000000-0000-0000-0000-0000000000f1/99999999-9999-9999-9999-999999999999.png"}')$q$) = 'logo_not_found', 'logo inexistente');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"logo_light_path":"00000000-0000-0000-0000-0000000000f1/22222222-2222-2222-2222-222222222222.png"}')$q$) = 'logo_too_large', 'logo > 512 KB');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"logo_mark_path":"00000000-0000-0000-0000-0000000000f1/77777777-7777-7777-7777-777777777777.png"}')$q$) = 'logo_too_large', 'emblema > 128 KB recusado no servidor');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"logo_light_path":"00000000-0000-0000-0000-0000000000f1/77777777-7777-7777-7777-777777777777.png"}')$q$) = 'OK', 'logo clara de 300 KB aceita (limite 512 KB)');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"logo_light_path":"00000000-0000-0000-0000-0000000000f1/33333333-3333-3333-3333-333333333333.jpg"}')$q$) = 'logo_wrong_type', 'logo tipo errado (gif)');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"logo_light_path":"00000000-0000-0000-0000-0000000000f2/44444444-4444-4444-4444-444444444444.png"}')$q$) = 'invalid_logo', 'logo de outro fundo (pasta alheia)');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"logo_light_path":"../x.png"}')$q$) = 'invalid_logo', 'caminho inválido');
-- salva válido
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"display_name":"Fundo A Brand","logo_light_path":"00000000-0000-0000-0000-0000000000f1/11111111-1111-1111-1111-111111111111.png","color_primary":"#1D4ED8","color_accent":"#0F766E","footer_text":"Rodapé [preencher]","contact_email":"A@B.com","contact_phone":"(11) 91234-5678","show_powered_by":false}')$q$) = 'OK', 'salva válido');
select public.t_chk(public.partners_brand_get()->>'color_primary' = '#1d4ed8' and public.partners_brand_get()->>'contact_phone' = '11912345678' and public.partners_brand_get()->>'contact_email' = 'a@b.com', 'normalização (minúsculas, só dígitos)');
select public.t_chk(not (public.partners_brand_get()->>'is_default')::boolean and (public.partners_brand_get()->>'show_powered_by')::boolean = false, 'persistiu');
select public.t_chk(public.partners_brand_get()->>'color_primary_dark' ~ '^#[0-9a-f]{6}$', 'cor escura derivada válida');
reset role;
select public.t_chk((select details->'fields' from public.funder_changes where action='brand_saved' order by id desc limit 1) ? 'color_primary', 'auditoria brand_saved lista campos');
select public.t_chk(not exists (select 1 from public.funder_changes where details::text ilike '%91234%' or details::text ilike '%a@b.com%'), 'auditoria sem dados pessoais');
-- 3) não-admin A
set test.uid = '00000000-0000-0000-0000-0000000000c2'; set role authenticated;
select public.t_chk((public.partners_brand_get()->>'can_edit')::boolean = false and public.partners_brand_get()->>'color_primary' = '#1d4ed8', 'membro não-admin lê, can_edit=false');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{}')$q$) = 'forbidden', 'não-admin não grava');
select public.t_chk(public.t_err($q$select public.partners_brand_reset()$q$) = 'forbidden', 'não-admin não restaura');
select public.t_chk(public.t_err($q$select * from public.funder_brand$q$) like 'permission denied%', 'select direto negado');
reset role;
-- 4) isolamento: admin do fundo B
set test.uid = '00000000-0000-0000-0000-0000000000c3'; set role authenticated;
select public.t_chk((public.partners_brand_get()->>'is_default')::boolean, 'fundo B não vê a marca do A (padrão)');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{"logo_light_path":"00000000-0000-0000-0000-0000000000f1/11111111-1111-1111-1111-111111111111.png"}')$q$) = 'invalid_logo', 'B não usa logo do A');
select public.t_chk(public.partners_brand_can_write('00000000-0000-0000-0000-0000000000f2/55555555-5555-5555-5555-555555555555.png') and not public.partners_brand_can_write('00000000-0000-0000-0000-0000000000f1/55555555-5555-5555-5555-555555555555.png') and not public.partners_brand_can_write('00000000-0000-0000-0000-0000000000f2/x.svg'), 'can_write: só a pasta do próprio fundo e só png/jpg');
reset role;
-- 5) anon
set role anon;
select public.t_chk(public.t_err($q$select public.partners_brand_get()$q$) like 'permission denied%', 'anon negado (get)');
select public.t_chk(public.t_err($q$select public.partners_brand_save('{}')$q$) like 'permission denied%', 'anon negado (save)');
reset role;
-- 6) bucket e policies
select public.t_chk((select public and file_size_limit = 524288 and allowed_mime_types = array['image/png','image/jpeg'] from storage.buckets where id='partner-brand'), 'bucket público, 512 KB, só png/jpeg');
select public.t_chk((select count(*) from pg_policies where schemaname='storage' and policyname like 'partner_brand_%') = 3, '3 policies');
-- policies de escrita no storage (como admin A)
set test.uid = '00000000-0000-0000-0000-0000000000c1'; set role authenticated;
select public.t_chk(public.t_err($q$insert into storage.objects (bucket_id, name, metadata) values ('partner-brand','00000000-0000-0000-0000-0000000000f1/66666666-6666-6666-6666-666666666666.png','{}')$q$) = 'OK', 'admin A insere na própria pasta');
select public.t_chk(public.t_err($q$insert into storage.objects (bucket_id, name, metadata) values ('partner-brand','00000000-0000-0000-0000-0000000000f2/66666666-6666-6666-6666-666666666666.png','{}')$q$) like '%row-level security%', 'admin A NÃO insere na pasta do B');
select public.t_chk(public.t_err($q$insert into storage.objects (bucket_id, name, metadata) values ('documentos','00000000-0000-0000-0000-0000000000f1/66666666-6666-6666-6666-666666666666.png','{}')$q$) like '%row-level security%', 'policy não abre outros buckets');
reset role;
-- 7) reset
set test.uid = '00000000-0000-0000-0000-0000000000c1'; set role authenticated;
select public.t_chk((public.t_val('select public.partners_brand_reset()')::jsonb)->'removed_paths' = to_jsonb(array['00000000-0000-0000-0000-0000000000f1/11111111-1111-1111-1111-111111111111.png']), 'reset devolve os caminhos a remover');
select public.t_chk((public.partners_brand_get()->>'is_default')::boolean, 'reset volta ao padrão');
reset role;
select public.t_chk(exists (select 1 from public.funder_changes where action='brand_reset'), 'auditoria brand_reset');
select public.t_chk(public._brand_contrast('#c73053','#ffffff') between 5.2 and 5.5, 'contraste da primária padrão ≈5,3');
select public.t_chk(public._brand_contrast('#000000','#ffffff') between 20.9 and 21.1, 'contraste preto/branco = 21');
select case when ok then '  ok  ' else '  FALHOU  ' end || msg from public.t_r order by n;
select 'TOTAL ' || count(*) || ' · falhas ' || count(*) filter (where not ok) from public.t_r;
