# Auditoria 3.1 a 3.3: invest_evolucao (Lottus Invest)

Texto para salvar em `/home/user/lottusfinance/docs/agente/invest/auditoria-3-1-a-3-3.md`.

Escopo: `/home/user/lottusfinance/supabase/migrations/20261213110000_invest_evolucao.sql` e `/home/user/lottusfinance/supabase/rollback/20261213_invest_evolucao_reverter.sql`.

Método: só leitura de código. Não tive acesso ao banco, não rodei teste e não apliquei nada. Tudo o que depende de estado de produção está na seção "Consultas a rodar em produção", marcado como NÃO VERIFICADO. Não vi nenhum CPF, CNPJ ou segredo.

## Veredito

APROVADA COM RESSALVAS. Não achei bloqueante de segurança no código da migração. Antes de aplicar, rode as consultas P1 a P6 (principalmente P1, P2 e P4) e trate as ressalvas M1 a M3.

| Id | Severidade | Resumo |
|---|---|---|
| A1 | Média | Sem proteção contra chamada em laço: cada chamada custa cerca de 0,5 s de CPU no pior caso e não há limite por usuário nem `statement_timeout`. |
| A2 | Média (a confirmar) | Não está no repositório quem pode executar `_position_value`, `_position_qty` e `_series_pu`. Se `authenticated` ou `anon` puder, qualquer pessoa leria o valor de qualquer investidor. É risco existente, não criado por esta migração. |
| A3 | Baixa | Aporte ou resgate `paid` sem `pay_date` some da Evolução e continua no Painel. Hoje são 0 em produção, mas nada impede que apareçam. |
| A4 | Baixa | Índice novo é de pouco ou nenhum ganho com 118 aportes. Está em ordem de colunas que não substitui nenhum índice atual. O rollback o remove sem checar se ele já existia. |
| A5 | Baixa | Quando não há aporte pago no escopo, `period.points` diz 6, 12 ou 24 e os dados vêm vazios. |
| A6 | Informativa | Caminho de juros (`debenture_redemption_lots`) não tem dado real (0 lotes). Os testes usam cópias das helpers, com `_series_factor` simplificado. |
| A7 | Informativa | Falta uma checagem de que a `_position_value` de produção é a versão com `_lot_pu_of`. |

## 1. Vazamento de dados

Lista branca de chaves: OK.

- A resposta tem só estas chaves.
- Topo: `as_of`, `selected`, `selected_series`, `period`, `funds`, `totals_series`, `series_list`, `series_data`, `truncated`, `limits`.
- Por fundo e por série: `fund_id`, `fund`, `series_id`, `series`, `status`, `first_date`, `pending_redemptions` (só contagem), `points`, `flows`, `period_totals`, `undated_paid`.
- `party_id` (investidor) é usado só internamente, dentro de `v_sers` e das CTEs. Não sai na resposta.
- Não saem `document`, `email`, `investor`, `investor_id`, `indexer`, `rate`, comissão nem originador.
- `_positions` não é chamada, então `document` (CNPJ) e `email` nem entram na função.
- `selected` e `selected_series` só repetem o parâmetro. Eles só chegam à resposta depois de validados, ou são null.
- Nomes de fundo (`trade_name` ou `legal_name`) só dos fundos do próprio usuário.

Isolamento entre investidores: OK.

- Todo caminho parte de `invest_accounts.user_id = auth.uid()` com `funders.active`.
- As séries exigem `s.funder_id = ia.funder_id`.
- Os aportes e resgates são ligados por `series_id` e `party_id` do próprio usuário.
- A função é DEFINER e ignora RLS, mas o escopo é refeito à mão em todas as consultas que li. Não achei consulta sem `party_id`.

Entre plataformas: OK.

- Só tabelas `debenture_*`, `funders` e `invest_accounts`.
- Uma conta de Partners ou Sign sem `invest_accounts` recebe `forbidden`.
- Não vi ligação com `profiles` nem com `companies`.

## 2. Parâmetros e oráculos de existência

- `p_funder`: fora do conjunto do usuário (de outro, inativo ou inexistente) dá `forbidden`, a mesma resposta nos três casos.
- `p_series`: série de outro investidor, inexistente, inativa, de `fidc_quota`, sem aporte pago dele ou fora de `p_funder` dá `forbidden` igual. Não há oráculo de existência por mensagem.
- Diferença de tempo: o `forbidden` de `p_funder` é mais rápido que o de `p_series`, porque o segundo roda a consulta de séries antes. Isso só revela coisas que o próprio usuário já sabe (os fundos dele). Risco desprezível.
- `p_period`: validado por lista (`6m`, `12m`, `24m`, `all`). Nulo ou outro valor dá `invalid_period`. A validação vem depois dos `forbidden`, então não vira oráculo.
- SQL dinâmico: não há. Os parâmetros entram só em comparações, sem concatenação. Não há injeção.
- Mensagens `mfa_required`, `terms_pending` e `terms_unavailable` dependem só do estado do próprio usuário. Sem sessão, `_invest_require_aal2` retorna e `_invest_require_terms` levanta `forbidden`, então o anônimo cai no mesmo código.
- Usuário sem fator MFA verificado passa pelo aal2. Está coerente com a migração 20261212100000, mas confirme que é a regra desejada.

## 3. Grants, EXECUTE e SECURITY DEFINER

- `security definer` com `set search_path to ''`: OK.
- Os objetos de `public` e `auth` estão qualificados.
- Funções de `pg_catalog` (`extract`, `make_interval`, `generate_series`, `round`, `jsonb_*`) funcionam com path vazio.
- `revoke all ... from public, anon` seguido de `grant execute ... to authenticated`: OK. O padrão do Supabase dá EXECUTE a `anon` por default privileges, e o revoke explícito cobre isso. O `service_role` mantém o acesso, o que é normal. Confirmar em P1.
- A função é `stable` e não grava. Não há DML. Não há tabela nova, então não há RLS a configurar.
- `_invest_require_aal2` e `_invest_require_terms` têm EXECUTE revogado de `public`, `anon` e `authenticated` (migração 20261212100000, linhas 185 e 186). Isso funciona porque a chamada vem de dentro de função DEFINER.

### A2. Helpers compartilhadas com Partners (a confirmar em produção)

- `_lot_pu_of` tem EXECUTE só para `service_role` (partners_resgate_juros, linhas 303 a 306).
- Não achei no repositório revoke ou grant para `_position_value`, `_position_qty` e `_series_pu`. Elas são DEFINER, recebem `p_investor` livre e leem `debenture_*` sem checar `auth.uid()`.
- Se `authenticated` (ou pior, `anon`) tiver EXECUTE por default privileges, qualquer usuário logado chamaria `rpc/_position_value` com o `investor_id` de outro. Isso vaza valor de carteira e serve como oráculo de existência de investidor, série e aporte.
- A Evolução não cria o problema, mas ele passa a pesar mais porque ela depende dessas funções. Se P1 mostrar EXECUTE aberto, é achado alto de pré-existente. Corrigir em migração à parte, com revoke de `public`, `anon` e `authenticated` e grant a `service_role`.
- Revoke nessas helpers não quebra a Evolução. Ela é DEFINER (dono postgres) e chama as helpers como dono. Só conferir que o dono tem EXECUTE (P1).

### A7. Dependência de Partners

- As pré-condições conferem só a existência de `_position_value`, `_position_qty` e `_today_br`. Não conferem que a `_position_value` de produção é a versão com `_lot_pu_of` e `kind = 'resgate'`.
- A seção 12 do manual pede o corpo atual. Rode P5 e compare com o corpo "REAL" usado em `supabase/tests/_stub_invest_painel.sql`.
- Impacto de qualquer mudança futura em Partners nessas funções: a Evolução muda de valor junto. A reverificação é obrigatória pela regra 14. Registre a dependência em `docs/agente/invest/mapa-de-vinculos.md`.

## 4. Minimização LGPD da resposta

- OK. Sem identificador de pessoa nem de investidor.
- Dados financeiros só do titular.
- `series_id` e `fund_id` são identificadores internos que o titular já enxerga no Painel.
- `pending_redemptions` é contagem, sem valores nem datas por resgate.
- Sem log de PII. A função não grava, não faz `raise notice`, e as mensagens de erro são fixas.
- Ponto de atenção: `flows` e `points` dão por mês o aporte, o líquido e a contagem. É dado do próprio titular. Sem problema.

## 5. A1. Abuso de recurso (chamada em laço)

Medido pelo construtor, não por mim: custo por chamada de ~0,5 s no pior caso.

Controles que já existem:
- até 61 pontos;
- pontos × aportes pagos ≤ 3000 (o período é cortado do mais antigo para o mais novo);
- até 50 séries na lista;
- `p_series` limita a uma série.

O que falta:
- Nenhum limite por usuário. Um usuário autenticado com aal2 pode disparar chamadas em paralelo e ocupar CPU e conexões do pool. Cada chamada consome 3000 unidades de custo.
- Sem `statement_timeout` no nível da função.
- O teto de custo mede só `v_aportes` do escopo. A CTE `ls` calcula `_position_value` e `_position_qty` para todas as séries do usuário na data de hoje, inclusive quando `p_series` está preenchido, e isso não entra no teto. O custo é de 1 ponto, então é pequeno. Se o usuário tiver centenas de séries ou milhares de lotes, mede mal.
- Escalada: a carteira do usuário cresce com os aportes dele (e o teto reduz os pontos), mas o custo por chamada nunca cai abaixo de 1 ponto × todos os aportes. Um usuário com muitos aportes ainda custa caro em 1 ponto.

Proteções sugeridas, da mais barata à mais cara:
1. `set statement_timeout to '5s'` na própria função (cláusula `SET` aceita no `create function`). Corta o pior caso sem tocar a lógica.
2. Trava por usuário: `if not pg_try_advisory_xact_lock(hashtextextended(v_uid::text, 0)) then raise exception 'busy'; end if;` no início, depois dos gates. Uma chamada por vez por usuário; as demais recebem `busy` e o front tenta de novo. Barato e sem tabela nova.
3. Cache no front: reaproveitar a resposta por período e por fundo, e só chamar `p_series` quando abrir o detalhe, com debounce. Já é o desenho (totais reaproveitados).
4. Rate limit com tabela de contagem por usuário e minuto. Só se 1 e 2 não bastarem, porque grava dados numa RPC que hoje é de leitura pura (muda `stable` para `volatile`). Não recomendo agora.
5. Monitorar: `pg_stat_statements` (média e máximo de `invest_evolucao`) por 1 semana depois do release.

Decisão para o Yuri: aprovar 1 e 2 como parte da migração. É técnico e reversível. Eu acrescentaria `lock_timeout` ao script de aplicação.

## 6. Índice novo `debenture_subscriptions_investor_series_idx (investor_id, series_id)`

Necessário? Hoje, não. Útil? Pouco, mas com ganho futuro.

- Com 118 aportes (e 11 séries), qualquer plano usa varredura sequencial ou o índice atual com custo desprezível. O ganho mensurável é zero hoje.
- Não é redundante com `debenture_subs_series_idx(series_id)`. Os dois começam em colunas diferentes (investor_id contra series_id). O novo cobre buscas por investidor, que o índice de series_id não cobre.
- Não é redundante com `debenture_subscriptions_pending_investor_idx`. Esse é parcial (`status = 'pending'`) e só serve para aportes pendentes. As consultas daqui usam `status = 'paid'`.
- Problema de ordem de colunas: as consultas desta migração filtram por igualdade nas duas colunas (`series_id` e `investor_id`). Para isso, a ordem `(series_id, investor_id)` serviria igual e ainda tornaria `debenture_subs_series_idx` redundante (poderia ser removido depois, economizando escrita). `debenture_redemptions` já usa `(series_id, investor_id)`. Por consistência, prefiro `(series_id, investor_id)`. Se o motivo da ordem atual for uma consulta só por `investor_id` (por exemplo, "meus aportes"), mantenha.
- Peso: com 118 linhas, em torno de 16 kB de índice. Custo de escrita em INSERT e UPDATE de aportes desprezível neste volume.
- Bloqueio na criação: `CREATE INDEX` sem `CONCURRENTLY` toma SHARE na tabela e bloqueia escrita durante a construção. Com 118 linhas dura milissegundos. Não dá para usar `CONCURRENTLY` dentro de transação de migração. Aceitável neste tamanho. Aplique com `lock_timeout` curto (ex.: 3 s).
- Recomendação: opcional. Se o objetivo é só a Evolução, pode ser removido da migração sem perda e reavaliado quando houver volume (medir com P4). Se for mantido, trocar a ordem para `(series_id, investor_id)` ou justificar a atual. Isso exige reabrir o teste local.

### Rollback (A4)

- Remove a função e o índice com `if exists`, e a ordem (rollback antes do da 20261212100000) está correta e documentada.
- Falha: `drop index if exists` remove o índice mesmo se ele já existisse antes da migração. O próprio cabeçalho avisa disso. Como a regra é que o rollback seja seguro, rode P3 antes. Se o índice ou um equivalente existir, apague a linha 6 do rollback.
- O `drop function if exists` leva junto o comentário e os grants. Não há outro objeto criado.
- O rollback não foi testado por mim.

## 7. Consistência de dados

Fatos de produção informados (13/12): 0 aportes e 0 resgates `paid` sem `pay_date`; 0 com `pay_date` futuro; 0 lotes; 11 séries; 118 aportes.

- Aporte ou resgate `paid` sem `pay_date` (A3):
- A função conta em `undated_paid`, mas `_position_value` e `_position_qty` com `p_asof` não nulo exigem `pay_date <= p_asof`. O item some dos valores e fluxos e continua no Painel. A diferença só aparece se surgir um caso, e o aviso fica no `undated_paid`.
- Mesmo com 0 hoje, nada impede de novo. Sugestão fora desta migração: `check (status <> 'paid' or pay_date is not null)` em `debenture_subscriptions` e `debenture_redemptions`, criado como `not valid` e validado depois de P2. Decisão do Yuri (muda regra de dados).
- `pay_date` futuro: a Evolução só conta até `as_of` (hoje), e o Painel conta. A diferença está documentada na migração. Com 0 casos não há impacto.
- Resgates cancelados: excluídos em todo lugar (`status = 'paid'` nos valores e fluxos, `status = 'pending'` na lista de pendentes). Aportes cancelados e pendentes também ficam fora. OK.
- Resgate maior que o aporte numa data (resgate `paid` com `pay_date` antes do primeiro aporte do lote, ou quantidade acima da posição): `_position_qty` pode ficar negativa, `closed` fica falso e a série aparece como aberta. Hoje improvável (0 lotes, 118 aportes). Rodar P6.
- Juros: `cost = 0` nos juros, então não alteram `invested`. Correto pela regra declarada. O caminho de juros nunca rodou com dado real (A6): 0 lotes em `debenture_redemption_lots`.
- A5: sem aporte pago no escopo (`v_first` nulo), `v_months` fica em 6, 12 ou 24 e `period.points` mostra isso, mas `points` e `flows` vêm vazios. O front deve tratar como estado vazio e não confiar em `period.points`. Baixa gravidade; corrigir mostrando 0 ou null.
- A5, outro caso: se o usuário tem conta ativa, mas só séries `fidc_quota` ou sem aporte pago, a função devolve fundos com listas vazias. Garantir tela de estado vazio.

## 8. Consultas de leitura a rodar em produção antes de aplicar

Todas só leem. Rodar numa sessão `read only`. Nenhuma devolve CPF, CNPJ ou valor de investidor.

```sql
-- P1. EXECUTE das helpers e da função alvo (A2). Esperado: sem anon e sem authenticated nas helpers.
select p.proname, pg_get_function_identity_arguments(p.oid) args, p.prosecdef, p.proconfig,
     has_function_privilege('anon', p.oid, 'execute') anon_exec,
     has_function_privilege('authenticated', p.oid, 'execute') auth_exec,
     has_function_privilege('public', p.oid, 'execute') public_exec,
     pg_get_userbyid(p.proowner) dono
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
and p.proname in ('_position_value','_position_qty','_lot_pu_of','_lot_pu','_series_pu','_series_factor','_series_start','_today_br',
                  '_invest_require_aal2','_invest_require_terms','_positions','invest_evolucao','invest_painel');

-- P2. Reconfirmar os fatos de 13/12 e achar casos de borda (A3, seção 7).
select
(select count(*) from debenture_subscriptions where status='paid' and pay_date is null) aportes_paid_sem_data,
(select count(*) from debenture_redemptions   where status='paid' and pay_date is null) resgates_paid_sem_data,
(select count(*) from debenture_subscriptions where status='paid' and pay_date > public._today_br()) aportes_futuros,
(select count(*) from debenture_redemptions   where status='paid' and pay_date > public._today_br()) resgates_futuros,
(select count(*) from debenture_redemptions   where status='pending' and kind='resgate') resgates_pendentes,
(select count(*) from debenture_redemption_lots) lotes,
(select count(*) from debenture_subscriptions) aportes,
(select count(*) from debenture_series) series;

-- P3. Índices atuais (A4). Esperado: pkey, debenture_subs_series_idx, debenture_subscriptions_pending_investor_idx e NENHUM debenture_subscriptions_investor_series_idx.
select indexname, indexdef from pg_indexes
where schemaname='public' and tablename in ('debenture_subscriptions','debenture_redemptions','debenture_redemption_lots') order by 1;

-- P4. Uso e tamanho dos índices (decidir sobre o índice novo). Rodar de novo com a tabela mais cheia.
select relname, indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid)) tamanho
from pg_stat_user_indexes where relname in ('debenture_subscriptions','debenture_redemptions');
select count(*) linhas, pg_size_pretty(pg_total_relation_size('public.debenture_subscriptions')) tabela from public.debenture_subscriptions;

-- P5. Corpo atual das helpers (A7). Confirmar _lot_pu_of em _position_value e kind='resgate' em _position_qty/_position_value.
select p.proname, position('_lot_pu_of' in pg_get_functiondef(p.oid)) usa_lot_pu_of,
     position($$kind = 'resgate'$$ in pg_get_functiondef(p.oid)) filtra_resgate
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('_position_value','_position_qty');

-- P6. Consistência de posição: séries/investidores com quantidade negativa em alguma data, ou resgate paid anterior ao 1º aporte (sem valores nominais na saída).
select s.id series_id, count(*) filter (where public._position_qty(s.id, b.investor_id, public._today_br()) < 0) qtd_negativa_hoje
from debenture_series s join (select distinct series_id, investor_id from debenture_subscriptions where status='paid') b on b.series_id = s.id
group by s.id having count(*) filter (where public._position_qty(s.id, b.investor_id, public._today_br()) < 0) > 0;

select count(*) resgates_antes_do_primeiro_aporte
from debenture_redemptions r
where r.status='paid' and r.kind='resgate'
and r.pay_date < (select min(b.pay_date) from debenture_subscriptions b where b.series_id=r.series_id and b.investor_id=r.investor_id and b.status='paid');

-- P7. RLS e grants das tabelas lidas (a função é DEFINER; confirmar que a tabela não está exposta a anon).
select c.relname, c.relrowsecurity rls, c.relforcerowsecurity force_rls,
     has_table_privilege('anon', c.oid, 'select') anon_sel, has_table_privilege('authenticated', c.oid, 'select') auth_sel
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('debenture_subscriptions','debenture_redemptions','debenture_redemption_lots','debenture_series','invest_accounts','funders');

-- P8. Unicidade de invest_accounts (evitar linha duplicada multiplicando totais): esperado 0 linhas.
select user_id, funder_id, party_id, count(*) from invest_accounts group by 1,2,3 having count(*) > 1;

-- P9. Maior carteira por investidor, para dimensionar o custo (teto 3000): usuários com mais aportes pagos.
select count(*) aportes_pagos from debenture_subscriptions where status='paid' group by investor_id order by 1 desc limit 5;

-- P10. Depois de aplicar (outra sessão): confirmar grants da nova função e o plano do índice.
select has_function_privilege('anon','public.invest_evolucao(uuid,text,uuid)','execute') anon_exec,
     has_function_privilege('authenticated','public.invest_evolucao(uuid,text,uuid)','execute') auth_exec;
```

## 9. Pendências e pedidos de mudança

Antes de aplicar (corrigir na migração, depois reverificar):
1. M1. Acrescentar `set statement_timeout to '5s'` e a trava `pg_try_advisory_xact_lock` por usuário (seção 5, itens 1 e 2).
2. M2. Decidir o índice: remover da migração, ou trocar a ordem para `(series_id, investor_id)` e justificar. Ajustar o rollback conforme P3.
3. M3. Corrigir `period.points` quando não há aporte pago (A5), e confirmar o estado vazio no front.

Antes de aplicar (só consulta): P1 a P10 acima. O resultado de P1 pode virar achado alto sobre as helpers.

Fora da migração, a registrar em `docs/agente/invest/pendencias.md`:
- A2: revogar EXECUTE das helpers para `authenticated` e `anon`, se P1 confirmar. Migração separada, e reverificar Partners (regra 14).
- A3: `check` `status <> 'paid' or pay_date is not null`, como `not valid`, depois validar. Decisão do Yuri.
- A6 e A7: rodar o teste da Evolução também contra cópia do banco de produção com as funções reais, num branch. Os testes atuais usam `_series_factor` simplificado, então não provam valor com juros e índices reais.

## 10. O que não foi testado

- Nada foi executado: não rodei `scripts/test-db.sh`, nenhuma consulta e nenhuma chamada de RPC.
- Não medi o custo por chamada. Os 0,5 s e os 0,3 ms por unidade vêm da nota do construtor.
- Não li `supabase/tests/invest_evolucao.sql` nem `docs/agente/invest/arquitetura-parte-3.md`.
- Grants reais de produção, índices reais, corpo real das helpers e RLS das tabelas dependem de P1, P3, P5 e P7.
- Não verifiquei o front que consome a RPC.

---
## Conferências do Maestro em produção (13/12/2026, só leitura)
- A2: `_position_value`, `_position_qty`, `_series_pu`, `_lot_pu*`, `_positions` NÃO são executáveis por anon nem authenticated (conferido em 10/12 e reconfirmado); só `_today_br()` é executável por authenticated. A2 fechado.
- P5: `_position_value` usa `_lot_pu_of` e filtra `kind='resgate'`; `_position_qty` filtra `kind='resgate'` (corpo coerente com o stub).
- P6: 0 posições com quantidade negativa hoje; **1 resgate pago anterior ao primeiro aporte da mesma série/investidor** (anomalia de dado: levar ao Yuri, I-048).
- P7: anon sem SELECT nas 6 tabelas lidas. P8: 0 duplicidades em `invest_accounts`. P9: maior carteira = 21 aportes pagos (custo máx. ~21x61=1.281, abaixo do teto 3000).
- P3: sem índice equivalente (existentes: pkey, `debenture_subs_series_idx`, `debenture_subscriptions_pending_investor_idx`).
