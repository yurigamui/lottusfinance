-- Partners · pagamento só dos juros: testes numéricos T1 a T15 (plano do desenho, seção 8). NÃO RODADO EM PRODUÇÃO. Escrito para transação revertida.
--
-- COMO RODAR (Maestro) - o script cria os próprios dados de teste (série, investidores, aportes, P.U.) CLONANDO linhas-modelo do próprio fundo, dentro da transação, e termina
-- com `raise exception` contendo o resultado de cada verificação (a transação nunca grava). Como a migração ainda não foi aplicada, ela vai DENTRO da mesma transação:
--   begin;
--   \i supabase/migrations/20261211100000_partners_resgate_juros.sql
--   \i scripts/partners-local/_juros_test.sql        -- (esta linha termina em erro de propósito, com o relatório)
--   rollback;
-- Em banco local: scripts/partners-local/juros-run.sh faz tudo isso com stubs e preenche os ids sozinho.
--
-- PREENCHER antes de rodar (trocar cada <...> pelo uuid; sem aspas extras):
--   <ID_FUNDO>            funders.id do fundo onde o teste roda (os dados de teste nascem e morrem dentro dele)
--   <USER_ID_MEMBRO>      funder_members.user_id de um membro ATIVO desse fundo com can_sign = true (identidade das RPCs partner_*)
--   <ID_SERIE_MODELO>     debenture_series.id de uma série qualquer desse fundo (só serve de molde das colunas obrigatórias)
--   <ID_INVESTIDOR_MODELO> funder_parties.id de um investidor desse fundo (molde)
--   <ID_APORTE_MODELO>    debenture_subscriptions.id de um aporte desse fundo (molde)
--   <ID_SERIE_OUTRO_FUNDO> (opcional, T13) debenture_series.id de OUTRO fundo; se não preencher, deixe o texto como está e o teste é pulado
-- Em produção o rastro fica só dentro da transação. Atenção: T6/T7 rodam _acct_sync do fundo inteiro (~2 s) dentro da transação revertida.
--
-- (OPCIONAL, rodar ANTES da migração, na mesma sessão/transação, para o T14 comparar com o comportamento de antes; sem isso o T14 compara só consigo mesmo):
--   create or replace function pg_temp.jcalc(p_s uuid, p_i uuid) returns text language plpgsql as $$ begin return public._redemption_calc(p_s, p_i, 1, public._today_br())::text; exception when others then return 'ERR:' || sqlerrm; end $$;
--   create temp table juros_snap as select 'alloc'::text k, md5(coalesce((select string_agg(z::text, '|' order by z::text) from public._acct_alloc('<ID_FUNDO>') z), '')) h
--     union all select 'pos', md5(coalesce((select string_agg(jsonb_build_object('i', x->'investor_id', 's', x->'series_id', 'q', x->'quantity', 'v', x->'value', 'inv', x->'invested', 'g', x->'gain')::text, '|' order by x->>'investor_id', x->>'series_id')
--       from jsonb_array_elements(public._positions('<ID_FUNDO>'::uuid)) x), ''))
--     union all select 'calc', md5(coalesce((select string_agg(pg_temp.jcalc((x->>'series_id')::uuid, (x->>'investor_id')::uuid), '|' order by x->>'investor_id', x->>'series_id')
--       from jsonb_array_elements(public._positions('<ID_FUNDO>'::uuid)) x), ''));

select set_config('juros.funder',   '<ID_FUNDO>', true);
select set_config('juros.user',     '<USER_ID_MEMBRO>', true);
select set_config('juros.src_series', '<ID_SERIE_MODELO>', true);
select set_config('juros.src_inv',  '<ID_INVESTIDOR_MODELO>', true);
select set_config('juros.src_sub',  '<ID_APORTE_MODELO>', true);
select set_config('juros.other_series', '<ID_SERIE_OUTRO_FUNDO>', true);

create temp table jres (n bigserial, t text, ok boolean, d text);
create temp table jid (k text primary key, id uuid);
create or replace function pg_temp.jcalc(p_s uuid, p_i uuid) returns text language plpgsql as $$ begin return public._redemption_calc(p_s, p_i, 1, public._today_br())::text; exception when others then return 'ERR:' || sqlerrm; end $$;
create function pg_temp.jok(p_t text, p_ok boolean, p_d text default null) returns void language plpgsql as $$
begin insert into pg_temp.jres (t, ok, d) values (p_t, coalesce(p_ok, false), p_d); raise notice '% % %', case when coalesce(p_ok, false) then 'OK    ' else 'FALHOU' end, p_t, coalesce(p_d, ''); end $$;
create function pg_temp.jeq(a numeric, b numeric) returns boolean language sql immutable as $$ select a is not null and b is not null and abs(a - b) < 0.005 $$;
create function pg_temp.jerr(q text) returns text language plpgsql as $$ begin execute q; return 'sem erro'; exception when others then return sqlerrm; end $$;
create function pg_temp.jid(k text) returns uuid language sql stable as $$ select id from pg_temp.jid where jid.k = $1 $$;
create function pg_temp.jlot(c jsonb, p_sub uuid) returns jsonb language sql stable as $$ select e from jsonb_array_elements(c->'lots') e where (e->>'sub_id')::uuid = p_sub $$;
-- saldo (crédito - débito) da conta Debêntures da emissão da série de teste até a data
create function pg_temp.jsaldo(p_key text, p_ate date) returns numeric language sql stable as $$
  select coalesce(sum(l.credit - l.debit), 0) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id join public.acct_accounts a on a.id = l.account_id
   where e.funder_id = current_setting('juros.funder')::uuid and a.system_key = p_key and e.entry_date <= p_ate $$;
create function pg_temp.jline(p_src text, p_key text) returns numeric language sql stable as $$
  select coalesce(sum(l.debit - l.credit), 0) from public.acct_entries e join public.acct_lines l on l.entry_id = e.id join public.acct_accounts a on a.id = l.account_id
   where e.funder_id = current_setting('juros.funder')::uuid and e.source = p_src and a.system_key = p_key $$;

do $juros$
declare
  F uuid := current_setting('juros.funder')::uuid; U uuid := current_setting('juros.user')::uuid; MS uuid := current_setting('juros.src_series')::uuid;
  MI uuid := current_setting('juros.src_inv')::uuid; MB uuid := current_setting('juros.src_sub')::uuid;
  S uuid := gen_random_uuid(); I uuid := gen_random_uuid(); IJ uuid := gen_random_uuid(); IY uuid := gen_random_uuid(); A uuid := gen_random_uuid(); B uuid := gen_random_uuid();
  AJ uuid := gen_random_uuid(); BJ uuid := gen_random_uuid(); Y1 uuid := gen_random_uuid(); LC uuid;
  c jsonb; c2 jsonb; r jsonb; j1 uuid; j2 uuid; j3 uuid; rr uuid; v_n int; v_t timestamptz; v_ms numeric; v_msg text; v_hash1 text; v_hash2 text; v_cnt int; v_old_start date; v_x numeric;
  pu numeric[] := array[1000.00, 1100.00, 1210.00, 1331.00, 1464.10, 1610.51]; d date; kk int;
begin
  -- identidade das RPCs partner_*
  perform set_config('request.jwt.claims', jsonb_build_object('sub', U, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('request.jwt.claim.sub', U::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  -- T14a (antes dos dados de teste): sem nenhum pagamento de juros, o valor por aporte e o valor da posição são os de antes
  begin
    select count(*) into v_n from public.debenture_subscriptions b where b.funder_id = F and b.status = 'paid'
       and public._lot_pu_of(b.id, public._today_br()) is distinct from public._lot_pu(b.series_id, coalesce(b.pay_date, b.created_at::date), b.unit_price, public._today_br());
    perform pg_temp.jok('T14a _lot_pu_of = _lot_pu em todos os aportes pagos do fundo (sem juros)', v_n = 0, v_n || ' diferenças');
    with lots as (select b.series_id sid, b.investor_id iid, b.quantity q, b.unit_price up, coalesce(b.pay_date, b.created_at::date) d,
                         sum(b.quantity) over (partition by b.series_id, b.investor_id order by coalesce(b.pay_date, b.created_at::date), b.created_at) cum
                    from public.debenture_subscriptions b where b.funder_id = F and b.status = 'paid'),
         red as (select x.series_id sid, x.investor_id iid, sum(x.quantity) r from public.debenture_redemptions x where x.funder_id = F and x.status in ('pending', 'paid') group by 1, 2),
         leg as (select l.sid, l.iid, sum(least(l.q, greatest(0, l.cum - coalesce(rd.r, 0))) * public._lot_pu(l.sid, l.d, l.up, public._today_br())) v
                   from lots l left join red rd on rd.sid = l.sid and rd.iid = l.iid group by 1, 2)
    select count(*) into v_n from leg where abs(coalesce(leg.v, 0) - coalesce(public._position_value(leg.sid, leg.iid), 0)) > 0.000001;
    perform pg_temp.jok('T14a _position_value = soma FIFO com _lot_pu (todas as posições reais do fundo)', v_n = 0, v_n || ' posições diferentes');
    if to_regclass('pg_temp.juros_snap') is not null then
      select md5(coalesce(string_agg(z::text, '|' order by z::text), '')) into v_hash1 from public._acct_alloc(F) z;
      perform pg_temp.jok('T14a _acct_alloc idêntico ao de antes da migração (hash)', v_hash1 = (select h from pg_temp.juros_snap where k = 'alloc'));
      select md5(coalesce(string_agg(jsonb_build_object('i', x->'investor_id', 's', x->'series_id', 'q', x->'quantity', 'v', x->'value', 'inv', x->'invested', 'g', x->'gain')::text, '|' order by x->>'investor_id', x->>'series_id'), '')) into v_hash2
        from jsonb_array_elements(public._positions(F)) x;
      perform pg_temp.jok('T14a _positions idêntico ao de antes (chaves antigas, hash)', v_hash2 = (select h from pg_temp.juros_snap where k = 'pos'));
      select md5(coalesce(string_agg(pg_temp.jcalc((x->>'series_id')::uuid, (x->>'investor_id')::uuid), '|' order by x->>'investor_id', x->>'series_id'), '')) into v_hash2 from jsonb_array_elements(public._positions(F)) x;
      perform pg_temp.jok('T14a _redemption_calc (1 debênture, hoje) idêntico ao de antes em todas as posições do fundo (hash)', v_hash2 = (select h from pg_temp.juros_snap where k = 'calc'));
    else
      perform pg_temp.jok('T14a comparação com o snapshot de antes da migração', true, 'PULADA (juros_snap não criada; ver cabeçalho)');
    end if;
  exception when others then perform pg_temp.jok('T14a ERRO INESPERADO', false, sqlerrm); end;

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  -- DADOS DE TESTE (clonados de linhas-modelo; somem no rollback)
  insert into pg_temp.jid values ('S', S), ('I', I), ('IJ', IJ), ('IY', IY), ('A', A), ('B', B), ('AJ', AJ), ('BJ', BJ), ('Y1', Y1);
  select acct_start into v_old_start from public.funders where id = F;
  update public.funders set acct_start = date '2025-12-01' where id = F;
  insert into public.debenture_series select (jsonb_populate_record(null::public.debenture_series, to_jsonb(m) || jsonb_build_object('id', S, 'funder_id', F, 'series', 'ZZ-JUROS-' || substr(S::text, 1, 6),
      'kind', 'debenture', 'indexer', 'pre', 'rate', 10, 'unit_price', 1000, 'individual_accrual', true, 'pu_updates', true, 'early_redemption', true, 'tax_exempt', false, 'maturity', date '2027-12-31',
      'status', 'open', 'valuation_freq', 'manual', 'valuation_event_id', null, 'integralization_event_id', null))).* from public.debenture_series m where m.id = MS;
  -- investidor PF (11 dígitos), PJ (14) e PF jovem
  insert into public.funder_parties select (jsonb_populate_record(null::public.funder_parties, to_jsonb(m) || jsonb_build_object('id', I, 'funder_id', F, 'legal_name', 'ZZ Teste Juros PF', 'cnpj', '99999999901', 'email', 'zz-juros-pf@teste.invalid', 'kind', 'investidor'))).* from public.funder_parties m where m.id = MI;
  insert into public.funder_parties select (jsonb_populate_record(null::public.funder_parties, to_jsonb(m) || jsonb_build_object('id', IJ, 'funder_id', F, 'legal_name', 'ZZ Teste Juros PJ', 'cnpj', '99999999000191', 'email', 'zz-juros-pj@teste.invalid', 'kind', 'investidor'))).* from public.funder_parties m where m.id = MI;
  insert into public.funder_parties select (jsonb_populate_record(null::public.funder_parties, to_jsonb(m) || jsonb_build_object('id', IY, 'funder_id', F, 'legal_name', 'ZZ Teste Juros PF2', 'cnpj', '99999999902', 'email', 'zz-juros-pf2@teste.invalid', 'kind', 'investidor'))).* from public.funder_parties m where m.id = MI;
  -- curva do P.U.: 10% ao mês, pontos na data 1 de cada mês
  for kk in 1..6 loop
    insert into public.debenture_valuations select (jsonb_populate_record(null::public.debenture_valuations, to_jsonb(m) || jsonb_build_object('id', gen_random_uuid(), 'series_id', S, 'on_date', make_date(2026, kk, 1), 'unit_price', pu[kk]))).*
      from (select * from public.debenture_valuations limit 1) m;
    if kk >= 2 then insert into public.debenture_series_acct_points (series_id, point_date) values (S, make_date(2026, kk, 1)); end if;
  end loop;
  -- aporte A: 01/01, 10 x 1000; aporte B: 01/02, 10 x 1100; (PJ: os mesmos); PF jovem: 20/02, 10 x 1100
  insert into public.debenture_subscriptions select (jsonb_populate_record(null::public.debenture_subscriptions, to_jsonb(m) || jsonb_build_object('id', A, 'funder_id', F, 'series_id', S, 'investor_id', I, 'quantity', 10, 'unit_price', 1000, 'amount', 10000, 'requested_amount', 10000,
      'status', 'paid', 'pay_date', date '2026-01-01', 'created_at', timestamptz '2026-01-01 12:00+00', 'commission_amount', 0, 'commission_kind', null, 'commission_value', null, 'originator_id', null))).* from public.debenture_subscriptions m where m.id = MB;
  insert into public.debenture_subscriptions select (jsonb_populate_record(null::public.debenture_subscriptions, to_jsonb(m) || jsonb_build_object('id', B, 'funder_id', F, 'series_id', S, 'investor_id', I, 'quantity', 10, 'unit_price', 1100, 'amount', 11000, 'requested_amount', 11000,
      'status', 'paid', 'pay_date', date '2026-02-01', 'created_at', timestamptz '2026-02-01 12:00+00', 'commission_amount', 0, 'commission_kind', null, 'commission_value', null, 'originator_id', null))).* from public.debenture_subscriptions m where m.id = MB;
  insert into public.debenture_subscriptions select (jsonb_populate_record(null::public.debenture_subscriptions, to_jsonb(m) || jsonb_build_object('id', AJ, 'funder_id', F, 'series_id', S, 'investor_id', IJ, 'quantity', 10, 'unit_price', 1000, 'amount', 10000, 'requested_amount', 10000,
      'status', 'paid', 'pay_date', date '2026-01-01', 'created_at', timestamptz '2026-01-01 12:00+00', 'commission_amount', 0, 'commission_kind', null, 'commission_value', null, 'originator_id', null))).* from public.debenture_subscriptions m where m.id = MB;
  insert into public.debenture_subscriptions select (jsonb_populate_record(null::public.debenture_subscriptions, to_jsonb(m) || jsonb_build_object('id', BJ, 'funder_id', F, 'series_id', S, 'investor_id', IJ, 'quantity', 10, 'unit_price', 1100, 'amount', 11000, 'requested_amount', 11000,
      'status', 'paid', 'pay_date', date '2026-02-01', 'created_at', timestamptz '2026-02-01 12:00+00', 'commission_amount', 0, 'commission_kind', null, 'commission_value', null, 'originator_id', null))).* from public.debenture_subscriptions m where m.id = MB;
  insert into public.debenture_subscriptions select (jsonb_populate_record(null::public.debenture_subscriptions, to_jsonb(m) || jsonb_build_object('id', Y1, 'funder_id', F, 'series_id', S, 'investor_id', IY, 'quantity', 10, 'unit_price', 1100, 'amount', 11000, 'requested_amount', 11000,
      'status', 'paid', 'pay_date', date '2026-02-20', 'created_at', timestamptz '2026-02-20 12:00+00', 'commission_amount', 0, 'commission_kind', null, 'commission_value', null, 'originator_id', null))).* from public.debenture_subscriptions m where m.id = MB;

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  -- T1 prévia total em 01/03/2026
  begin
    c := public.partner_interest_preview(S, I, date '2026-03-01');
    perform pg_temp.jok('T1 suportado e disponível 3.200,00', (c->>'supported')::boolean and pg_temp.jeq((c->>'available')::numeric, 3200) and pg_temp.jeq((c->>'gross')::numeric, 3200), c->>'available');
    perform pg_temp.jok('T1 lote A: acumulado 2.100,00, idade 59 d, IOF 0, IR 472,50', pg_temp.jeq((pg_temp.jlot(c, A)->>'accrued')::numeric, 2100) and (pg_temp.jlot(c, A)->>'age_days')::int = 59
      and pg_temp.jeq((pg_temp.jlot(c, A)->>'iof')::numeric, 0) and pg_temp.jeq((pg_temp.jlot(c, A)->>'ir')::numeric, 472.50), pg_temp.jlot(c, A)::text);
    perform pg_temp.jok('T1 lote B: acumulado 1.100,00, idade 28 d, IOF 66,00, IR 232,65', pg_temp.jeq((pg_temp.jlot(c, B)->>'accrued')::numeric, 1100) and (pg_temp.jlot(c, B)->>'age_days')::int = 28
      and pg_temp.jeq((pg_temp.jlot(c, B)->>'iof')::numeric, 66) and pg_temp.jeq((pg_temp.jlot(c, B)->>'ir')::numeric, 232.65), pg_temp.jlot(c, B)::text);
    perform pg_temp.jok('T1 totais: IOF 66,00; IR 705,15; líquido 2.428,85', pg_temp.jeq((c->>'iof')::numeric, 66) and pg_temp.jeq((c->>'ir')::numeric, 705.15) and pg_temp.jeq((c->>'net')::numeric, 2428.85), c->>'net');
    perform pg_temp.jok('T1 depois: 20 deb, valor 21.000,00, disponível 0', pg_temp.jeq((c->'after'->>'quantity')::numeric, 20) and pg_temp.jeq((c->'after'->>'value')::numeric, 21000) and pg_temp.jeq((c->'after'->>'accrued')::numeric, 0), (c->'after')::text);
    perform pg_temp.jok('T1 a prévia não gravou nada', (select count(*) from public.debenture_redemptions where series_id = S) = 0);
  exception when others then perform pg_temp.jok('T1 ERRO INESPERADO', false, sqlerrm); end;

  -- T8 equivalência de tributos com _redemption_calc (antes de qualquer pagamento)
  begin
    c := public._redemption_calc(S, I, 20, date '2026-03-01'); c2 := public._interest_calc(S, I, date '2026-03-01');
    perform pg_temp.jok('T8 PF: resgate total e juros total na mesma data dão o mesmo ganho, IOF e IR', pg_temp.jeq((c->>'gain')::numeric, (c2->>'gain')::numeric) and pg_temp.jeq((c->>'iof')::numeric, (c2->>'iof')::numeric) and pg_temp.jeq((c->>'ir')::numeric, (c2->>'ir')::numeric),
      'resgate ' || (c->>'gain') || '/' || (c->>'iof') || '/' || (c->>'ir') || ' juros ' || (c2->>'gain') || '/' || (c2->>'iof') || '/' || (c2->>'ir'));
    c := public._redemption_calc(S, IY, 10, date '2026-03-01'); c2 := public._interest_calc(S, IY, date '2026-03-01');
    perform pg_temp.jok('T8 aporte com menos de 30 dias (9 d, IOF alto): mesmo IOF e IR', pg_temp.jeq((c->>'iof')::numeric, (c2->>'iof')::numeric) and pg_temp.jeq((c->>'ir')::numeric, (c2->>'ir')::numeric) and (c2->>'iof')::numeric > 0,
      'resgate ' || (c->>'iof') || '/' || (c->>'ir') || ' juros ' || (c2->>'iof') || '/' || (c2->>'ir'));
    update public.debenture_series set tax_exempt = true where id = S;
    c := public._redemption_calc(S, I, 20, date '2026-03-01'); c2 := public._interest_calc(S, I, date '2026-03-01');
    perform pg_temp.jok('T8 série isenta + pessoa física: IR e IOF zero nos dois', pg_temp.jeq((c->>'ir')::numeric, 0) and pg_temp.jeq((c2->>'ir')::numeric, 0) and pg_temp.jeq((c2->>'iof')::numeric, 0) and pg_temp.jeq((c->>'iof')::numeric, 0), (c2->>'ir'));
    c := public._redemption_calc(S, IJ, 20, date '2026-03-01'); c2 := public._interest_calc(S, IJ, date '2026-03-01');
    perform pg_temp.jok('T8 série isenta + pessoa jurídica: tributa igual ao resgate (IR 705,15, IOF 66,00)', pg_temp.jeq((c->>'ir')::numeric, (c2->>'ir')::numeric) and pg_temp.jeq((c2->>'ir')::numeric, 705.15) and pg_temp.jeq((c2->>'iof')::numeric, 66),
      (c2->>'ir') || '/' || (c2->>'iof'));
    update public.debenture_series set tax_exempt = false where id = S;
  exception when others then perform pg_temp.jok('T8 ERRO INESPERADO', false, sqlerrm); end;

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  -- T2 criar total em 01/03; segundo create no mesmo dia; rendimento recomeça
  begin
    r := public.partner_interest_create(jsonb_build_object('series_id', S, 'investor_id', I, 'date', '2026-03-01'));
    j1 := (r->>'id')::uuid; insert into pg_temp.jid values ('J1', j1);
    set constraints all immediate; set constraints all deferred;
    perform pg_temp.jok('T2 criado: bruto 3.200,00, IOF 66,00, IR 705,15, líquido 2.428,85', pg_temp.jeq((r->>'gross')::numeric, 3200) and pg_temp.jeq((r->>'iof')::numeric, 66) and pg_temp.jeq((r->>'ir')::numeric, 705.15) and pg_temp.jeq((r->>'net')::numeric, 2428.85), r::text);
    perform pg_temp.jok('T2 linhas: A base 1000, B base 1100; soma do pago = bruto', (select base_unit_after from public.debenture_redemption_lots where redemption_id = j1 and sub_id = A) = 1000
      and (select base_unit_after from public.debenture_redemption_lots where redemption_id = j1 and sub_id = B) = 1100
      and (select sum(gain_paid) from public.debenture_redemption_lots where redemption_id = j1) = (select gross from public.debenture_redemptions where id = j1));
    perform pg_temp.jok('T2 forma da linha: kind juros, quantity 0, cost 0, unit_price nulo, gain = gross, paga', (select kind = 'juros' and quantity = 0 and cost = 0 and unit_price is null and gain = gross and status = 'paid' and pay_date = date '2026-03-01' from public.debenture_redemptions where id = j1));
    perform pg_temp.jok('T2 rendimento recomeça: A vale 1100 e B 1210 em 01/04', pg_temp.jeq(public._lot_pu_of(A, date '2026-04-01'), 1100) and pg_temp.jeq(public._lot_pu_of(B, date '2026-04-01'), 1210), public._lot_pu_of(A, date '2026-04-01') || ' / ' || public._lot_pu_of(B, date '2026-04-01'));
    perform pg_temp.jok('T2 consulta anterior ao pagamento volta ao par original: A vale 1210 em 28/02? (P.U. de 01/02 = 1100)', pg_temp.jeq(public._lot_pu_of(A, date '2026-02-15'), 1100), public._lot_pu_of(A, date '2026-02-15')::text);
    v_msg := pg_temp.jerr(format('select public.partner_interest_create(%L::jsonb)', jsonb_build_object('series_id', S, 'investor_id', I, 'date', '2026-03-01')::text));
    perform pg_temp.jok('T2 segundo create no mesmo dia: interest_exists', v_msg = 'interest_exists', v_msg);
    c := public.partner_position_card(S, I, date '2026-03-01');
    perform pg_temp.jok('T2 cartão depois: valor 21.000,00, rendimento 0 (sem rendimento disponível), juros pagos 3.200,00', pg_temp.jeq((c->>'value')::numeric, 21000) and pg_temp.jeq((c->>'accrued')::numeric, 0) and pg_temp.jeq((c->>'interest_paid')::numeric, 3200) and (c->>'quantity')::numeric = 20, c::text);
  exception when others then perform pg_temp.jok('T2 ERRO INESPERADO', false, sqlerrm); end;

  -- T3 parcial em 01/04
  begin
    c := public.partner_interest_preview(S, I, date '2026-04-01', 1050);
    perform pg_temp.jok('T3 disponível 2.100,00; repartição proporcional A 500,00 / B 550,00', pg_temp.jeq((c->>'available')::numeric, 2100) and pg_temp.jeq((pg_temp.jlot(c, A)->>'paid')::numeric, 500) and pg_temp.jeq((pg_temp.jlot(c, B)->>'paid')::numeric, 550), (c->>'available'));
    perform pg_temp.jok('T3 IR 236,25 (A idade 90 d, B 59 d, IOF 0); líquido 813,75', pg_temp.jeq((c->>'ir')::numeric, 236.25) and pg_temp.jeq((c->>'iof')::numeric, 0) and pg_temp.jeq((c->>'net')::numeric, 813.75), (c->>'ir') || ' / ' || (c->>'net'));
    v_msg := pg_temp.jerr(format('select public.partner_interest_preview(%L, %L, date ''2026-04-01'', 2100.01)', S, I)); perform pg_temp.jok('T3 2.100,01: amount_exceeds_available', v_msg = 'amount_exceeds_available', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_interest_preview(%L, %L, date ''2026-04-01'', 0)', S, I)); perform pg_temp.jok('T3 valor 0: invalid_amount', v_msg = 'invalid_amount', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_interest_preview(%L, %L, date ''2026-04-01'', 0.004)', S, I)); perform pg_temp.jok('T3 valor 0,004: invalid_amount', v_msg = 'invalid_amount', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_interest_preview(%L, %L, date ''2026-04-01'', 10.005)', S, I)); perform pg_temp.jok('T3 valor com 3 casas: invalid_amount', v_msg = 'invalid_amount', v_msg);
    r := public.partner_interest_create(jsonb_build_object('series_id', S, 'investor_id', I, 'date', '2026-04-01', 'amount', 1050)); j2 := (r->>'id')::uuid; insert into pg_temp.jid values ('J2', j2);
    set constraints all immediate; set constraints all deferred;
    c := public.partner_position_card(S, I, date '2026-04-01');
    perform pg_temp.jok('T3 depois: valor 22.050,00, disponível 1.050,00', pg_temp.jeq((c->>'value')::numeric, 22050) and pg_temp.jeq((c->>'accrued')::numeric, 1050), c::text);
    perform pg_temp.jok('T3 bases: A 1050, B 1155', pg_temp.jeq(public._lot_pu_of(A, date '2026-04-01'), 1050) and pg_temp.jeq(public._lot_pu_of(B, date '2026-04-01'), 1155));
    -- centavos que sobram: 3 aportes dariam 1/3 cada; aqui 2 aportes e valor ímpar
    c := public.partner_interest_preview(S, IJ, date '2026-03-01', 1000.01);
    perform pg_temp.jok('T3 centavos: a soma repartida fecha exatamente o valor pedido (1.000,01)', pg_temp.jeq((select sum((e->>'paid')::numeric) from jsonb_array_elements(c->'lots') e), 1000.01), (select string_agg(e->>'paid', ' + ') from jsonb_array_elements(c->'lots') e));
  exception when others then perform pg_temp.jok('T3 ERRO INESPERADO', false, sqlerrm); end;

  -- os investidores PJ e PF jovem só serviam ao T1/T3/T8; saem para que a contabilidade da série (T6) enxergue só os aportes A e B do desenho
  delete from public.debenture_subscriptions where id in (AJ, BJ, Y1);

  -- T4 total em 01/05 (juros múltiplos) com aporte novo em 15/05 que NÃO deve aparecer
  begin
    LC := gen_random_uuid(); insert into pg_temp.jid values ('LC', LC);
    insert into public.debenture_subscriptions select (jsonb_populate_record(null::public.debenture_subscriptions, to_jsonb(m) || jsonb_build_object('id', LC, 'funder_id', F, 'series_id', S, 'investor_id', I, 'quantity', 10, 'unit_price', 1500, 'amount', 15000, 'requested_amount', 15000,
      'status', 'paid', 'pay_date', date '2026-05-15', 'created_at', timestamptz '2026-05-15 12:00+00', 'commission_amount', 0, 'commission_kind', null, 'commission_value', null, 'originator_id', null))).* from public.debenture_subscriptions m where m.id = MB;
    c := public.partner_interest_preview(S, I, date '2026-05-01');
    perform pg_temp.jok('T4 disponível 3.255,00 (A 1.550 + B 1.705); aporte novo de 15/05 fora', pg_temp.jeq((c->>'available')::numeric, 3255) and pg_temp.jeq((pg_temp.jlot(c, A)->>'accrued')::numeric, 1550) and pg_temp.jeq((pg_temp.jlot(c, B)->>'accrued')::numeric, 1705) and jsonb_array_length(c->'lots') = 2, (c->>'available'));
    perform pg_temp.jok('T4 IR por aporte 348,75 + 383,63 = 732,38; líquido 2.522,62', pg_temp.jeq((pg_temp.jlot(c, A)->>'ir')::numeric, 348.75) and pg_temp.jeq((pg_temp.jlot(c, B)->>'ir')::numeric, 383.63) and pg_temp.jeq((c->>'ir')::numeric, 732.38) and pg_temp.jeq((c->>'net')::numeric, 2522.62), (c->>'ir') || ' / ' || (c->>'net'));
    r := public.partner_interest_create(jsonb_build_object('series_id', S, 'investor_id', I, 'date', '2026-05-01')); j3 := (r->>'id')::uuid; insert into pg_temp.jid values ('J3', j3);
    set constraints all immediate; set constraints all deferred;
    perform pg_temp.jok('T4 bases voltam a 1000 e 1100 em 01/05', pg_temp.jeq(public._lot_pu_of(A, date '2026-05-01'), 1000) and pg_temp.jeq(public._lot_pu_of(B, date '2026-05-01'), 1100));
    perform pg_temp.jok('T4 aporte novo (C) rende da própria data: 1500 x 1610,51/1464,10 em 01/06', pg_temp.jeq(public._lot_pu_of(LC, date '2026-06-01'), 1500 * 1610.51 / 1464.10), public._lot_pu_of(LC, date '2026-06-01')::text);
  exception when others then perform pg_temp.jok('T4 ERRO INESPERADO', false, sqlerrm); end;

  -- T5 resgate comum depois dos juros
  begin
    -- C (10 deb de 15/05) entra no FIFO depois de A e B: o resgate de 5 deb sai do A
    r := public.partner_redemption_create(jsonb_build_object('series_id', S, 'investor_id', I, 'quantity', 5, 'date', '2026-06-01')); rr := (r->>'id')::uuid; insert into pg_temp.jid values ('R', rr);
    perform pg_temp.jok('T5 resgate de 5 deb em 01/06: P.U. 1100, bruto 5.500, custo 5.000, ganho 500,00 (nunca 3.052,55), IR 112,50, IOF 0, líquido 5.387,50',
      pg_temp.jeq((r->>'pu')::numeric, 1100) and pg_temp.jeq((r->>'gross')::numeric, 5500) and pg_temp.jeq((r->>'cost')::numeric, 5000) and pg_temp.jeq((r->>'gain')::numeric, 500) and pg_temp.jeq((r->>'ir')::numeric, 112.50)
      and pg_temp.jeq((r->>'iof')::numeric, 0) and pg_temp.jeq((r->>'net')::numeric, 5387.50), r::text);
    perform pg_temp.jok('T5 quantidade da posição: A 5 + B 10 + C 10 = 25 debêntures', pg_temp.jeq(public._position_qty(S, I), 25), public._position_qty(S, I)::text);
    perform pg_temp.jok('T5 valor da posição em 01/06: A 5 x 1100 + B 10 x 1210 = 17.600,00 (+ C: 10 x 1500 x 1610,51/1464,10)', pg_temp.jeq(public._position_value(S, I, date '2026-06-01'), 17600 + 10 * 1500 * 1610.51 / 1464.10), public._position_value(S, I, date '2026-06-01')::text);
    perform pg_temp.jok('T5 a lista de resgates devolve kind e lots do juros e "resgate" do comum', exists (select 1 from jsonb_array_elements(public.partner_redemptions_list()) e where (e->>'id')::uuid = j1 and e->>'kind' = 'juros' and (e->>'quantity')::numeric = 0 and e->>'unit_price' is null and jsonb_array_length(e->'lots') = 2)
      and exists (select 1 from jsonb_array_elements(public.partner_redemptions_list()) e where (e->>'id')::uuid = rr and e->>'kind' = 'resgate' and e->'lots' = 'null'::jsonb));
  exception when others then perform pg_temp.jok('T5 ERRO INESPERADO', false, sqlerrm); end;

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  -- T6 contabilidade (sync do fundo inteiro dentro da transação) e T7 idempotência
  begin
    -- C (15/05) não está no desenho; sai da conta: o teste de contabilidade usa só os aportes A e B
    delete from public.debenture_subscriptions where id = LC; delete from pg_temp.jid where k = 'LC';
    perform public._acct_sync(F);
    perform pg_temp.jok('T6 lançamentos val: de 01/02 a 01/04 = +1.000,00, +2.200,00, +2.100,00', (select array_agg(round(l.debit, 2) order by e.entry_date) from public.acct_entries e join public.acct_lines l on l.entry_id = e.id join public.acct_accounts a on a.id = l.account_id
        where e.funder_id = F and e.source like 'val:' || S || ':%' and a.system_key = 'serval:' || S and e.entry_date between date '2026-02-01' and date '2026-04-01') = array[1000.00, 2200.00, 2100.00]::numeric[],
      (select string_agg(e.entry_date || '=' || (l.debit - l.credit), ' ' order by e.entry_date) from public.acct_entries e join public.acct_lines l on l.entry_id = e.id join public.acct_accounts a on a.id = l.account_id where e.funder_id = F and e.source like 'val:' || S || ':%' and a.system_key = 'serval:' || S));
    perform pg_temp.jok('T6 nenhuma valorização negativa (sem desvalorização no pagamento nem no resgate)', not exists (select 1 from public.acct_entries e join public.acct_lines l on l.entry_id = e.id join public.acct_accounts a on a.id = l.account_id
        where e.funder_id = F and e.source like 'val:' || S || ':%' and a.system_key = 'serval:' || S and l.credit > l.debit));
    perform pg_temp.jok('T6 jur: de 01/03: D Debêntures 3.200,00 / C IR 705,15 / C IOF 66,00 / C Resgates a pagar 2.428,85', pg_temp.jeq(pg_temp.jline('jur:' || j1, 'serdeb:' || S), 3200) and pg_temp.jeq(pg_temp.jline('jur:' || j1, 'ir_retido'), -705.15)
      and pg_temp.jeq(pg_temp.jline('jur:' || j1, 'iof_retido'), -66) and pg_temp.jeq(pg_temp.jline('jur:' || j1, 'resgates_pagar'), -2428.85));
    perform pg_temp.jok('T6 saldo da conta Debêntures da emissão: 21.000,00 após 01/03 e 22.050,00 após 01/04 (= valor da posição)', pg_temp.jeq(pg_temp.jsaldo('serdeb:' || S, date '2026-03-01'), 21000)
      and pg_temp.jeq(pg_temp.jsaldo('serdeb:' || S, date '2026-04-01'), 22050), pg_temp.jsaldo('serdeb:' || S, date '2026-03-01') || ' / ' || pg_temp.jsaldo('serdeb:' || S, date '2026-04-01'));
    perform pg_temp.jok('T6 todos os lançamentos do teste balanceados', not exists (select 1 from public.acct_entries e join public.acct_lines l on l.entry_id = e.id where e.funder_id = F and (e.source like 'jur:%' or e.source like 'val:' || S || ':%' or e.source in ('sub:' || A, 'sub:' || B, 'red:' || rr))
        group by e.id having abs(sum(l.debit) - sum(l.credit)) > 0.001));
    perform pg_temp.jok('T6 ganho acumulado do lote A em 01/06 = 5.150,00 (5 deb x 1100 - 10.000 + soma de val de _acct_alloc)', pg_temp.jeq(5 * 1100 - 10000 + (select sum(al.val) from public._acct_alloc(F) al where al.sub_id = A), 5150), (select sum(al.val) from public._acct_alloc(F) al where al.sub_id = A)::text);
    select string_agg(e.source || '@' || e.entry_date || ':' || l.debit || '/' || l.credit, ' ' order by e.entry_date, e.source) into v_msg from public.acct_entries e join public.acct_lines l on l.entry_id = e.id where e.funder_id = F and e.source like 'jur:%';
    perform pg_temp.jok('T6 (informativo) linhas dos lançamentos jur:', true, v_msg);
    -- T7 idempotência
    select md5(string_agg(e.source || e.entry_date || coalesce(e.sig, '') || e.history, '|' order by e.source)) into v_hash1 from public.acct_entries e where e.funder_id = F and (e.source like 'jur:%' or e.source like 'val:' || S || ':%' or e.source like 'sub:%');
    r := public._acct_sync(F);
    select md5(string_agg(e.source || e.entry_date || coalesce(e.sig, '') || e.history, '|' order by e.source)) into v_hash2 from public.acct_entries e where e.funder_id = F and (e.source like 'jur:%' or e.source like 'val:' || S || ':%' or e.source like 'sub:%');
    perform pg_temp.jok('T7 segundo _acct_sync: removed = 0 e mesmo hash dos lançamentos', (r->>'removed')::int = 0 and v_hash1 = v_hash2, r::text);
    perform pg_temp.jok('T6 _acct_src_party reconhece jur: (nome do investidor)', public._acct_src_party(F, 'jur:' || j1)->>'name' = 'ZZ Teste Juros PF', coalesce((public._acct_src_party(F, 'jur:' || j1))::text, 'nulo'));
    perform pg_temp.jok('T6 lista da contabilidade rotula jur: como Juros', exists (select 1 from jsonb_array_elements(public.partner_acct_entry_list(5000)) e where e->>'kind' = 'Juros'));
  exception when others then perform pg_temp.jok('T6/T7 ERRO INESPERADO', false, sqlerrm); end;

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  -- T12 estados
  begin
    v_msg := pg_temp.jerr(format('insert into public.debenture_redemptions (funder_id, series_id, investor_id, quantity, unit_price, gross, cost, gain, iof, ir, net, status, pay_date, kind) values (%L, %L, %L, 0, null, 10, 0, 10, 0, 0, 10, ''pending'', date ''2026-03-02'', ''juros'')', F, S, I));
    perform pg_temp.jok('T12 pagamento de juros pendente não existe (CHECK da forma)', v_msg like '%kind_shape%', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_redemption_confirm(%L)', j1)); perform pg_temp.jok('T12 confirmar juros: invalid_status', v_msg = 'invalid_status', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_redemption_cancel(%L)', j1)); perform pg_temp.jok('T12 cancelar juros: invalid_status (a ação é excluir)', v_msg = 'invalid_status', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_redemption_update(%L::jsonb)', jsonb_build_object('id', j1, 'quantity', 3)::text)); perform pg_temp.jok('T12 partner_redemption_update em juros: use_interest_update', v_msg = 'use_interest_update', v_msg);
    v_msg := pg_temp.jerr(format('insert into public.debenture_redemption_lots (redemption_id, funder_id, sub_id, qty_at, pu_before, accrued, gain_paid, age_days, base_unit_after) values (%L, %L, %L, 1, 1, 1, 1, 1, 1)', rr, F, A));
    perform pg_temp.jok('T12 linha filha em resgate comum: interest_lot_invalid', v_msg = 'interest_lot_invalid', v_msg);
    v_msg := pg_temp.jerr(format('update public.debenture_redemption_lots set gain_paid = gain_paid + 1, accrued = accrued + 1 where redemption_id = %L and sub_id = %L; set constraints all immediate', j1, A));
    perform pg_temp.jok('T12 soma das linhas diferente do pagamento: interest_lots_sum_mismatch', v_msg = 'interest_lots_sum_mismatch', v_msg);
  exception when others then perform pg_temp.jok('T12 ERRO INESPERADO', false, sqlerrm); end;

  -- T10 ordem e proteções
  begin
    v_msg := pg_temp.jerr(format('select public.partner_redemption_create(%L::jsonb)', jsonb_build_object('series_id', S, 'investor_id', I, 'quantity', 1, 'date', '2026-02-15')::text));
    perform pg_temp.jok('T10 resgate comum antes de um pagamento de juros: redemption_before_interest', v_msg = 'redemption_before_interest', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_interest_create(%L::jsonb)', jsonb_build_object('series_id', S, 'investor_id', I, 'date', '2026-02-01')::text));
    perform pg_temp.jok('T10 juros com data antes do último evento: date_before_last_event', v_msg = 'date_before_last_event', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_interest_create(%L::jsonb)', jsonb_build_object('series_id', S, 'investor_id', I, 'date', '2026-06-01')::text));
    perform pg_temp.jok('T10 juros no mesmo dia de um resgate comum já existente: date_before_last_event', v_msg = 'date_before_last_event', v_msg);
    v_msg := pg_temp.jerr(format('update public.debenture_subscriptions set quantity = quantity + 1 where id = %L', A)); perform pg_temp.jok('T10 alterar quantidade do aporte tocado: lot_has_interest', v_msg = 'lot_has_interest', v_msg);
    v_msg := pg_temp.jerr(format('update public.debenture_subscriptions set status = ''cancelled'' where id = %L', A)); perform pg_temp.jok('T10 cancelar o aporte tocado: lot_has_interest', v_msg = 'lot_has_interest', v_msg);
    v_msg := pg_temp.jerr(format('delete from public.debenture_subscriptions where id = %L', A)); perform pg_temp.jok('T10 apagar o aporte tocado: lot_has_interest', v_msg = 'lot_has_interest', v_msg);
    v_msg := pg_temp.jerr(format('update public.debenture_subscriptions set commission_amount = 0 where id = %L', A)); perform pg_temp.jok('T10 campo sem efeito no rendimento (comissão) continua editável', v_msg = 'sem erro', v_msg);
    v_msg := pg_temp.jerr(format('insert into public.debenture_subscriptions select (jsonb_populate_record(null::public.debenture_subscriptions, to_jsonb(m) || jsonb_build_object(''id'', gen_random_uuid(), ''funder_id'', %L, ''series_id'', %L, ''investor_id'', %L, ''quantity'', 1, ''unit_price'', 1000, ''amount'', 1000, ''requested_amount'', 1000, ''status'', ''paid'', ''pay_date'', date ''2026-02-15'', ''created_at'', timestamptz ''2026-02-15 12:00+00'', ''commission_amount'', 0, ''commission_kind'', null, ''commission_value'', null, ''originator_id'', null))).* from public.debenture_subscriptions m where m.id = %L', F, S, I, MB));
    perform pg_temp.jok('T16 aporte pago novo com data anterior ao último juros: sub_before_interest', v_msg = 'sub_before_interest', v_msg);
    v_msg := pg_temp.jerr(format('update public.debenture_valuations set unit_price = unit_price + 1 where series_id = %L and on_date = date ''2026-03-01''', S)); perform pg_temp.jok('T16 alterar P.U. de data até o juros: pu_locked_by_interest', v_msg = 'pu_locked_by_interest', v_msg);
    v_msg := pg_temp.jerr(format('delete from public.debenture_valuations where series_id = %L and on_date = date ''2026-02-01''', S)); perform pg_temp.jok('T16 apagar P.U. de data até o juros: pu_locked_by_interest', v_msg = 'pu_locked_by_interest', v_msg);
    v_msg := pg_temp.jerr(format('insert into public.debenture_valuations (series_id, on_date, unit_price) values (%L, date ''2026-02-10'', 1050)', S)); perform pg_temp.jok('T16 inserir P.U. em data até o juros: pu_locked_by_interest', v_msg = 'pu_locked_by_interest', v_msg);
    v_msg := pg_temp.jerr(format('insert into public.debenture_valuations (series_id, on_date, unit_price) values (%L, date ''2030-01-01'', 2000); delete from public.debenture_valuations where series_id = %L and on_date = date ''2030-01-01''', S, S)); perform pg_temp.jok('T16 P.U. posterior a todos os juros continua livre', v_msg = 'sem erro', v_msg);
    v_msg := pg_temp.jerr(format('update public.debenture_valuations set unit_price = unit_price where series_id = %L and on_date = date ''2026-03-01''', S)); perform pg_temp.jok('T16 regravar o mesmo P.U. (sem mudança) não é recusado', v_msg = 'sem erro', v_msg);
    v_msg := pg_temp.jerr(format('update public.debenture_series set indexer = ''cdi_plus'' where id = %L', S)); perform pg_temp.jok('T16 trocar indexador de série com juros: series_has_interest', v_msg = 'series_has_interest', v_msg);
    v_msg := pg_temp.jerr(format('update public.debenture_series set individual_accrual = false where id = %L', S)); perform pg_temp.jok('T16 desligar rendimento individual de série com juros: series_has_interest', v_msg = 'series_has_interest', v_msg);
    v_msg := pg_temp.jerr(format('update public.debenture_series set rate = rate where id = %L', S)); perform pg_temp.jok('T16 salvar série sem mudar o que define o cálculo continua livre', v_msg = 'sem erro', v_msg);
    perform pg_temp.jok('T16 boletim de resgate recusa pagamento de juros (definição)', pg_get_functiondef('public.partner_boletim_text(text,uuid)'::regprocedure) like '%interest_no_boletim%');
    v_msg := pg_temp.jerr(format('select public.partner_boletim_text(''resgate'', %L)', j1)); perform pg_temp.jok('T16 partner_boletim_text em juros: interest_no_boletim (ou tabela de modelos ausente no teste local)', v_msg = 'interest_no_boletim' or v_msg like '%fund_contract_templates%', v_msg);
  exception when others then perform pg_temp.jok('T10 ERRO INESPERADO', false, sqlerrm); end;

  -- T9 editar, cancelar e excluir: só o último evento do par
  begin
    v_msg := pg_temp.jerr(format('select public.partner_redemption_delete(%L)', j3)); perform pg_temp.jok('T9 excluir o juros de 01/05 com resgate comum de 01/06 depois: not_last_event', v_msg = 'not_last_event', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_interest_update(%L::jsonb)', jsonb_build_object('id', j3, 'date', '2026-05-01', 'amount', 1000)::text)); perform pg_temp.jok('T9 editar o juros de 01/05 com evento depois: not_last_event', v_msg = 'not_last_event', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_redemption_delete(%L)', j1)); perform pg_temp.jok('T9 excluir o juros de 01/03 (há posteriores): not_last_event', v_msg = 'not_last_event', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_redemption_update(%L::jsonb)', jsonb_build_object('id', (select id from public.debenture_redemptions where series_id = S and investor_id = I and kind = 'resgate' limit 1), 'quantity', 4)::text));
    perform pg_temp.jok('T9 resgate comum de 01/06 pode ser editado (não há juros depois dele)', v_msg = 'sem erro', v_msg);
    perform public.partner_redemption_update(jsonb_build_object('id', rr, 'quantity', 5));
    r := public.partner_redemption_delete(rr); perform pg_temp.jok('T9 excluir o resgate comum de 01/06', (r->>'ok')::boolean);
    c := public.partner_interest_update(jsonb_build_object('id', j3, 'date', '2026-05-01', 'amount', 1000));
    set constraints all immediate; set constraints all deferred;
    perform pg_temp.jok('T9 editar o juros de 01/05 para valor parcial 1.000,00: linhas refeitas, soma = valor', pg_temp.jeq((select sum(gain_paid) from public.debenture_redemption_lots where redemption_id = j3), 1000) and pg_temp.jeq((select gross from public.debenture_redemptions where id = j3), 1000)
      and pg_temp.jeq((select net from public.debenture_redemptions where id = j3), (c->>'net')::numeric), c::text);
    r := public.partner_redemption_delete(j3);
    set constraints all immediate; set constraints all deferred;
    c := public.partner_position_card(S, I, date '2026-05-01');
    perform pg_temp.jok('T9 excluído o juros de 01/05: disponível em 01/05 volta a 3.255,00 e a posição volta a 24.255,00', pg_temp.jeq((c->>'accrued')::numeric, 3255) and pg_temp.jeq((c->>'value')::numeric, 24255), c::text);
    perform public._acct_sync(F);
    perform pg_temp.jok('T9 _acct_sync remove o jur: de 01/05', not exists (select 1 from public.acct_entries where funder_id = F and source = 'jur:' || j3) and exists (select 1 from public.acct_entries where funder_id = F and source = 'jur:' || j2));
    perform pg_temp.jok('T9 valorizações refeitas sem negativo', not exists (select 1 from public.acct_entries e join public.acct_lines l on l.entry_id = e.id join public.acct_accounts a on a.id = l.account_id where e.funder_id = F and e.source like 'val:' || S || ':%' and a.system_key = 'serval:' || S and l.credit > l.debit));
    r := public.partner_redemption_delete(j2); r := public.partner_redemption_delete(j1);
    set constraints all immediate; set constraints all deferred;
    perform pg_temp.jok('T9 apagando os pagamentos do mais novo ao mais antigo, não sobra linha filha nem juros', (select count(*) from public.debenture_redemption_lots l join public.debenture_redemptions x on x.id = l.redemption_id where x.series_id = S) = 0
      and (select count(*) from public.debenture_redemptions where series_id = S) = 0);
    c := public.partner_position_card(S, I, date '2026-03-01');
    perform pg_temp.jok('T9 sem pagamentos: rendimento de 01/03 volta a 3.200,00', pg_temp.jeq((c->>'accrued')::numeric, 3200), c::text);
  exception when others then perform pg_temp.jok('T9 ERRO INESPERADO', false, sqlerrm); end;

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  -- T11 séries não suportadas
  begin
    update public.debenture_series set individual_accrual = false where id = S;
    c := public.partner_interest_preview(S, I, date '2026-03-01'); perform pg_temp.jok('T11 sem individual_accrual: supported false, series_not_supported', (c->>'supported')::boolean = false and c->>'reason' = 'series_not_supported', c::text);
    v_msg := pg_temp.jerr(format('select public.partner_interest_create(%L::jsonb)', jsonb_build_object('series_id', S, 'investor_id', I, 'date', '2026-03-01')::text)); perform pg_temp.jok('T11 create em série não suportada: series_not_supported', v_msg = 'series_not_supported', v_msg);
    update public.debenture_series set individual_accrual = true, indexer = 'period' where id = S;
    c := public.partner_interest_preview(S, I, date '2026-03-01'); perform pg_temp.jok('T11 indexador period: series_not_supported', c->>'reason' = 'series_not_supported', c::text);
    update public.debenture_series set indexer = 'pre', early_redemption = false where id = S;
    c := public.partner_interest_preview(S, I, date '2026-03-01'); perform pg_temp.jok('T11 sem resgate antecipado antes do vencimento: early_redemption_blocked', c->>'reason' = 'early_redemption_blocked', c::text);
    c := public.partner_position_card(S, I, date '2026-03-01'); perform pg_temp.jok('T11 cartão informa interest_supported false e o motivo', (c->>'interest_supported')::boolean = false and c->>'reason' = 'early_redemption_blocked', c::text);
    update public.debenture_series set early_redemption = true where id = S;
    c := public.partner_interest_preview(S, I, date '2026-03-10'); perform pg_temp.jok('T11 sem P.U. gravado na data: pu_missing_on_date', c->>'reason' = 'pu_missing_on_date', c::text);
    v_msg := pg_temp.jerr(format('select public.partner_interest_create(%L::jsonb)', jsonb_build_object('series_id', S, 'investor_id', I, 'date', (public._today_br() + 1)::text)::text)); perform pg_temp.jok('T11 data futura: date_in_future', v_msg = 'date_in_future', v_msg);
    update public.debenture_series set maturity = date '2026-02-20' where id = S;
    c := public.partner_interest_preview(S, I, date '2026-03-01'); perform pg_temp.jok('T11 data depois do vencimento: series_matured', c->>'reason' = 'series_matured', c::text);
    update public.debenture_series set maturity = date '2027-12-31' where id = S;
    perform pg_temp.jok('T11 sem aportes na data: no_position', pg_temp.jerr(format('select public._interest_calc(%L, %L, date ''2026-01-01'', null)', S, IY)) = 'no_position');
  exception when others then perform pg_temp.jok('T11 ERRO INESPERADO', false, sqlerrm); end;

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  -- T13 segurança
  begin
    perform pg_temp.jok('T13 internas sem execute para anon e authenticated', not exists (select 1 from pg_proc p where p.oid in ('public._lot_pu_of(uuid,date)'::regprocedure, 'public._lot_bases(uuid)'::regprocedure, 'public._interest_series_check(uuid,date)'::regprocedure,
        'public._interest_lots(uuid,uuid,date)'::regprocedure, 'public._interest_calc(uuid,uuid,date,numeric,uuid)'::regprocedure, 'public._redemption_lot_guard()'::regprocedure, 'public._interest_sum_guard()'::regprocedure, 'public._sub_lot_guard()'::regprocedure)
        and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') or p.proacl is null or exists (select 1 from aclexplode(p.proacl) ac where ac.grantee = 0))));
    perform pg_temp.jok('T13 RPCs novas: authenticated executa, anon não, sem PUBLIC', (select bool_and(has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and p.proacl is not null and not exists (select 1 from aclexplode(p.proacl) ac where ac.grantee = 0))
        from pg_proc p where p.oid in ('public.partner_interest_preview(uuid,uuid,date,numeric)'::regprocedure, 'public.partner_interest_create(jsonb)'::regprocedure, 'public.partner_interest_update(jsonb)'::regprocedure, 'public.partner_position_card(uuid,uuid,date)'::regprocedure)));
    perform pg_temp.jok('T13 tabela filha: RLS ligado, sem política, sem acesso de anon/authenticated', (select relrowsecurity from pg_class where oid = 'public.debenture_redemption_lots'::regclass) and not exists (select 1 from pg_policies where tablename = 'debenture_redemption_lots')
      and not has_table_privilege('anon', 'public.debenture_redemption_lots', 'select') and not has_table_privilege('authenticated', 'public.debenture_redemption_lots', 'select') and not has_table_privilege('authenticated', 'public.debenture_redemption_lots', 'insert'));
    perform pg_temp.jok('T13 anon: portal_investor_view com token inválido devolve nulo', public.portal_investor_view('token-que-nao-existe') is null);
    -- usuário sem papel no fundo
    perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('request.jwt.claim.sub', (select (current_setting('request.jwt.claims')::jsonb->>'sub')), true);
    v_msg := pg_temp.jerr(format('select public.partner_interest_preview(%L, %L, date ''2026-03-01'')', S, I)); perform pg_temp.jok('T13 sem papel: prévia recusada', v_msg <> 'sem erro', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_interest_create(%L::jsonb)', jsonb_build_object('series_id', S, 'investor_id', I, 'date', '2026-03-01')::text)); perform pg_temp.jok('T13 sem papel: criar recusado', v_msg <> 'sem erro', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_interest_update(%L::jsonb)', jsonb_build_object('id', gen_random_uuid())::text)); perform pg_temp.jok('T13 sem papel: editar recusado', v_msg <> 'sem erro', v_msg);
    v_msg := pg_temp.jerr(format('select public.partner_position_card(%L, %L)', S, I)); perform pg_temp.jok('T13 sem papel: cartão recusado', v_msg <> 'sem erro', v_msg);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', U, 'role', 'authenticated', 'aal', 'aal2')::text, true); perform set_config('request.jwt.claim.sub', U::text, true);
    if current_setting('juros.other_series') !~ '^<' then
      v_msg := pg_temp.jerr(format('select public.partner_interest_preview(%L, %L, date ''2026-03-01'')', current_setting('juros.other_series')::uuid, I)); perform pg_temp.jok('T13 série de outro fundo: not_found', v_msg = 'not_found', v_msg);
      v_msg := pg_temp.jerr(format('select public.partner_interest_create(%L::jsonb)', jsonb_build_object('series_id', current_setting('juros.other_series'), 'investor_id', I, 'date', '2026-03-01')::text)); perform pg_temp.jok('T13 criar em série de outro fundo: not_found', v_msg = 'not_found', v_msg);
    else perform pg_temp.jok('T13 série de outro fundo', true, 'PULADO (ids não preenchidos)'); end if;
    -- entradas maliciosas: nada é gravado
    for v_msg in select unnest(array['NaN', 'Infinity', '-5', 'abc', '1,5', '1; drop table x', '''', '0', '0.001']) loop
      c2 := to_jsonb(pg_temp.jerr(format('select public.partner_interest_create(%L::jsonb)', jsonb_build_object('series_id', S, 'investor_id', I, 'date', '2026-03-01', 'amount', v_msg)::text)));
      perform pg_temp.jok('T13 amount malicioso [' || v_msg || ']: invalid_amount', c2 = '"invalid_amount"', c2 #>> '{}');
    end loop;
    for v_msg in select unnest(array['2026-02-30', 'xx', '2026-13-01', '2026-03-01x']) loop
      c2 := to_jsonb(pg_temp.jerr(format('select public.partner_interest_create(%L::jsonb)', jsonb_build_object('series_id', S, 'investor_id', I, 'date', v_msg)::text)));
      perform pg_temp.jok('T13 data inválida [' || v_msg || ']: invalid_date', c2 = '"invalid_date"', c2 #>> '{}');
    end loop;
    perform pg_temp.jok('T13 nada foi gravado pelas entradas inválidas', (select count(*) from public.debenture_redemptions where series_id = S) = 0);
  exception when others then perform pg_temp.jok('T13 ERRO INESPERADO', false, sqlerrm); end;

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  -- Leitores com um pagamento de juros presente (recria J1 em 01/03 e lê as telas)
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('sub', U, 'role', 'authenticated', 'aal', 'aal2')::text, true); perform set_config('request.jwt.claim.sub', U::text, true);
    r := public.partner_interest_create(jsonb_build_object('series_id', S, 'investor_id', I, 'date', '2026-03-01')); j1 := (r->>'id')::uuid;
    set constraints all immediate; set constraints all deferred;
    perform pg_temp.jok('Leitor Tesouraria: item "Pagamento de juros · ..." com valor líquido', exists (select 1 from public._treasury_items(F) t where t.ref_id = j1 and t.kind = 'resgate' and t.label like 'Pagamento de juros · %' and pg_temp.jeq(t.amount, 2428.85)));
    perform pg_temp.jok('Leitor subs_list: cur_pu do aporte A em hoje usa a base nova e interest_paid = 2.100,00', exists (select 1 from jsonb_array_elements(public.partner_subs_list()) e where (e->>'id')::uuid = A and pg_temp.jeq((e->>'interest_paid')::numeric, 2100)
      and pg_temp.jeq((e->>'cur_pu')::numeric, public._lot_pu_of(A, public._today_br()))));
    perform pg_temp.jok('Leitor _positions: chaves novas interest_paid, last_interest_date, accrued; valor de hoje', exists (select 1 from jsonb_array_elements(public._positions(F, I)) e where e ? 'interest_paid' and e ? 'last_interest_date' and e ? 'accrued' and pg_temp.jeq((e->>'interest_paid')::numeric, 3200)));
    perform pg_temp.jok('Leitor fund_summary: interest_paid inclui o pagamento', (public.partner_fund_summary()->>'interest_paid')::numeric >= 3200);
    perform pg_temp.jok('Leitor position_detail: kind do juros', exists (select 1 from jsonb_array_elements(public.partner_position_detail(I, S)->'redemptions') e where (e->>'id')::uuid = j1 and e->>'kind' = 'juros'));
    perform pg_temp.jok('Leitor cashflow roda (juros nunca pendente)', jsonb_typeof(public.partner_cashflow(date '2026-03-01', date '2026-03-31')) = 'array');
    perform pg_temp.jok('Leitor portal/invest: chave kind nas redemptions (verificado pela definição)', pg_get_functiondef('public.portal_investor_view(text)'::regprocedure) like '%''kind'', r.kind%' and pg_get_functiondef('public.invest_portfolio()'::regprocedure) like '%''kind'', r.kind%');
  exception when others then perform pg_temp.jok('Leitores ERRO INESPERADO', false, sqlerrm); end;

  ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  -- T15 desempenho (informativo; a meta de produção é medida lá, no fundo grande)
  begin
    v_t := clock_timestamp(); perform public._acct_sync(F); v_ms := extract(milliseconds from clock_timestamp() - v_t);
    perform pg_temp.jok('T15 (informativo) _acct_sync do fundo com 1 pagamento de juros: ' || round(v_ms) || ' ms (meta 2.000 ms no fundo grande; comparar com a medição ANTES da migração)', true);
    v_t := clock_timestamp(); for kk in 1..20 loop perform public._interest_calc(S, I, date '2026-04-01'); end loop; v_ms := extract(milliseconds from clock_timestamp() - v_t) / 20;
    perform pg_temp.jok('T15 (informativo) _interest_calc: ' || round(v_ms, 1) || ' ms por chamada com 2 aportes (meta p95 300 ms com 200 aportes: medir com explain analyze)', true);
  exception when others then perform pg_temp.jok('T15 ERRO INESPERADO', false, sqlerrm); end;

  update public.funders set acct_start = v_old_start where id = F;
end $juros$;

-- relatório final (a exceção desfaz tudo; nada fica gravado)
do $rel$
declare v_txt text; v_fail int;
begin
  select count(*) filter (where not ok), string_agg(case when ok then 'OK     ' else 'FALHOU ' end || t || coalesce('  [' || d || ']', ''), E'\n' order by n) into v_fail, v_txt from pg_temp.jres;
  raise exception E'RESULTADO DOS TESTES DE JUROS: % verificações, % falhas\n%', (select count(*) from pg_temp.jres), v_fail, v_txt;
end $rel$;
