-- Partners · Código da operação definido pelo usuário (substitui o código aleatório, os 8 primeiros caracteres do id).
-- operations.code (opcional, único por fundo sem diferenciar maiúsculas); partner_op_code(id) lê; partner_op_code_set(id, code) grava (vazio = volta ao automático).
-- O código aparece em Cobrança (op_code): código definido > código da nota > 8 primeiros do id. Patch por troca exata (aborta se a âncora não ocorrer exatamente 1 vez).
alter table public.operations add column if not exists code text;
create unique index if not exists operations_funder_code_uq on public.operations (funder_id, upper(code)) where code is not null;

create or replace function public.partner_op_code(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); o public.operations;
begin
  select * into o from public.operations where id = p_id and funder_id = m.funder_id;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('code', o.code, 'effective', coalesce(nullif(o.code, ''), (select t.code from public.operation_note_terms t where t.operation_id = o.id), upper(left(o.id::text, 8))));
end $$;

create or replace function public.partner_op_code_set(p_id uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); v text := nullif(upper(regexp_replace(trim(coalesce(p_code, '')), '\s+', ' ', 'g')), '');
begin
  if not m.can_sign then raise exception 'forbidden'; end if;
  if v is not null and (length(v) > 40 or v !~ '^[A-Z0-9][A-Z0-9 ._/-]*$') then raise exception 'invalid' using detail = 'Use até 40 caracteres: letras, números, espaço, ponto, hífen, barra ou sublinhado.'; end if;
  if v is not null and exists (select 1 from public.operations where funder_id = m.funder_id and upper(code) = v and id <> p_id) then raise exception 'invalid' using detail = 'Já existe outra operação com esse código.'; end if;
  update public.operations set code = v, updated_at = now() where id = p_id and funder_id = m.funder_id;
  if not found then raise exception 'not_found'; end if;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'op_code_set', jsonb_build_object('operation_id', p_id, 'code', v));
  return jsonb_build_object('ok', true, 'code', v);
end $$;
revoke all on function public.partner_op_code(uuid) from public, anon;
grant execute on function public.partner_op_code(uuid) to authenticated;
revoke all on function public.partner_op_code_set(uuid, text) from public, anon;
grant execute on function public.partner_op_code_set(uuid, text) to authenticated;

do $$
declare v_def text; v_old text := $q$'op_code', coalesce((select t.code from public.operation_note_terms t where t.operation_id = o.id), upper(left(o.id::text$q$; v_new text := $q$'op_code', coalesce(nullif(o.code, ''), (select t.code from public.operation_note_terms t where t.operation_id = o.id), upper(left(o.id::text$q$; f text; n int;
begin
  foreach f in array array['public.partner_receivables(text,text)', 'public.partner_receivables_ff(text,text)'] loop
    v_def := pg_get_functiondef(f::regprocedure);
    if position('nullif(o.code' in v_def) > 0 then continue; end if;
    n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
    if n <> 1 then raise exception 'âncora de % ocorre % vez(es)', f, n; end if;
    execute replace(v_def, v_old, v_new);
  end loop;
end $$;
