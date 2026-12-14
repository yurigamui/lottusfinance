# Partners · Conexões · API do fundo (etapa 1)

Status: construída e testada só em Postgres local. **NÃO aplicada, função de borda NÃO publicada.** Depende do OK do Yuri.
Migração `supabase/migrations/20261216100000_partners_conexoes_api.sql`, reversão `supabase/rollback/20261216_conexoes_api_reverter.sql`, função `supabase/functions/partners-api`.
Não é a API de parceiros da Lottus (`api_partners`/`api_keys`/`bo_api_*`), que não foi tocada.

## Para quem e para quê
O fundo exporta dados (operações, debêntures) para sistemas externos, como relatórios e BI. A chave é **somente leitura**, pertence ao fundo e só enxerga o fundo dono.

## Chaves (tela Conexões, só admin do fundo)
- Formato `lp_live_` + 48 hex. Mostrada **uma única vez**, na criação. O banco guarda só o hash (sha256), o prefixo (`lp_live_` + 4) e os últimos 4 caracteres.
- Até **10 chaves ativas** por fundo (revogadas e vencidas não contam). Validade opcional de 1 a 730 dias.
- Revogar é imediato. Auditoria em `funder_changes` (`api_key_created`, `api_key_revoked`) com `key_id` e `name`; nunca a chave.
- RPCs (`authenticated`, admin do fundo): `partner_api_keys_list()` devolve `{max_active, active, keys:[{id,name,prefix,last4,scopes,created_at,last_used_at,expires_at,revoked_at,status}]}` (`status`: active, revoked, expired);
  `partner_api_key_create(p_name, p_days default null)` devolve `{ok,id,name,key,prefix,last4,expires_at,created_at,scopes}`; `partner_api_key_revoke(p_id)` devolve `{ok,id,revoked_at,already}` (repetir é seguro).
- Erros das RPCs: `not_partner`, `forbidden` (não é admin), `name_required`, `invalid_name`, `invalid_days`, `too_many_keys`, `not_found`.

## Endpoints (função `partners-api`, todos GET)
Base: `https://<projeto>.supabase.co/functions/v1/partners-api` (a confirmar na publicação). Cabeçalho: `Authorization: Bearer lp_live_…`.

| Rota | Parâmetros | Conteúdo |
| --- | --- | --- |
| `/v1/operacoes` | `limit` (1 a 500, padrão 100), `offset`, `de`, `ate` (AAAA-MM-DD, pela data de início: start_date, senão emissão da nota, senão data do pagamento), `updated` (`true` padrão, `false` não calcula o valor atualizado) | Operações do fundo em situação approved, paid ou settled, da mais recente para a mais antiga |
| `/v1/series` | `limit`, `offset`, `de`, `ate` (data de emissão) | Debêntures do fundo |
| `/v1/perfil` | nenhum | `{id, nome, razao_social}` do fundo |

```bash
curl -s -H "Authorization: Bearer $LOTTUS_CHAVE" "$BASE/v1/operacoes?limit=50&de=2026-01-01"
curl -s -H "Authorization: Bearer $LOTTUS_CHAVE" "$BASE/v1/series"
curl -s -H "Authorization: Bearer $LOTTUS_CHAVE" "$BASE/v1/perfil"
```

Resposta de lista: `{"data":[…],"paginacao":{"limit":100,"offset":0,"total":123,"tem_mais":true},"gerado_em":"…"}`. Para ler tudo, some `limit` ao `offset` até `tem_mais` ser falso.

### Campos de `operacoes`
`id`, `cedente` (razão social), `cnpj` (só dígitos), `instrumento`, `situacao`, `data_inicio`, `data_fim` (vencimento da nota, senão maior vencimento das parcelas; nulo se sem fim ou 2099), `data_pagamento`, `data_liquidacao` (datas de Brasília), `valor_bruto`, `valor_liquido`,
`taxa_mensal` (fração: 0,02 = 2% a.m.), `valor_atualizado` = `{valor, data_base, tipo, motivo}` ou nulo. `valor` é nulo quando não se aplica (não paga, liquidada) ou não pôde ser calculado (`motivo`: index_unavailable, sem_cronograma, sem_dados, erro).
O cálculo reutiliza a mesma função da tela do Partners (`_op_updated_value`).

### Campos de `series`
`id`, `emissao`, `serie`, `tipo`, `situacao`, `indexador`, `taxa`, `unidade_taxa`, `data_emissao`, `vencimento`, `valor_emitido`, `pu_inicial`, `valor_integralizado_bruto` (soma das integralizações pagas),
`valor_integralizado` (com rendimento, como na tela; nulo em cota de FIDC), `pu_atual`.

## Erros
Corpo: `{"erro":{"codigo":"…","mensagem":"…"}}`.
| HTTP | codigo | Quando |
| --- | --- | --- |
| 400 | `invalid_params` | limit fora de 1..500, offset ruim, data inválida, de maior que ate, parâmetro desconhecido |
| 401 | `invalid_key` / `expired_key` | chave ausente, mal formada, inexistente, revogada / vencida |
| 404 | `unknown_resource` | rota desconhecida |
| 405 | `metodo` | método diferente de GET |
| 429 | `rate_limited` | mais de 120 chamadas por minuto na mesma chave (`Retry-After: 60`) |
| 500 | `erro_interno` | falha inesperada |

## Segurança e limites
- Só leitura; escopo `read`. A chave define o fundo: não existe parâmetro de fundo. Nunca saem hash, chave bancária, webhook_token, dados de outros fundos nem documentos de sacados além do `cnpj` do cedente listado.
- Limite de 120 chamadas por minuto por chave (janela fixa, contada no banco). Chamadas com chave inexistente não são contadas (proteção de volume fica com o Supabase).
- Sem CORS: uso de servidor para servidor; não coloque a chave em navegador nem em app. Em caso de vazamento, revogue em Conexões.
- A chave nunca é registrada em log pela função.

## Suposições a conferir (ver relatório de entrega)
1. Situações expostas: approved, paid, settled (único ponto: `_api_ops_statuses()`).
2. Valor atualizado: a função de cálculo exige sessão de membro; a API assume, só durante a transação, a identidade de um membro ativo do fundo (`_api_updated_values`). Se isso não for aceito, trocar essa função por um retorno vazio: o campo vira nulo.
3. Colunas `operations.monthly_rate`, `debenture_series.rate_unit/maturity/issue_date` e `companies.cnpj` foram inferidas do código do front e de migrações; o bloco 0 da migração aborta se alguma faltar.
