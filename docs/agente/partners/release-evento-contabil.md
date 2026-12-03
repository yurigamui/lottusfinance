# Release: evento contábil na Tesouraria (Partners) — plano de reversão

Estado: ver final do arquivo. (Antes: migração não aplicada.) Depende do veredito do verificador (ciclo 2) e do OK explícito do Yuri para produção (manual, G4 e Fase 7).

## Ordem
1. Backup do projeto Lottus Finance (Supabase) antes de qualquer mudança.
2. Aplicar `supabase/migrations/20261202120000_partners_treasury_evento_contabil.sql`.
3. Publicar o front de `apps/partners` (cache `contabilidade.js?v=20261202a`, `series.js?v=20261202b`, `tesouraria.js?v=20261202c`, `styles.css?v=20261202b`). Publicar o front antes da migração quebra Movimentações e Pagar (RPC `partner_acct_entry_list` e `event_id`).
4. Teste de fumaça: pagar um item com evento, ver o evento em Movimentações, abrir Debêntures nas 3 abas.

## Reversão (só funções; a coluna `acct_entries.event_id` é inofensiva e pode ficar)
```sql
drop function if exists public.partner_acct_entry_list(int);
create or replace function public.partner_treasury_list() returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members := public._partner();
begin
  return coalesce((select jsonb_agg(q.j order by q.paid, q.d desc) from (
    select jsonb_build_object('kind', t.kind, 'ref_id', t.ref_id, 'op_id', t.op_id, 'label', t.label, 'who', t.who, 'document', t.doc, 'pix_key', t.pix_key, 'bank', t.bank, 'amount', t.amount, 'date', t.ref_date,
        'direction', 'out', 'status', coalesce(p.status, t.state), 'error', coalesce(p.error, t.error), 'method', p.method, 'paid_at', p.paid_at, 'account_id', p.account_id, 'account', a.label, 'external_id', p.external_id, 'fee', (select ff.fee from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = t.kind and ff.ref_id = t.ref_id), 'fee_method', (select ff.method from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = t.kind and ff.ref_id = t.ref_id)) j,
      coalesce(p.status, t.state) = 'paid' paid, t.ref_date d
    from public._treasury_items(m.funder_id) t
    left join public.fund_payments p on p.kind = t.kind and p.ref_id = t.ref_id and t.kind <> 'operacao'
    left join public.funder_bank_accounts a on a.id = p.account_id
    union all
    select jsonb_build_object('kind', 'avulso', 'ref_id', p.ref_id, 'op_id', null, 'label', p.label, 'who', p.who, 'document', p.doc, 'pix_key', p.pix_key, 'bank', p.cp_bank, 'amount', p.amount, 'date', coalesce(p.paid_at::date, p.due_date),
        'direction', p.direction, 'status', p.status, 'error', p.error, 'method', p.method, 'paid_at', p.paid_at, 'account_id', p.account_id, 'account', a.label, 'external_id', null, 'note', p.note_text, 'ext', coalesce(p.note, '') like 'ext:%', 'recurring_id', p.recurring_id, 'fee', (select ff.fee from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = 'avulso' and ff.ref_id = p.ref_id), 'fee_method', (select ff.method from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = 'avulso' and ff.ref_id = p.ref_id)),
      p.status = 'paid', coalesce(p.paid_at::date, p.due_date)
    from public.fund_payments p left join public.funder_bank_accounts a on a.id = p.account_id where p.funder_id = m.funder_id and p.kind = 'avulso') q), '[]'::jsonb);
end $function$;
create or replace function public.partner_treasury_pay(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.funder_members := public._partner(); t record; v_acc uuid := nullif(p->>'account_id','')::uuid; v_date date := coalesce(nullif(p->>'date','')::date, public._today_br());
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  if p->>'kind' = 'operacao' then return public.partner_register_payment((p->>'ref_id')::uuid, jsonb_build_object('reference', 'MANUAL-' || to_char(v_date, 'YYYYMMDD'), 'kind', 'other', 'other_account', true, 'date', to_char(v_date, 'YYYY-MM-DD'))); end if;
  if v_acc is null or not exists (select 1 from public.funder_bank_accounts where id = v_acc and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  if p->>'kind' = 'avulso' then
    update public.fund_payments set status = 'paid', method = 'manual', account_id = v_acc, paid_at = v_date::timestamptz, paid_by = auth.uid() where funder_id = m.funder_id and kind = 'avulso' and ref_id = (p->>'ref_id')::uuid and status = 'pending';
    if not found then raise exception 'invalid_status'; end if;
    return jsonb_build_object('ok', true);
  end if;
  select * into t from public._treasury_items(m.funder_id) x where x.kind = p->>'kind' and x.ref_id = (p->>'ref_id')::uuid;
  if not found then raise exception 'not_found'; end if;
  insert into public.fund_payments (funder_id, kind, ref_id, account_id, status, method, amount, note, paid_at, paid_by)
  values (m.funder_id, t.kind, t.ref_id, v_acc, 'paid', 'manual', t.amount, nullif(trim(p->>'note'), ''), v_date::timestamptz, auth.uid())
  on conflict (kind, ref_id) do update set account_id = excluded.account_id, status = 'paid', method = 'manual', error = null, note = excluded.note, paid_at = excluded.paid_at, paid_by = excluded.paid_by
    where public.fund_payments.status in ('failed');
  if not found then raise exception 'invalid_status'; end if;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'treasury_paid', jsonb_build_object('kind', t.kind, 'ref_id', t.ref_id, 'amount', t.amount, 'account_id', v_acc));
  return jsonb_build_object('ok', true);
end $function$;
create or replace function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb) returns void language plpgsql security definer set search_path to '' as $function$
declare v_sig text; e public.acct_entries; l jsonb; v_id uuid; v_sum numeric := 0; v_lines jsonb := p_lines; v_key text; v_ev uuid; v_base numeric; v_pay public.fund_payments; v_pref text := split_part(p_source, ':', 1);
begin
  v_key := case v_pref when 'sub' then 'integralizacao' when 'comsub' then 'comissao_integralizacao' when 'comop' then 'comissao_operacao' when 'escr' then 'escrituracao'
                       when 'val' then 'valorizacao' when 'red' then 'resgate' when 'op' then 'operacao' else null end;
  if v_pref = 'pay' then
    select * into v_pay from public.fund_payments where id = nullif(split_part(p_source, ':', 2), '')::uuid;
    if found and not (v_pay.kind = 'avulso' and v_pay.event_id is not null) then v_key := 'pg_' || v_pay.kind; end if;
  end if;
  if v_key is not null then
    select r.event_id into v_ev from public.acct_rules r join public.acct_events ev on ev.id = r.event_id and ev.active where r.funder_id = p_funder and r.scope = 'lottus' and r.tx_type = v_key;
    if v_ev is not null and (v_key <> 'valorizacao' or (p_lines->0->>'s')::numeric > 0) then
      select coalesce(sum(greatest((x->>'s')::numeric, 0)), 0) into v_base from jsonb_array_elements(p_lines) x;
      if v_base > 0 then v_lines := public._acct_event_jsonb(p_funder, v_ev, v_base, case when v_pref = 'pay' then v_pay.account_id else null end); end if;
    end if;
  end if;
  select string_agg(a || ':' || s, ',' order by a, s) into v_sig from (select x->>'a' a, to_char(round((x->>'s')::numeric, 2), 'FM999999999990.00') s from jsonb_array_elements(v_lines) x where round((x->>'s')::numeric, 2) <> 0) q;
  if v_sig is null then return; end if;
  select * into e from public.acct_entries where funder_id = p_funder and source = p_source;
  if found then
    if e.entry_date = p_date and e.sig = v_sig and e.history = p_hist then return; end if;
    delete from public.acct_entries where id = e.id;
  end if;
  for l in select * from jsonb_array_elements(v_lines) loop v_sum := v_sum + round((l->>'s')::numeric, 2); end loop;
  if abs(v_sum) > 0.005 then raise exception 'unbalanced %', p_source; end if;
  insert into public.acct_entries (funder_id, entry_date, history, source, sig) values (p_funder, p_date, p_hist, p_source, v_sig) returning id into v_id;
  insert into public.acct_lines (entry_id, account_id, debit, credit)
  select v_id, (x->>'a')::uuid, greatest(round((x->>'s')::numeric, 2), 0), greatest(-round((x->>'s')::numeric, 2), 0) from jsonb_array_elements(v_lines) x where round((x->>'s')::numeric, 2) <> 0;
end $function$;
```
O front antigo não chama as RPCs novas; o front novo precisa do `partner_acct_entry_list`, então reverter o banco exige reverter o front.

## Riscos conhecidos
- Pix pela API (`charges`): não grava o evento até a função de borda ser atualizada (fora do repositório).
- Repasse da operação ao cedente sem evento.
- Testes só em Postgres local com tabelas reproduzidas; nunca contra o schema real.

## Estado em 02/12/2026
- Verificação ciclo 2: **Aprovada com ressalvas** (24 de 24 testes locais, telas simuladas por largura; nada testado com login ou Supabase real).
- **Migração aplicada em PRODUÇÃO** (projeto Lottus Finance) com OK do Yuri, via `apply_migration` `partners_treasury_evento_contabil`. Backup: não feito por esta sessão (sem ferramenta); a reversão acima restaura as funções.
- Ajuste pós-aplicação: já existia `partner_acct_entries(date, date, uuid)` em produção; a função nova foi renomeada em produção para `partner_acct_entry_list(int)` (`alter function ... rename`) e no repositório.
- Conferido em leitura: coluna `acct_entries.event_id` criada; `anon` sem execução; `authenticated` executa pay/list/entry_list; `_acct_post` interna; 987 lançamentos existentes, 0 com evento (esperado).
- **Front ainda não publicado.** Até publicar, o front antigo continua funcionando (as RPCs mantêm o contrato anterior e só acrescentam campos).

## 03/12/2026 — Código da conta editável (aplicado em produção com OK do Yuri)
Migração `20261203120000_partners_conta_codigo_editavel` aplicada. Conferido: `anon` sem execute, `authenticated` com execute.
Rollback: recriar `partner_acct_account_save` com a linha original `if (a.system_key is not null or a.bank_account_id is not null) and (a.code <> v_code or a.kind <> v_kind) then raise exception 'system_account'; end if;` (o resto é idêntico).
