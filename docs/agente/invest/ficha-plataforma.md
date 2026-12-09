# Ficha da Plataforma: Lottus Invest
2026-12-09 · v0.1 (rascunho para G1) · Modo: Parcial (backend existe; front não existe no repositório)

## Problema e público
O investidor de debêntures da Lottus não tem lugar próprio para ver o que tem. Hoje só há o link pessoal sem senha do Partners (`apps/partners/investidor.html`, RPC `portal_investor_view`): posição, integralizações e resgates; sem evolução, relatório, informe ou extrato. Público: `funder_parties` com `kind='investidor'`. Hoje: 11 séries, 118 subscrições, 29 resgates, 0 contas `invest_accounts`, 1 convite.

## Promessa
O investidor entra com segurança e vê, num só lugar, quanto tem, quanto rendeu e baixa os documentos dos seus investimentos nas debêntures da Lottus.

## Papéis
| Papel | Pode | Não pode |
| --- | --- | --- |
| Investidor (conta vinculada) | Ver só as próprias posições, evolução, movimentações e documentos | Ver dado de outro investidor; ver oferta sem convite |
| Visitante com convite | Abrir a tela de convite (`invest_invite_get`), criar/vincular conta | Ver oferta, taxa ou valor |
| Equipe/Fundo (Admin) | Emitir convites, validar informes | Não usa o Invest |

## Jornada de ouro
1. Recebe o convite e abre o link (sem oferta, taxa ou valor). 2. Cria conta/entra; `invest_claim` vincula ao cadastro. 3. Painel: valor atual, aplicado, rendimento, posição por série (`invest_portfolio`). 4. Evolução do valor no tempo. 5. Detalhe da série: integralizações, resgates (bruto, IR, IOF, líquido), P.U. 6. Extrato do período (tela imprimível e CSV). 7. Informe de rendimentos do ano-calendário (informativo até validação).

## Mapa de partes
| # | Parte | Objetivo | v1? | Motivo |
| --- | --- | --- | --- | --- |
| 1 | Acesso e conta | Convite, login, vínculo, sessão, sem permissão | Sim | Base de segurança |
| 2 | Painel da carteira | Resumo e posição por série | Sim | Valor central |
| 3 | Evolução | Série histórica derivada de `debenture_valuations` + subscrições/resgates | Sim | Pedido do Yuri; RPC nova de leitura |
| 4 | Movimentações e extrato | Lista, filtro por período, imprimir/CSV | Sim | Relatórios; base do informe |
| 5 | Informe de rendimentos | Resumo anual (rendimento, IR, IOF) | Sim, com trava | Só informativo até validação |
| 6 | Solicitar aplicar/resgatar | `invest_interest`, `invest_redeem_request` | Não (v2) | Jornada funciona sem; risco CVM |
| 7 | Ofertas por convite | `invest_offers` | Não (v2) | Risco CVM; depende da 6 |

Ordem: 1, 2, 3, 4, 5.

## Fora da v1
Aplicar/resgatar e ofertas (v2); desligar o link legado `investor_access` (só com decisão do Yuri); app Expo e push; marketplace/simulador/recomendação; assinatura (é do Sign).

## Dados mestres reaproveitados
`profiles`, `companies`, `funder_parties`, `invest_accounts`; `debenture_series/subscriptions/redemptions/valuations`; helpers `_positions`, `_position_value`, `_series_pu`, `_position_qty`. RPCs novas com prefixo `invest_`, `grant execute to authenticated`, `auth.uid()` conferido dentro. Front em `apps/invest` (padrão de partners/sign). Migrações só em `supabase/migrations`, não aplicadas.

## Planos e preços
Sem cobrança do investidor na v1 (hipótese; decisão do Yuri).

## Riscos e dependências (JURÍDICO = revisão)
- JURÍDICO/CONTÁBIL: informe tem implicação fiscal e CVM; texto, campos, CNPJ do emissor, retentor, isenção (`tax_exempt`) e código de rendimento: `[preencher]`. Marca "Documento informativo, sem valor fiscal oficial" até validação.
- JURÍDICO: LGPD (dados financeiros, CPF mascarado, termos e privacidade com versão e aceite).
- JURÍDICO: CVM (oferta só com convite).
- Segurança: vazamento entre investidores; limite de uso em `invest_invite_get`; MFA opcional (hipótese); link legado é fraco.
- Dados: `invest_accounts` vazia, `invest_claim` nunca exercitado; lacunas em `debenture_valuations` precisam de regra (Fase 2).
- Dependência: Admin emitir convites e validar informes (verificar na Fase 2).

## Métricas
1. Convidados que concluem o vínculo (meta `[preencher]`). 2. Ativos mensais no painel. 3. Zero acesso indevido nos testes de segurança.

## Aprovação do Yuri
G1 aprovado em 09/12/2026 com as 4 decisões: web estático em `apps/invest`; v1 só consulta; login por conta com convite; informe informativo até validação (validador a indicar).

## Decisões para o Yuri
1. Formato: web estático/PWA em `apps/invest` (recomendado) vs Expo. 2. Informe: fonte e quem valida. 3. Aplicar/resgatar: v2 (recomendado). 4. Login: conta por convite (recomendado) vs link pessoal.
