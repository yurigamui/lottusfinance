# Partners · Contabilidade: lançamentos manuais e regras automáticas (17/12/2026)

Migração `20261217100000_partners_contabil_manuais.sql` (NÃO APLICADA). Teste local: `bash scripts/partners-local/contabil-run.sh` (76 de 76, rollback e reaplicação ok).

## 1. O que é "manual"
- **Manual** = `acct_entries.source` nulo OU começando por `manual:` (`_acct_is_manual`). Só estes podem ser editados e excluídos.
- **`bank:`** = lançamento da conciliação do extrato. Fica TRAVADO: apagar deixaria a linha do extrato conciliada sem lançamento. O caminho é desfazer a conciliação. Mudar isso é decisão do Yuri (basta ampliar `_acct_is_manual`).
- **Automático** = qualquer outro prefixo (`op`, `sub`, `red`, `jur`, `val`, `pay`, `comop`, `comsub`, `escr`): travado; o `_acct_sync` os regenera. Para mudar um automático, mude a origem (pagamento, operação, regra).
- SUPOSIÇÃO a confirmar (consulta A abaixo): `partner_acct_entry_save` grava `manual:...` (ou nulo). O diagnóstico mostrou 982 linhas todas com prefixo, então o botão Excluir nunca funcionou para nenhuma.

## 2. Contrato para o front
- `partner_acct_entry_list()` ganha, por lançamento: `editable` (boolean), `origin` (`manual`|`bank`|`auto`), `src` (prefixo do source, ex. `op`, `pay`), `ref` (texto depois do prefixo, para o link da origem). `kind` NÃO mudou (continua "Lançamento" para manual e bank).
- `partner_acct_entry_update(p)`: `p = {id, date?, history?, lines?: [{account_id, debit, credit}]}`. Sem `lines` as linhas ficam como estão; com `lines` substitui todas (2 a 50 linhas, cada uma com débito OU crédito, contas analíticas ativas do fundo, débitos = créditos). Data não pode ser futura. Devolve `{ok, id}`.
- `partner_acct_entries_delete(p_ids uuid[], p_strict boolean default false)`: até 200 ids, uma transação. Devolve `{ok, deleted, refused:[{id, reason}]}`. Com `p_strict = true`, qualquer recusa cancela tudo (`batch_refused`).
- `partner_acct_entry_delete(p_id)`: um lançamento; erro por código (antes só falhava).
- `partner_acct_rule_catalog()`: lista única dos tipos de regra (`key, label, base, group, emitted, default, pending?`). A tela "Regras de Lançamento" deve listar isto em vez de `LOTTUS_TYPES`; `emitted = false` aparece desabilitado com a pergunta (`pending`).
- Erros (texto sugerido): `cannot_sign` sem permissão; `entry_locked` "Lançamento automático ou de conciliação: não pode ser alterado aqui"; `period_closed` "Período fechado"; `not_found`; `unbalanced`; `invalid_account`; `invalid_input`; `future_date`; `empty_ids`; `too_many_ids` (máx. 200); `batch_refused`; `concurrent_change`.
- Quem pode: `_partner()` + `can_sign`, o mesmo critério que a tela já usa para "Nova movimentação" e "Excluir". Auditoria em `funder_changes`: `acct_entry_updated` (antes/depois) e `acct_entries_deleted` (com as linhas apagadas, para refazer à mão se preciso).
- Período fechado: só vale se existir `funders.acct_closed_until` (não se sabe se existe). Sem a coluna, nada é congelado.

## 3. Auditoria das regras automáticas (lido de `_acct_sync`, `_acct_post`, migrações 20261208 e 20261211)
Precedência quando há mais de uma fonte: evento escolhido no pagamento > evento da série (integralização/valorização) > regra do fundo (`acct_rules`, escopo `lottus`) > contas padrão. A regra troca as linhas pelas do evento, com percentuais sobre o valor-base (soma dos débitos).

| Evento automático | source | Contas padrão hoje | Regra hoje | Parametrizável antes? | Depois da migração |
| --- | --- | --- | --- | --- | --- |
| Integralização paga | `sub:` | D Banco / C Debêntures da integralização | `integralizacao` (+ evento da série) | Sim | Sim |
| Comissão de originação (integralização) | `comsub:` | D Desp. comissão / C Comissões a pagar | `comissao_integralizacao` | Sim | Sim |
| Valorização de debêntures | `val:` | D Desp. valorização / C Debêntures | `valorizacao` (+ evento e periodicidade da série) | Sim | Sim |
| Resgate de debêntures (baixa, IR, IOF, líquido) | `red:` | D Debêntures por aporte e Desp. rendimento / C IR retido / C IOF retido / C Resgates a pagar | `resgate` | Sim | Sim |
| **Pagamento de juros de debêntures** | `jur:` | D Debêntures por aporte / C IR / C IOF / C Resgates a pagar | **nenhuma** | **Não** | **Sim: `juros`** |
| Operação paga ao cedente | `op:` (paga ou liquidada) | D Direitos creditórios a vencer (por instrumento) / C Banco (líquido) / C Rendimento a apropriar | `operacao` | Sim | Sim |
| Comissão de originação (operação) | `comop:` | D Desp. comissão / C Comissões a pagar | `comissao_operacao` | Sim | Sim |
| Custo de escrituração | `escr:` | D Desp. escrituração / C Fornecedores | `escrituracao` | Sim | Sim |
| Pagamento de comissão, resgate, escrituração (Tesouraria) | `pay:` | D conta a pagar / C Banco | `pg_comissao_integralizacao`, `pg_comissao_operacao`, `pg_resgate`, `pg_escrituracao`; ou o evento escolhido no pagamento | Sim | Sim |
| Movimentação avulsa (entrada/saída) | `pay:` kind avulso | Saída: D conta escolhida ou Desp. diversas / C Banco; entrada inverso, ou "A classificar" | evento escolhido; sem ele, `pg_avulso` | Sim | Sim |
| **Pagamento de juros na Tesouraria** | `pay:` kind resgate | D Resgates a pagar / C Banco | dividia a `pg_resgate` com o resgate comum | Só junto com o resgate | **`pg_juros`** (sem ela continua na `pg_resgate`) |
| Pagamento de operação ao cedente pela Tesouraria | (gera o `op:`) | idem `op:` | `operacao` | Sim | Sim |
| Conciliação do extrato | `bank:` | escolhidas na conciliação | regras de escopo `extrato` (a tela não edita mais; as gravadas continuam valendo) | Parcial | inalterado |
| Taxa/tarifa de pagamento (`fund_payment_fees`) | nenhum | sem lançamento | nenhuma | Não | Catálogo `tarifa_pagamento`, `emitted=false` |
| Estorno de operação | nenhum | o lançamento `op:` simplesmente some | nenhuma | Não | `estorno_operacao`, `emitted=false` |
| Recebimento do sacado / liquidação / recompra | nenhum | sem lançamento | nenhuma | Não | `recebimento_sacado`, `emitted=false` |
| Apropriação do rendimento das operações | nenhum | "Rendimento a apropriar" nunca é reconhecido | nenhuma | Não | `apropriacao_operacao`, `emitted=false` |
| Juros de nota comercial | nenhum | sem lançamento | nenhuma | Não | `juros_nota_comercial`, `emitted=false` |
| Fatura da Lottus ao fundo (taxas da Lottus) | nenhum | sem lançamento | nenhuma | Não | `fatura_lottus`, `emitted=false` |
| IR/IOF recolhidos (guia paga) | `pay:` avulso | via movimentação avulsa | evento escolhido | Sim | Sim |

O que foi feito: as duas lacunas que o motor já gera (`juros`, `pg_juros`) agora têm regra, com padrão igual ao comportamento atual (sem regra cadastrada nada muda; nenhum lançamento gravado é alterado; um teste compara `_acct_post` antes e depois). As seis lacunas sem lançamento automático NÃO foram implementadas: dependem de decisão contábil.

## 4. Perguntas para o Yuri (uma por vez, com a recomendação)
1. **Tarifa de pagamento**: qual conta de despesa bancária, e a tarifa entra por este lançamento ou só pelo extrato (para não duplicar)? Recomendo: lançamento automático opt-in (só quando houver regra) e extrato conciliando contra ele.
2. **Estorno de operação**: manter o sumiço do lançamento ou gerar lançamento de reversão datado? Recomendo reversão datada (rastro contábil).
3. **Recebimento do sacado e recompra**: contas e momento da baixa dos direitos creditórios.
4. **Apropriação do rendimento das operações**: reconhecer receita por competência (periodicidade, contas)? Hoje "Rendimento a apropriar" só cresce.
5. **Juros de nota comercial**: provisão e pagamento, contas.
6. **Fatura da Lottus**: entra na contabilidade do fundo? Conta e momento.
7. **`bank:` editável/excluível?** Recomendo manter travado.

## 5. Consultas de leitura de produção (rodar ANTES de aplicar)
A. Origem dos lançamentos: `select split_part(coalesce(source,''),':',1) p, count(*) from acct_entries group by 1 order by 2 desc;` e uma amostra de 5 `source` de `manual:` e de `bank:`.
B. Corpos reais (colar para o arquiteto): `select pg_get_functiondef('public.partner_acct_entry_save(jsonb)'::regprocedure);` idem `partner_acct_entry_delete(uuid)`, `partner_acct_rules_save(jsonb)`, `partner_acct_rules()`, `_acct_seed_tipos(uuid)`, `partner_acct_post()` (confirmar quem pode gravar: `can_sign` ou admin; se `entry_save` exigir admin, trocar o critério das RPCs novas por `_partner_admin()`; e se há trava de período).
C. Período fechado: `select column_name from information_schema.columns where table_schema='public' and table_name in ('funders','acct_entries') and (column_name ilike '%clos%' or column_name ilike '%lock%' or column_name ilike '%fech%');`
D. Vínculo com a conciliação: lançamentos `manual:` apontados por linhas do extrato (tabela de linhas do banco, coluna do lançamento), para garantir que nenhum manual está conciliado; e `select polname, polcmd from pg_policy where polrelid in ('acct_entries'::regclass,'acct_lines'::regclass);` mais triggers `_guard_delete` em `acct_entries`/`acct_lines`.
E. Validação de tipos: `pg_get_constraintdef` das constraints de `acct_rules` (o bloco 0 aborta se `partner_acct_rules_save` tiver lista de tx_type) e `select distinct tx_type, scope from acct_rules;`.
F. ACL: `\df+` de `partner_acct_entry_delete`, `_acct_post`, `partner_acct_entry_list` (a migração confere que o ACL não muda nos patches); `select has_table_privilege('authenticated','acct_entries','delete')` deve dar false.
G. Índice: `select indexdef from pg_indexes where tablename in ('acct_entries','acct_lines')` (precisa de índice em `acct_entries(funder_id)` e `acct_lines(entry_id)`; a migração não cria índice novo).
H. `select ref_id` de `fund_payments` kind `resgate` batendo com `debenture_redemptions.id` (premissa do `pg_juros`; se não bater, `pg_juros` nunca dispara e vale a `pg_resgate`, sem dano).
