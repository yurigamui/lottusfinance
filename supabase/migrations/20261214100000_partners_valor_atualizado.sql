-- Partners · "Valor atualizado" das operações e "Valor integralizado" das debêntures (pedidos (2) e (3) do Yuri, 11/12/2026).
-- APLICADA em produção em 13/12/2026 com o OK do Yuri. Desenho, regras, fórmulas e consultas de conferência: docs/agente/partners/desenho-valor-atualizado.md.
-- Reversão: supabase/rollback/20261214_valor_atualizado_reverter.sql · testes locais: scripts/partners-local/valor-atualizado-run.sh.
--
-- O QUE MUDA (só acrescenta chaves ao JSON; nada do contrato atual muda)
--   1) partner_operations(p_tab) ganha a chave 'updated' em cada operação do fundo (1ª ramificação): {value, as_of, kind, freq, reason}.
--      'value' = valor da operação corrigido TODO DIA (valor + juros apropriados pro-rata até o dia) ou null ("—") quando não se aplica (não paga, liquidada, sem instrumento).
--   2) partner_series_list() ganha 'integralized_value' = integralizações pagas + rendimento acumulado, hoje (null em cota FIDC).
--   Funções novas (internas, só service_role): _op_note, _note_chain_value, _op_updated_value, _series_integralized_value.
-- COMO: as duas funções existentes são alteradas por substituição EXATA de trecho (aborta se o trecho não existir exatamente uma vez); CREATE OR REPLACE preserva
--   dono, search_path, STABLE/SECURITY DEFINER e grants (o bloco confere a ACL antes e depois e aborta se mudar).
-- Esta migração NÃO é idempotente (repetir falha de propósito no bloco 0). Sem BEGIN/COMMIT: para provar sem gravar, rodar dentro de begin; ...; rollback;.

-- 0) Conferência do estado esperado (aborta com mensagem clara) ----------------------------------------------------------------------------------
do $$
declare v_fn text; v_col text; v_def text;
begin
  foreach v_fn in array array['public.partner_operations(text)', 'public.partner_series_list()', 'public._series_pu(uuid,date)', 'public._lot_pu_of(uuid,date)',
      'public._today_br()', 'public._ff_state(uuid,date)', 'public.partner_operation_note(uuid)'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  foreach v_col in array array['operations.id', 'operations.funder_id', 'operations.instrument', 'operations.paid_at', 'operations.settled_at', 'operations.net_amount', 'operations.gross_amount', 'operation_items.operation_id', 'operation_items.days',
      'operation_confissoes.operation_id', 'operation_confissoes.principal', 'operation_confissoes.monthly_rate',
      'debenture_series.id', 'debenture_series.kind', 'debenture_series.indexer', 'debenture_series.rate', 'debenture_series.unit_price', 'debenture_series.individual_accrual',
      'debenture_subscriptions.series_id', 'debenture_subscriptions.quantity', 'debenture_subscriptions.status', 'funder_members.user_id', 'funder_members.funder_id', 'funder_members.active'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = split_part(v_col, '.', 1) and column_name = split_part(v_col, '.', 2)) then
      raise exception 'pre_check: coluna % não encontrada', v_col;
    end if;
  end loop;
  v_def := pg_get_functiondef('public.partner_operations(text)'::regprocedure);
  if position($q$'updated'$q$ in v_def) > 0 then raise exception 'pre_check: partner_operations já tem a chave updated (migração já aplicada?)'; end if;
  v_def := pg_get_functiondef('public.partner_series_list()'::regprocedure);
  if position('integralized_value' in v_def) > 0 then raise exception 'pre_check: partner_series_list já tem integralized_value (migração já aplicada?)'; end if;
end $$;

-- 1) Funções internas novas -----------------------------------------------------------------------------------------------------------------------
-- 1a) adaptador do cronograma da nota comercial: devolve o JSON da própria RPC que alimenta a tela da operação (terms, schedule, tranches...). A matemática financeira
--     (abertura, juros, parcela, saldo por parcela) NÃO é reimplementada aqui; se um dia o cronograma mudar de fonte, só este adaptador muda.
create or replace function public._op_note(p_op uuid) returns jsonb language sql stable security definer set search_path to '' as $function$
  select (public.partner_operation_note(p_op))::jsonb;
$function$;

-- 1a2) valor de UMA cadeia de cronograma (linhas de um mesmo saldo corrente) em p_asof. p_rows = array jsonb de linhas {seq, due_date, opening, interest, installment, closing, status}.
--      P = última linha com due_date <= dia; N = primeira com due_date > dia. Com N: closing(P) (ou opening(N) antes da 1ª linha) + interest(N) x (dia - início)/(due(N) - início) + parcelas vencidas 'pending'.
--      Início = due_date de P; no 1º período = p_start (se nulo ou >= 1º vencimento: 1º vencimento menos 1 mês). Sem N: closing(última) + parcelas vencidas 'pending'. Sem linhas: null.
create or replace function public._note_chain_value(p_rows jsonb, p_asof date, p_start date) returns numeric language plpgsql stable security definer set search_path to '' as $function$
declare v_val numeric;
begin
  with r as (select (e->>'due_date')::date due, coalesce((e->>'seq')::int, 0) seq, (e->>'opening')::numeric opening, (e->>'interest')::numeric interest, (e->>'installment')::numeric inst, (e->>'closing')::numeric closing, e->>'status' st
               from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) e where nullif(e->>'due_date', '') is not null),
       p as (select * from r where due <= p_asof order by due desc, seq desc limit 1),
       n as (select * from r where due > p_asof order by due, seq limit 1),
       g as (select coalesce((select due from p), case when p_start is not null and p_start < (select due from n) then p_start else ((select due from n) - interval '1 month')::date end) s, (select due from n) e)
  select case when not exists (select 1 from r) then null
              else round(case when exists (select 1 from n)
                              then coalesce((select closing from p), (select opening from n))
                                   + coalesce((select interest from n), 0) * (select case when g.e - g.s <= 0 then 1 else least(1, greatest(0, (p_asof - g.s)::numeric / (g.e - g.s))) end from g)
                              else (select closing from p) end
                         + coalesce((select sum(inst) from r where due <= p_asof and st = 'pending'), 0), 2) end
    into v_val;
  return v_val;
end $function$;

-- 1b) valor atualizado de UMA operação em p_asof (padrão: hoje em Brasília), CORRIGIDO TODO DIA (decisão do Yuri, 11/12/2026: sem degraus; freq = 'daily' em todos).
--     Nunca levanta exceção: falha vira value null com reason. Só calcula se auth.uid() for membro ativo do fundo dono da operação (senão null).
--     kind: nao_paga | liquidada | fluxo_futuro | nota_comercial | cessao | confissao_divida | sem_instrumento | <outro instrumento>.
--     reason: null | index_unavailable | sem_cronograma | sem_dados | erro.
--     Dias decorridos sempre desde paid_at convertido para a data de Brasília.
create or replace function public._op_updated_value(p_op uuid, p_asof date default null) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare o public.operations; v_asof date := coalesce(p_asof, public._today_br()); v_ins text; v_val numeric; v_kind text; v_reason text; v_note jsonb; v_paid date; v_days int; v_net numeric; v_pr numeric; v_rate numeric; v_sch jsonb; v_groups int; v_single boolean;
begin
  select * into o from public.operations where id = p_op;
  if not found then return null; end if;
  if not exists (select 1 from public.funder_members m where m.user_id = (select auth.uid()) and m.active and m.funder_id = o.funder_id) then return null; end if;
  v_ins := o.instrument::text;
  v_paid := (o.paid_at at time zone 'America/Sao_Paulo')::date;
  if o.paid_at is null then
    v_kind := 'nao_paga';                                   -- solicitada, em análise ou aprovada: ainda não existe valor investido
  elsif o.settled_at is not null then
    v_kind := 'liquidada';                                  -- encerrada: não há mais valor em aberto a atualizar
  elsif v_ins = 'fluxo_futuro' then
    v_kind := 'fluxo_futuro';                               -- juros compostos por dia (mesma fonte da tela do fluxo futuro: _ff_state, pré e pós CDI/IPCA)
    begin
      select round(s.principal + s.interest, 2) into v_val from public._ff_state(o.id, v_asof) s;
      if v_val is null then v_reason := 'sem_dados'; end if;
    exception when others then
      v_val := null; v_reason := case when sqlerrm like '%index_unavailable%' then 'index_unavailable' else 'erro' end;
    end;
  elsif v_ins = 'nota_comercial' then
    v_kind := 'nota_comercial';
    begin
      v_note := public._op_note(o.id);
      v_sch := coalesce(v_note->'schedule', '[]'::jsonb);
      -- Notas com várias tranches têm DOIS formatos de cronograma (lidos em produção em 12/12/2026):
      --   formato 2 (cadeia única acumulada): cada linha tem opening = closing da linha global anterior (tolerância 0,01). Usa a cadeia global e subtrai o amount das tranches NÃO pagas cuja linha
      --     (tranche_seq = seq) já venceu (o closing já as embute; ressalva: sem juros sobre elas).
      --   formato 1 (cadeias independentes, uma por tranche_seq): valor = SOMA dos valores de cada cadeia; início do 1º período da cadeia = release_date da tranche; tranche não paga ou ainda não liberada = 0.
      --   até 1 grupo de tranche_seq (a grande maioria das notas): cadeia global, como se não houvesse tranches.
      select count(distinct coalesce((e->>'tranche_seq')::int, 0)) into v_groups from jsonb_array_elements(v_sch) e;
      if v_groups > 1 then
        select coalesce(bool_and(abs(x.opening - x.prev_closing) <= 0.01), true) into v_single
          from (select (e->>'opening')::numeric opening, lag((e->>'closing')::numeric) over (order by coalesce((e->>'seq')::int, 0)) prev_closing from jsonb_array_elements(v_sch) e) x where x.prev_closing is not null;
      else
        v_single := true;
      end if;
      if v_single then
        v_val := public._note_chain_value(v_sch, v_asof, v_paid);
        if v_val is not null then
          v_val := round(v_val - coalesce((select sum((t->>'amount')::numeric) from jsonb_array_elements(coalesce(v_note->'tranches', '[]'::jsonb)) t
                                            where coalesce(t->>'status', '') <> 'paid'
                                              and exists (select 1 from jsonb_array_elements(v_sch) e where (e->>'tranche_seq')::int = (t->>'seq')::int and (e->>'due_date')::date <= v_asof)), 0), 2);
        end if;
      else
        select round(coalesce(sum(case when tr.seq is not null and (coalesce(tr.st, '') <> 'paid' or tr.rel > v_asof) then 0
                                       else public._note_chain_value(g.rws, v_asof, coalesce(tr.rel, v_paid)) end), 0), 2) into v_val
          from (select coalesce((e->>'tranche_seq')::int, 0) ts, jsonb_agg(e order by coalesce((e->>'seq')::int, 0)) rws from jsonb_array_elements(v_sch) e group by 1) g
          left join (select (t->>'seq')::int seq, (t->>'release_date')::date rel, t->>'status' st from jsonb_array_elements(coalesce(v_note->'tranches', '[]'::jsonb)) t) tr on tr.seq = g.ts;
      end if;
      if v_val is null then v_reason := 'sem_cronograma'; end if;
    exception when others then
      v_val := null; v_reason := 'erro';
    end;
  elsif v_ins = 'cessao' then
    v_kind := 'cessao';
    -- valor = líquido pago + deságio apropriado linearmente até o prazo máximo dos itens: net + (gross - net) x min(1, dias desde paid_at / max(days dos itens)).
    -- Sem itens (ou prazo 0): líquido. Hoje net = gross (deságio 0): valor = net.
    begin
      select max(i.days) into v_days from public.operation_items i where i.operation_id = o.id;
      v_net := coalesce(o.net_amount, o.gross_amount);
      if v_net is null then v_reason := 'sem_dados';
      else v_val := round(v_net + (coalesce(o.gross_amount, v_net) - v_net) * case when coalesce(v_days, 0) > 0 then least(1, greatest(0, (v_asof - v_paid)::numeric / v_days)) else 0 end, 2); end if;
    exception when others then
      v_val := null; v_reason := 'erro';
    end;
  elsif v_ins = 'confissao_divida' then
    v_kind := 'confissao_divida';
    -- SUPOSIÇÃO (ressalva): principal x (1 + taxa)^(dias desde paid_at / 30), taxa MENSAL em FRAÇÃO (0,025 = 2,5%; o front envia taxa/100 e o contrato multiplica por 100). Não deduz pagamentos.
    begin
      select c.principal, c.monthly_rate into v_pr, v_rate from public.operation_confissoes c where c.operation_id = o.id limit 1;
      v_pr := coalesce(v_pr, o.gross_amount);
      if v_pr is null then v_reason := 'sem_dados';
      else v_val := round(v_pr * power(1 + coalesce(v_rate, 0), greatest(0, v_asof - v_paid) / 30.0), 2); end if;
    exception when others then
      v_val := null; v_reason := 'erro';
    end;
  else
    v_kind := coalesce(v_ins, 'sem_instrumento'); v_reason := 'sem_dados';   -- sem instrumento (ou instrumento sem regra): null
  end if;
  return jsonb_build_object('value', v_val, 'as_of', v_asof, 'kind', v_kind, 'freq', 'daily', 'reason', v_reason);
end $function$;

-- 1c) valor integralizado de uma série = integralizações pagas + rendimento acumulado até p_asof (padrão hoje). NÃO deduz resgates (leitura literal do pedido).
--     Série com rendimento por aporte (individual_accrual, indexador diferente de 'period'): soma de quantidade x P.U. do aporte (_lot_pu_of, o mesmo de Posições).
--     Demais: soma das quantidades x P.U. atual da série (o mesmo cálculo de current_pu em partner_series_list). Sem integralização paga = 0. Cota FIDC = null.
create or replace function public._series_integralized_value(p_series uuid, p_asof date default null) returns numeric language plpgsql stable security definer set search_path to '' as $function$
declare s public.debenture_series; v_asof date := coalesce(p_asof, public._today_br()); v_q numeric; v_val numeric; v_pu numeric;
begin
  select * into s from public.debenture_series where id = p_series;
  if not found or s.kind::text = 'fidc_quota' then return null; end if;
  select coalesce(sum(b.quantity), 0) into v_q from public.debenture_subscriptions b where b.series_id = s.id and b.status = 'paid';
  if v_q = 0 then return 0; end if;
  if coalesce(s.individual_accrual, false) and s.indexer::text <> 'period' then
    select round(sum(b.quantity * coalesce(public._lot_pu_of(b.id, v_asof), b.unit_price)), 2) into v_val
      from public.debenture_subscriptions b where b.series_id = s.id and b.status = 'paid';
  else
    v_pu := case when s.indexer::text = 'period' then s.unit_price * (1 + s.rate / 100) else public._series_pu(s.id, v_asof) end;
    v_val := round(v_q * v_pu, 2);
  end if;
  return v_val;
exception when others then
  return null;
end $function$;

revoke execute on function public._op_note(uuid), public._note_chain_value(jsonb, date, date), public._op_updated_value(uuid, date), public._series_integralized_value(uuid, date) from public, anon, authenticated;
grant execute on function public._op_note(uuid), public._note_chain_value(jsonb, date, date), public._op_updated_value(uuid, date), public._series_integralized_value(uuid, date) to service_role;

-- 2) Alteração das funções existentes por substituição exata (uma ocorrência; ACL conferida antes e depois) ----------------------------------------
create or replace function pg_temp.patch_fn(p_sig text, p_old text, p_new text) returns void language plpgsql as $f$
declare v_def text; v_cnt int; v_acl_before text; v_acl_after text;
begin
  v_def := pg_get_functiondef(p_sig::regprocedure);
  select coalesce(proacl::text, '') into v_acl_before from pg_proc where oid = p_sig::regprocedure;
  v_cnt := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_cnt <> 1 then raise exception 'patch %: trecho encontrado % vez(es) (esperado 1): %', p_sig, v_cnt, left(p_old, 100); end if;
  execute replace(v_def, p_old, p_new);
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = p_sig::regprocedure;
  if v_acl_before <> v_acl_after then raise exception 'patch %: ACL mudou (% -> %)', p_sig, v_acl_before, v_acl_after; end if;
end $f$;

-- partner_operations: só a 1ª ramificação (operações do fundo). A 2ª (recusadas) usa 'note', oo.note e não é tocada.
select pg_temp.patch_fn('public.partner_operations(text)',
  $o$'paid_at', o.paid_at, 'settled_at', o.settled_at, 'note', o.funder_decline_note, 'instrument', o.instrument, 'sig', case when$o$,
  $n$'paid_at', o.paid_at, 'settled_at', o.settled_at, 'note', o.funder_decline_note, 'instrument', o.instrument, 'updated', public._op_updated_value(o.id), 'sig', case when$n$);

-- partner_series_list: chave nova logo depois de 'integralized'
select pg_temp.patch_fn('public.partner_series_list()',
  $o$'integralized', (select coalesce(sum(amount),0) from public.debenture_subscriptions x where x.series_id = s.id and x.status = 'paid'),$o$,
  $n$'integralized', (select coalesce(sum(amount),0) from public.debenture_subscriptions x where x.series_id = s.id and x.status = 'paid'), 'integralized_value', public._series_integralized_value(s.id),$n$);
