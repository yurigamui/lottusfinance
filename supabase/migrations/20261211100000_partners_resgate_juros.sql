-- Partners · Debêntures: pagamento só dos juros (pagar o rendimento e manter as debêntures) · Seção 1 (banco de dados) do lote 6.
-- APLICADA em produção em 09/12/2026 com OK explícito do Yuri (conferência pós-aplicação: 29 resgates intactos, 0 juros, RLS ligado, grants corretos, _lot_pu_of = _lot_pu em todos os aportes pagos). Reversão: supabase/rollback/20261211_resgate_juros_reverter.sql.
-- Especificação: docs/agente/partners/spec-resgate-juros.md · desenho: docs/agente/partners/desenho-resgate-juros.md · testes: scripts/partners-local/_juros_test.sql.
--
-- PROBLEMA
--   Hoje o investidor só consegue sacar vendendo debêntures (resgate por quantidade). Não existe como pagar apenas o rendimento acumulado e manter a posição.
-- CAUSA
--   O rendimento de cada aporte é sempre P.U.(data) / P.U.(data do aporte) x P.U. do aporte (_lot_pu): não há "base" que recomece depois de um pagamento, a quantidade
--   de debêntures é a única coisa que baixa (debenture_redemptions.quantity > 0) e o IR/IOF só são calculados sobre resgate de quantidade.
-- O QUE MUDA (decisões do Yuri de 09/12/2026: pagar o rendimento e manter as debêntures; juros seguem a regra de resgate antecipado da série;
--   só o último pagamento de juros de cada investidor/série pode ser editado ou excluído; texto do boletim de juros fica [preencher])
--   1) debenture_redemptions ganha kind ('resgate' | 'juros'). Juros: quantity 0, cost 0, unit_price nulo, gain = gross, sempre 'paid'. O CHECK quantity > 0 passa a valer só para resgate.
--      Índice único (série, investidor, dia) para juros = idempotência do duplo clique.
--   2) Tabela nova debenture_redemption_lots (uma linha por aporte tocado): rendimento pago, IOF, IR, idade e base_unit_after = valor por debênture logo depois do pagamento.
--      RLS ligado, sem política, sem acesso direto (só funções SECURITY DEFINER). Gatilhos: forma da linha, soma = pagamento (deferido) e aporte tocado não muda (lot_has_interest).
--   3) _lot_pu NÃO muda. Os chamadores passam o par (data do último pagamento <= data, base_unit_after) em vez de (data do aporte, P.U. do aporte):
--      _lot_pu_of (por aporte) e _lot_bases (em lote). Chamadores trocados: _acct_alloc, _acct_post_val, _position_value, _redemption_calc, partner_subs_list (os únicos de produção).
--   4) Quantidade: _position_qty, _position_value, _redemption_calc e _acct_alloc só somam resgates comuns (kind = 'resgate').
--   5) Contabilidade: _acct_alloc devolve também uma linha por aporte pago em juros (qty 0, val = rendimento pago), o que mantém o ganho acumulado contínuo
--      (sem desvalorização no dia do pagamento); _acct_sync lança jur:<id> (D Debêntures por aporte / C IR retido / C IOF retido / C Resgates a pagar) e o inclui em _valid.
--   6) RPCs novas: partner_interest_preview, partner_interest_create, partner_interest_update, partner_position_card (authenticated). Internas: _lot_pu_of, _lot_bases,
--      _interest_series_check, _interest_lots, _interest_calc (service_role). Erros por código (ver partner_interest_*).
--   7) Alteradas só para reconhecer o tipo: partner_redemption_update (barra juros e resgate anterior a juros), partner_redemption_delete (só o último evento),
--      partner_redemptions_list, partner_position_detail, partner_fund_summary (interest_paid), partner_cashflow, _treasury_items (rótulo), _acct_src_party, partner_acct_entry_list,
--      _positions (chaves novas interest_paid, last_interest_date, accrued), invest_portfolio e portal_investor_view (chave kind).
--   Resgates comuns: mesmo resultado de antes (sem pagamento de juros, _lot_pu_of devolve _lot_pu com o par original). Provar com o teste T14.
-- REGRAS: IR regressivo (22,5/20/17,5/15%) e IOF (30 dias) sobre 100% do valor pago, pela idade do aporte ORIGINAL; isenção de série isenta + pessoa física, iguais às de _redemption_calc.
--   Série aceita juros só se kind = 'debenture', individual_accrual, pu_updates, indexador diferente de 'period', P.U. gravado na data, e as regras de vencimento/resgate antecipado.
-- FORA DESTA MIGRAÇÃO: boletim de juros (partner_boletim_text), travas de P.U. retroativo (pu_locked_by_interest), partner_treasury_* , telas. Ver docs/agente/partners/nota-construcao-resgate-juros-banco.md.
--
-- ANTES DE APLICAR (conferir, só leitura): (a) o bloco 0 aborta se as funções/constraints não forem as lidas em 09/12/2026; (b) _lot_pu de produção = a da seção "base" do desenho;
--   (c) partner_positions (não lida) deve repassar as chaves de _positions; (d) partner_treasury_pay/list/undo e partner_boletim_text (não lidas) tratam o item 'resgate' sem dividir por quantity;
--   (e) funder_changes.action aceita 'interest_created' e 'interest_updated' (sem CHECK de lista).
-- Esta migração NÃO é idempotente (a primeira execução altera funções por substituição exata; repetir falha de propósito no bloco 0). Não contém BEGIN/COMMIT:
-- para provar sem gravar, rodar dentro de uma transação revertida (begin; \i este-arquivo; \i _juros_test.sql; rollback;).

-- 0) Conferência do estado esperado de produção (aborta com mensagem clara se algo estiver diferente do lido em 09/12/2026) ------------------------
do $$
declare v_n int; v_fn text;
begin
  if to_regclass('public.debenture_redemptions') is null or to_regclass('public.debenture_subscriptions') is null or to_regclass('public.debenture_series') is null then
    raise exception 'pre_check: tabelas de debêntures não encontradas';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'debenture_redemptions' and column_name = 'kind') then
    raise exception 'pre_check: debenture_redemptions.kind já existe (migração já aplicada?)';
  end if;
  foreach v_fn in array array['public._lot_pu(uuid,date,numeric,date)', 'public._acct_alloc(uuid)', 'public._acct_post_val(uuid,uuid,date,date,uuid)', 'public._acct_sync(uuid)',
      'public._position_qty(uuid,uuid,date,uuid)', 'public._position_value(uuid,uuid,date)', 'public._positions(uuid,uuid)', 'public._redemption_calc(uuid,uuid,numeric,date,uuid)',
      'public._acct_src_party(uuid,text)', 'public._treasury_items(uuid)', 'public.partner_redemption_create(jsonb)', 'public.partner_redemption_update(jsonb)', 'public.partner_redemption_delete(uuid)',
      'public.partner_redemptions_list()', 'public.partner_subs_list()', 'public.partner_position_detail(uuid,uuid)', 'public.partner_fund_summary()', 'public.partner_cashflow(date,date)',
      'public.invest_portfolio()', 'public.portal_investor_view(text)', 'public.partner_acct_entry_list(integer)', 'public.partner_boletim_text(text,uuid)'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  select count(*) into v_n from pg_constraint where conrelid = 'public.debenture_redemptions'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) = 'CHECK ((quantity > (0)::numeric))';
  if v_n <> 1 then raise exception 'pre_check: esperava exatamente 1 CHECK (quantity > 0) em debenture_redemptions, achei %', v_n; end if;
end $$;

-- 1) debenture_redemptions: tipo do lançamento (resgate | juros) -------------------------------------------------------------------------------
alter table public.debenture_redemptions add column kind text not null default 'resgate';
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.debenture_redemptions'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) = 'CHECK ((quantity > (0)::numeric))' loop
    execute format('alter table public.debenture_redemptions drop constraint %I', c);
  end loop;
end $$;
alter table public.debenture_redemptions add constraint debenture_redemptions_kind_check check (kind in ('resgate', 'juros'));
-- Forma de cada tipo. Resgate: igual ao CHECK antigo (quantity > 0). Juros: quantidade 0, custo 0, sem P.U., ganho = bruto > 0, sempre pago (nasce pago, como o resgate).
alter table public.debenture_redemptions add constraint debenture_redemptions_kind_shape check (
  (kind = 'resgate' and quantity > 0)
  or (kind = 'juros' and quantity = 0 and cost = 0 and unit_price is null and gross > 0 and gain = gross and status = 'paid' and pay_date is not null));
-- um pagamento de juros por investidor, série e dia (também é a idempotência do duplo clique)
create unique index debenture_redemptions_juros_dia_uq on public.debenture_redemptions (series_id, investor_id, pay_date) where kind = 'juros' and status <> 'cancelled';

-- 2) Detalhe por aporte do pagamento de juros ("recomeço do rendimento") -------------------------------------------------------------------------
create table public.debenture_redemption_lots (
  id uuid primary key default gen_random_uuid(),
  redemption_id uuid not null references public.debenture_redemptions (id) on delete cascade,
  funder_id uuid not null references public.funders (id),
  sub_id uuid not null references public.debenture_subscriptions (id) on delete restrict,
  qty_at numeric not null check (qty_at > 0),
  pu_before numeric(24,12) not null,
  accrued numeric(14,2) not null check (accrued >= 0),
  gain_paid numeric(14,2) not null check (gain_paid > 0 and gain_paid <= accrued),
  iof numeric(14,2) not null default 0 check (iof >= 0),
  ir numeric(14,2) not null default 0 check (ir >= 0),
  age_days int not null check (age_days >= 0),
  base_unit_after numeric(24,12) not null check (base_unit_after > 0),   -- valor por debênture logo depois do pagamento = nova base do rendimento a partir de pay_date
  created_at timestamptz not null default now(),
  unique (redemption_id, sub_id));
create index debenture_redemption_lots_sub_idx on public.debenture_redemption_lots (sub_id);
create index debenture_redemption_lots_funder_idx on public.debenture_redemption_lots (funder_id);
-- unit_price passa a aceitar nulo (juros não têm P.U.: quantidade 0); o estado anterior fica no comentário da tabela nova, para o rollback restaurar
do $$ begin
  execute format('comment on table public.debenture_redemption_lots is %L', 'unit_price_era_not_null=' || coalesce((select (c.is_nullable = 'NO')::text from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'debenture_redemptions' and c.column_name = 'unit_price'), 'false'));
end $$;
alter table public.debenture_redemptions alter column unit_price drop not null;
alter table public.debenture_redemption_lots enable row level security;   -- sem política: leitura e escrita só por função SECURITY DEFINER
revoke all on table public.debenture_redemption_lots from public, anon, authenticated;

-- 3) Travas no banco (barram escrita direta que quebraria a conta) -----------------------------------------------------------------------------
-- 3a) a linha filha só existe para pagamento de juros, do mesmo fundo, e para aporte do mesmo fundo, série e investidor
create or replace function public._redemption_lot_guard() returns trigger language plpgsql set search_path to '' as $function$
declare r public.debenture_redemptions;
begin
  select * into r from public.debenture_redemptions where id = new.redemption_id;
  if not found or r.kind <> 'juros' or r.funder_id <> new.funder_id then raise exception 'interest_lot_invalid'; end if;
  if not exists (select 1 from public.debenture_subscriptions b where b.id = new.sub_id and b.funder_id = r.funder_id and b.series_id = r.series_id and b.investor_id = r.investor_id) then
    raise exception 'interest_lot_invalid';
  end if;
  return new;
end $function$;
create trigger debenture_redemption_lots_guard before insert or update on public.debenture_redemption_lots for each row execute function public._redemption_lot_guard();

-- 3b) a soma das linhas filhas fecha com o pagamento (verificada no fim da transação: apagar e refazer as linhas, na edição, é permitido)
create or replace function public._interest_sum_guard() returns trigger language plpgsql set search_path to '' as $function$
declare v_id uuid; r public.debenture_redemptions; gp numeric; i numeric; t numeric;
begin
  if tg_table_name = 'debenture_redemptions' then v_id := new.id;
  elsif tg_op = 'DELETE' then v_id := old.redemption_id;
  else v_id := new.redemption_id; end if;
  select * into r from public.debenture_redemptions where id = v_id and kind = 'juros';
  if not found then return null; end if;
  select coalesce(sum(gain_paid), 0), coalesce(sum(iof), 0), coalesce(sum(ir), 0) into gp, i, t from public.debenture_redemption_lots where redemption_id = v_id;
  if gp <> r.gross or i <> r.iof or t <> r.ir then raise exception 'interest_lots_sum_mismatch'; end if;
  return null;
end $function$;
create constraint trigger debenture_redemption_lots_sum after insert or update or delete on public.debenture_redemption_lots deferrable initially deferred for each row execute function public._interest_sum_guard();
create constraint trigger debenture_redemptions_juros_sum after insert or update of gross, iof, ir on public.debenture_redemptions deferrable initially deferred for each row when (new.kind = 'juros') execute function public._interest_sum_guard();

-- 3c) aporte tocado por pagamento de juros não muda de valor, quantidade, data, status, série ou investidor, e não é apagado.
--     Aporte pago NOVO (ou alterado) com data igual ou anterior ao último juros pago do par (série, investidor) é recusado: reordenaria a fila FIFO.
create or replace function public._sub_lot_guard() returns trigger language plpgsql set search_path to '' as $function$
declare v_chk boolean := false;
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.debenture_redemption_lots l where l.sub_id = old.id) then raise exception 'lot_has_interest'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if (new.quantity, new.unit_price, new.amount, new.pay_date, new.status, new.series_id, new.investor_id, new.funder_id)
         is distinct from (old.quantity, old.unit_price, old.amount, old.pay_date, old.status, old.series_id, old.investor_id, old.funder_id) then
      if exists (select 1 from public.debenture_redemption_lots l where l.sub_id = old.id) then raise exception 'lot_has_interest'; end if;
      v_chk := (new.quantity, new.pay_date, new.status, new.series_id, new.investor_id) is distinct from (old.quantity, old.pay_date, old.status, old.series_id, old.investor_id);
    end if;
  else
    v_chk := true;
  end if;
  if v_chk and new.status = 'paid' then
    perform pg_advisory_xact_lock(hashtextextended('interest:' || new.series_id::text || ':' || new.investor_id::text, 0));
    if exists (select 1 from public.debenture_redemptions x where x.series_id = new.series_id and x.investor_id = new.investor_id and x.kind = 'juros' and x.status = 'paid'
                  and x.pay_date >= coalesce(new.pay_date, new.created_at::date)) then
      raise exception 'sub_before_interest';
    end if;
  end if;
  return new;
end $function$;
create trigger debenture_subscriptions_lot_guard before insert or update or delete on public.debenture_subscriptions for each row execute function public._sub_lot_guard();

-- 3d) P.U. gravado em data igual ou anterior a um juros pago não pode ser criado, alterado nem apagado (a base do rendimento depende dele)
create or replace function public._val_interest_guard() returns trigger language plpgsql set search_path to '' as $function$
declare v_d date; v_s uuid;
begin
  if tg_op = 'INSERT' then v_s := new.series_id; v_d := new.on_date;
  elsif tg_op = 'DELETE' then v_s := old.series_id; v_d := old.on_date;
  else
    if (new.series_id, new.on_date, new.unit_price) is not distinct from (old.series_id, old.on_date, old.unit_price) then return new; end if;
    v_s := old.series_id; v_d := least(old.on_date, new.on_date);
  end if;
  if exists (select 1 from public.debenture_redemptions x where x.series_id = v_s and x.kind = 'juros' and x.status = 'paid' and x.pay_date >= v_d)
     or (tg_op = 'UPDATE' and new.series_id <> old.series_id and exists (select 1 from public.debenture_redemptions x where x.series_id = new.series_id and x.kind = 'juros' and x.status = 'paid' and x.pay_date >= v_d)) then
    raise exception 'pu_locked_by_interest';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $function$;
create trigger debenture_valuations_interest_guard before insert or update or delete on public.debenture_valuations for each row execute function public._val_interest_guard();

-- 3e) série com juros pago não troca o que define como o rendimento é calculado
create or replace function public._series_interest_guard() returns trigger language plpgsql set search_path to '' as $function$
begin
  if (new.kind, new.indexer, coalesce(new.individual_accrual, false), coalesce(new.pu_updates, false)) is distinct from (old.kind, old.indexer, coalesce(old.individual_accrual, false), coalesce(old.pu_updates, false))
     and exists (select 1 from public.debenture_redemptions x where x.series_id = old.id and x.kind = 'juros' and x.status = 'paid') then
    raise exception 'series_has_interest';
  end if;
  return new;
end $function$;
create trigger debenture_series_interest_guard before update on public.debenture_series for each row execute function public._series_interest_guard();
revoke execute on function public._val_interest_guard(), public._series_interest_guard() from public, anon, authenticated;
revoke execute on function public._redemption_lot_guard(), public._interest_sum_guard(), public._sub_lot_guard() from public, anon, authenticated;

-- 4) Funções internas novas -----------------------------------------------------------------------------------------------------------------
-- 4a) valor por debênture de UM aporte em p_asof, já considerando o último pagamento de juros <= p_asof (a fórmula de _lot_pu não muda: só o par data/base)
create or replace function public._lot_pu_of(p_sub uuid, p_asof date) returns numeric language sql stable security definer set search_path to '' as $function$
  select public._lot_pu(b.series_id, coalesce(j.pay_date, coalesce(b.pay_date, b.created_at::date)), coalesce(j.base_unit_after, b.unit_price), p_asof)
    from public.debenture_subscriptions b
    left join lateral (select x.pay_date, l.base_unit_after from public.debenture_redemption_lots l join public.debenture_redemptions x on x.id = l.redemption_id
                        where l.sub_id = b.id and x.kind = 'juros' and x.status = 'paid' and x.pay_date is not null and x.pay_date <= p_asof
                        order by x.pay_date desc limit 1) j on true
   where b.id = p_sub;
$function$;

-- 4b) todas as bases do fundo em lote (contabilidade). FILTRO DE STATUS IDÊNTICO ao das linhas de juros em _acct_alloc: kind = 'juros', status = 'paid', pay_date not null.
create or replace function public._lot_bases(p_funder uuid) returns table(sub_id uuid, from_date date, to_date date, base_unit numeric, red_id uuid)
 language sql stable security definer set search_path to '' as $function$
  select l.sub_id, x.pay_date, coalesce(lead(x.pay_date) over (partition by l.sub_id order by x.pay_date, x.id), 'infinity'::date), l.base_unit_after, x.id
    from public.debenture_redemption_lots l join public.debenture_redemptions x on x.id = l.redemption_id
   where x.funder_id = p_funder and x.kind = 'juros' and x.status = 'paid' and x.pay_date is not null;
$function$;

-- 4c) a série aceita pagamento de juros em p_date? Devolve null (aceita) ou o código do erro.
create or replace function public._interest_series_check(p_series uuid, p_date date) returns text language plpgsql stable security definer set search_path to '' as $function$
declare s public.debenture_series;
begin
  select * into s from public.debenture_series where id = p_series;
  if not found then return 'not_found'; end if;
  -- só debênture com rendimento por aporte (individual_accrual), P.U. atualizado e indexador que depende da data ('period' é um fator fixo sobre o P.U. do aporte: não dá para "zerar")
  if s.kind <> 'debenture' or not coalesce(s.individual_accrual, false) or not coalesce(s.pu_updates, false) or s.indexer = 'period' then return 'series_not_supported'; end if;
  if s.maturity is not null and p_date > s.maturity then return 'series_matured'; end if;
  if not s.early_redemption and (s.maturity is null or s.maturity > p_date) then return 'early_redemption_blocked'; end if;
  -- o P.U. da data precisa estar gravado (fim de semana: vale o de sexta). Sem isso a base nova ficaria ancorada num P.U. que ainda pode mudar.
  if not exists (select 1 from public.debenture_valuations v where v.series_id = p_series and v.on_date = p_date)
     and not (extract(isodow from p_date) >= 6 and exists (select 1 from public.debenture_valuations v where v.series_id = p_series and v.on_date between p_date - 2 and p_date)) then
    return 'pu_missing_on_date';
  end if;
  return null;
end $function$;

-- 4d) aportes do par (série, investidor) com quantidade restante na data, FIFO igual ao de _acct_alloc (data, created_at, id); só resgates comuns baixam quantidade
create or replace function public._interest_lots(p_series uuid, p_investor uuid, p_date date)
 returns table(sub_id uuid, lot_date date, unit_price numeric, rem numeric, pu_before numeric, accrued numeric)
 language sql stable security definer set search_path to '' as $function$
  with red as (select coalesce(sum(x.quantity), 0) r from public.debenture_redemptions x
                where x.series_id = p_series and x.investor_id = p_investor and x.kind = 'resgate' and x.status in ('pending', 'paid')),
  lots as (select b.id sid, coalesce(b.pay_date, b.created_at::date) d, b.quantity q, b.unit_price up,
                  sum(b.quantity) over (order by coalesce(b.pay_date, b.created_at::date), b.created_at, b.id) cum
             from public.debenture_subscriptions b where b.series_id = p_series and b.investor_id = p_investor and b.status = 'paid'),
  rl as (select l.sid, l.d, l.up, least(l.q, greatest(0, l.cum - red.r)) rem from lots l cross join red where l.d <= p_date),
  pv as (select rl.sid, rl.d, rl.up, rl.rem, coalesce(public._lot_pu_of(rl.sid, p_date), rl.up) pub from rl where rl.rem > 0)
  select pv.sid, pv.d, pv.up, pv.rem, pv.pub, greatest(round(pv.rem * pv.pub - pv.rem * pv.up, 2), 0) from pv order by pv.d, pv.sid;
$function$;

-- 4e) cálculo do pagamento de juros (não grava nada). p_amount nulo = todo o rendimento disponível. p_exclude = pagamento que está sendo editado.
create or replace function public._interest_calc(p_series uuid, p_investor uuid, p_date date, p_amount numeric default null, p_exclude uuid default null)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare s public.debenture_series; v_err text; v_last date; l record; n int := 0; i int; days int; v_exempt boolean; iof_rate numeric; ir_rate numeric; v_room numeric; v_diff numeric; v_total numeric;
  a_sub uuid[] := '{}'; a_date date[] := '{}'; a_rem numeric[] := '{}'; a_pu numeric[] := '{}'; a_acc numeric[] := '{}'; a_paid numeric[] := '{}'; a_iof numeric[] := '{}'; a_ir numeric[] := '{}';
  v_avail numeric := 0; v_gross numeric := 0; v_iof numeric := 0; v_ir numeric := 0; v_qty numeric := 0; v_val numeric := 0; v_lots jsonb := '[]'::jsonb; v_prev numeric; v_base numeric;
  iof_tab numeric[] := array[96,93,90,86,83,80,76,73,70,66,63,60,56,53,50,46,43,40,36,33,30,26,23,20,16,13,10,6,3];
begin
  if p_date is null then raise exception 'invalid_input'; end if;
  select * into s from public.debenture_series where id = p_series;
  if not found then raise exception 'not_found'; end if;
  if p_date > public._today_br() then raise exception 'date_in_future'; end if;
  v_err := public._interest_series_check(p_series, p_date);
  if v_err is not null then raise exception '%', v_err; end if;
  if exists (select 1 from public.debenture_redemptions x where x.series_id = p_series and x.investor_id = p_investor and x.kind = 'juros' and x.status = 'paid' and x.pay_date = p_date and x.id is distinct from p_exclude) then
    raise exception 'interest_exists';
  end if;
  select max(x.pay_date) into v_last from public.debenture_redemptions x where x.series_id = p_series and x.investor_id = p_investor and x.status in ('pending', 'paid') and x.id is distinct from p_exclude;
  if v_last is not null and p_date <= v_last then raise exception 'date_before_last_event'; end if;
  for l in select * from public._interest_lots(p_series, p_investor, p_date) loop
    n := n + 1; a_sub := a_sub || l.sub_id; a_date := a_date || l.lot_date; a_rem := a_rem || l.rem; a_pu := a_pu || l.pu_before; a_acc := a_acc || l.accrued;
    v_avail := v_avail + l.accrued; v_qty := v_qty + l.rem; v_val := v_val + l.rem * l.pu_before;
  end loop;
  if n = 0 then raise exception 'no_position'; end if;
  if v_avail <= 0 then raise exception 'no_interest_available'; end if;
  if p_amount is not null then
    if p_amount::text in ('NaN', 'Infinity', '-Infinity') or p_amount < 0.01 or round(p_amount, 2) <> p_amount then raise exception 'invalid_amount'; end if;
    if p_amount > v_avail then raise exception 'amount_exceeds_available'; end if;
  end if;
  v_total := coalesce(p_amount, v_avail);
  -- repartição proporcional ao rendimento de cada aporte; os centavos que sobram vão para o último aporte com folga
  for i in 1..n loop a_paid := a_paid || case when v_total = v_avail then a_acc[i] else round(v_total * a_acc[i] / v_avail, 2) end; end loop;
  v_diff := v_total - (select coalesce(sum(x), 0) from unnest(a_paid) x);
  i := n;
  while v_diff <> 0 and i >= 1 loop
    if v_diff > 0 then v_room := least(v_diff, a_acc[i] - a_paid[i]); else v_room := -least(-v_diff, a_paid[i]); end if;
    a_paid[i] := a_paid[i] + v_room; v_diff := v_diff - v_room; i := i - 1;
  end loop;
  -- tributos: tabela e isenção iguais às de _redemption_calc; todo o valor pago é rendimento (custo 0); idade = a do aporte ORIGINAL
  v_exempt := s.tax_exempt and exists (select 1 from public.funder_parties where id = p_investor and length(cnpj) = 11);
  for i in 1..n loop
    days := greatest(0, p_date - a_date[i]);
    iof_rate := case when v_exempt or days >= 30 or days < 1 then 0 else iof_tab[days] / 100 end;
    ir_rate := case when v_exempt then 0 when days <= 180 then 0.225 when days <= 360 then 0.20 when days <= 720 then 0.175 else 0.15 end;
    a_iof := a_iof || round(a_paid[i] * iof_rate, 2);
    a_ir := a_ir || round((a_paid[i] - a_iof[i]) * ir_rate, 2);
    v_gross := v_gross + a_paid[i]; v_iof := v_iof + a_iof[i]; v_ir := v_ir + a_ir[i];
    v_base := round((a_rem[i] * a_pu[i] - a_paid[i]) / a_rem[i], 12);
    v_lots := v_lots || jsonb_build_object('sub_id', a_sub[i], 'date', a_date[i], 'lot_date', a_date[i], 'age_days', days, 'days', days, 'quantity', a_rem[i], 'qty', a_rem[i], 'pu_before', a_pu[i], 'accrued', a_acc[i],
      'paid', a_paid[i], 'gain', a_paid[i], 'iof', a_iof[i], 'ir', a_ir[i], 'iof_rate', iof_rate, 'ir_rate', ir_rate, 'base_after', v_base);
  end loop;
  select coalesce(sum(x.gross), 0) into v_prev from public.debenture_redemptions x where x.series_id = p_series and x.investor_id = p_investor and x.kind = 'juros' and x.status = 'paid' and x.pay_date <= p_date and x.id is distinct from p_exclude;
  return jsonb_build_object('date', p_date, 'available', v_avail, 'amount', v_gross, 'gross', v_gross, 'cost', 0, 'gain', v_gross, 'iof', v_iof, 'ir', v_ir, 'net', v_gross - v_iof - v_ir,
    'exempt', v_exempt, 'lots', v_lots, 'last_event_date', v_last, 'interest_paid_total', v_prev,
    'before', jsonb_build_object('quantity', v_qty, 'value', round(v_val, 2), 'accrued', v_avail),
    'after', jsonb_build_object('quantity', v_qty, 'value', round(v_val, 2) - v_gross, 'accrued', v_avail - v_gross));
end $function$;

revoke execute on function public._lot_pu_of(uuid, date), public._lot_bases(uuid), public._interest_series_check(uuid, date), public._interest_lots(uuid, uuid, date),
  public._interest_calc(uuid, uuid, date, numeric, uuid) from public, anon, authenticated;
grant execute on function public._lot_pu_of(uuid, date), public._lot_bases(uuid), public._interest_series_check(uuid, date), public._interest_lots(uuid, uuid, date),
  public._interest_calc(uuid, uuid, date, numeric, uuid) to service_role;

-- 5) Mudanças nas funções existentes. Cada trecho é lido de pg_get_functiondef, substituído EXATAMENTE UMA vez (se não achar, a migração inteira falha e nada muda)
--    e a função é recriada com o mesmo cabeçalho (dono, search_path, grants preservados por CREATE OR REPLACE). Os trechos "antigo" são os lidos em produção em 09/12/2026.
create or replace function pg_temp.patch_fn(p_sig text, p_old text[], p_new text[]) returns void language plpgsql as $f$
declare v_def text; i int; v_cnt int;
begin
  v_def := pg_get_functiondef(p_sig::regprocedure);
  for i in 1..array_length(p_old, 1) loop
    v_cnt := (length(v_def) - length(replace(v_def, p_old[i], ''))) / length(p_old[i]);
    if v_cnt <> 1 then raise exception 'patch %: trecho % encontrado % vez(es) (esperado 1): %', p_sig, i, v_cnt, left(p_old[i], 100); end if;
    v_def := replace(v_def, p_old[i], p_new[i]);
  end loop;
  execute v_def;
end $f$;

-- public._acct_alloc(uuid)
select pg_temp.patch_fn('public._acct_alloc(uuid)',
  array[$o$with lots as ($o$,
  $o$x.funder_id = p_funder and x.status = 'paid' and x.pay_date is not null)$o$,
  $o$lateral (select least(l.cum, r.cum) - greatest(l.cum - l.q, r.cum - r.q) q) o$o$,
  $o$round(o.q * coalesce(public._lot_pu(l.series_id, l.d, l.up, r.pay_date), l.up), 2)$o$,
  $o$where o.q > 0;$o$],
  array[$n$with lb as (select * from public._lot_bases(p_funder)), lots as ($n$,
  $n$x.funder_id = p_funder and x.status = 'paid' and x.pay_date is not null and x.kind = 'resgate')$n$,
  $n$lateral (select least(l.cum, r.cum) - greatest(l.cum - l.q, r.cum - r.q) q,
           (select b2.from_date from lb b2 where b2.sub_id = l.sub_id and r.pay_date >= b2.from_date and r.pay_date < b2.to_date) bd,
           (select b2.base_unit from lb b2 where b2.sub_id = l.sub_id and r.pay_date >= b2.from_date and r.pay_date < b2.to_date) bu) o$n$,
  $n$round(o.q * coalesce(public._lot_pu(l.series_id, coalesce(o.bd, l.d), coalesce(o.bu, l.up), r.pay_date), l.up), 2)$n$,
  $n$where o.q > 0
  union all
  -- pagamento de juros: linha sem quantidade e com valor = rendimento pago (mantém o ganho acumulado contínuo, sem desvalorização)
  select x.id, l.sub_id, 0::numeric, x.pay_date, l.gain_paid
    from public.debenture_redemption_lots l join public.debenture_redemptions x on x.id = l.redemption_id
   where x.funder_id = p_funder and x.kind = 'juros' and x.status = 'paid' and x.pay_date is not null;$n$]);

-- public._acct_post_val(uuid,uuid,date,date,uuid)
select pg_temp.patch_fn('public._acct_post_val(uuid,uuid,date,date,uuid)',
  array[$o$drop table if exists pg_temp._vp;$o$,
  $o$coalesce(public._lot_pu(p.series_id, p.d, p.up, p.e), p.up)$o$,
  $o$from pts p left join acc a on a.id = p.id and a.e = p.e)$o$],
  array[$n$drop table if exists pg_temp._lb;
  create temp table _lb on commit drop as select * from public._lot_bases(p_funder);
  create index on pg_temp._lb (sub_id); analyze pg_temp._lb;
  drop table if exists pg_temp._vp;$n$,
  $n$coalesce(public._lot_pu(p.series_id, coalesce(lb.from_date, p.d), coalesce(lb.base_unit, p.up), p.e), p.up)$n$,
  $n$from pts p left join acc a on a.id = p.id and a.e = p.e left join pg_temp._lb lb on lb.sub_id = p.id and p.e >= lb.from_date and p.e < lb.to_date)$n$]);

-- public._acct_sync(uuid)
select pg_temp.patch_fn('public._acct_sync(uuid)',
  array[$o$where x2.funder_id = f and x2.status = 'paid' and x2.pay_date >= v_start loop$o$,
  $o$  for r in select o.id, o.gross_amount, o.net_amount,$o$],
  array[$n$where x2.funder_id = f and x2.status = 'paid' and x2.kind = 'resgate' and x2.pay_date >= v_start loop$n$,
  $n$  -- pagamento de juros (jur:<id>): D Debêntures (por aporte, valor = rendimento pago) / C IR retido / C IOF retido / C Resgates a pagar. Não baixa principal.
  for r in select x2.id, x2.iof, x2.ir, x2.gross, x2.pay_date d, i.legal_name from public.debenture_redemptions x2 join public.funder_parties i on i.id = x2.investor_id
            where x2.funder_id = f and x2.status = 'paid' and x2.kind = 'juros' and x2.pay_date >= v_start loop
    v_src := 'jur:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    select coalesce(jsonb_agg(jsonb_build_object('a', (select s.deb from public._acct_sub(f, jl.sub_id) s), 's', jl.gain_paid) order by jl.created_at, jl.id), '[]'::jsonb) into v_lines
      from public.debenture_redemption_lots jl where jl.redemption_id = r.id;
    perform public._acct_post(f, r.d, 'Pagamento de juros de debêntures · ' || r.legal_name, v_src, v_lines || jsonb_build_array(
      jsonb_build_object('a', a_ir, 's', -r.ir), jsonb_build_object('a', a_iof, 's', -r.iof), jsonb_build_object('a', a_resg, 's', -(r.gross - r.ir - r.iof))));
  end loop;

  for r in select o.id, o.gross_amount, o.net_amount,$n$]);

-- public._position_qty(uuid,uuid,date,uuid)
select pg_temp.patch_fn('public._position_qty(uuid,uuid,date,uuid)',
  array[$o$from public.debenture_redemptions where series_id = p_series and investor_id = p_investor and id is distinct from p_exclude$o$],
  array[$n$from public.debenture_redemptions where kind = 'resgate' and series_id = p_series and investor_id = p_investor and id is distinct from p_exclude$n$]);

-- public._position_value(uuid,uuid,date)
select pg_temp.patch_fn('public._position_value(uuid,uuid,date)',
  array[$o$where series_id = p_series and investor_id = p_investor and ((p_asof is null and status in ('pending','paid'))$o$,
  $o$for lot in select coalesce(pay_date, created_at::date) as d, quantity as q, unit_price as up from public.debenture_subscriptions$o$,
  $o$v := v + rem * public._lot_pu(p_series, lot.d, lot.up, v_asof);$o$],
  array[$n$where kind = 'resgate' and series_id = p_series and investor_id = p_investor and ((p_asof is null and status in ('pending','paid'))$n$,
  $n$for lot in select coalesce(pay_date, created_at::date) as d, quantity as q, unit_price as up, id as sid from public.debenture_subscriptions$n$,
  $n$v := v + rem * public._lot_pu_of(lot.sid, v_asof);$n$]);

-- public._positions(uuid,uuid)
select pg_temp.patch_fn('public._positions(uuid,uuid)',
  array[$o$'maturity', s.maturity) x$o$,
  $o$cross join lateral (select public._position_qty(s.id, i.id) qty, public._position_value(s.id, i.id) val,$o$],
  array[$n$'maturity', s.maturity,
        'interest_paid', q.ip, 'last_interest_date', q.lid, 'accrued', greatest(round(q.val, 2) - q.cost, 0)) x$n$,
  $n$cross join lateral (select public._position_qty(s.id, i.id) qty, public._position_value(s.id, i.id) val,
        (select coalesce(sum(jx.gross), 0) from public.debenture_redemptions jx where jx.series_id = s.id and jx.investor_id = i.id and jx.kind = 'juros' and jx.status = 'paid') ip,
        (select max(jx.pay_date) from public.debenture_redemptions jx where jx.series_id = s.id and jx.investor_id = i.id and jx.kind = 'juros' and jx.status = 'paid') lid,$n$]);

-- public._redemption_calc(uuid,uuid,numeric,date,uuid)
select pg_temp.patch_fn('public._redemption_calc(uuid,uuid,numeric,date,uuid)',
  array[$o$select coalesce(sum(quantity), 0) into red from public.debenture_redemptions where series_id = p_series and investor_id = p_investor and status in ('pending','paid') and id is distinct from p_exclude;$o$,
  $o$for lot in select coalesce(pay_date, created_at::date) as lot_date, quantity as q, unit_price as up from public.debenture_subscriptions$o$,
  $o$g := take * public._lot_pu(p_series, lot.lot_date, lot.up, p_date);$o$],
  array[$n$if exists (select 1 from public.debenture_redemptions j where j.series_id = p_series and j.investor_id = p_investor and j.kind = 'juros' and j.status = 'paid' and j.pay_date > p_date) then raise exception 'redemption_before_interest'; end if;
  select coalesce(sum(quantity), 0) into red from public.debenture_redemptions where kind = 'resgate' and series_id = p_series and investor_id = p_investor and status in ('pending','paid') and id is distinct from p_exclude;$n$,
  $n$for lot in select coalesce(pay_date, created_at::date) as lot_date, quantity as q, unit_price as up, id as sid from public.debenture_subscriptions$n$,
  $n$g := take * public._lot_pu_of(lot.sid, p_date);$n$]);

-- public._acct_src_party(uuid,text)
select pg_temp.patch_fn('public._acct_src_party(uuid,text)',
  array[$o$when 'op' then (select$o$],
  array[$n$when 'jur' then (select jsonb_build_object('name', i.legal_name, 'doc', i.cnpj) from public.debenture_redemptions r join public.funder_parties i on i.id = r.investor_id where r.id = nullif(split_part(p_src, ':', 2), '')::uuid and r.funder_id = p_funder)
    when 'op' then (select$n$]);

-- public.partner_acct_entry_list(integer)
select pg_temp.patch_fn('public.partner_acct_entry_list(integer)',
  array[$o$when 'red' then 'Resgate' when 'val'$o$],
  array[$n$when 'red' then 'Resgate' when 'jur' then 'Juros' when 'val'$n$]);

-- public._treasury_items(uuid)
select pg_temp.patch_fn('public._treasury_items(uuid)',
  array[$o$'Resgate · ' || s.emission$o$],
  array[$n$case when x.kind = 'juros' then 'Pagamento de juros · ' else 'Resgate · ' end || s.emission$n$]);

-- public.partner_redemption_create(jsonb)
-- boletim de resgate: pagamento de juros não tem boletim (texto jurídico [preencher]); recusa com mensagem clara em vez de gerar boletim de resgate com quantidade 0
select pg_temp.patch_fn('public.partner_boletim_text(text,uuid)',
  array[$o$select * into r from public.debenture_redemptions where id = p_id and funder_id = m.funder_id; if not found then raise exception 'not_found'; end if;$o$],
  array[$n$select * into r from public.debenture_redemptions where id = p_id and funder_id = m.funder_id; if not found then raise exception 'not_found'; end if; if r.kind = 'juros' then raise exception 'interest_no_boletim'; end if;$n$]);

select pg_temp.patch_fn('public.partner_redemption_create(jsonb)',
  array[$o$  c := public._redemption_calc((p->>'series_id')::uuid, (p->>'investor_id')::uuid, (p->>'quantity')::numeric, v_date);$o$],
  array[$n$  perform pg_advisory_xact_lock(hashtextextended('interest:' || ((p->>'series_id')::uuid)::text || ':' || ((p->>'investor_id')::uuid)::text, 0));   -- mesma trava dos pagamentos de juros do par: um por vez
  c := public._redemption_calc((p->>'series_id')::uuid, (p->>'investor_id')::uuid, (p->>'quantity')::numeric, v_date);$n$]);

-- public.partner_redemption_update(jsonb)
select pg_temp.patch_fn('public.partner_redemption_update(jsonb)',
  array[$o$  v_q := coalesce(nullif(p->>'quantity','')::numeric, r.quantity);$o$],
  array[$n$  perform pg_advisory_xact_lock(hashtextextended('interest:' || r.series_id::text || ':' || r.investor_id::text, 0));
  if r.kind = 'juros' then raise exception 'use_interest_update'; end if;
  if exists (select 1 from public.debenture_redemptions j where j.series_id = r.series_id and j.investor_id = r.investor_id and j.kind = 'juros' and j.status = 'paid' and j.pay_date > r.pay_date) then raise exception 'not_last_event'; end if;
  v_q := coalesce(nullif(p->>'quantity','')::numeric, r.quantity);$n$]);

-- public.partner_redemption_delete(uuid)
select pg_temp.patch_fn('public.partner_redemption_delete(uuid)',
  array[$o$  delete from public.fund_collection_signers where collection_id in (select id from public.fund_collections where funder_id = m.funder_id and kind = 'boletim_resgate' and ref_id = p_id);$o$],
  array[$n$  perform pg_advisory_xact_lock(hashtextextended('interest:' || r.series_id::text || ':' || r.investor_id::text, 0));
  if r.kind = 'juros' then
    -- só o último evento do par (série + investidor) pode ser excluído; as linhas por aporte saem em cascata e o rendimento volta a contar da base anterior
    if exists (select 1 from public.debenture_redemptions e where e.series_id = r.series_id and e.investor_id = r.investor_id and e.id <> r.id and e.status in ('pending','paid') and e.pay_date >= r.pay_date) then raise exception 'not_last_event'; end if;
  elsif exists (select 1 from public.debenture_redemptions j where j.series_id = r.series_id and j.investor_id = r.investor_id and j.kind = 'juros' and j.status = 'paid' and j.pay_date > r.pay_date) then
    raise exception 'not_last_event';
  end if;
  delete from public.fund_collection_signers where collection_id in (select id from public.fund_collections where funder_id = m.funder_id and kind = 'boletim_resgate' and ref_id = p_id);$n$]);

-- public.partner_redemptions_list()
select pg_temp.patch_fn('public.partner_redemptions_list()',
  array[$o$'pay_date', r.pay_date, 'created_at', r.created_at)$o$],
  array[$n$'pay_date', r.pay_date, 'created_at', r.created_at, 'kind', r.kind,
      'lots', case when r.kind = 'juros' then (select jsonb_agg(jsonb_build_object('sub_id', jl.sub_id, 'qty', jl.qty_at, 'accrued', jl.accrued, 'paid', jl.gain_paid, 'iof', jl.iof, 'ir', jl.ir, 'age_days', jl.age_days) order by jl.created_at, jl.id) from public.debenture_redemption_lots jl where jl.redemption_id = r.id) end)$n$]);

-- public.partner_subs_list()
select pg_temp.patch_fn('public.partner_subs_list()',
  array[$o$'cur_pu', public._lot_pu(s.id, coalesce(b.pay_date, b.created_at::date), b.unit_price, public._today_br()),$o$],
  array[$n$'cur_pu', public._lot_pu_of(b.id, public._today_br()),
      'interest_paid', coalesce((select sum(jl.gain_paid) from public.debenture_redemption_lots jl join public.debenture_redemptions jx on jx.id = jl.redemption_id where jl.sub_id = b.id and jx.status = 'paid'), 0),$n$]);

-- public.partner_position_detail(uuid,uuid)
select pg_temp.patch_fn('public.partner_position_detail(uuid,uuid)',
  array[$o$'net', r.net, 'status', r.status, 'pay_date', r.pay_date) order by r.created_at)$o$],
  array[$n$'net', r.net, 'status', r.status, 'pay_date', r.pay_date, 'kind', r.kind, 'gross', r.gross) order by r.created_at)$n$]);

-- public.partner_fund_summary()
select pg_temp.patch_fn('public.partner_fund_summary()',
  array[$o$'fee_open', coalesce($o$],
  array[$n$'interest_paid', coalesce((select sum(gross) from public.debenture_redemptions where funder_id = m.funder_id and kind = 'juros' and status = 'paid'), 0),
    'fee_open', coalesce($n$]);

-- public.partner_cashflow(date,date)
select pg_temp.patch_fn('public.partner_cashflow(date,date)',
  array[$o$'Resgate · ' || s.series, i.legal_name, r.net, r.status$o$],
  array[$n$case when r.kind = 'juros' then 'Pagamento de juros · ' else 'Resgate · ' end || s.series, i.legal_name, r.net, r.status$n$]);

-- public.invest_portfolio()
select pg_temp.patch_fn('public.invest_portfolio()',
  array[$o$'net', r.net, 'status', r.status, 'pay_date', r.pay_date) order by r.created_at desc)$o$],
  array[$n$'net', r.net, 'status', r.status, 'pay_date', r.pay_date, 'kind', r.kind) order by r.created_at desc)$n$]);

-- public.portal_investor_view(text)
select pg_temp.patch_fn('public.portal_investor_view(text)',
  array[$o$'net', r.net, 'status', r.status, 'pay_date', r.pay_date) order by r.created_at desc)$o$],
  array[$n$'net', r.net, 'status', r.status, 'pay_date', r.pay_date, 'kind', r.kind) order by r.created_at desc)$n$]);

-- 6) RPCs novas (SECURITY DEFINER, search_path vazio, mesmo papel do resgate: _partner()) ---------------------------------------------------------
-- 6a) prévia (não grava). Série que não aceita juros devolve {supported:false, reason:<código>} (a tela explica); demais erros viram exceção com código.
create or replace function public.partner_interest_preview(p_series uuid, p_investor uuid, p_date date default null, p_amount numeric default null)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members := public._partner(); v_date date := coalesce(p_date, public._today_br()); v_err text;
begin
  if not exists (select 1 from public.debenture_series where id = p_series and funder_id = m.funder_id) or not exists (select 1 from public.funder_parties where id = p_investor and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  v_err := public._interest_series_check(p_series, v_date);
  if v_err is not null then return jsonb_build_object('supported', false, 'reason', v_err, 'date', v_date); end if;
  return public._interest_calc(p_series, p_investor, v_date, p_amount) || jsonb_build_object('supported', true);
end $function$;

-- 6b) cria o pagamento (nasce pago, como o resgate; o pagamento ao investidor fica na Tesouraria)
create or replace function public.partner_interest_create(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.funder_members := public._partner(); v_s uuid; v_i uuid; v_date date; v_amt numeric; c jsonb; v_id uuid;
begin
  begin
    v_s := (p->>'series_id')::uuid; v_i := (p->>'investor_id')::uuid;
  exception when others then raise exception 'not_found'; end;
  begin v_date := coalesce(nullif(p->>'date', '')::date, public._today_br()); exception when others then raise exception 'invalid_date'; end;
  begin v_amt := nullif(p->>'amount', '')::numeric; exception when others then raise exception 'invalid_amount'; end;
  if not exists (select 1 from public.debenture_series where id = v_s and funder_id = m.funder_id) or not exists (select 1 from public.funder_parties where id = v_i and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  perform pg_advisory_xact_lock(hashtextextended('interest:' || v_s::text || ':' || v_i::text, 0));
  c := public._interest_calc(v_s, v_i, v_date, v_amt);
  begin
    insert into public.debenture_redemptions (funder_id, series_id, investor_id, quantity, unit_price, gross, cost, gain, iof, ir, net, detail, status, pay_date, created_by, kind)
    values (m.funder_id, v_s, v_i, 0, null, (c->>'gross')::numeric, 0, (c->>'gross')::numeric, (c->>'iof')::numeric, (c->>'ir')::numeric, (c->>'net')::numeric, c->'lots', 'paid', v_date, auth.uid(), 'juros')
    returning id into v_id;
  exception when unique_violation then raise exception 'interest_exists'; end;
  insert into public.debenture_redemption_lots (redemption_id, funder_id, sub_id, qty_at, pu_before, accrued, gain_paid, iof, ir, age_days, base_unit_after)
  select v_id, m.funder_id, (e->>'sub_id')::uuid, (e->>'qty')::numeric, (e->>'pu_before')::numeric, (e->>'accrued')::numeric, (e->>'paid')::numeric, (e->>'iof')::numeric, (e->>'ir')::numeric, (e->>'age_days')::int, (e->>'base_after')::numeric
    from jsonb_array_elements(c->'lots') e where (e->>'paid')::numeric > 0;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'interest_created', jsonb_build_object('redemption_id', v_id));
  return jsonb_build_object('id', v_id, 'gross', (c->>'gross')::numeric, 'iof', (c->>'iof')::numeric, 'ir', (c->>'ir')::numeric, 'net', (c->>'net')::numeric, 'date', v_date);
end $function$;

-- 6c) edita (data e/ou valor). Só o ÚLTIMO evento do par (série + investidor). Sem "amount" no JSON, mantém o bruto atual (a validação recusa se não couber na nova data).
create or replace function public.partner_interest_update(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.funder_members := public._partner(); r public.debenture_redemptions; v_date date; v_amt numeric; c jsonb;
begin
  begin
    select * into r from public.debenture_redemptions where id = (p->>'id')::uuid and funder_id = m.funder_id and kind = 'juros' and status = 'paid' for update;
  exception when others then raise exception 'not_found'; end;
  if not found then raise exception 'not_found'; end if;
  perform pg_advisory_xact_lock(hashtextextended('interest:' || r.series_id::text || ':' || r.investor_id::text, 0));
  if exists (select 1 from public.debenture_redemptions e where e.series_id = r.series_id and e.investor_id = r.investor_id and e.id <> r.id and e.status in ('pending', 'paid') and e.pay_date >= r.pay_date) then raise exception 'not_last_event'; end if;
  begin v_date := coalesce(nullif(p->>'date', '')::date, r.pay_date); exception when others then raise exception 'invalid_date'; end;
  begin v_amt := case when p ? 'amount' and nullif(p->>'amount', '') is not null then (p->>'amount')::numeric else r.gross end; exception when others then raise exception 'invalid_amount'; end;
  delete from public.debenture_redemption_lots where redemption_id = r.id;   -- a base do próprio pagamento sai do cálculo; se algo falhar, a função inteira desfaz
  c := public._interest_calc(r.series_id, r.investor_id, v_date, v_amt, r.id);
  begin
    update public.debenture_redemptions set gross = (c->>'gross')::numeric, gain = (c->>'gross')::numeric, iof = (c->>'iof')::numeric, ir = (c->>'ir')::numeric, net = (c->>'net')::numeric, detail = c->'lots', pay_date = v_date where id = r.id;
  exception when unique_violation then raise exception 'interest_exists'; end;
  insert into public.debenture_redemption_lots (redemption_id, funder_id, sub_id, qty_at, pu_before, accrued, gain_paid, iof, ir, age_days, base_unit_after)
  select r.id, m.funder_id, (e->>'sub_id')::uuid, (e->>'qty')::numeric, (e->>'pu_before')::numeric, (e->>'accrued')::numeric, (e->>'paid')::numeric, (e->>'iof')::numeric, (e->>'ir')::numeric, (e->>'age_days')::int, (e->>'base_after')::numeric
    from jsonb_array_elements(c->'lots') e where (e->>'paid')::numeric > 0;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'interest_updated', jsonb_build_object('redemption_id', r.id));
  return jsonb_build_object('ok', true, 'id', r.id, 'gross', (c->>'gross')::numeric, 'iof', (c->>'iof')::numeric, 'ir', (c->>'ir')::numeric, 'net', (c->>'net')::numeric, 'date', v_date);
end $function$;

-- 6d) cartão da posição (alimenta a tela de resgate; uma chamada por posição escolhida, sem pesar a lista)
create or replace function public.partner_position_card(p_series uuid, p_investor uuid, p_date date default null)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members := public._partner(); v_date date := coalesce(p_date, public._today_br()); s public.debenture_series; v_err text; q record; v_paid numeric; v_last date;
begin
  select * into s from public.debenture_series where id = p_series and funder_id = m.funder_id;
  if not found or not exists (select 1 from public.funder_parties where id = p_investor and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  select coalesce(sum(rem), 0) qty, coalesce(sum(round(rem * unit_price, 2)), 0) invested, coalesce(sum(rem * pu_before), 0) val, coalesce(sum(accrued), 0) accrued into q from public._interest_lots(p_series, p_investor, v_date);
  select coalesce(sum(x.gross), 0), max(x.pay_date) into v_paid, v_last from public.debenture_redemptions x
   where x.series_id = p_series and x.investor_id = p_investor and x.kind = 'juros' and x.status = 'paid' and x.pay_date <= v_date;
  v_err := case when v_date > public._today_br() then 'date_in_future' else public._interest_series_check(p_series, v_date) end;
  return jsonb_build_object('date', v_date, 'quantity', q.qty, 'invested', q.invested, 'value', round(q.val, 2), 'accrued', q.accrued, 'interest_paid', v_paid, 'last_interest_date', v_last,
    'interest_supported', v_err is null, 'reason', v_err, 'early_redemption', s.early_redemption, 'maturity', s.maturity);
end $function$;

revoke execute on function public.partner_interest_preview(uuid, uuid, date, numeric), public.partner_interest_create(jsonb), public.partner_interest_update(jsonb), public.partner_position_card(uuid, uuid, date) from public, anon;
grant execute on function public.partner_interest_preview(uuid, uuid, date, numeric), public.partner_interest_create(jsonb), public.partner_interest_update(jsonb), public.partner_position_card(uuid, uuid, date) to authenticated;
