# Desenho: resgate só dos juros (pagar o rendimento e manter as debêntures) — lote 6

Autor: arquiteto. Data: 09/12/2026. Entrada: `spec-resgate-juros.md` (decisão do Yuri: pagar o rendimento, manter as debêntures, IR e IOF sobre todo o valor pago pela idade de cada aporte).
Estado: DESENHO, sem migração. Nada aplicado. Banco não lido (sem acesso).

## 0. O que foi lido e o que falta ("confirmar em produção")

No repositório só existem estes corpos: `_acct_sync`, `_acct_post_val`, `_acct_series_sync`, `_acct_post` (migração `20261208120000`), `_series_pu` e `_series_autovalue` (`20261210120000`) e `ref-producao-acct-sync.md`. **Não existem em migração**: `_lot_pu`, `_position_qty`, `_position_value`, `_positions`, `_acct_alloc`, `_redemption_calc`, `_acct_src_party`, `_treasury_items`, `partner_redemption_*`, `partner_redemptions_list`, `partner_positions`, `partner_cashflow`, `partner_fund_summary`, `partner_position_detail`, `partner_boletim_text`, `invest_portfolio`, `portal_investor_view`, `partner_subs_list` (P-LOT7-05 já registra isso para `_lot_pu`). Tudo o que digo sobre eles é inferência do uso (front `apps/partners/js/series.js`, stubs em `scripts/partners-local/_stub_serie.sql`, `_acct_sync` e `_acct_post_val`).

Premissas inferidas (cada uma marcada **[CONFIRMAR]** onde pesa):
- `_lot_pu(series, data_aporte, p_u_aporte, asof)` devolve o P.U. do aporte em `asof` = `p_u_aporte × P(asof) / P(data_aporte)` para séries `individual_accrual` (stub local e D-LOT7-02), com P = `_series_pu`.
- `_acct_alloc(fundo)` devolve `(sub_id, red_id, red_date, qty, val)`: alocação FIFO dos resgates por aporte; `val` = `qty × _lot_pu(..., red_date)` = valor das debêntures resgatadas na data. Prova: em `_acct_post_val`, `c = round(qtd restante × P.U.) − valor aplicado + soma(val)` só é o ganho acumulado se `val` for o valor resgatado (não o custo); e no bloco de resgates do `_acct_sync` a diferença `gross − soma(val)` vira só arredondamento.
- Resgate vale ao criar (texto do front). **[CONFIRMAR]** qual `status` `debenture_redemptions` assume (`pending`/`paid`/`cancelled`) e qual filtro `_acct_alloc`, `_position_*` e o front usam (o front soma só `paid` na tela Posições; o `_acct_sync` só lança `paid`). Os dois filtros novos deste desenho (item 2) têm de ser IGUAIS ao de `_acct_alloc`, senão há desvalorização fantasma (risco R1).
- Colunas de `debenture_redemptions` (pelo front e pelo `_acct_sync`): `id, funder_id, series_id, investor_id, quantity, unit_price, cost, gain, gross, iof, ir, status, pay_date, created_at` e `net` (coluna ou derivada). **[CONFIRMAR]** nomes, tipos, CHECKs, índices, gatilhos (`_guard_delete`) e políticas.

### Consultas de leitura para confirmar (rodar no banco, só leitura)
```sql
-- A. lista exata de funções que citam _lot_pu ou a tabela (fecha o item 2)
select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and (p.prosrc ~ '_lot_pu\(' or p.prosrc ~ 'debenture_redemptions') order by 1;
-- B. corpo de cada uma delas (salvar em docs/agente/partners/ref-producao-resgate.md)
select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('_lot_pu','_acct_alloc','_position_qty','_position_value','_positions','_redemption_calc','_acct_src_party','_treasury_items');
-- C. tabela: colunas, constraints, índices, gatilhos, políticas, grants, status existentes
select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='debenture_redemptions' order by ordinal_position;
select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid='public.debenture_redemptions'::regclass;
select indexdef from pg_indexes where tablename='debenture_redemptions';
select tgname, pg_get_triggerdef(oid) from pg_trigger where tgrelid='public.debenture_redemptions'::regclass and not tgisinternal;
select policyname, cmd, qual from pg_policies where tablename='debenture_redemptions';
select status, count(*) from public.debenture_redemptions group by 1;
select count(*) from public.debenture_redemptions where quantity <= 0;           -- decide se o CHECK de quantity>0 pode ser validado
-- D. Tesouraria e contabilidade
select pg_get_constraintdef(oid) from pg_constraint where conrelid='public.fund_payments'::regclass and contype='c';   -- kind do pagamento; como se liga ao resgate (coluna ref?)
select pg_get_constraintdef(oid) from pg_constraint where conrelid='public.acct_rules'::regclass and contype='c';      -- tx_type aceita quais valores
```

## 1. Modelo de dados

**Decisão: o pagamento de juros é uma linha de `debenture_redemptions` com `kind = 'juros'` (não tabela própria), mais uma tabela filha com o detalhe por aporte.**
Motivo: Tesouraria, fluxo de caixa, lista de resgates, boletim, IR retido e portal já leem essa tabela e passam a enxergar o pagamento sem criar um segundo caminho de "dinheiro saindo para o investidor" (fonte única, manual 12.1). Custo: toda função que divide por `quantity` ou usa `unit_price` precisa tratar `juros` (lista no item 6). Alternativa descartada: tabela própria duplicaria Tesouraria, boletim, listas e relatórios de IR.

### 1.1 `debenture_redemptions` (alterar)
| Coluna | Definição | Observação |
| --- | --- | --- |
| `kind` | `text not null default 'resgate'` | `check (kind in ('resgate','juros'))`. Default preenche as linhas existentes sem reescrever a tabela (Postgres 11+). |
| (regra de linha juros) | `quantity = 0`, `cost = 0`, `unit_price is null`, `gain = gross`, `gross > 0` | CHECK `debenture_redemptions_kind_shape`: `kind = 'resgate' or (quantity = 0 and cost = 0 and unit_price is null and gain = gross and gross > 0)`. |
| (regra de linha resgate) | `quantity > 0` | CHECK `... and quantity > 0` só se a consulta C mostrar zero linhas com `quantity <= 0`; senão `NOT VALID` e validar depois. |

Nenhuma outra coluna nova na tabela principal (sem `pay_fraction`, sem `interest_*`): o detalhe vai na filha.

Índices: único parcial `debenture_redemptions_juros_dia_uq` em `(series_id, investor_id, pay_date) where kind = 'juros' and status <> 'cancelled'` (um pagamento por investidor, série e dia; também é a idempotência do duplo clique); `(series_id, investor_id, pay_date) where status <> 'cancelled'` para as regras de ordem, se `[CONFIRMAR]` não houver índice equivalente. Não indexar `kind` sozinho (baixa seletividade).

### 1.2 `debenture_redemption_lots` (tabela nova)
Uma linha por aporte tocado por um pagamento de juros. Guarda o "recomeço do rendimento".
| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | uuid PK `gen_random_uuid()` | |
| `redemption_id` | uuid not null, FK `debenture_redemptions(id) on delete cascade` | excluir o pagamento remove o detalhe e o rendimento volta a contar da data anterior |
| `funder_id` | uuid not null, FK `funders(id)` | para filtro e auditoria; igual ao do pagamento (gatilho de guarda barra divergência) |
| `sub_id` | uuid not null, FK `debenture_subscriptions(id) on delete restrict` | aporte |
| `qty_at` | numeric not null check (> 0) | debêntures do aporte ainda na posição na data (resgates comuns anteriores já descontados) |
| `pu_before` | numeric(24,12) not null | P.U. do aporte antes do pagamento |
| `accrued` | numeric(14,2) not null check (>= 0) | rendimento acumulado disponível do aporte na data |
| `gain_paid` | numeric(14,2) not null check (>= 0 and <= accrued) | pago deste aporte |
| `iof`, `ir` | numeric(14,2) not null default 0 check (>= 0) | tributos do aporte |
| `age_days` | int not null check (>= 0) | idade do aporte na data (base do IR e do IOF) |
| `base_unit_after` | numeric(24,12) not null check (> 0) | **valor por debênture logo depois do pagamento** = `(qty_at × pu_before − gain_paid) / qty_at`. É a nova base de rendimento do aporte a partir de `pay_date`. |
| `created_at` | timestamptz not null default now() | |

`unique (redemption_id, sub_id)`. Índices: `(sub_id)` (busca da base), `(redemption_id)` (FK), `(funder_id)` (FK).
Soma por pagamento: `sum(gain_paid) = gross`, `sum(iof) = iof`, `sum(ir) = ir` (verificado por gatilho deferido e pelo teste).
Não há `pay_date` aqui (data vem do pagamento, sem denormalizar; manual 12.3).

### 1.3 RLS, grants, proteção
- `alter table ... enable row level security` na filha, **sem política**, `revoke all ... from public, anon, authenticated` (mesmo padrão de `debenture_series_acct_points`): leitura e escrita só por RPC `SECURITY DEFINER`. Em `debenture_redemptions` nada muda (políticas existentes **[CONFIRMAR]**; se houver política de SELECT, a coluna nova é lida por ela sem ajuste).
- `_guard_delete` na filha, igual ao da tabela principal **[CONFIRMAR]** como a principal permite o `partner_redemption_delete` (exceção por RPC ou flag); a filha acompanha por `cascade`.
- Gatilho `before insert/update` na filha: `funder_id` = o do pagamento; pagamento tem `kind = 'juros'`; `sub_id` pertence ao mesmo fundo, série e investidor do pagamento (barra escrita direta).
- Funções internas novas (`_interest_calc`, `_interest_apply`, `_lot_bases`, `_lot_pu_of`): `revoke execute ... from public, anon, authenticated; grant execute ... to service_role` (lição de 07/12: `_acct_post_val` saiu aberta; testar com `has_function_privilege`).

## 2. A base de rendimento por aporte: `_lot_pu` e todos os chamadores

### 2.1 Ideia central
**`_lot_pu(series, data, p_u, asof)` NÃO muda.** A fórmula `p_u × P(asof)/P(data)` já faz o que precisamos se o chamador passar, no lugar de (data do aporte, P.U. do aporte), o par **(data do último pagamento de juros ≤ asof, `base_unit_after` desse pagamento)**. Sem pagamento, passa o par original. Assim: (a) não se mexe numa função de produção que não está no repositório; (b) funciona para pagamentos múltiplos (vale o último ≤ asof, então consulta histórica volta ao par anterior sozinha); (c) editar/cancelar/excluir é só apagar/refazer as linhas da filha.

Funções novas (internas):
- `_lot_pu_of(p_sub uuid, p_asof date) returns numeric` — resolve a base do aporte (último pagamento não cancelado com `pay_date <= asof`, senão o par original) e chama `_lot_pu`. Usada pelos chamadores unitários.
- `_lot_bases(p_funder uuid) returns table(sub_id uuid, from_date date, to_date date, base_unit numeric, red_id uuid)` — todas as bases do fundo, com `to_date` = data do pagamento seguinte do mesmo aporte (`lead`) ou `infinity`; filtro de status idêntico ao de `_acct_alloc` (R1). Usada em lote (contabilidade).
- Em série que não é `individual_accrual`, `_lot_pu` ignora data e base (P.U. único); como o pagamento é barrado nessas séries (item 7), a filha nunca existe para elas.

### 2.2 Lista de funções e mudança de cada uma
Confirmadas no repositório: `_acct_post_val`, `_acct_sync`, `_acct_series_sync`. As demais seguem a lista do Maestro e o uso; a consulta A da seção 0 fecha a lista (qualquer função que apareça nela e não esteja abaixo entra aqui).

| Função | Mudança |
| --- | --- |
| `_acct_alloc(fundo)` **[CONFIRMAR corpo]** | (1) alocação FIFO dos resgates comuns só com `kind = 'resgate'`; (2) o `val` de cada baixa usa `_lot_pu_of(sub, red_date)` (resgate depois de um pagamento sai pelo valor já reduzido); (3) **novas linhas** para cada linha da filha de pagamentos válidos: `(sub_id, red_id = id do pagamento, red_date = pay_date, qty = 0, val = gain_paid)`. É isso que impede a desvalorização no pagamento (item 5). |
| `_acct_post_val` (repo) | Cria a temporária `_lb` com `_lot_bases(p_funder)` (drop/create como `_al`, autossuficiente) e no CTE `cc` troca `coalesce(_lot_pu(p.series_id, p.d, p.up, p.e), p.up)` por `coalesce(_lot_pu(p.series_id, coalesce(lb.from_date, p.d), coalesce(lb.base_unit, p.up), p.e), p.up)`, com `left join pg_temp._lb lb on lb.sub_id = p.id and p.e >= lb.from_date and p.e < lb.to_date` (junção por hash, sem busca por linha: o gargalo medido é a chamada de `_lot_pu`, ~150 mil por sync, P-LOT4-10). `acc` não muda (soma `qty` e `val` de `_al`; linha com `qty = 0` não altera a quantidade). Medir antes/depois (meta 2 s). |
| `_acct_sync` (repo) | `_al` já inclui os juros (via `_acct_alloc`); novo bloco de pagamentos de juros (item 5); `'jur:'` entra em `_valid` (sem isso o apagamento final o remove). Bloco de resgates passa a filtrar `x2.kind = 'resgate'`. |
| `_acct_series_sync` (repo) | Só garantir que usa `_acct_alloc` (usa); nenhuma mudança própria. Apaga só `val:<série>:%`, não toca `jur:`. |
| `_position_qty` **[CONFIRMAR]** | Soma de resgates só com `kind = 'resgate'` (juros têm quantidade 0, mas filtrar evita divisão/relatório torto). |
| `_position_value` **[CONFIRMAR]** | Cada aporte vale `restante × _lot_pu_of(sub, asof)` em vez de `_lot_pu(series, d, up, asof)`. Restante = FIFO só com resgates comuns. |
| `_positions` **[CONFIRMAR]** | Idem; devolve também `interest_paid` (soma de `gain_paid` até a data), `last_interest_date` e `accrued` (valor − principal restante, mínimo 0 por aporte). Chaves novas, as antigas ficam. |
| `_redemption_calc(série, investidor, qtd, data)` **[CONFIRMAR]** | FIFO só com resgates comuns; valor do aporte por `_lot_pu_of`; `custo = qtd × p_u original` (principal), então `ganho` = só o rendimento ainda não pago (já tributado no pagamento); IR pela idade do aporte original; IOF idem. Regras de IR/IOF/isenção ficam como estão. |
| `partner_subs_list` **[CONFIRMAR]** (`cur_pu` por aporte, usado em Posições) | `cur_pu = _lot_pu_of(sub, hoje)`; acrescentar `interest_paid` por aporte (a coluna Rendimento do front mostra só o não pago; precisa do pago para não parecer que o rendimento sumiu). |
| `partner_position_detail`, `invest_portfolio`, `portal_investor_view`, `partner_fund_summary`, `partner_dashboard*` **[CONFIRMAR se citam `_lot_pu`]** | Se citarem, mesma troca por `_lot_pu_of`; as listas de movimentos ganham `kind`. |
| `_series_pu`, `_series_autovalue`, `_series_fill`, `_series_factor` | Não mudam (curva da série, igual para todos). |

### 2.3 Casos
- **Pagamentos múltiplos:** cada um grava suas linhas; a base vale do `pay_date` dele até o próximo. Consultas com `asof` anterior caem no par anterior (historia correta para boletim, contabilidade diária e relatórios com data).
- **Editar:** só o último evento do par (série + investidor) pode ser editado, cancelado ou excluído (regra R2, item 3). Editar = apagar a filha e refazer `_interest_apply` com a nova data/valor, na mesma transação.
- **Cancelar/excluir:** a filha some (`cascade`) ou o pagamento fica `cancelled` (as bases ignoram cancelado); o rendimento volta a contar do par anterior; o sync apaga o lançamento `jur:` (não está em `_valid`) e refaz os `val:` seguintes.
- **Resgate comum depois do pagamento:** livre (data ≥ último pagamento). **Resgate comum ou pagamento com data anterior a um pagamento existente:** barrado (`redemption_before_interest`) porque mudaria o valor, os tributos e a base já pagos.
- **Aporte novo depois do pagamento:** não é tocado (sem linha), rende da própria data.
- **Aporte tocado por pagamento:** não pode ser editado em valor, quantidade, data ou cancelado enquanto houver linha na filha (erro `lot_has_interest`), nas RPCs de integralização (`partner_subs_*` **[CONFIRMAR nomes]**).
- **P.U. retroativo:** alterar/importar linha de P.U. manual com data ≤ último pagamento da série é barrado (`pu_locked_by_interest`); o preenchimento automático só cria linhas faltantes e não reescreve.

## 3. RPCs

Todas `SECURITY DEFINER`, `set search_path to ''`, identidade por `_partner()` (leitura/prévia) ou `_partner_admin()` (escrita) — **mesmo papel que `partner_redemption_create` usa hoje [CONFIRMAR]** —, que lê `auth.uid()` internamente; objetos sempre `public.`-qualificados. `revoke execute ... from public, anon; grant execute ... to authenticated;` na própria migração. Erros como `raise exception '<codigo>'` (padrão do projeto; o front traduz com `B.message`).

### 3.1 Novas
1. `partner_interest_preview(p_series uuid, p_investor uuid, p_date date, p_amount numeric default null) returns jsonb` — `stable`.
   Retorna: `supported` (bool), `reason` (texto quando não), `date`, `available` (rendimento acumulado), `amount` (bruto a pagar), `iof`, `ir`, `net`, `lots[]` (`sub_id`, `lot_date`, `age_days`, `qty`, `accrued`, `paid`, `iof`, `ir`), `after` (`quantity`, `value`, `accrued`), `last_interest_date`, `interest_paid_total`. `p_amount` nulo = total. Não escreve; usa `_interest_calc`.
2. `partner_interest_create(p jsonb) returns jsonb` — `p`: `series_id`, `investor_id`, `date`, `amount` (opcional). Trava `pg_advisory_xact_lock(hashtextextended('interest:'||series||':'||investor,0))`, revalida tudo como a prévia, insere `debenture_redemptions` (`kind='juros'`, `quantity 0`, `cost 0`, `gain=gross`, `iof`, `ir`, status e `pay_date` iguais ao que `partner_redemption_create` faz **[CONFIRMAR]**) e as linhas da filha. Retorna `{id, gross, iof, ir, net}`. Não chama `_acct_sync` (a contabilidade é derivada e se reconstrói ao abrir a tela, como nos resgates).
3. `partner_interest_update(p jsonb) returns jsonb` — `p`: `id`, `date`, `amount`. Só `kind='juros'`, só o último evento do par, só se não tiver pagamento já feito na Tesouraria (ou o mesmo tratamento que `partner_redemption_update` dá a resgate pago **[CONFIRMAR]**). Apaga a filha e refaz.
4. `partner_position_card(p_series uuid, p_investor uuid, p_date date) returns jsonb` — alimenta o cartão da tela (quantidade, aplicado, valor atual, rendimento acumulado, rendimento já pago, `interest_supported` + `reason`). Existe para não pesar `partner_positions` (uma chamada por linha).
5. Opcional, para o modo "Por valor": `partner_redemption_qty_for_value(p_series, p_investor, p_value, p_date)` — inverte o FIFO (função monótona; devolve quantidade e a prévia). Não é do juros; só entra se o designer mantiver o modo. **[CONFIRMAR]** se quantidade fracionária é aceita pelo banco (o front aceita vírgula).

### 3.2 Alteradas
- `partner_redemption_create/update`: rejeitam data anterior ao último pagamento de juros do par (`redemption_before_interest`); `update` rejeita `kind='juros'` (`use_interest_update`).
- `partner_redemption_cancel/delete`: se `kind='juros'`, exigem "último evento do par" (`not_last_event`) e removem/ignoram a filha; para resgate comum, mesma regra de ordem inversa já descrita (apagar resgate comum só se for ≥ último pagamento).
- `partner_redemption_confirm` **[CONFIRMAR existência e efeito]**: aceita `juros`.
- `partner_redemptions_list`: novas chaves `kind`, `lots` (resumo) ; `quantity` = 0 e `unit_price` = null para juros (o front já exibe "—" quando não há P.U.).
- `partner_redemption_preview`: sem mudança de assinatura (muda por dentro via `_redemption_calc`).
- `partner_positions`: chaves novas `accrued`, `interest_paid`, `interest_supported`.

### 3.3 Validações e códigos de erro (juros)
| Código | Quando |
| --- | --- |
| `not_found` | série ou investidor de outro fundo / inexistente; pagamento inexistente |
| `series_not_supported` | série não é `individual_accrual`, não é `debenture`, ou indexador sem P.U. na data (item 7) |
| `pu_missing_on_date` | indexador manual/period sem linha de P.U. na data |
| `early_redemption_blocked` | série sem resgate antecipado e data < vencimento |
| `series_matured` | data > vencimento (o caminho é resgate total) |
| `date_in_future` | data > hoje (BR) |
| `date_before_last_event` | data ≤ último evento (resgate comum ou juros) do par |
| `no_position` | sem aportes pagos com quantidade restante na data |
| `no_interest_available` | rendimento disponível = 0 (mensagem: quando haverá; a tela mostra a data prevista) |
| `invalid_amount` | valor < 0,01 ou com mais de 2 casas |
| `amount_exceeds_available` | valor > rendimento disponível |
| `interest_exists` | já há pagamento no dia (índice único; também cobre o duplo clique) |
| `not_last_event` | editar/cancelar/excluir pagamento que não é o último do par |
| `already_paid_in_treasury` | edição de pagamento já quitado na Tesouraria (conforme regra do resgate) |
| `lot_has_interest`, `pu_locked_by_interest`, `redemption_before_interest`, `use_interest_update` | proteções das outras RPCs (item 2.3) |

### 3.4 Cálculo (`_interest_calc`, interna)
1. Aportes `paid` da série e do investidor com data ≤ `p_date`; restante por aporte = quantidade − FIFO dos resgates comuns com `pay_date < p_date` (ordem: data do aporte, depois `id`; **[CONFIRMAR]** é a mesma de `_acct_alloc`).
2. Por aporte: `valor = restante × _lot_pu_of(sub, p_date)`; `principal = restante × p_u original`; `accrued = greatest(round(valor − principal, 2), 0)`.
3. `available = soma(accrued)`. Total: pago do aporte = `accrued`. Parcial: pago = `round(p_amount × accrued / available, 2)`, e o resto de centavos vai ao último aporte (ordem estável) para fechar `soma = p_amount`.
4. `base_unit_after = (valor − pago) / restante` com 12 casas. Isso preserva a continuidade contábil (item 5).
5. Tributos por aporte (item 4). Nada é gravado; `partner_interest_create` grava.

## 4. Tributação (IR por idade do aporte, IOF, isenção) sobre todo o valor pago

- Todo o pago é rendimento: custo = 0, ganho tributável = `gain_paid` de cada aporte.
- **IOF** do aporte: tabela dos 30 primeiros dias pela idade do aporte em `p_date − data do aporte` (idade do aporte original, não da data do pagamento anterior). IOF = `round(gain_paid × alíquota(idade), 2)`; zero a partir de 30 dias.
- **IR** do aporte: tabela regressiva pela mesma idade (22,5% até 180 dias, 20% de 181 a 360, 17,5% de 361 a 720, 15% acima) sobre `gain_paid − IOF`, arredondado por aporte; **isento** quando `debenture_series.tax_exempt` e o investidor é pessoa física (mesmo predicado de `_redemption_calc`).
- Tudo **[CONFIRMAR]** contra o corpo de `_redemption_calc`: tabela, base do IR (com ou sem dedução do IOF), regra de isenção (e se o IOF também é isento), arredondamento. **Regra de implementação:** extrair o cálculo para uma função interna única `_redemption_tax(série, investidor, data_aporte, data, ganho) returns (iof, ir)` usada pelo resgate comum e pelo juros. Se não for possível mexer em `_redemption_calc`, copiar a regra em `_interest_calc` e travar a igualdade com o teste T8 (resgate total e juros total na mesma data dão o mesmo IOF e IR, porque o ganho tributável é o mesmo).
- Total do pagamento: `iof = soma(iof)`, `ir = soma(ir)`, `net = gross − iof − ir`.
- Fora do banco: informe de rendimentos e retenção a recolher (DARF) passam a incluir os juros; confirmar com o contador (R6).

## 5. Contabilidade

### 5.1 Lançamento do pagamento (`source = 'jur:<id>'`)
Débito: conta `Debêntures · Nª Emissão` de cada aporte (valor = `gain_paid`, via `_acct_sub`), crédito IR retido, crédito IOF retido, crédito Resgates a pagar (líquido). Soma dos débitos = bruto, fecha. Histórico: "Pagamento de juros de debêntures · <investidor>". Não baixa principal.
Implementação: o bloco de resgates do `_acct_sync` já monta as linhas a partir de `_al where red_id = r.id` e a diferença `gross − soma(val)`; com as linhas de juros em `_al` (`val = gain_paid`, soma = bruto) a diferença é zero e `_acct_post` descarta linhas zeradas. Então: duplicar o bloco com `kind = 'juros'`, `source` `'jur:'`, histórico próprio. O prefixo `jur` fica sem regra de evento (`v_key` nulo em `_acct_post`): sem `acct_rules` na v1 (decisão técnica; evento por regra fica como evolução). `_acct_src_party` e qualquer função que interpreta o prefixo do `source` (`red:`, `sub:`...) aprendem `jur:` **[CONFIRMAR onde]** (busca: `grep "'red:'"` nas funções e no front da Contabilidade). O pagamento ao investidor na Tesouraria segue como `pay:` do tipo `resgate` (débito Resgates a pagar, crédito Banco) — sem tipo novo em `fund_payments` **[CONFIRMAR CHECK de kind]**.

### 5.2 Por que não registra desvalorização no dia do pagamento
`_acct_post_val` mede o ganho acumulado por aporte e ponto: `c = round(restante × P.U.) − aplicado + soma(val dos resgates até o ponto)`; o lançamento é a variação de `c`. No pagamento, o valor do aporte cai `gain_paid` (a base reinicia) e, ao mesmo tempo, `soma(val)` sobe `gain_paid` (linha de juros em `_al`, `qty = 0`). `c` fica contínuo: o pagamento só move dinheiro, não gera ganho nem perda. Sem a linha em `_al`, `c` cairia `gain_paid` e o ponto seguinte lançaria desvalorização (a `_acct_post` até aceita valor negativo para série com evento, o que mascararia o erro). O arredondamento fecha exato: `round(valor − pago, 2) = round(valor, 2) − pago` porque `pago` tem 2 casas e a base tem 12 casas.
Controle: o saldo da conta de Debêntures da emissão em cada ponto fecha com o valor da posição (teste T6).

### 5.3 Ordem e idempotência no `_acct_sync`
Ordem atual: `_al` (agora com juros) → integralizações → `_acct_post_val` (que monta `_lb`) → resgates → **juros (novo)** → operações → pagamentos → anti-join final. Um lançamento não depende de outro, só de `_al` e `_lb`, criados antes. `jur:<id>` entra em `_valid` antes do `_acct_post`; `_acct_post` compara data, assinatura e histórico e não reescreve igual; repetir o sync não muda nada; excluir/cancelar o pagamento faz o anti-join apagar o `jur:` e `_acct_post_val` regrava os `val:` que mudaram. Lock `pg_advisory_xact_lock('acct_sync:'||fundo)` já serializa sync por fundo; `partner_interest_*` usam lock próprio por (série, investidor). Pagamento anterior a `acct_start` não gera lançamento (mesma regra `pay_date >= v_start` dos resgates).
Filtro de status: `_lot_bases` e as linhas de juros em `_al` usam o MESMO filtro de status que a alocação dos resgates comuns (R1); o lançamento `jur:` sai só quando o pagamento está `paid`, como `red:`.

## 6. Impacto nas demais telas e relatórios

| Superfície | Efeito / ajuste |
| --- | --- |
| Tesouraria (`_treasury_items`, pagamento ao investidor) | Item de pagamento por `kind='juros'` com rótulo "Pagamento de juros"; valor = líquido; ao pagar cria `fund_payments` de tipo `resgate` ligado ao pagamento (mesma ligação do resgate). **[CONFIRMAR]** |
| Fluxo de caixa (`partner_cashflow`) | Saída no dia do pagamento (data de caixa = a da Tesouraria); se a função separa principal e rendimento por `cost`/`gain`, juros = 100% rendimento. Dividir por `quantity` aqui quebra: revisar. |
| Resumo do fundo (`partner_fund_summary`) | "Resgatado" e "IR retido" somam juros; quantidade em circulação e principal não mudam; sugerir KPI separado "Juros pagos". Saldo de debêntures vem de `_position_value` (certo depois do item 2). |
| Posição (`_positions`, `partner_position_detail`, aba Posições) | Valor volta ao principal; "Rendimento" mostra o não pago; nova coluna "Juros pagos"; histórico do aporte lista o pagamento. |
| Boletim (`partner_boletim_text(p_kind, p_id)`) | Ramo para `kind='juros'`: modelo de resgate adaptado (sem quantidade resgatada nem P.U.; "debêntures mantidas: N"). Texto jurídico: `[preencher]` + pendência "pendente de revisão jurídica" (manual 13). |
| Lottus Invest (`invest_portfolio`) | Movimento "Pagamento de juros" no extrato; posição por `_position_value`; sem exibir oferta/taxa em tela aberta (regra existente). |
| Portal do investidor (`portal_investor_view`, token, executável por anon) | Mesmos movimentos e posição; só muda o retorno, não o acesso; testar como anon com token válido e inválido. |
| Contabilidade | Item 5; tela mostra `jur:` com nome do investidor (`_acct_src_party`). |
| Front | Lista de resgates (coluna Tipo; `quantity`/`unit_price` vazios para juros), `redemptionDrawer` (sem edição de quantidade), `positionsTab` (FIFO no cliente só com `kind='resgate'`), exportações CSV. |
| App mobile/Wealth | Sem consumo conhecido; **[CONFIRMAR]** buscando `debenture_redemptions` em `apps/` e funções `invest_*`. |

## 7. Séries suportadas

| Série | Juros? | Motivo / o que fazer |
| --- | --- | --- |
| `kind='debenture'`, `individual_accrual`, indexador automático (`cdi`, `cdi_plus`, `ipca`, `ipca_plus`, `pre`) | Sim | P.U. diário por índice; base por aporte funciona. |
| `individual_accrual`, indexador `manual` ou `period` | Só se houver linha de P.U. exatamente na data do pagamento | Senão `pu_missing_on_date` ("lance o P.U. de dd/mm antes"). Entre atualizações manuais o rendimento é em degraus; **[CONFIRMAR]** a semântica de `period`. |
| Sem `individual_accrual` (P.U. único da série) | Não | Todos os aportes valem o P.U. da série; não existe rendimento por aporte para zerar. Tela: opção desabilitada, texto "Esta série calcula o rendimento pelo P.U. único da série; o pagamento só de juros exige rendimento por aporte." Alternativa: resgate por valor/quantidade. |
| `kind='fidc_quota'` | Não | Cota, não debênture; fora de escopo. |
| Série encerrada/vencida | Não (`series_matured`) | Usar resgate total. |
| Série com `early_redemption = false` | Não antes do vencimento (`early_redemption_blocked`) | Recomendação da spec adotada; Yuri confirma (R3). |

## 8. Plano de testes SQL (transação revertida)

Banco local com stubs de `scripts/partners-local` **mais os corpos reais** lidos na consulta B (sem eles o teste não vale; hoje `_acct_alloc` é stub). Em branch: `begin; ... rollback;`. Fundo F, série S `pre`, `individual_accrual`, `early_redemption = true`, investidor I pessoa física (não isenta). Curva P.U. do teste (só pontos mensais; 10% a.m. composto): 01/01 1000,00; 01/02 1100,00; 01/03 1210,00; 01/04 1331,00; 01/05 1464,10; 01/06 1610,51. Lote A: 01/01, 10 deb a 1000 (R$ 10.000). Lote B: 01/02, 10 deb a 1100 (R$ 11.000). `valuation_freq='manual'` com pontos em 01/02, 01/03, 01/04, 01/05, 01/06. Tabelas de IR/IOF: Decreto 6.306 (IOF dia 28 = 6%); se a produção divergir, os valores de tributo abaixo mudam e vale T8.

| # | Caso | Esperado |
| --- | --- | --- |
| T1 | Prévia total em 01/03 | A: acumulado 2.100,00, idade 59 d, IOF 0, IR 472,50. B: 1.100,00, idade 28 d, IOF 66,00, IR 232,65. Bruto 3.200,00; IOF 66,00; IR 705,15; líquido 2.428,85. Depois: 20 deb, valor 21.000,00, disponível 0. |
| T2 | Criar total em 01/03 | Linhas: A `base_unit_after` 1000, B 1100; soma `gain_paid` = bruto; `_lot_pu_of(A, 01/04)` = 1100, `_lot_pu_of(B, 01/04)` = 1210 (rendimento recomeça sobre o principal). Segundo `create` no mesmo dia: `interest_exists`. Prévia depois: `no_interest_available`. |
| T3 | Parcial em 01/04: disponível 2.100,00, pagar 1.050,00 | Repartição proporcional: A 500,00, B 550,00; IR 236,25 (idade 90 d e 59 d, IOF 0); líquido 813,75. Depois: valor 22.050,00; bases A 1050, B 1155; disponível 1.050,00. `amount_exceeds_available` com 2.100,01; `invalid_amount` com 0 e com 0,004. |
| T4 | Total em 01/05 (juros múltiplos) | Disponível 3.255,00 (A 1.550 + B 1.705: os 1.050 não pagos mais o novo mês). IR por aporte 348,75 + 383,63 = 732,38; líquido 2.522,62. Bases voltam a 1000 e 1100. |
| T5 | Resgate comum de 5 deb em 01/06 (FIFO sai do A) | P.U. do A = 1100; bruto 5.500,00; custo 5.000,00; **ganho 500,00** (nunca 3.052,55 que daria sem o recomeço); IR 112,50 (idade 151 d); IOF 0; líquido 5.387,50. Posição: 15 deb, valor 17.600,00. |
| T6 | Contabilidade (`_acct_sync` com os eventos acima pagos) | Lançamentos `val:` nos pontos: 01/02 +1.000,00; 01/03 +2.200,00; 01/04 +2.100,00; nenhum negativo. `jur:` de 01/03: D Debêntures 3.200,00 / C IR 705,15 / C IOF 66,00 / C Resgates a pagar 2.428,85. Saldo da conta Debêntures da emissão: 21.000,00 após 01/03 e 22.050,00 após 01/04, iguais ao valor da posição. Ganho acumulado do lote A em 01/06 = 5.150,00. Soma de débitos = soma de créditos em todos os lançamentos. |
| T7 | Idempotência | `_acct_sync` duas vezes: 2ª retorna `removed = 0` e hash das linhas de `acct_entries/acct_lines` idêntico. Criar o pagamento em dobro (duas sessões): um sucesso, um `interest_exists`. |
| T8 | Equivalência de tributos | Antes de qualquer pagamento: `_redemption_calc` do total (20 deb) em 01/03 dá ganho 3.200, IOF 66,00, IR 705,15 = `_interest_calc` total. Repetir com aporte < 30 d, com série isenta + PF (IR 0) e com PJ. |
| T9 | Editar/cancelar/excluir | Com o resgate de 01/06 existente: cancelar/excluir/editar o pagamento de 01/05 dá `not_last_event`. Cancelar o resgate de 01/06 e depois o pagamento de 01/05: disponível em 01/05 volta a 3.255,00, valor da posição em 01/05 volta ao de antes; `_acct_sync` remove `jur:` de 01/05 e os `val:` posteriores refazem sem negativo. Editar o de 01/05 para 01/05 com valor parcial: filha refeita (soma = valor). Excluir o de 01/04 só depois dos posteriores. |
| T10 | Ordem | Resgate comum com data < último pagamento: `redemption_before_interest`. Pagamento com data ≤ último evento: `date_before_last_event`. Pagamento em dia com resgate comum já existente: `date_before_last_event`. Aporte novo em 15/05 não aparece nas linhas de T4 e rende da própria data. Alterar quantidade/cancelar o lote A: `lot_has_interest`. P.U. manual em 01/03: `pu_locked_by_interest`. |
| T11 | Séries não suportadas | `individual_accrual = false`: `series_not_supported`. `early_redemption = false` antes do vencimento: `early_redemption_blocked`. Indexador manual sem linha na data: `pu_missing_on_date`. Data futura: `date_in_future`. Data > vencimento: `series_matured`. |
| T12 | Status | Pagamento `pending` (se existir esse estado): sem lançamento `jur:`, e nenhum `val:` negativo entre criar e pagar (prova o filtro único de R1). |
| T13 | Segurança | Outro fundo (membro) e usuário sem papel: `not_found`/`forbidden` em prévia, criar, editar, excluir. `anon` e `authenticated` sem execução das internas (`has_function_privilege`); `anon` sem acesso à filha; só `authenticated` executa as RPCs novas. Textos maliciosos em `amount`/`date` (vírgula, notação científica, `NaN`, negativo, SQL): `invalid_amount`/erro de data, nada gravado. `portal_investor_view` com token de outro investidor não mostra o pagamento. |
| T14 | Não regressão | Em fundo sem pagamento de juros, antes e depois da migração: mesmos valores de `_position_value`, `_redemption_calc`, `partner_redemption_preview`, `partner_positions`, `partner_fund_summary`, `partner_cashflow` e mesmo hash de `acct_entries` após `_acct_sync`. Varredura em `pg_proc.prosrc`: nenhuma função fora da lista chama `_lot_pu(` de 4 argumentos sem ter passado pelo par resolvido. |
| T15 | Desempenho | `_acct_sync` do fundo grande (20 séries diárias, ~2,07 s hoje, meta 2 s) antes e depois com `_lb` vazia e com 50 pagamentos; prévia p95 ≤ 300 ms com 200 aportes (`explain analyze`); lista de resgates paginada em 50. |

## 9. Riscos e decisões

### Riscos técnicos (decido eu, informo)
- **R1, filtro de status desencontrado:** se `_lot_bases` (base) e `_acct_alloc` (soma `val`) olham status diferentes, o valor do aporte cai sem a contrapartida e o ponto seguinte lança desvalorização. Mitigação: uma função de apoio de "resgate efetivo" usada por ambas; teste T12. Depende do **[CONFIRMAR]** do status.
- **R2, ordem cronológica rígida:** só o último evento do par é editável e nada pode ser lançado antes de um pagamento. Evita recalcular tributos já pagos; custa flexibilidade (para corrigir um pagamento antigo, desfaz os posteriores). Alternativa (recalcular cascata) descartada por risco financeiro.
- **R3, corpos de produção não lidos:** o desenho assume o comportamento de `_lot_pu`, `_acct_alloc` e `_redemption_calc`. Sem a leitura (consulta B) a migração não deve ser escrita. Bloqueia a fase de construção.
- **R4, desempenho:** a junção `_lb` deve custar pouco; medir (T15). `_acct_post_val` já está no limite (P-LOT4-10).
- **R5, linhas com quantidade 0** podem quebrar consumidores não listados (divisão por quantidade, "P.U. médio"). Mitigação: consulta A e T14; os CHECKs garantem o formato.
- **R6, P.U. retroativo:** barrado em data ≤ último pagamento da série; mudança de índice por fora (ex.: CDI revisado) não recalcula o pago.

### Decisões que precisam do Yuri
1. **Jurídico (escritura):** pagar juros fora da periodicidade da escritura (`debenture_series.interest_payment`) pode exigir aditamento ou deliberação; texto do boletim de juros (`[preencher]`). Pendente de revisão jurídica (manual 13).
2. **Regra de negócio:** juros seguem a regra de resgate antecipado da série (recomendado, adotado no desenho). Confirmar.
3. **Tributação:** o contador confirma IR por idade do aporte original e IOF 30 dias sobre o rendimento pago, e o tratamento no informe de rendimentos/DIRF (a decisão do Yuri está tomada; falta validação fiscal externa).
4. **Pagamento parcial:** repartição proporcional entre aportes (adotada) ou ordem FIFO (aportes mais antigos primeiro)? Muda só o IR (aportes mais antigos têm alíquota menor). Recomendo proporcional (regra da spec).
5. **Rigidez de edição** (R2): aceitar "só o último evento pode ser desfeito"?

## Resumo
1. Pagamento de juros = linha em `debenture_redemptions` (`kind='juros'`, quantidade 0, custo 0, ganho = bruto) mais filha `debenture_redemption_lots` por aporte, com `base_unit_after`.
2. `_lot_pu` não muda: os chamadores passam o par (data, base) do último pagamento ≤ data, resolvido por `_lot_pu_of` (unitário) ou `_lb` (lote).
3. Mudam: `_acct_alloc`, `_acct_post_val`, `_acct_sync`, `_position_qty/_value`, `_positions`, `_redemption_calc`, `partner_subs_list` e RPCs de resgate; lista exata fecha com a consulta A.
4. Contabilidade: `jur:<id>` (D Debêntures, C IR, IOF, Resgates a pagar); linha de juros em `_al` (qty 0, val = pago) mantém `c` contínuo e evita desvalorização.
5. RPCs novas: `partner_interest_preview/create/update`, `partner_position_card`; as de resgate ganham regras de ordem.
6. Só o último evento do par é editável; nada antes de um pagamento (R2).
7. Séries: `individual_accrual` automáticas; manual/period só com P.U. na data; demais bloqueadas com motivo escrito.
8. 15 testes SQL com números (2 aportes, pré, parcial, total, múltiplos, resgate comum depois).
9. Bloqueio: ler no banco os corpos listados na seção 0 antes de escrever a migração.
10. Decisões do Yuri: jurídico da escritura, regra antecipado, validação fiscal, parcial proporcional, rigidez de edição.

---
## Confirmações lidas em produção (Maestro, 09/12/2026, somente leitura)
- Chamadores de `_lot_pu` em produção: `_acct_alloc`, `_acct_post_val`, `_position_value`, `_redemption_calc`, `partner_subs_list` (confere com o desenho; nenhum outro).
- `debenture_redemptions`: CHECK `quantity > 0` (precisa ser relaxado para juros), CHECK status in (pending, paid, cancelled), FKs funder/investor/series, índice (series_id, investor_id), sem gatilhos, sem políticas (RLS ligado). Hoje: 29 resgates, todos `paid`; 118 aportes pagos.
- `fund_payments.kind` aceita comissao_operacao, comissao_integralizacao, resgate, escrituracao, avulso (o pagamento de juros ao investidor reaproveita `resgate` na Tesouraria via `_treasury_items`, que lê `debenture_redemptions` com status paid e net > 0).
- RPCs existentes: partner_redemption_{create, update, confirm, cancel, delete, preview(p_series, p_investor, p_qty bigint, p_date)}, partner_redemptions_list, partner_subs_list, partner_sub_{create,save,confirm,cancel,delete,set_meta,preview}, _guard_delete, _redemption_calc(p_series, p_investor, p_qty, p_date, p_exclude).
- As 11 séries de produção têm `individual_accrual = true` (indexadores cdi_plus, ipca_plus, pre, period, manual); 10 abertas permitem resgate antecipado e 1 (period/pre) não permite.
- Corpos de produção de `_lot_pu`, `_acct_alloc`, `_position_value`, `_positions`, `_redemption_calc`, `_acct_sync`, `_acct_post_val` foram lidos hoje; o desenvolvedor deve reler no banco antes de gerar a migração (padrão do DO-block com substituição exata).
- Nota: `partner_redemption_preview` recebe `p_qty bigint` (quantidade inteira) — o preview de juros e de "por valor" usa função nova.
