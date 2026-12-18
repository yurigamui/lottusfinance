# Partners · Conexões · Webhooks de saída (etapa 2, parte 1)

Status: construída e testada só em Postgres local (155 testes SQL, 58 da biblioteca da função de borda, 0 falhas). **NÃO aplicada, função `partners-webhooks` NÃO publicada, sem agendador.** Depende do OK do Yuri.
Arquivos: migração `supabase/migrations/20261217200000_partners_conexoes_webhooks.sql`, reversão `supabase/rollback/20261217_conexoes_webhooks_reverter.sql`, função `supabase/functions/partners-webhooks/{index.ts,lib.ts}`, teste `scripts/partners-local/webhooks-run.sh`.
Depende de `20261216100000` (usa `_api_op_start/_api_op_end`). Não toca `api_partners`/`api_keys`/`bo_api_*` nem a API de leitura.

## O que o fundo faz (tela Conexões, só admin)
Cadastra **uma** URL HTTPS e escolhe os eventos. Recebe `POST` JSON assinado.

| Evento | Quando |
| --- | --- |
| `operation.paid` | `operations.status` passa a `paid` |
| `operation.settled` | `operations.status` passa a `settled` |
| `debenture_series.subscription_paid` | aporte (`debenture_subscriptions`) é inserido como `paid` ou passa a `paid` |
| `webhook.test` | botão "Enviar teste" (não assinável; sempre enviado) |

Envelope (versão `v1`): `{"id","type","version":"v1","created_at","data":{…}}`. `data` de operação = mesmos campos pt-BR de `/v1/operacoes` **sem** `valor_atualizado`; de aporte = `id, serie_id, emissao, serie, tipo, situacao, valor, quantidade, pu, data_pagamento` (sem dado do investidor).
Cabeçalhos: `Lottus-Signature: t=<unix>,v1=<hex>` (HMAC-SHA256 de `"<t>.<corpo bruto>"` com o segredo), `Lottus-Event-Id`, `Lottus-Event-Type`, `Lottus-Delivery-Attempt`, `User-Agent: Lottus-Webhooks/1`.
Receptor: recalcular o HMAC, comparar em tempo constante, recusar `t` com mais de 5 min de diferença, responder 2xx em até 8 s, **deduplicar por `Lottus-Event-Id`** (entrega "pelo menos uma vez"; paid -> approved -> paid gera 2 eventos).

## Segredo
`whsec_` + 48 hex, guardado no Vault (`fwh_<id do fundo>`); a tabela só tem `secret_id` e os últimos 4. Mostrado **uma vez** (criação e rotação). Rotação vale na hora (sem período com dois segredos): avisar o receptor antes.

## Entrega
Evento entra na fila com 15 s de atraso (o fluxo de pagamento ajusta `paid_at` depois do status) e o corpo é montado no 1º despacho e congelado. Despachante: timeout 8 s, sem redirects (3xx = falha definitiva), DNS resolvido e qualquer IP privado/reservado recusa, nunca lê nem grava o corpo da resposta, nunca registra segredo ou corpo.
Tentativas: 6, com espera de 30 s, 2 min, 10 min, 1 h e 6 h; depois `failed`. Teste: 1 tentativa. 410 e 3xx: falha definitiva. **10 falhas consecutivas desativam o webhook** (`disabled_reason = auto_failures`, pendentes viram `skipped`); salvar de novo com `active = true` zera o contador. Retenção: 30 dias (`_fwh_purge`, chamado a cada execução da função).

## RPCs (authenticated, admin do fundo)
`partner_webhook_get()`, `partner_webhook_save(p_url, p_events, p_active default true)`, `partner_webhook_rotate_secret()`, `partner_webhook_test_send()` (máx. 3 por minuto), `partner_webhook_events_list(p_limit default 50)` (sem payload, sem URL).
Erros: `not_partner`, `forbidden`, `invalid_url`, `url_not_https`, `url_credentials`, `url_ip_literal`, `url_private_host`, `url_bad_port`, `no_events`, `invalid_events`, `not_found`, `too_many_tests`.
Internas (service_role): `_fwh_due(limit)`, `_fwh_secret(id)`, `_fwh_result(id, status, error, http)` (status `delivered|retry|failed`; erro sanitizado para código curto), `_fwh_purge()`; auxiliares `_fwh_url_check`, `_fwh_build`, `_fwh_enqueue`, `_fwh_public`, `_fwh_events`.

## Gatilhos e risco (o ponto sensível)
Três gatilhos AFTER ROW, só enfileiram: `fwh_operation_status` (UPDATE OF status, WHEN mudou para paid/settled), `fwh_subscription_insert` (WHEN status = paid) e `fwh_subscription_status` (UPDATE OF status, WHEN mudou para paid).
- A função só roda na mudança relevante (WHEN), faz 1 consulta por índice único (`funder_id`) e sai se não há webhook ativo que assine o evento: custo ~zero para fundo sem webhook.
- Corpo com `EXCEPTION WHEN OTHERS`: falha ao enfileirar vira WARNING e o pagamento/liquidação segue (testado forçando uma CHECK que falha).
- Atomicidade: o evento está na mesma transação da mudança; se ela der rollback, o evento some. Nada é lido além de NEW.
- Riscos que sobram: (1) `CREATE TRIGGER` pega lock `SHARE ROW EXCLUSIVE` por instantes em `operations` e `debenture_subscriptions`: aplicar fora de horário de pico; (2) o `UPDATE OF status` só dispara se a coluna estiver na lista do SET (fluxos que mudam status por outro caminho, ex.: `session_replication_role = replica`, não geram evento); (3) importação em massa de aportes já `paid` (`partner_subs_import`, até 1.000 linhas) gera até 1.000 eventos de uma vez em fundo com webhook: o receptor precisa aguentar, ou o fundo desativa antes; (4) não há teto de fila por webhook (a auto-desativação limita na prática); (5) a subtransação do bloco EXCEPTION custa microssegundos por evento relevante; (6) outro gatilho BEFORE/AFTER já existente em produção não é alterado, mas não foi visto (ver consultas).
Desligar rápido sem rollback: `alter table public.operations disable trigger fwh_operation_status;` (idem nos de aporte).

## Segurança
SSRF: validação de texto no banco (https, porta 443/vazia, sem credenciais, sem IP literal/hex/decimal/IPv6, sem host de uma etiqueta, sem `.local/.internal/.lan/...`, sem nip.io/sslip.io, 500 caracteres) e repetida na função de borda, que ainda resolve A/AAAA e recusa host se **qualquer** endereço for privado. Limitação: o `fetch` resolve DNS de novo, então um domínio malicioso com TTL 0 (DNS rebinding) ainda pode trocar o IP entre a checagem e a conexão; mitigação parcial: a função roda na infraestrutura do Supabase, sem rede interna do cliente, e `redirect: manual`. Fechar de vez exigiria fixar o IP na conexão (não suportado pelo `fetch` do Deno).
Isolamento: `_fwh_build` filtra pelo fundo do webhook; evento com entidade de outro fundo vira `failed/entity_gone` e nunca é enviado (testado).

## Colocar no ar (depende do Maestro/Yuri)
1. Rodar as consultas de leitura abaixo. 2. Aplicar a migração em branch, rodar o teste, depois produção com OK. 3. Definir o segredo `WEBHOOKS_CRON_SECRET` e publicar `partners-webhooks` (verify_jwt desligado). 4. Agendar `POST` a cada minuto com `Authorization: Bearer <WEBHOOKS_CRON_SECRET>` (pg_cron + pg_net ou agendador do Supabase; decisão do Maestro). 5. Tela em Conexões (não construída nesta etapa).

## Consultas de leitura para o Maestro (rodar antes de aplicar)
Os corpos do motor dos parceiros da Lottus (`api_events`, `_api_emit`, `_api_events_due`, `_api_event_result`, `bo_api_retry_events`, `_api_webhook_target`) **não estão no repositório**; usei o desenho pedido sem copiá-los. Para comparar:
```sql
select p.proname, pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_api_emit','_api_events_due','_api_event_result','bo_api_retry_events','_api_webhook_target');
select column_name, data_type from information_schema.columns where table_schema='public' and table_name='api_events' order by ordinal_position;
```
```sql
-- gatilhos já existentes (e desligados) nas duas tabelas
select tgrelid::regclass, tgname, tgenabled, pg_get_triggerdef(oid) from pg_trigger where tgrelid in ('public.operations'::regclass,'public.debenture_subscriptions'::regclass) and not tgisinternal;
-- rótulos dos status
select t.relname, e.enumlabel from pg_attribute a join pg_class t on t.oid=a.attrelid join pg_enum e on e.enumtypid=a.atttypid where a.attname='status' and t.relname in ('operations','debenture_subscriptions') order by 1, e.enumsortorder;
-- colunas usadas pela migração (o bloco 0 aborta se faltar)
select table_name, column_name, data_type from information_schema.columns where table_schema='public' and ((table_name='debenture_subscriptions' and column_name in ('quantity','unit_price','pay_date','created_at','amount','status','series_id')) or (table_name='operations' and column_name in ('status','paid_at','settled_at','funder_id','monthly_rate')));
-- Vault, cron e net; assinatura das funções do Vault; dono e BYPASSRLS
select extname, extversion from pg_extension where extname in ('supabase_vault','pg_cron','pg_net');
select proname, pg_get_function_arguments(oid) from pg_proc where pronamespace='vault'::regnamespace and proname in ('create_secret','update_secret');
select c.relowner::regrole, r.rolbypassrls from pg_class c join pg_roles r on r.oid=c.relowner where c.oid='public.operations'::regclass;
-- quem muda status para paid/settled e se ajusta paid_at depois
select proname from pg_proc where pronamespace='public'::regnamespace and prosrc ~* 'update\s+public\.operations[^;]*status\s*=\s*''?(paid|settled)';
-- volume (impacto em carga em massa)
select status, count(*) from public.operations group by 1; select status, count(*) from public.debenture_subscriptions group by 1;
select count(*) from supabase_migrations.schema_migrations where version = '20261216100000';
```
