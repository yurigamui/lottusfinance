-- Contabilidade: cada tranche paga gera o seu lançamento ("Pagamento da operação · tranche N · cedente"), na data do pagamento da tranche.
-- Regra: a tranche lança a parte proporcional do mesmo lançamento de "Operação paga" (D Direitos creditórios a vencer pelo valor de face
-- proporcional, C Banco pelo valor pago, C Rendimentos a apropriar pela diferença). O último lançamento fecha o total sem sobra de centavos.
-- Operações com tranche paga deixam de gerar o lançamento único "Operação paga" (senão contaria duas vezes).
-- Patch exato em public._acct_sync(uuid); aborta se uma âncora não ocorrer exatamente uma vez.
do $$
declare v_def text; n int; a1 text; a2 text; v_oid oid := 'public._acct_sync(uuid)'::regprocedure;
  o1 text := $q$and coalesce(o.paid_at, o.approved_at, o.created_at)::date >= v_start loop$q$;
  n1 text := $q$and coalesce(o.paid_at, o.approved_at, o.created_at)::date >= v_start and not exists (select 1 from public.operation_tranches tt where tt.operation_id = o.id and tt.status = 'paid') loop$q$;
  o2 text := $q$for r in select o.id, o.commission_amount, o.escrituracao_amount,$q$;
  n2 text := $q$for r in select t.id, t.amount, t.account_id, t.paid_at::date d, t.seq, c.legal_name, o.instrument::text ins, o.gross_amount, o.net_amount,
                   sum(t.amount) over (partition by t.operation_id order by t.seq, t.id) cum
              from public.operation_tranches t join public.operations o on o.id = t.operation_id join public.companies c on c.id = o.company_id
             where t.funder_id = f and t.status = 'paid' and t.paid_at is not null and t.paid_at::date >= v_start and o.status::text in ('approved','paid','settled') and o.net_amount > 0 loop
    declare v_gs numeric; v_gp numeric;
    begin
      v_gs := round(r.gross_amount * least(r.cum, r.net_amount) / r.net_amount, 2);
      v_gp := round(r.gross_amount * least(r.cum - r.amount, r.net_amount) / r.net_amount, 2);
      v_src := 'trn:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Pagamento da operação · tranche ' || r.seq || ' · ' || r.legal_name, v_src, jsonb_build_array(
        jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', r.ins), 's', v_gs - v_gp),
        jsonb_build_object('a', public._acct_bank(f, r.account_id), 's', -r.amount),
        jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', r.ins), 's', -((v_gs - v_gp) - r.amount))));
    end;
  end loop;
  $q$ || o2;
begin
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a1, v_def from pg_proc where oid = v_oid;
  if position('''trn:''' in v_def) > 0 then raise notice 'já aplicado'; return; end if;
  n := (length(v_def) - length(replace(v_def, o1, ''))) / length(o1); if n <> 1 then raise exception 'âncora 1 ocorre % vez(es)', n; end if;
  n := (length(v_def) - length(replace(v_def, o2, ''))) / length(o2); if n <> 1 then raise exception 'âncora 2 ocorre % vez(es)', n; end if;
  execute replace(replace(v_def, o1, n1), o2, n2);
  select coalesce(proacl::text, '') into a2 from pg_proc where oid = v_oid;
  if a1 <> a2 then raise exception 'ACL mudou'; end if;
end $$;
