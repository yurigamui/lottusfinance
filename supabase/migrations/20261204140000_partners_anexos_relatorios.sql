-- Partners › Notificações: o anexo do modelo de e-mail pode ser qualquer relatório do catálogo "Relatórios" (versão CSV).
--   Anexo = "<relatório>[:<período>]". Relatórios: operacoes, extrato_duplicatas, lancamentos, tesouraria, agenda (e os antigos vencimentos_semana, vencidos, carteira, rep:<id>).
--   Períodos: last_7, last_30 (padrão), month_to_date, previous_month (calculados em Brasília no momento do envio).
--   Relatórios de gestão mostram a carteira inteira: só vão para o público "usuário do fundo"; para sacado, cedente, investidor ou parceiro o e-mail sai sem o anexo,
--   e a rotina nem pode ser salva com essa combinação.
-- Os geradores usam as mesmas consultas dos botões da tela Relatórios (partner_operations, partner_statement, partner_acct_entry_list, partner_treasury_list).

-- texto entre aspas; células que começariam com = + - @ (tab/CR) ganham um apóstrofo, para o Excel não executá-las como fórmula
create or replace function public._csv_q(p text) returns text language sql immutable set search_path = '' as $$
  select '"' || case when coalesce(p, '') ~ E'^[=+\\-@\t\r]' then '''' else '' end || replace(coalesce(p, ''), '"', '""') || '"' $$;
create or replace function public._csv_n(p numeric) returns text language sql immutable set search_path = '' as $$ select case when p is null then '' else replace(round(p, 2)::text, '.', ',') end $$;
create or replace function public._csv_d(p date) returns text language sql immutable set search_path = '' as $$ select coalesce(to_char(p, 'DD/MM/YYYY'), '') $$;
revoke all on function public._csv_q(text), public._csv_n(numeric), public._csv_d(date) from public, anon, authenticated;

-- Movimentações da Tesouraria (mesma união de partner_treasury_list), com o fundo como parâmetro
create or replace function public._treasury_flat(p_funder uuid)
returns table(d date, who text, label text, amount numeric, direction text, status text, paid_at timestamptz, ext boolean, fee numeric, account text)
language sql stable security definer set search_path = '' as $$
  select t.ref_date, t.who, t.label, t.amount, 'out'::text, coalesce(p.status, t.state), p.paid_at, false,
         (select ff.fee from public.fund_payment_fees ff where ff.funder_id = p_funder and ff.kind = t.kind and ff.ref_id = t.ref_id), a.label
    from public._treasury_items(p_funder) t
    left join public.fund_payments p on p.funder_id = p_funder and p.kind = t.kind and p.ref_id = t.ref_id and t.kind <> 'operacao'
    left join public.funder_bank_accounts a on a.id = p.account_id
  union all
  select coalesce(p.paid_at::date, p.due_date), p.who, p.label, p.amount, p.direction, p.status, p.paid_at, coalesce(p.note, '') like 'ext:%',
         (select ff.fee from public.fund_payment_fees ff where ff.funder_id = p_funder and ff.kind = 'avulso' and ff.ref_id = p.ref_id), a.label
    from public.fund_payments p left join public.funder_bank_accounts a on a.id = p.account_id
   where p.funder_id = p_funder and p.kind = 'avulso';
$$;
revoke all on function public._treasury_flat(uuid) from public, anon, authenticated;

create or replace function public._report_attach(p_funder uuid, p_key text, p_period text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_to date := public._today_br(); v_from date; v_head text; v_csv text := ''; v_n int := 0; r record; v_name text;
begin
  case coalesce(p_period, 'last_30')
    when 'previous_month' then v_from := date_trunc('month', v_to - interval '1 month')::date; v_to := date_trunc('month', v_to)::date - 1;
    when 'month_to_date' then v_from := date_trunc('month', v_to)::date;
    when 'last_7' then v_from := v_to - 6;
    else v_from := v_to - 29;
  end case;
  if p_key = 'operacoes' then
    v_name := 'operacoes'; v_head := 'Data;Cedente;CNPJ;Valor de face;Valor líquido;Taxa a.m. (%);Parcelas;Situação';
    for r in select o.created_at, c.legal_name, c.cnpj, o.gross_amount, o.net_amount, o.monthly_rate, o.status,
                    (select count(*) from public.operation_items oi where oi.operation_id = o.id) itens
               from public.operations o join public.companies c on c.id = o.company_id
              where o.funder_id = p_funder and (o.created_at at time zone 'America/Sao_Paulo')::date between v_from and v_to order by o.created_at loop
      v_n := v_n + 1; v_csv := v_csv || public._csv_d((r.created_at at time zone 'America/Sao_Paulo')::date) || ';' || public._csv_q(r.legal_name) || ';' || public._csv_q(r.cnpj) || ';' || public._csv_n(r.gross_amount) || ';' || public._csv_n(r.net_amount) || ';'
        || public._csv_n(r.monthly_rate * 100) || ';' || r.itens || ';' || public._csv_q(r.status::text) || E'\r\n';
      exit when v_n >= 20000;
    end loop;
  elsif p_key = 'extrato_duplicatas' then
    v_name := 'extrato-de-duplicatas'; v_head := 'Pago em;Cedente;CNPJ do cedente;Sacado;CNPJ do sacado;NF-e;Parcela;Vencimento;Valor de face;Desconto;IOF;Pago ao cedente;Situação da cobrança;Recebido em';
    for r in select o.paid_at, c.legal_name ced, c.cnpj ced_cnpj, i.recipient_name, i.recipient_cnpj, i.number nfe, ii.number parcela, coalesce(rc.due_date, ii.due_date) due, oi.amount, oi.discount, coalesce(oi.iof, 0) iof,
                    coalesce(rc.status, 'open') st, rc.paid_at rpaid
               from public.operations o join public.companies c on c.id = o.company_id join public.operation_items oi on oi.operation_id = o.id
               join public.invoice_installments ii on ii.id = oi.installment_id join public.invoices i on i.id = ii.invoice_id left join public.receivable_charges rc on rc.installment_id = oi.installment_id
              where o.funder_id = p_funder and o.status in ('paid', 'settled')
                and ((o.paid_at at time zone 'America/Sao_Paulo')::date between v_from and v_to or (rc.paid_at at time zone 'America/Sao_Paulo')::date between v_from and v_to)
              order by o.paid_at, c.legal_name, ii.due_date loop
      v_n := v_n + 1; v_csv := v_csv || public._csv_d((r.paid_at at time zone 'America/Sao_Paulo')::date) || ';' || public._csv_q(r.ced) || ';' || public._csv_q(r.ced_cnpj) || ';' || public._csv_q(r.recipient_name) || ';' || public._csv_q(r.recipient_cnpj) || ';'
        || public._csv_q(r.nfe) || ';' || public._csv_q(r.parcela) || ';' || public._csv_d(r.due) || ';' || public._csv_n(r.amount) || ';' || public._csv_n(r.discount) || ';' || public._csv_n(r.iof) || ';' || public._csv_n(r.amount - r.discount - r.iof) || ';'
        || public._csv_q(r.st) || ';' || public._csv_d((r.rpaid at time zone 'America/Sao_Paulo')::date) || E'\r\n';
      exit when v_n >= 20000;
    end loop;
  elsif p_key = 'lancamentos' then
    v_name := 'lancamentos-contabeis'; v_head := 'Data;Histórico;Código da conta;Conta;Débito;Crédito;Evento contábil';
    for r in select e.entry_date, e.history, a.code, a.name, l.debit, l.credit, ev.name evento
               from public.acct_entries e join public.acct_lines l on l.entry_id = e.id join public.acct_accounts a on a.id = l.account_id left join public.acct_events ev on ev.id = e.event_id
              where e.funder_id = p_funder and e.entry_date between v_from and v_to order by e.entry_date, e.id, l.id loop
      v_n := v_n + 1; v_csv := v_csv || public._csv_d(r.entry_date) || ';' || public._csv_q(r.history) || ';' || public._csv_q(r.code) || ';' || public._csv_q(r.name) || ';' || case when r.debit > 0 then public._csv_n(r.debit) else '' end || ';'
        || case when r.credit > 0 then public._csv_n(r.credit) else '' end || ';' || public._csv_q(r.evento) || E'\r\n';
      exit when v_n >= 20000;
    end loop;
  elsif p_key = 'tesouraria' then
    v_name := 'movimentacoes-da-tesouraria'; v_head := 'Data;Tipo;Favorecido ou origem;Descrição;Conta;Valor';
    for r in select * from public._treasury_flat(p_funder) x where x.status = 'paid' and coalesce(x.paid_at::date, x.d) between v_from and v_to order by coalesce(x.paid_at::date, x.d) loop
      v_n := v_n + 1; v_csv := v_csv || public._csv_d(coalesce(r.paid_at::date, r.d)) || ';' || case when r.direction = 'in' then 'Recebimento' else 'Pagamento' end || ';' || public._csv_q(r.who) || ';' || public._csv_q(r.label) || ';' || public._csv_q(r.account) || ';'
        || public._csv_n(case when r.direction = 'in' then r.amount else -r.amount end) || E'\r\n';
      exit when v_n >= 20000;
    end loop;
  elsif p_key = 'agenda' then
    v_name := 'agenda-de-pagamentos-e-recebimentos'; v_head := 'Vencimento;Tipo;Favorecido ou origem;Descrição;Conta do fundo;Tarifa;Valor';
    for r in select * from public._treasury_flat(p_funder) x where x.status = 'pending' and not x.ext and x.d between v_from and v_to order by x.d loop
      v_n := v_n + 1; v_csv := v_csv || public._csv_d(r.d) || ';' || case when r.direction = 'in' then 'Recebimento' else 'Pagamento' end || ';' || public._csv_q(r.who) || ';' || public._csv_q(r.label) || ';' || public._csv_q(r.account) || ';'
        || case when coalesce(r.fee, 0) <> 0 then public._csv_n(r.fee) else '' end || ';' || public._csv_n(case when r.direction = 'in' then r.amount else -r.amount end) || E'\r\n';
      exit when v_n >= 20000;
    end loop;
  else
    return null;
  end if;
  if v_n = 0 then return null; end if;
  if v_n >= 20000 then v_csv := v_csv || public._csv_q('Arquivo limitado às primeiras 20000 linhas; use um período menor.') || E'\r\n'; end if;
  return jsonb_build_array(jsonb_build_object('Name', v_name || '-' || to_char(v_from, 'YYYY-MM-DD') || '-a-' || to_char(v_to, 'YYYY-MM-DD') || '.csv',
    'Content', encode(convert_to(chr(65279) || v_head || E'\r\n' || v_csv, 'UTF8'), 'base64'), 'ContentType', 'text/csv'));
end $$;
revoke all on function public._report_attach(uuid, text, text) from public, anon, authenticated;

-- O gerador de anexos das rotinas passa a conhecer os relatórios novos; o resto segue com a função antiga (renomeada, sem mudança)
do $$ begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = '_notif_attachment_base') then
    alter function public._notif_attachment(uuid, text, text, text) rename to _notif_attachment_base;
  end if;
end $$;
create or replace function public._notif_attachment(p_funder uuid, p_kind text, p_audience text, p_doc text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_key text := split_part(coalesce(p_kind, ''), ':', 1);
begin
  if v_key in ('operacoes', 'extrato_duplicatas', 'lancamentos', 'tesouraria', 'agenda') then
    if p_audience is distinct from 'usuario' then return null; end if;   -- relatório de gestão: só para a equipe do fundo
    return public._report_attach(p_funder, v_key, nullif(split_part(p_kind, ':', 2), ''));
  end if;
  return public._notif_attachment_base(p_funder, p_kind, p_audience, p_doc);
end $$;
revoke all on function public._notif_attachment(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public._notif_attachment_base(uuid, text, text, text) from public, anon, authenticated;

-- O modelo de e-mail passa a aceitar os relatórios do catálogo (com período opcional); antes só aceitava os 3 anexos por parcela
alter table public.fund_notification_templates drop constraint if exists fund_notification_templates_attachment_check;
alter table public.fund_notification_templates add constraint fund_notification_templates_attachment_check
  check (attachment is null or attachment ~ '^(vencimentos_semana|vencidos|carteira|operacoes|extrato_duplicatas|lancamentos|tesouraria|agenda)(:(last_7|last_30|month_to_date|previous_month))?$');
