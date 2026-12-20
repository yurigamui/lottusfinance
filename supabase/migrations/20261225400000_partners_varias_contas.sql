-- Várias contas por cadastro: a conta principal continua em funder_parties.bank (tudo que já lê "bank" segue igual);
-- as outras ficam em bank->'others' (até 9), validadas aqui. Patch exato em partner_party_save(jsonb).
do $$
declare v_def text; v_old text := $q$  insert into public.funder_parties (funder_id, kind, cnpj, legal_name, email, phone, address, representatives, bank, created_by)$q$;
  v_new text := $q$  if p->'bank' ? 'others' and p->'bank'->'others' is not null and jsonb_typeof(p->'bank'->'others') <> 'null' then
    if jsonb_typeof(p->'bank'->'others') <> 'array' or jsonb_array_length(p->'bank'->'others') > 9 then raise exception 'invalid_bank'; end if;
    if exists (select 1 from jsonb_array_elements(p->'bank'->'others') o where jsonb_typeof(o) <> 'object' or o->>'bank_code' !~ '^[0-9]{3}$' or o->>'branch' !~ '^[0-9]{1,5}$' or o->>'account_number' !~ '^[0-9]{1,13}$' or o->>'account_digit' !~ '^[0-9X]$' or o->>'account_type' not in ('checking','payment')) then raise exception 'invalid_bank'; end if;
    if jsonb_array_length(p->'bank'->'others') > 0 then v_bank := coalesce(v_bank, '{}'::jsonb) || jsonb_build_object('others', p->'bank'->'others'); end if;
  end if;
$q$ || v_old;
  n int; a1 text; a2 text;
begin
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a1, v_def from pg_proc where oid = 'public.partner_party_save(jsonb)'::regprocedure;
  if position('invalid_bank'' ; end if;' in v_def) > 0 or position('''others''' in v_def) > 0 then raise notice 'já aplicado'; return; end if;
  n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if n <> 1 then raise exception 'âncora ocorre % vez(es)', n; end if;
  execute replace(v_def, v_old, v_new);
  select coalesce(proacl::text, '') into a2 from pg_proc where oid = 'public.partner_party_save(jsonb)'::regprocedure;
  if a1 <> a2 then raise exception 'ACL mudou'; end if;
end $$;
