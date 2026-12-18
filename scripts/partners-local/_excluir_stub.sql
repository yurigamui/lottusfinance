create role authenticated nologin; create role anon nologin; create role service_role nologin;
create table public.invoice_installments (id uuid primary key, invoice_id uuid, number text, due_date date, amount numeric);
create table public.operation_items (operation_id uuid, installment_id uuid, amount numeric, days int);
create table public.receivable_charges (id uuid primary key default gen_random_uuid(), installment_id uuid, status text, our_number text, due_date date, amount numeric, closed_at timestamptz, closed_reason text, updated_at timestamptz);
create table public.receivable_partials (id uuid primary key default gen_random_uuid(), installment_id uuid);
create function public.partner_op_amend(p_op uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare c jsonb; a jsonb; v_log jsonb := '[]'::jsonb; v_inst uuid; v_n int; ii public.invoice_installments; v_reissue int := 0;
begin
  for a in select * from jsonb_array_elements(coalesce(p->'changes', '[]'::jsonb)) loop v_log := v_log || jsonb_build_object('kind','alterada'); end loop;
  for a in select * from jsonb_array_elements(coalesce(p->'adds', '[]'::jsonb)) loop
    v_log := v_log || jsonb_build_object('kind', 'incluida');
  end loop;
  if jsonb_array_length(v_log) = 0 then raise exception 'no_changes'; end if;
  return jsonb_build_object('changes', jsonb_array_length(v_log), 'reissue', v_reissue, 'log', v_log);
end $function$;
revoke all on function public.partner_op_amend(uuid, jsonb) from public, anon;
grant execute on function public.partner_op_amend(uuid, jsonb) to authenticated;
create function public.t_chk(ok boolean, nome text) returns void language plpgsql as $$ begin raise notice '%', case when ok then 'ok     ' || nome else 'FALHOU ' || nome end; end $$;
insert into public.invoice_installments values ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000f0','1','2027-01-10',100),('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000f0','2','2027-02-10',100),('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000f0','3','2027-03-10',100),('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000000f0','4','2027-04-10',100);
insert into public.operation_items values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',100,10),('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b2',100,40),('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b3',100,70),('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b4',100,100),('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000b9',50,10);
insert into public.invoice_installments values ('00000000-0000-0000-0000-0000000000b9','00000000-0000-0000-0000-0000000000f9','1','2027-01-10',50);
insert into public.receivable_charges (installment_id,status,our_number) values ('00000000-0000-0000-0000-0000000000b2','open','123'),('00000000-0000-0000-0000-0000000000b3','paid',null),('00000000-0000-0000-0000-0000000000b4','open',null);
