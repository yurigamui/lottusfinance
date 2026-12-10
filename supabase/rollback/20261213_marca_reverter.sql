-- Reverte 20261213100000_partners_marca.sql: remove RPCs, tabela, policies e bucket 'partner-brand'.
-- RECUSA reverter se existir marca gravada ou arquivo no bucket (dado do fundo): decidir com o Yuri (exportar/apagar pelo sistema) antes.
-- Rodar dentro de uma transação (begin; ...; commit;). Depois do rollback o Partners volta à identidade fixa da Lottus. Linhas de funder_changes 'brand_saved'/'brand_reset' permanecem (auditoria).
begin;
do $$ begin
  if to_regclass('public.funder_brand') is not null and exists (select 1 from public.funder_brand) then
    raise exception 'rollback_bloqueado: existem marcas gravadas em funder_brand';
  end if;
  if exists (select 1 from storage.objects where bucket_id = 'partner-brand') then
    raise exception 'rollback_bloqueado: existem arquivos no bucket partner-brand (remover pela API do Storage, com OK do Yuri)';
  end if;
end $$;
drop policy if exists partner_brand_insert on storage.objects;
drop policy if exists partner_brand_delete on storage.objects;
drop policy if exists partner_brand_select on storage.objects;
delete from storage.buckets where id = 'partner-brand';   -- bucket vazio (checado acima)
drop function if exists public.partners_brand_can_write(text);
drop function if exists public.partners_brand_reset();
drop function if exists public.partners_brand_save(jsonb);
drop function if exists public.partners_brand_get();
drop function if exists public._brand_of(uuid);
drop function if exists public._brand_contrast(text, text);
drop function if exists public._brand_lum(text);
drop table if exists public.funder_brand;
commit;
