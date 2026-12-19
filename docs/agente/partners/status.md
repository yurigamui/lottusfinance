# Partners — status (04/12/2026)

## Em produção (aplicado com OK do Yuri)
- Código da conta editável (migração `20261203120000`).
- Rotinas de envio com gatilho "Data" e "Vencimento do título" (`partners_rotinas_gatilho`): lembretes de parcela do sacado migrados para rotinas; cron `lottus-fund-reminders` de hora em hora (:30).
- Anexos de relatório em CSV nos modelos de e-mail (`partners_anexos_relatorios`), só para o usuário do fundo; CHECK do anexo ampliado.
- Reversão: `supabase/rollback/20261204_rotinas_anexos_reverter.sql` e `release-evento-contabil.md`.

- Formatação de modelos de contrato (`_render` com `%%fmt1%%`, migração `20261203150000`), aplicada em 04/12/2026 após 4 rodadas de verificação (aprovada com ressalvas). Nenhum modelo usa o marcador ainda; sem marcador a função é idêntica à anterior (conferido em produção).

## Pronto no repositório, não aplicado
Nada pendente de aplicação.

## Front (branch `claude/admiring-bohr-hxk60l`)
Os 16 ajustes do lote 1 e 2 estão no repositório. **Publicar o front é com o Yuri** (`apps/partners/README.md`).

## Lote 4 (itens 5 e 6) — construído em 07/12/2026, NÃO verificado, NÃO aplicado
- Migração `20261207120000_partners_rotinas_destinatarios.sql` (reversão em `supabase/rollback/20261207_rotinas_destinatarios_reverter.sql`), front em `notificacoes.js`, `styles.css`, `combo.js`, `core.js` (?v=20261207b). Testes: `bash scripts/partners-rotinas-local/run.sh` (Postgres local) e simulação no navegador.
- Depende de: `run_fund_reminders`, `partner_notif_routines`, `partner_notif_routine_save`, `partner_notif_routine_run`, `run_notification_routines`, `_fund_due_rules`, CHECK da rotina, `combo.js` (compartilhado: só ganhou opt-in), `core.js` (só mensagens de erro). Reverificar: Configurações › Notificações (Rotinas e Modelos), qualquer tela com `select.input` (combo).
- Pendências P-LOT4-01 a 09 em `pendencias.md`. Fila para o verificador: ver nota de construção.

## Lote 4 · séries: evento contábil e periodicidade (D-LOT4-02) — construído em 08/12/2026, NÃO verificado, NÃO aplicado
- Migração `20261208120000_partners_serie_evento_periodicidade.sql` (reversão `supabase/rollback/20261208_serie_evento_periodicidade_reverter.sql`), front em `series.js` (?v=20261208a), `contabilidade.js`, `core.js`, `styles.css`, `index.html` (e `styles.css?v=` nas outras páginas). Testes: `bash scripts/partners-local/serie-run.sh [perf]` (Postgres local, 171 verificações) e `NODE_PATH=$(npm root -g) node scripts/partners-local/serie-ui.cjs [--shots pasta]` (Playwright, Supabase simulado, 320/390/768/1280/1920).
- Depende de / afeta: `_acct_sync`, `_acct_post`, `acct_events` (novo tipo), `debenture_series`. Reverificar: Contabilidade (Eventos, Regras, lançamentos), Debêntures (Séries, Posições, Resgates), Tesouraria (usa `_acct_post`).
- Pendências P-LOT4-10 a 15 (a principal: desempenho da periodicidade diária).

## Próximo passo exato
1. Decidir as pendências P-LOT2-08 a 11 (contratos) antes de usar a formatação em modelos reais.
2. Consultar os alertas de segurança e desempenho do Supabase (advisors) depois das migrações.
3. Decisões do Yuri: CNPJ completo nos anexos (P-LOT2-03); anexos em PDF exigem edge function (P-LOT2-01).
4. Série (D-LOT4-02): Maestro decide P-LOT4-10 (diária) e P-LOT4-11 (corpos de `partner_acct_event_save`/`partner_acct_events`); depois `verificador` e `auditor-dados`; só então pedir OK do Yuri para aplicar.

## 09/12/2026 · Resgate de juros (lote 6)
- Migração `20261211100000_partners_resgate_juros.sql` APLICADA em produção com OK do Yuri (Seção 1 verificada: verificador + auditor-dados; teste local 125/125).
- Conferência pós-aplicação (leitura): 29 resgates intactos, 0 juros, RLS ligado na tabela nova, grants corretos (4 RPCs para authenticated; internas sem acesso de anon/authenticated), `_lot_pu_of` = `_lot_pu` em todos os aportes pagos, patch do boletim presente. Advisors: só os avisos genéricos de sempre.
- Front (Seção 2) verificado com ressalvas, commit d9afae1 na branch; modo "Valor" removido (P-JUROS-16). PUBLICAR O FRONT é do Yuri.
- Próximo passo: Yuri publica o front; depois testar de ponta a ponta com um pagamento real de pequeno valor (criar, ver na Tesouraria e Contabilidade, excluir) e conferir campos de `partner_positions`/`partner_redemption_preview` (P-JUROS-02). Até lá não há nenhum juros gravado, então nada muda para o usuário.

## 2026-12-21 · Baixa parcial
Construída e testada localmente (SQL 30/30, interface 20/20). **Não aplicada.** Próximo passo: OK do Yuri para aplicar `20261221100000` (e decidir P-PARC-03 antes). Continua pendente a pergunta sobre aplicar `20261220100000` (tarifa, casamento com extrato pendente: P-CONT-03).

## 2026-12-21 · Data da operação (contábil)
Migração 20261221200000 pronta e testada local (11/11), NÃO aplicada. Aguardando: OK para aplicar e resposta de P-CONT-04 (evento obrigatório).

## 2026-12-21 · Aplicadas em produção: tarifa, baixa parcial, data da operação
Próximo passo: Yuri publica o front (cobranca.js?v=20261221b, manual.js?v=20261221c, core.js?v=20261221a) e testa: baixa parcial, nova operação com TAC, data de escrituração/pagamentos. Aguarda resposta de P-CONT-04 (evento obrigatório).

## 23/12/2026 — Onda 1 de UX (itens da `ux-analise.md`)
Feito: `portal.js` carregado uma vez; placeholder `dd/mm/aaaa` nas datas; `label for` automático em `B.formInit`; janelas com algo digitado não fecham por Esc/clique no fundo; confirmações em ignorar/excluir linha do extrato e encerrar série; `danger` em excluir/desfazer da Tesouraria; rótulos "Registrar recebimento" e "Desfazer pagamento"; caminhos "Configurações › Contabilidade › …"; aviso de inatividade 2 min antes; login mantém o e-mail; toasts sem título; nomes de representantes em maiúsculas.
Não feito da Onda 1: remover código morto (`confissao()` em cobranca.js, `noteHtml`, `wireTr`), foco na senha após erro de login.
Testes: UI de contabil, correcoes, tac, tranches, parcial, serie, marca, conexoes, webhooks, cadastro-outro, faturamento-admin passam. Falhas que já existiam antes: `juros-ui` (mensagens de 20 códigos de erro) e `vars-ui` (setas). Sem teste novo para o bloqueio de fechamento, o aviso de inatividade e o `label for`.

## 23/12/2026 — Onda 2 de UX, primeira fatia
Feito: janelas com foco no primeiro campo, Tab preso na janela, foco devolvido ao botão de origem, `aria-labelledby`; toasts `polite`; unidade da taxa (a.m./a.a.) com aparência de botão; checklist "Primeiros passos" no Painel sem operações. A pedido do Yuri: removidos o aviso de percentuais da aba PDD, a barra "N regras sem evento", a etiqueta "Ainda não gera lançamento" e os selos "Completo"/"x sem evento" (o botão "Criar eventos padrão" saiu junto com a barra; a RPC `partner_acct_rules_seed` continua no banco).
Falta da Onda 2: componente único de pagamento, Nova operação enxuta, baixa em um passo, padrão de filtros/calendário, listas com menos colunas, cadastros com obrigatoriedade mínima e várias contas.
Testes: UI passam (contabil, pdd, correcoes, tac, tranches, parcial, serie, marca, conexoes, webhooks, cadastro-outro, faturamento-admin). `marca-ui` oscila por tempo em algumas execuções. Sem teste novo para o foco/Tab das janelas e o checklist do Painel.
