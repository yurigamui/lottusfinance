# DECISOES: Lottus Partners

| Data | Decisão | Motivo | Quem decidiu |
| --- | --- | --- | --- |
| 2026-11-23 | Corrigir XSS escapando cada chamada (`esc`) em vez de mudar `B.modal` para escapar o subtítulo por padrão | `B.modal`/`B.drawer` têm ~60 chamadas, várias com HTML fixo de propósito no subtítulo; mudar o componente compartilhado exige reverificar todas as telas logadas, que não podem ser abertas sem um usuário de teste | Time (maestro), alternativa registrada como P-004 |
| 2026-11-23 | Não unificar agora as páginas de assinatura do Partners com as do Sign | Depende de o Sign estar publicado e de `signUrl` configurado | Time |
| 2026-11-24 | **Alinhamento com o Site:** a apresentação do Partners fica em `lottusfinance.com.br/partners/`. A raiz de `partners.lottusfinance.com.br` continua sendo a entrada do app; não mover rotas nem mudar `index.html`. Se o Yuri decidir o contrário (apresentação na raiz do subdomínio), a entrada do app passa a `/entrar` com redirecionamentos e o Partners precisa ser reverificado | Evitar dividir SEO e quebrar links já enviados | Time (Site); Yuri aprovou a opção (a) em 24/11 |
| 2026-12-02 | **Tabelas sem rolagem horizontal, uma linha por célula e colunas redimensionáveis** (`js/tables.js` + bloco "Tabelas" no `styles.css`): vale para toda tabela de cabeçalho único; `table.pol`, `table.mini` e tabelas de gráfico ficam de fora. A soma das colunas é sempre a largura do cartão; arrastar a borda do título troca largura entre a coluna e a vizinha; tamanhos ficam em memória e no `localStorage` por tela e colunas. Em 320 px, colunas com botão mantêm a largura e o texto das demais vira reticências (leitura ruim; alternativa: cartões ou ocultar colunas no celular) | Instrução direta do Yuri; vence a regra do manual (seção 11) de tabela rolar dentro do cartão | Yuri | Tabela rolando só dentro do cartão com sombra |

## 2026-12-03 — Rotinas com gatilho, formatação de contratos, catálogo de relatórios
- Yuri: anexos de relatório incluem **também PDFs** (gerencial e balancete) já na primeira versão → exige edge function nova (publicar só com OK do Yuri).
- Desenho do arquiteto (resumo): (7) rotinas ganham `trigger_kind` date|due, arrays de dias/horas/offsets, tabela de controle de reenvio, migração das regras de lembrete e desligamento do cron antigo no mesmo release; (9) marcação leve (**negrito**, *itálico*, ::centro::) com coluna `fmt` (0 = texto puro antigo, 1 = marcação), parser único `docmark.js` nos dois apps, hash continua do texto-fonte; (10) catálogo único de relatórios, geração de CSV no servidor, relatórios de gestão só para destinatário interno.
- Antes de construir: ler do banco (somente leitura) run_notification_routines, run_charge_reminders, partner_notif_routine_save, partner_reminder_rules(_save), partner_template_*, partner_doc_*, cron.job.
- Pendente do Yuri: horário padrão dos lembretes migrados (recomendado 09:00 Brasília); gestão só interno (recomendado).

## Lote 2 — 2026-12-04
- D-LOT2-01 — Lembretes de parcela do sacado viraram rotinas do tipo "Vencimento do título" (mesmo motor, mesmas regras, 9h de Brasília); a tela própria de lembretes saiu de Configurações. Cron `lottus-fund-reminders` passa a rodar de hora em hora (:30).
- D-LOT2-02 — Catálogo único de relatórios (`B.REPORT_CATALOG`): alimenta a janela Relatórios, a aba Modelos › Relatórios e o anexo do modelo de e-mail. Relatórios de gestão em anexo só vão para o público "usuário do fundo" (trava no salvar e no envio). O CHECK de `fund_notification_templates.attachment` foi ampliado para aceitar `relatorio[:período]`.
- D-LOT2-03 — Formatação de contrato por marcador `%%fmt1%%` na primeira linha (sem mudar o esquema, sem alterar o hash de documentos antigos). O marcador só entra quando o usuário usa a barra de formatação.
- Reversão: `supabase/rollback/20261204_rotinas_anexos_reverter.sql` (definições de produção salvas antes da aplicação).

## Lote 3 — 06/12/2026 (decisões do Yuri)
- D-LOT3-01 — Cadastro aberto no Partners é para FUNDOS e SECURITIZADORAS (o cedente usa o Lottus Business, não o Partners). O backend já existe em produção (`partner_signup`, `partner_signup_state`: FIDC/securitizadora, aceite dos termos, `routing=false` até aprovação da equipe Lottus). Falta a tela de cadastro no front (seção C).
- D-LOT3-02 — Autenticador removido do Partners: sem tela de código ou cadastro, e a exigência no banco (`_sign_aal_ok`) passa a sempre liberar. Fatores existentes (2 usuários) não são apagados. Admin não muda. Seção A. Reversão em `release-aal2.md`.
- D-LOT3-03 (corrigida pelo Yuri em 06/12/2026) — Ficam no Partners: os MODELOS de contrato (Configurações › Modelos › Contratos, com a formatação nova) e o ENVIO dos contratos, inclusive o contrato vinculado dentro de cada operação. Saem do Partners e passam a viver só no Lottus Sign: a centralização dos documentos (menu "Contratos") e o cadastro de documentos manuais. O Sign hoje não tem essas telas (só assinatura, verificação, login e perfil): construir depois. Nada apagado do banco. Seção B.
- D-LOT3-04 (Yuri, 06/12/2026) — "Nova coleta" (enviar PDF próprio para assinatura) fica só no Lottus Sign. B.newCollection permanece no código do Partners, sem botão e sem chamador, para reaproveitar no Sign.
- D-LOT3-05 (Maestro, 06/12/2026) — O portão do Partners no servidor é `_partner()` com a flag `backoffice_settings.require_mfa` (hoje true em produção, compartilhada com o Admin), e não `_sign_aal_ok` (só funções sign_*). A migração da seção A foi corrigida para recriar `_partner()` sem a trava de MFA, sem tocar em `_sign_aal_ok`, na flag nem no Admin.

## D-LOT3-06 — Autenticador removido do Partners (06/12/2026)
- Yuri autorizou aplicar `20261206120000_partners_aal2_desligado.sql` em produção (aplicada como `partners_aal2_desligado`). `_partner()` não exige mais aal2.
- Conferido após aplicar: sem `mfa_required` no corpo, SECURITY DEFINER, search_path vazio, ACL igual, anon sem execute, `require_mfa` continua true (Admin).
- `_sign_aal_ok` NÃO existe em produção hoje (migrações do Sign 20261130130000/140000 ainda não aplicadas lá). Quando forem, o Sign passará a exigir aal2 de quem tem autenticador.
- Risco aceito (auditor, alto): sem segundo fator, sessão/senha de membro faz pagamentos, dados bancários, exportações e convites conforme o papel. Alternativa futura: exigir reautenticação/aal2 só nas RPCs sensíveis.
- Falta: publicar o front (Yuri) depois do banco.

## D-LOT3-07 — Cadastro aberto de fundos (06/12/2026)
- Cadastro público para FIDC e securitizadora (cedente fica no Lottus Business). Spec: `spec-cadastro-aberto.md`. Verificação 4A/4B/4C: aprovadas com ressalvas; achados 1, 5 e 6 corrigidos (alvos de toque ≥44 px nos links em linha, "Voltar" da A2 faz signOut, capturas movidas para `capturas-cadastro/`).
- Migração `20261206150000_partner_me_routing.sql` (partner_me + funder.routing, igual à produção lida em 06/12) NÃO aplicada: aguarda OK do Yuri. Sem ela, o aviso "em análise" não aparece.
- Termos, canal de contato e URL do Lottus Business em `[preencher]` bloqueiam o release. Plano lido de `billing_settings` (rate_aa assumido como fração; Yuri confere na tela).
- (07/12/2026) Migração `partner_me_routing` APLICADA em produção com OK do Yuri. Conferido: SECURITY DEFINER, STABLE, search_path vazio, ACL postgres+authenticated (sem anon), chave `routing` presente. Falta: publicar o front (Yuri).

## Lote 4 — 07/12/2026 (itens 5 e 6: Notificações)
- D-LOT4-01 — Vencimento do título aceita público sacado, cedente e usuário do fundo; modelo de e-mail opcional só para o sacado (sem modelo = texto de sempre, `_fund_remind` + `charge_reminders`, intacto e comparado com a função antiga em teste de regressão). Cedente e usuário exigem modelo (erro `template_required`; a exigência fica na RPC e no envio, não no CHECK, porque excluir um modelo põe `template_id` em nulo). Investidor e parceiro recusados (`audience_not_allowed` e CHECK).
- D-LOT4-02 — Pessoas escolhidas: `fund_routine_recipients` (só ids; nome e e-mail ficam em `funder_parties`/`funder_members`; cascade ao apagar cadastro ou rotina; até 200; vazio = todos do grupo). Vale também para o gatilho Data (via `_notif_send`: com pessoas escolhidas usa `_notif_run_sel`, sem pessoas usa `_notif_run`). Busca no servidor (`partner_notif_recipients`, até 50, só administrador).
- D-LOT4-03 — Reenvio do caminho novo em `fund_routine_sends` (unique rotina, destinatário, data-alvo, passo). O registro entra na mesma sub-transação do envio: se o envio falha, não fica registro e a próxima hora tenta de novo.
- D-LOT4-04 — `run_fund_reminders` ganhou `p_now timestamptz default now()` (para testes com relógio simulado; o cron chama sem argumento) e `_fund_due_rules` só vale para sacado sem modelo; `_fund_due_rules_for` aplica a restrição por pessoa. A função sem argumento foi apagada para não haver chamada ambígua.
- D-LOT4-05 — Layout das rotinas em 4 blocos (Quando, Quem recebe, O que enviar, Ativar), frase-resumo ao vivo e rodapé fixo (folha inferior em 560 px ou menos); lista com pílulas, interruptor Ativa e último envio. Campo Modelo com busca pelo `combo.js` (opção nova `data-combo-always`).
- Reversão: `supabase/rollback/20261207_rotinas_destinatarios_reverter.sql` (apaga as rotinas de vencimento de cedente/usuário e as duas tabelas novas; testada em Postgres local).

## D-LOT4-01 — Rotinas: vencimento com cedente/usuário e pessoas escolhidas (07/12/2026)
- Verificação 5 e 6: aprovadas com ressalvas. Corrigidos na migração (não aplicada): M1 rotina pausada pode ficar sem modelo; M2 corte de 500 destinatários agora determinístico (order by); B1 `{{` em nome de cadastro é neutralizado. Pendente: B2 (resumo ocupa altura em 320 px), corte de 500 segue silencioso (aviso futuro), P-LOT4-02 (`_notif_run_sel` reimplementa o envio por premissas; ideal unificar com `_notif_run`).
- Migração `20261207120000_partners_rotinas_destinatarios.sql` aguarda OK do Yuri para produção.
