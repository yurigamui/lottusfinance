-- Conciliação em lote passa a casar linha a linha pelo mesmo valor (pedido do Yuri, 27/12/2026).
-- A função original vira _bank_reconcile_one (corpo inalterado, interna, sem grant).
-- partner_bank_reconcile: com 1 linha ou 1 item, comporta-se como antes. Com várias linhas e vários itens,
-- tenta casar cada linha com um item de mesmo valor (cada par vira um lote próprio, desfazível sozinho);
-- tentativas que não fecham são desfeitas por sub-transação (sum_mismatch). O que sobrar é conciliado em
-- grupo, como antes, se a soma fechar; senão a chamada inteira falha. Acima de 3000 combinações não tenta
-- o pareamento (mantém o grupo único).
do $mig$
declare d text;
begin
  if to_regproc('public._bank_reconcile_one(uuid,uuid[],jsonb)') is null then
    d := pg_get_functiondef('public.partner_bank_reconcile(uuid,uuid[],jsonb)'::regprocedure);
    if (length(d) - length(replace(d, 'public.partner_bank_reconcile(', ''))) / length('public.partner_bank_reconcile(') <> 1 then raise exception 'rename: ocorrências inesperadas'; end if;
    execute replace(d, 'public.partner_bank_reconcile(', 'public._bank_reconcile_one(');
    revoke all on function public._bank_reconcile_one(uuid, uuid[], jsonb) from public, anon, authenticated;
  end if;
end $mig$;

create or replace function public.partner_bank_reconcile(p_account uuid, p_lines uuid[], p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.funder_members := public._partner();
  v_lines uuid[]; v_items jsonb; l uuid; it jsonb; i int; v_ok boolean; v_pairs int := 0; v_rest jsonb;
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  if coalesce(array_length(p_lines, 1), 0) <= 1 or coalesce(jsonb_array_length(p_items), 0) <= 1
     or array_length(p_lines, 1) * jsonb_array_length(p_items) > 3000 then
    return public._bank_reconcile_one(p_account, p_lines, p_items);
  end if;
  select array_agg(x.id order by x.tx_date, x.id) into v_lines from public.bank_statement_lines x where x.id = any(p_lines);
  if coalesce(array_length(v_lines, 1), 0) <> array_length(p_lines, 1) then raise exception 'invalid_status'; end if;
  v_items := p_items;
  foreach l in array v_lines loop
    v_ok := false;
    for i in 0 .. jsonb_array_length(v_items) - 1 loop
      it := v_items -> i;
      begin
        perform public._bank_reconcile_one(p_account, array[l], jsonb_build_array(it));
        v_ok := true;
      exception when others then
        if sqlerrm <> 'sum_mismatch' then raise; end if;
      end;
      if v_ok then
        v_items := (select coalesce(jsonb_agg(e.v order by e.o), '[]'::jsonb) from jsonb_array_elements(v_items) with ordinality e(v, o) where e.o <> i + 1);
        v_pairs := v_pairs + 1;
        v_lines := array_remove(v_lines, l);
        exit;
      end if;
    end loop;
  end loop;
  if coalesce(array_length(v_lines, 1), 0) > 0 or jsonb_array_length(v_items) > 0 then
    if coalesce(array_length(v_lines, 1), 0) = 0 or jsonb_array_length(v_items) = 0 then raise exception 'sum_mismatch'; end if;
    perform public._bank_reconcile_one(p_account, v_lines, v_items);
  end if;
  return jsonb_build_object('ok', true, 'lines', array_length(p_lines, 1), 'items', jsonb_array_length(p_items), 'pairs', v_pairs);
end $$;

revoke all on function public.partner_bank_reconcile(uuid, uuid[], jsonb) from public, anon;
grant execute on function public.partner_bank_reconcile(uuid, uuid[], jsonb) to authenticated;
