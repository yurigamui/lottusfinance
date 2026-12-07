# Referência de produção (lida em 07/12/2026): envio de notificações

Só leitura; não são migrações. Serve de base para o lote 4 (itens 5 e 6). Funções reais em produção, resumidas (corpos fiéis nos trechos citados).

## `_notif_run(p_id uuid) returns integer` (SECURITY DEFINER, search_path '')
- Lê a rotina `r` e o modelo `t` (`fund_notification_templates` por `r.template_id` e `funder_id`; se não achar, `_notif_seed(funder)` e pega por nome conforme `r.content`: 'Parcelas vencidas' | 'Resumo da carteira' | 'Vencimentos da semana').
- `v_from := (select notice_from from app_settings where id=1)`; `v_fund := coalesce(trade_name, legal_name)`; `v_to := hoje+7`; `v_period := 'até hoje'` (vencidos) ou `'de DD/MM a DD/MM'`.
- Destinatários (limit 500): `funder_parties` (`kind = r.audience`, exceto 'usuario'; nome = `coalesce(nullif(legal_name,''), cnpj)`; e-mail = `lower(coalesce(nullif(email,''), representatives->0->>'email'))`; doc = cnpj) UNION ALL equipe (`funder_members` + `auth.users.email`, nome 'equipe', quando `audience='usuario'`); filtra e-mail por `'^\S+@\S+\.\S+$'`.
- Para cada destinatário monta `v_list` (linhas `'• DD/MM/YYYY · R$ · doc'` e, para usuario/cedente, `' · sacado'`, unidas por `<br>`), `v_qtd`, `v_tot` sobre parcelas abertas (`operation_items`→`operations` status 'paid' do fundo→`invoice_installments`→`invoices`, `left join receivable_charges rc2`, `coalesce(rc2.status,'open')='open'`, data = `coalesce(rc2.due_date, ii.due_date)`). Filtro por público: usuario = todas; sacado = `i.recipient_cnpj = f.doc`; cedente = `companies.cnpj (o.company_id) = f.doc`. `doc` do título = 'Título' se `i.number ~ '^(NO|CC|CE)-[0-9a-f]{8}$'`, senão `'NF '||number||'/'||parcela`. Sem parcelas: `continue` (não envia e-mail vazio).
- Variáveis: assunto troca `{{fundo}}`, `{{nome}}`; corpo = `_html_escape(t.body)` e troca `{{nome}}` (escapado), `{{fundo}}` (escapado), `{{periodo}}`, `{{qtd}}`, `{{total}}` (`_brl`), `{{lista}}` (já HTML). `v_paras := regexp_split_to_array(trim(both E'\n' from v_body), E'\n+')`.
- Envio: `v_att := public._notif_attachment(r.funder_id, t.attachment, r.audience, f.doc)`; `perform public._send_email_att(f.email, v_subj, public._email_html(public._html_escape(v_subj), v_paras), regexp_replace(v_body,'<br>',E'\n','g'), 'notificacao_fundo', jsonb_build_object('routine_id', r.id::text), v_from, false, v_att)` dentro de `begin ... exception when others then raise warning`.
- Termina com `update fund_notification_routines set last_run_on = hoje, last_sent = v_sent`.
- A versão em produção AINDA NÃO conhece `trigger_kind='due'`: rotinas de vencimento são enviadas por `run_fund_reminders` (repo, migração 20261204120000), não por `_notif_run`.

## `_fund_remind(p_installment uuid, p_step int, p_log_step int default null, p_kind text default null) returns boolean`
Envia o lembrete de UMA parcela ao sacado (`_fund_payer_email(funder, company, recipient_cnpj)`), textos fixos por `kind` (lembrete/vencimento/cobranca/urgente), grava `charge_reminders(installment_id, step, email, email_log_id) on conflict do nothing`, e-mail via `_send_email(...,'lembrete_fundo', jsonb_build_object('installment_id', ..., 'step', ..., 'kind', ...), v_from)`. Existe também uma versão antiga de 3 argumentos (overload). Não alterar sem teste de regressão do sacado.

## Helpers existentes (usar, não recriar)
`_today_br()`, `_html_escape`, `_brl`, `_fmt_doc`, `_email_html(title, paras[])`, `_send_email`, `_send_email_att`, `_fund_payer_email`, `_notif_seed`, `_notif_attachment`, `_partner_admin()`, `_partner()`.
