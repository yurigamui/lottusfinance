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

## D-LOT4-02 (Séries) — evento contábil e periodicidade da valorização por série (07/12/2026, Maestro; reversível)
(O número repete o D-LOT4-02 das rotinas acima, por instrução do Maestro; esta é a decisão das SÉRIES.)
- D1. "Periodicidade" = frequência do LANÇAMENTO CONTÁBIL da valorização (`val:` em `_acct_sync`); o P.U. segue como está. Padrão `monthly` = comportamento de antes, idêntico (teste de regressão contra cópia fiel da `_acct_sync` de produção em 12 relógios).
- D2. Pontos: diária todo dia; quinzenal dia 15 e último dia do mês; mensal último dia; trimestral 31/03, 30/06, 30/09, 31/12; semestral 30/06 e 31/12; anual 31/12; no vencimento só na data de vencimento (antes nada); manual só nas datas cadastradas (`debenture_series_acct_points`). Só pontos JÁ FECHADOS (<= hoje) são lançados, como a `_acct_sync` de produção faz no mensal (o mês corrente aberto não é lançado; a documentação anterior dizia "ou hoje", o SQL real não faz isso). `source` = `val:<série>:AAAA-MM` no mensal e `val:<série>:AAAA-MM-DD` nos demais; no mensal o valor é a soma das variações por integralização (como antes); nos demais é a diferença do acumulado arredondado (a soma dos lançamentos fecha com o acumulado, sem perder centavos).
- D3. Precedência: evento da série > regra `acct_rules` do fundo > contas padrão. Integralização = evento `recebimento` (com linha Banco = conta bancária usada hoje); valorização = novo tipo `apropriacao` (sem linha Banco); valor negativo = mesmas linhas com débito e crédito invertidos. Evento inativo ou de tipo trocado é ignorado no cálculo. A contabilidade é derivada: trocar o evento ou a periodicidade reescreve os lançamentos recalculados (limitação conhecida, avisada na tela).
- D4. Só `kind='debenture'`. Prazo mínimo (emissão→vencimento): diária 1 dia, quinzenal 15, mensal 28, trimestral 90, semestral 180, anual 365; "no vencimento" exige vencimento; manual sempre; sem vencimento tudo menos "no vencimento". Regra única em `_period_fits(freq, start, end)` (reutilizável pelo item de reconhecimento de receita).
- Implementação: `_acct_post` ganhou versão de 7 argumentos (`p_event`, `p_bank`, sem valores padrão); a de 5 argumentos virou atalho (sem risco de chamada ambígua). Cinco RPCs novas (`partner_series_acct_get/save/point_add/point_remove`, e `partner_series_acct_list` para a etiqueta da tabela); `partner_series_save` e `partner_series_list` NÃO foram tocadas.
- Migração `20261208120000_partners_serie_evento_periodicidade.sql` (NÃO aplicada). Reversão: `supabase/rollback/20261208_serie_evento_periodicidade_reverter.sql`.
- Eventos (Maestro, 08/12): `partner_acct_event_save/events/delete` recriadas idênticas às de produção, mudando só: save aceita 'apropriacao' (sem linha Banco: `event_no_bank`; na edição o kind segue sem ser atualizado); `used` conta também uso por série; delete de evento em uso (pagamento ou série) desativa e devolve `deactivated`/`in_use_by_series`. Reversão restaura as três.

- D-LOT5-01 (07/12): a cobrança Pix por duplicata continua sendo criada ao registrar o pagamento; sai apenas o aviso na tela e a notificação automática de cessão ao sacado. Comunicação ao sacado fica só nas rotinas de Configurações › Notificações. Pendente de OK para produção.
- D-LOT5-02 (07/12): Partners não atende celular (<768 px): aviso "Acesse pelo computador" no lugar do app; páginas públicas de assinatura/verificação/investidor não mudam. Substitui a seção de layout de tabelas no celular (P-LOT4 de tabelas estreitas fica como baixa prioridade).
- D-LOT5-03 (07/12): contrato-mãe nunca é obrigatório e só existe para instrumentos cessão e fluxo futuro (`_master_applicable`). Migração `20261209130000` pronta, não aplicada; falta verificação. Rollback exige os corpos de produção anteriores (ver comentários "MUDA" na migração).
- D-LOT5-04 (07/12): "modelo de operação" = tipo de operação (instrumento) com seus contratos, escolhido pelo fundo na aprovação (confirmado pelo Yuri). Libera itens 2 e 3 do lote 4.
- Aplicada em produção em 07/12 com OK do Yuri: `20261209120000` (data do Pix e fim da notificação automática de cessão).
- Aplicada em produção em 07/12 com OK do Yuri: `20261207120000` (rotinas com destinatários; pré-requisitos conferidos: colunas e funções das migrações 20261204*). Yuri decidiu NÃO tirar o aviso do modal do Admin.
- Ciclo 1 (08/12): `_acct_sync` usa tabela temporária `_valid` com anti-join (em vez de array) e trava de aviso por fundo (`pg_advisory_xact_lock`); valorização movida para `_acct_post_val` (pula o `_acct_post` quando o lançamento já está igual); `_acct_series_sync` refaz só uma série (usada em save/point_add/point_remove); falha de sync vira `raise warning` com sqlstate, inclusive `query_canceled`. Diária: até ontem, até o vencimento, teto de 1.095 pontos. Recebimento usado por série não perde o Banco (`event_in_use_needs_bank`); evento usado por série não é desativado nem excluído (`event_in_use_by_series`; troca de decisão anterior: antes o delete desativava). `partner_series_acct_save` só valida o prazo quando a periodicidade muda. CHECK derrubado pelo nome `acct_events_kind_check` (falha se houver outro). Rollback em `begin/commit` com `_acct_sync` final. Etiqueta de periodicidade passou para a célula Remuneração (com quebra de linha).
- Aplicada em produção em 07/12 com OK do Yuri: `20261209130000` (contrato-mãe opcional, só cessão/fluxo futuro). Conferido em produção: `_master_applicable` correto nos 5 instrumentos, grants (anon sem acesso, internas sem authenticated); 4 operações em andamento: nenhuma lista o contrato-mãe como faltante. Front com `docsmk.js?v=20261209b` precisa ser publicado.

## Lote 5 — 09/12/2026 (lista de 7 itens do Yuri)
- D-LOT7-01 (item 1, estorno): causa lida em produção: `partner_operation_undo_payment` faz paid→approved e dois gatilhos (`_operation_documents_gate`, `_operation_series_gate`) tratam isso como aprovação nova (`documents_missing`, `series_required`). Migração `20261210100000` (não aplicada) exclui a origem 'paid' nos dois gatilhos. Em teste revertido em produção: 17 de 34 operações pagas estornam; as outras 17 continuam bloqueadas pela regra legítima "já tem recebimentos registrados".
- D-LOT7-02 (item 3, P.U.): causa: a 6ª Série foi criada em 07/12 com aportes de 02/12; o cron só grava o dia corrente, então 03 a 07/12 ficaram sem linha e o P.U. de 07/12 caiu para o inicial (aporte de 07/12 herdou o rendimento de 02/12). Cada aporte já rende pela própria data (`individual_accrual`, P.U.(hoje)/P.U.(data do aporte)); faltava P.U. completo. Migração `20261210120000` (não aplicada): (1) autovalue preenche a primeira data útil sem linha; (2) `_series_pu` sem linha até a data calcula pelo índice. Efeito colateral a informar: séries CDI+ (ex.: 1ª/3) ganham linhas atrasadas (hoje só enchem quando o CDI chega até "hoje"), logo o P.U. e a valorização contábil delas sobem para o valor correto.
- D-LOT7-03 (item 2): dashboard "Maiores sacados" mostrava CNPJ/branco quando a nota não tinha nome. Migração `20261210110000` (não aplicada): nome pela nota > cadastro de sacados > cadastro da empresa > CNPJ. Os sacados reais (recebedor ≠ cedente) já estão cadastrados pela regra de `_sync_sacados`; nas operações lançadas pela plataforma o recebedor da nota é o próprio cedente (nota comercial, fluxo futuro, confissão de dívida, cessões antigas), então não há sacado a cadastrar. Aguarda o Yuri dizer em que tela vê sacados faltando.
- D-LOT7-04 (item 4): escriturador opcional na NC (cadastro e checklist). O modelo da NC cita o escriturador em 13 trechos: sem escriturador esses trechos saem como `[a preencher]` (aviso no checklist). Texto jurídico alternativo é decisão do Yuri/jurídico.
- D-LOT7-05 (item 5): e-mail opcional no cadastro de representantes; `validRep` não exige e-mail; o e-mail é pedido numa janela no envio para assinatura (`B.askSignerEmails`), só de quem não tem. Boletim do investidor também.
- D-LOT7-06 (item 6): botão "Baixar prévia em PDF" no editor de modelos. (item 7): coluna "Tipo" (Manual/Automática) no histórico de valorização, derivada da nota "Automático · …".

## D-LOT8-01 · Lote 5 aplicado em produção (09/12/2026, OK do Yuri)
Migrações `20261210100000` (estorno sem regate de aprovação), `20261210110000` (nome do sacado no dashboard) e `20261210120000` (P.U. sem lacunas) aplicadas. Verificado em leitura: corpos com os trechos novos, grants sem anon/authenticated, 6ª Série com P.U. de 03 a 09/12 sem lacunas. Falta: Yuri publicar o front (series.js, cadastros.js, manual.js, docsmk.js, contratos.js) e testar o estorno na tela.

## 13/12/2026 — Faturamento Etapa A
- Perfil de faturamento em tabela própria 1:1 (não reutiliza `funders.*`); sem pré-preenchimento nesta etapa; Admin: analista lê, aprovador grava (igual `bo_inv_*`, confirmado em produção).

## 14/12/2026 — Faturamento Etapa B e ritmo de trabalho
- Etapa B (NF e boleto por e-mail) fica a cargo do Yuri: emissão manual com base nos dados do perfil de faturamento vistos no Admin; ele criará essa parte depois. Nada a construir agora.
- Ritmo (Yuri, 14/12): para seções novas, construir e avisar; não precisa do ciclo completo de especificar/verificar por seção. Regras de produção continuam: nada em produção sem OK explícito; dizer o que não foi testado.

## 14/12/2026 · Correções pedidas pelo Yuri (6 itens)
- **Valor atualizado = valor de quitação hoje** (substitui a leitura "juros apropriados" na lista de Operações quando a migração 20261219100000 estiver aplicada). Regra técnica adotada, a confirmar: antes do vencimento, parcela ÷ (1 + taxa efetiva da operação)^(dias/30) (desconto); depois, parcela + multa (`late_fine_percent`, uma vez) + mora (`late_interest_percent` a.m., pro-rata dias/30). Aparece no "Dar baixa" (por parcela e total) via `partner_installments_payoff`.
- **Código da operação** (Cobrança): código da nota comercial (`operation_note_terms.code`) quando existir; senão os 8 primeiros caracteres do id em maiúsculas (o mesmo já usado no contrato de cessão).
- **Valor em aberto** (Cedentes) = soma das parcelas em aberto (mesmo critério de "A receber" da Cobrança), com o vencido em destaque. **Valor integralizado** (Investidores) = aportes pagos × P.U. atual (mesma regra da série).
- Faturamento e Marca passam a usar um único cartão com seções `.fsec`, como as demais abas.

## 14/12/2026 · Lastro da debênture
- O lastro (série da operação) serve **só para controle e filtro**. Conferido em produção: nenhuma função usa os juros da operação para valorizar a debênture (P.U. e valorização vêm só de `debenture_valuations`/indexador; `_series_allocated` soma só o valor de face). Nenhuma mudança de dados foi necessária para isso; fica registrado como regra.
- O lastro pode ser trocado (ou limpo) **em qualquer situação** da operação, inclusive paga, liquidada, recusada e cancelada (migração 20261219200000, não aplicada). A conferência de capacidade só vale para operações que ocupam ou vão ocupar a série. A troca grava a série anterior e a situação na auditoria.

## 17/12/2026 · Migração 20261219100000 aplicada
- Aplicada em produção com o OK do Yuri (17/12). Conferido por leitura: 6 funções novas com ACL correta, chaves `payoff` (partner_operations) e `op_code`/`parcelas_total` (partner_receivables), conta de quitação (antecipado 970,87; atrasado 1.030,00 sobre 1.000,00 a 3% a.m.).
- O Yuri limpou os dados de teste de produção entre 14 e 17/12 (hoje: 10 operações, 1 lançamento contábil, 1 aporte). Conferências antigas com números de produção deixam de valer.

## 18/12/2026 · Migração 20261219200000 aplicada (lastro livre + tranches + tipo de parcela)
- Aplicada em produção com o OK do Yuri ("Sim, adicione também nessa migração…"). Parte A: lastro trocável em qualquer situação. Parte B: `operations.amortization` (price|sac|bullet, nulo em operações existentes), `_manual_schedule` com tipo de parcela, `partner_manual_preview/create` aceitam `amortization` e (create) `tranches`.
- Regras do tipo de parcela (decisão técnica, a confirmar com o Yuri): Price = parcela fixa (cálculo atual); SAC = amortização igual + juros sobre o saldo (parcelas decrescentes); Bullet = juros a cada período e principal na última (taxa 0: parcela única no último vencimento). Cessão: SAC = divisão igual; Bullet = parcela única no último vencimento (desconto continua vindo do preço). Não se aplica a parcelas informadas à mão nem a fluxo futuro.
- Tranches na criação: soma = líquido da operação (valor pedido; em cessão, o valor presente do preview), erro `tranches_sum`.
- Conferido em produção só por leitura (funções, ACL, coluna, constraint, cálculo SAC/Bullet/Price); nenhuma operação foi criada para testar.
- 18/12/2026: o Yuri confirmou as regras de Price/SAC/Bullet (inclusive cessão: SAC = divisão igual, Bullet = parcela única no último vencimento).

## 18/12/2026 · Migração 20261217100000 aplicada (contábil: manuais editáveis, lote, regras)
- Aplicada em produção com o OK do Yuri. Conferido por leitura: 9 funções com ACL correta (internas só `service_role`, RPCs só `authenticated`), `_acct_post` com `jur→juros` e `pg_juros`, `partner_acct_entry_list` com `editable/origin/src/ref`, catálogo com 20 tipos. Nenhum lançamento foi alterado ou apagado para testar.
- "Manual" = source nulo ou `manual:`; `bank:` e automáticos travados. Seis tipos de regra seguem sem emitir lançamento até decisão contábil do Yuri (docs/agente/partners/contabil-regras-automaticas.md).

## 18/12/2026 · Migração 20261217200000 aplicada (webhooks de saída)
- Aplicada em produção com o OK do Yuri. Conferido por leitura: 2 tabelas (RLS ligado, sem políticas), 3 gatilhos `fwh_*`, 5 RPCs `partner_webhook_*` só para `authenticated`, internas só `service_role`, anon sem acesso. 0 webhooks configurados: os gatilhos não enfileiram nada até um admin salvar um.
- Não exercitado: salvar/rotacionar/testar (exige sessão de admin e Vault real). A edge function `partners-webhooks` NÃO foi publicada; sem ela a fila não é despachada. Publicar exige OK do Yuri.

## 18/12/2026 · Edge function partners-webhooks publicada (v1, verify_jwt desligado)
- Publicada com o OK do Yuri. Código idêntico ao do repositório (só o cabeçalho mudou). A função só aceita POST com `Authorization: Bearer <WEBHOOKS_CRON_SECRET>`; esse segredo AINDA NÃO existe, então toda chamada devolve 401 e nada é despachado. Não chamei a função.
- Para ativar faltam: (1) criar o segredo `WEBHOOKS_CRON_SECRET` na função (valor só do Yuri/painel; eu não crio segredo sem OK), (2) agendar a chamada a cada minuto (pg_cron + pg_net ou agendador do Supabase). Ambos precisam de OK.

## 18/12/2026 · Despacho de webhooks agendado (pg_cron job 52 `partners-webhooks-dispatch`, a cada minuto)
- Com o OK do Yuri. O segredo `WEBHOOKS_CRON_SECRET` (maiúsculas) foi criado pelo Yuri em Edge Functions → Secrets e no Vault; o agendador lê do Vault (`vault.decrypted_secrets`), o valor não está no comando nem passou pelo chat.
- Verificado por leitura: 2 disparos consecutivos com HTTP 200 e `{"recebidos":0,...}` (nenhum webhook configurado). Prova que o segredo da função e o do Vault coincidem.
- Para desligar: `select cron.unschedule('partners-webhooks-dispatch');`. Rotacionar o segredo exige trocar nos dois lugares.

## 18/12/2026 · Multi-fundo: respostas do Yuri
- P1 (aprovação): o fundo adicional passa pela MESMA aprovação da Lottus (`routing=false` até aprovar), sem exceção para conta antiga.
- P2 (plano): cada fundo paga o plano à parte (faturamento por `funder_id`), sem desconto para o 2º fundo.
- P3 (limite): sobe de 3 para 5 cadastros próprios por conta. Exige alterar `partner_signup` (compartilhada com o cadastro aberto): migração própria `20261218200000_partners_multifundo_limite5.sql` (patch exato, ACL conferida; rollback `supabase/rollback/20261218_multifundo_limite5_reverter.sql`), NÃO APLICADA. `_partner_max_funders` na migração multifundo agora devolve 5. Testes locais 74/74 (patch, não reaplica, rollback volta a 3). O trecho do teto em produção foi lido (ocorre 1 vez, `>= 3 then raise exception 'signup_limit'`). Aplicar as duas migrações juntas, só com OK.
- P4 (convite de quem já tem conta): a pessoa recebe e-mail avisando que ganhou acesso a outro fundo. Implementação pendente: ajustar a função de borda de convite (`team-invite`/`backoffice-access`; corpo só existe em produção, ler antes) e o texto do front ("Esta pessoa já tem conta..."). Publicar a função exige OK.
- P5 (consolidado): NÃO. Um fundo por vez; o isolamento por fundo é mantido. Consolidado só no futuro, com regra própria.
- Leitura em produção (18/12): `_my_funder_id()` ordena por `fm.created_at limit 1` (fundo mais antigo, determinístico), diferente de `_partner()` (usa a preferência). Só afeta `_email_funder(p_meta)` quando o metadado não traz `funder_id` nem `operation_id`: o e-mail sairia com a identidade do fundo mais antigo. Registrado como P-MULTI-02; não alterado.

## 18/12/2026 · Migrações 20261218100000 (multi-fundo) e 20261218200000 (limite 5) aplicadas
- Aplicadas em produção com o OK do Yuri ("Aplicar as duas"). Conferido por leitura: `partner_my_funders`/`partner_add_funder` só `authenticated`; `_partner_max_funders` só `service_role` (=5); `partner_signup` com o teto `>= 5` e ACL inalterada; `partner_switch_funder` intacta; anon sem acesso.
- NÃO exercitado em produção: listar/trocar/adicionar fundo com sessão real (não criei fundo de teste). O front que usa o seletor só funciona depois que o Yuri publicar o front.

## 18/12/2026 · Aviso por e-mail ao adicionar quem já tem conta (P4) · migração 20261218300000, NÃO APLICADA
- Leitura em produção: `partner_save_member` exige conta existente (`user_not_found` senão), então toda pessoa adicionada já tem conta e hoje não recebe nada. A função de borda `team-invite` é de convite de EMPRESA (Wealth/Sign), não de fundo: não foi alterada e nenhuma função de borda será publicada para isto.
- Solução: patch exato em `partner_save_member` (3 pontos, aborta se não ocorrer 1 vez, ACL conferida) que chama `_send_email` (Postmark, `email_log`, respeita o modo de ambientação por fundo via `meta.funder_id`) quando o vínculo passa a ATIVO e quem salva é outra pessoa. Falha de envio nunca desfaz o salvamento. Editar quem já está ativo, desativar e salvar a si mesmo NÃO enviam.
- Testes locais (corpo REAL da função como stub): 14 de 14 e rollback devolve a função idêntica ao original (`bash scripts/partners-local/aviso-run.sh`). Não testado: envio real pelo Postmark e o modo pausado em produção.
- TEXTO é RASCUNHO: [preencher] aprovação do Yuri (assunto "Você ganhou acesso a um fundo no Lottus Partners · <fundo>"; corpo com quem adicionou, fundo, acesso, como trocar de fundo, orientação se não esperava).
- 18/12/2026: texto do e-mail APROVADO pelo Yuri e migração 20261218300000 APLICADA em produção. Conferido por leitura: aviso e `v_was` presentes no corpo, ACL intacta (anon sem acesso, authenticated com). Não exercitado: nenhum membro foi adicionado em produção, nenhum e-mail real enviado; o primeiro envio real acontecerá quando um admin adicionar alguém (ver `email_log` kind `partner_member_added`).

## 18/12/2026 · P-MULTI-02 ampliado: `_my_funder_id()` também governa o Storage de boletos · migração 20261218400000, NÃO APLICADA
- Leitura em produção: `_my_funder_id()` (vínculo mais antigo) é usada por 3 políticas do Storage "partners: boletos do fundo" (enviar/ler/trocar), por `_partner_can_read('boletos')` e por `_email_funder`. Com multi-fundo, quem está no fundo B (em uso) só conseguiria enviar/ler boletos do fundo A. Bug real do multi-fundo, não só e-mail.
- Correção: patch exato só no ORDER BY, igual a `_partner()` (preferência primeiro, depois o mais antigo). Quem tem 1 fundo ou nenhuma preferência: resultado igual. Nenhuma política do Storage é tocada. Testes locais 9/9 + rollback idêntico (`bash scripts/partners-local/myfunder-run.sh`). NÃO testado: o Storage real (upload/leitura de boleto com 2 fundos), só a função.
- Equipe x `profiles` (lido em produção): hoje 4 membros, 4 pessoas, 0 em vários fundos, 0 nomes divergentes. `partner_save_member` grava nome/CPF/e-mail/telefone em `funder_members` (por fundo) e não escreve em `profiles`. Recomendação ao Yuri: manter por fundo (cadastro do signatário daquele fundo) e NÃO deixar um admin alterar `profiles`, porque isso mudaria o dado de uma pessoa também em outro fundo. Aguardando decisão.
- 18/12/2026: migração 20261218400000 APLICADA em produção com o OK do Yuri. Conferido por leitura: patch presente, ACL intacta (anon sem acesso, authenticated com), as 3 políticas do Storage seguem existindo e inalteradas. Não exercitado: upload/leitura real de boleto com 2 fundos (hoje ninguém tem 2 fundos).
- 18/12/2026 · Equipe x `profiles`: DECIDIDO pelo Yuri, nome/CPF/e-mail/telefone da equipe ficam POR FUNDO (cadastro do signatário daquele fundo). `partner_save_member` não escreve em `profiles`; nada a alterar.

## 18/12/2026 · API `valor_atualizado` com multi-fundo · migração 20261218500000, NÃO APLICADA
- Bug reproduzido localmente com o corpo REAL de `_api_updated_values`: se todos os membros ativos do fundo têm outro fundo, devolve `{}` sem aviso (valor_atualizado sai vazio na API).
- Evidência lida em produção: a cadeia chamada (`_op_updated_value`, `_op_note`, `_note_chain_value`, `_ff_state`, `_today_br`) não usa `_partner()`/`_my_funder_id()`; o único `auth.uid()` está em `_op_updated_value` e confere membro ATIVO do fundo da PRÓPRIA operação. Logo a restrição "só membro de um fundo" era desnecessária.
- Correção: remover só essa cláusula (patch exato, ACL conferida). Isolamento mantido por `o.funder_id = p_funder` + a conferência de membro. Testes locais 9/9 (inclui isolamento A/B/C, lista mista, identidade restaurada, fundo sem membro) e rollback testado (`bash scripts/partners-local/apival-run.sh`). Não testado: a API real com chave (`partners-api`/`fund_api_call`), nenhuma chamada feita em produção.
- 18/12/2026: migração 20261218500000 APLICADA em produção com o OK do Yuri. Conferido por leitura: restrição removida, filtro `o.funder_id = p_funder` presente, ACL intacta (só service_role). Não exercitado: nenhuma chamada à API real com chave.

## 18/12/2026 · Contábil (P-CONT-01): respostas do Yuri
- C1 (tarifa de pagamento): lançamento automático SÓ quando o fundo cadastrar regra (opt-in); sem regra nada muda. A conciliação do extrato deve casar contra esse lançamento para não duplicar. Implementação pendente (exige ler `fund_payment_fees`, `_acct_sync` e a conciliação em produção; migração própria, com teste local; aplicar só com OK).
- C2 (estorno de operação): gerar lançamento de REVERSÃO datado (na data do estorno), mantendo o original. Implementação pendente (ler `_acct_sync` para ver como o `op:` some hoje; cuidar da regra "automático é regenerado" para a reversão não ser apagada pelo sync).
- C3 (recebimento do sacado/liquidação/recompra): baixa dos direitos creditórios NA DATA DO RECEBIMENTO (D Banco / C Direitos creditórios a vencer pelo valor recebido; diferença de juros/multa/desconto em conta de resultado escolhida na regra). Recompra segue o mesmo desenho com o cedente como contraparte. Proposta de só valer com regra cadastrada (opt-in) — confirmar com o Yuri na implementação, junto com a conta da diferença.
- C4 (apropriação do rendimento): reconhecer por COMPETÊNCIA, MENSAL, no último dia do mês (D Rendimento a apropriar / C Receita de direitos creditórios), proporcional aos dias corridos de cada operação; valeria só com regra cadastrada. Implementação pendente; exige definir a conta de receita e o tratamento de operação liquidada/estornada no meio do mês.
- C5 (juros de nota comercial): mesmo desenho do C4: provisão MENSAL por competência (D despesa/receita de juros / C juros a pagar/receber) e baixa da provisão no pagamento (D juros a pagar / C Banco, via evento de pagamento da Tesouraria); contas na regra do fundo; só com regra cadastrada. Implementação pendente. Atenção: a nota comercial com juros pagos no período e a nota de uso de saldo (P-VAL-10) precisam da mesma base de cálculo do cronograma (`operation_schedule`).
- C6 (fatura da Lottus): NÃO entra na contabilidade do fundo (o fundo lança à mão se quiser). O tipo `fatura_lottus` do catálogo de regras deve sair da lista (hoje aparece desabilitado com pergunta pendente); ajuste pequeno junto da implementação.
- Resumo P-CONT-01: C1 tarifa (opt-in), C2 estorno com reversão datada, C3 baixa no recebimento, C4 apropriação mensal, C5 juros de nota mensal com baixa no pagamento, C6 fora. Falta definir contas padrão de cada regra (opt-in: o fundo escolhe) e então construir em migração própria, com teste local; nada aplicado sem OK.

## 18/12/2026 · Contábil C1 (tarifa só com regra) + C6 (fatura fora do catálogo) · migração 20261220100000, NÃO APLICADA
- `_acct_sync` ganha um bloco (patch exato antes de `analyze pg_temp._valid;`): com a regra `tarifa_pagamento` (evento ativo), cada tarifa > 0 vira o lançamento `fee:<kind>:<ref_id>`, datado no pagamento efetivado (fund_payments paid, ou `operations.paid_at` se kind='operacao'), com as linhas do evento e o banco da conta do pagamento. Sem regra nada muda; remover a regra apaga os `fee:` no próximo sync. Catálogo: tarifa passa a `emitted=true`; `fatura_lottus` sai.
- Testes locais 17/17 com os corpos REAIS de `_acct_post` e `_acct_event_jsonb` (stub reduzido de `_acct_sync` com a mesma âncora); rollback devolve as duas funções idênticas (`bash scripts/partners-local/tarifa-run.sh`). Âncoras conferidas em produção (1 ocorrência cada). Produção hoje: 0 tarifas, 0 regras, 24 lançamentos: efeito inicial nulo.
- NÃO testado: `_acct_sync` completo real (só a versão reduzida) e a tela de Regras de Lançamento com a tarifa habilitada.
- LIMITE (P-CONT-03): não casa com o extrato; se a mesma tarifa for conciliada no extrato (`bank:`), haverá duplicidade. Decisão do Yuri em C1 foi "casar contra o lançamento": exige ler `partner_bank_reconcile` e definir como (pendente).

## 2026-12-21 · Baixa parcial de parcela (Cobrança)
- **Decidido pelo Yuri:** o fundo pode receber **um valor parcial** de uma parcela e o **saldo continua em aberto**; o valor parcial **abate primeiro multa, mora e juros, depois o principal**.
- **Como funciona (migração `20261221100000_partners_baixa_parcial`, NÃO aplicada):** tabela `receivable_partials` (RLS ligado, sem política, só RPC). Os encargos são recalculados pela sequência de recebimentos: multa 1x sobre o principal no primeiro dia de atraso; mora pro rata (dias/30) sobre o principal ainda aberto; antes do vencimento o valor abate o principal pelo valor presente (desconto à taxa da operação). Sem parciais, o saldo é idêntico ao valor de quitação (`partner_installments_payoff`).
- **RPCs:** `partner_installments_balance`, `partner_installment_partials`, `partner_baixa_parcial_preview`, `partner_baixa_parcial` (só quem assina; operação paga; parcela aberta), `partner_baixa_parcial_undo` (só o último parcial de parcela ainda aberta). Quando o saldo zera, a parcela fecha pelo mesmo `_close_charge` da baixa total.
- **Front:** na gaveta "Dar baixa" de **uma** parcela há "Recebimento parcial" (valor, data, prévia do saldo, histórico com "Desfazer"); a lista mostra "Parcial · recebido … · saldo …".
- **Testes:** local 30/30 + rollback idêntico (`scripts/partners-local/parcial-run.sh`); interface 20/20 com Supabase simulado (`parcial-ui.cjs`, 320/375/768/1280 px).

## 2026-12-21 · Contábil: lançamentos de operação no DIA DA OPERAÇÃO
- **Pedido do Yuri:** o custo de escrituração e os lançamentos em "Pagamentos" ligados à operação devem ser datados no dia da operação, não no dia em que foram aprovados/registrados.
- **Achado (leitura em produção):** `escr:` usava `approved_at` (18/12/2026) enquanto a operação é de `start_date` 25/03/2025; `pay:` usava a data do registro do pagamento.
- **Construído (NÃO aplicado):** migração `20261221200000_partners_contabil_data_operacao` (patch exato do `_acct_sync`): data da operação = `coalesce(start_date, paid_at, approved_at, created_at)` para `escr:`, `comop:` e `pay:` dos tipos operacao/comissao_operacao/escrituracao. Avulso, resgate e comissão de integralização seguem datados no pagamento. `op:` não muda. Teste local 11/11 + rollback idêntico (`dataoperacao-run.sh`).

## 2026-12-21 · TAC na nova operação
- **Decidido pelo Yuri:** ao inserir a operação, campo "TAC" que faz um **lançamento em Tesouraria › Pagamentos, a receber** (recebimento agendado do cedente). Não desconta do valor líquido da operação.
- **Como:** só front (`manual.js`): valor, data para receber, evento contábil (só eventos ATIVOS de recebimento) e conta do fundo; depois de criar a operação chama `partner_payment_schedule` (direction `in`, `paid:false`, label "TAC", party_kind cedente). Sem migração. Sem evento de recebimento ou sem conta: erro pedindo para parametrizar e a operação NÃO é criada. Se o agendamento falhar depois da operação criada: aviso claro (a operação fica; lançar em Pagamentos).
- **Testes:** interface 18/18 (`tac-ui.cjs`), tranches-ui sem regressão. Não testado com sessão real.
- Atualização: TAC também em % da face (Yuri, 21/12); o % vira R$ na criação da operação. Teste de interface 23/23.

## 2026-12-21 · "Aplique tudo": 3 migrações aplicadas em produção (OK explícito do Yuri)
- `20261220100000_partners_contabil_tarifa` (tarifa só com regra; fatura da Lottus fora do catálogo), `20261221100000_partners_baixa_parcial` (tabela `receivable_partials` + 5 RPCs + 2 internas) e `20261221200000_partners_contabil_data_operacao` (escr/comop/pay de operação datados no dia da operação). Aplicadas nessa ordem, cada uma com pré-checagem de âncoras e ACL conferida.
- Verificação em produção SÓ POR LEITURA: RLS ligado e sem acesso direto à tabela; RPCs novas só `authenticated`; internas e `_acct_sync` sem acesso de `anon`/`authenticated`; `_acct_sync` contém os trechos da tarifa e da data da operação; `fatura_lottus` fora do catálogo; nenhum período fechado (`_acct_closed_until` nulo). Não exercitei nenhuma RPC com sessão real.
- Proteção extra no front (P-PARC-03): baixa total (manual ou extrato) é recusada quando alguma parcela tem recebimento parcial.

## 2026-12-21 · Cadastro em "Outros" saía como Investidor (corrigido no front)
- **Causa:** em `cadastros.js` o campo oculto `kind` era fixado em `investidor` para tudo que aceita PF/PJ (investidor e outro), no cadastro novo e na edição. O banco aceita `outro`.
- **Correção:** o campo oculto usa o tipo da aba. Editar um "outro" também deixa de convertê-lo em investidor. Teste de interface 5/5 (`cadastro-outro-ui.cjs`).

## 2026-12-21 · Só lança com evento contábil parametrizado (P-CONT-04)
- **Decisão:** vale para todos os lançamentos automáticos. Sem evento ativo, não lança e a Contabilidade mostra "Parametrize o evento contábil para lançar: …" (Regras de Lançamento).
- **Por que não é exceção do banco:** desfaria os lançamentos que têm evento e travaria o estorno de pagamento e a exclusão de valorização. Teste local 16/16.
- **Efeito hoje:** o fundo tem 0 regras, então nada novo é lançado até parametrizar.

## 2026-12-21 · Tranches e TAC também na confissão de dívida
- Nova operação: confissão ganha liberações (soma = principal) e TAC (R$ ou %, base = principal), com recebível em Pagamentos. Teste de interface passou.

## 2026-12-21 · TAC em operação já existente
- Editar operação ganhou a seção "TAC" (valor, data, evento de recebimento, conta do fundo) e o botão "Lançar TAC", que cria o recebimento em Pagamentos. Resolve P-TAC-03. **Não testado em interface** (só `node --check` e `check.mjs`); falta um teste do editor do portal.

## 2026-12-21 · Contábil C2: estorno do pagamento gera reversão datada (migração 20261221400000, APLICADA)
- Ao estornar o pagamento de uma operação, o lançamento original `op:` é mantido (foto em `acct_op_reversals`) na data original e a reversão (sinais invertidos, mesmas contas) é lançada na data do estorno. Só existe reversão se havia lançamento `op:` (sem evento parametrizado não havia).
- Teste local 19/19 e rollback idêntico (`bash scripts/partners-local/estorno-run.sh`). Em produção: conferido por leitura (RLS, sem grants, ACLs iguais, patches presentes). **Não exercitado:** nenhum estorno real; nada de interface mudou.
- Efeito: lançamentos de estorno antigos (antes de hoje) não são recuperados; vale a partir do próximo estorno.

## 2026-12-21 · Pagamento volta à data do pagamento; custo fica na data da operação (migração 20261221500000, APLICADA)
- Motivo: pagamento de escrituração feito em 22/04/2025 saía em 25/03/2025 (data da operação) e movia o Banco antes de o dinheiro sair. Agora `pay:` usa a data do pagamento; `escr:` e `comop:` continuam na data da operação. Supera o item "pay:" de 20261221200000. Teste local 5/5 e rollback idêntico (`pagdata-run.sh`). Os lançamentos são regenerados na próxima sincronização da Contabilidade.
- **Pendência P-CONT-06 (parametrização, aguarda o Yuri):** o evento de pagamento de escrituração debita "Custo de escrituração" e o `escr:` também debita o custo na data da operação, o que conta a despesa duas vezes. Para a divisão correta, o evento do pagamento deve debitar "Escrituração e honorários a pagar" (baixa da obrigação). Não alterei o evento.

- 21/12/2026: evento do pagamento de escrituração agora debita a conta a pagar (dado, sem migração); desfaz a contagem dupla do custo.

- 21/12/2026: correção — a troca do débito foi primeiro gravada na coluna errada (`acct_events.account_id`); a linha real do evento (`acct_event_lines`) foi corrigida em seguida. Criada a regra `escrituracao` (evento "Custo de escrituração (provisão)": D 5.1.01.002 / C 2.1.01.002) e o pagamento ficou D 2.1.01.002 / C Banco. Conferido por leitura; lançamentos só se refazem na sincronização.

## 2026-12-21 · Contábil C3: baixa dos direitos creditórios no recebimento (migração 20261221600000, APLICADA)
- Opt-in: só com a regra "Recebimento do sacado (liquidação)" (`recebimento_sacado`) e evento ativo (D Banco / C Direitos creditórios a vencer, base = valor da parcela). Data = dia do recebimento. Diferença a maior: Receita de DC (`rec_dc`); a menor: Descontos concedidos — as mesmas contas da baixa pelo extrato. Parcela já conciliada em lote do extrato é ignorada (a baixa pelo extrato já lança).
- Teste local 14/14 e rollback idêntico (`recebimento-run.sh`). Em produção: sem regra, nada muda. **Não testado:** caso de a conta `desc_concedidos` não existir (o stub nunca falha; no banco real o desconto é pulado se a conta não existir) e nenhum recebimento real.
- Fora do escopo desta entrega: recebimento parcial (P-PARC-02) e recompra (P-CONT-07).

## 2026-12-21 · Contábil C4: apropriação mensal do rendimento (migração 20261221700000, APLICADA)
- Opt-in: regra "Apropriação do rendimento de operações" (`apropriacao_operacao`) com evento ativo (as contas vêm do evento; base = rendimento do mês). Último dia de cada mês encerrado: D Rendimento a apropriar / C Receita de DC, proporcional aos dias corridos.
- Cálculo: rendimento total = face − líquido; repartido entre as parcelas por valor × dias e apropriado de forma linear desde a data do pagamento. A soma fecha exatamente no total. Estorno do pagamento remove as apropriações (a reversão C2 zera o resto).
- Teste local 14/14 e rollback idêntico (`apropriacao-run.sh`). Em produção: a consulta roda sobre os dados reais (hoje 0 operações pagas, então sem efeito visível); sem a regra nada muda. **Não testado** com operação real.
- **P-CONT-09:** liquidação antecipada não reconhece o rendimento restante. **P-CONT-10:** o evento escolhido fixa UMA conta de rendimento/receita para todos os instrumentos (sem a divisão por instrumento do lançamento da operação); se quiser por instrumento, uma regra por instrumento exige desenho novo.

## 2026-12-21 · Excluir parcelas (migração 20261221800000, APLICADA) · pedido "em todas as partes com parcelas/tranches"
- **Operação paga (Editar operação › Parcelas em aberto):** botão "Excluir" por parcela (marca e desfaz antes de salvar). `partner_op_amend` aceita `removes`; recusa parcela com recebimento total/parcial (`installment_paid`) e a última parcela (`last_installment`). Cobranças em aberto viram `cancelled`; boleto já registrado no banco é avisado para cancelar no banco. Registrado como "excluida" no histórico e no aditivo. **Não recalcula** o valor de face/líquido da operação (igual a alterar/incluir hoje).
- **Nova operação (prévia das parcelas):** botão "Excluir" por linha (mínimo 1). Teste de interface 3/3 (`tranches-ui.cjs`).
- Tranches já podiam ser removidas linha a linha; a última linha continua não removível nos editores. Tesouraria já tinha "Excluir lançamento".
- Teste local 11/11 e rollback idêntico (`excluir-run.sh`). **Não testado:** o editor do portal na interface (sem harness) e nenhuma exclusão real em produção.

## 2026-12-21 · Contábil C5: juros de nota comercial/CCB (migração 20261221900000, APLICADA)
- **Achado:** não foi preciso gravar um cronograma novo na criação. O juro de cada parcela já está em `operation_items.discount` (parcela − valor presente à taxa mensal, dias/30). Calcular a partir dali fica coerente com edição e exclusão de parcelas; um cronograma materializado ficaria desatualizado. (`operation_schedule` segue sendo só o cronograma importado de notas antigas, vazio em produção.)
- Opt-in: regra "Juros de nota comercial e CCB" (`juros_nota_comercial`) com evento ativo (contas do evento; base = juros do mês). Último dia de cada mês encerrado, método dos juros efetivos por parcela, soma fechando exatamente no total. Com a regra, a apropriação linear do C4 deixa de valer para nota comercial e CCB (sem lançar duas vezes); cessão e fluxo futuro continuam no C4.
- Baixa da provisão no pagamento: não há lançamento próprio; o recebimento da parcela baixa os direitos creditórios pelo valor cheio (C3 ou baixa pelo extrato).
- Teste local 11/11 e rollback idêntico (`jurosnc-run.sh`). Em produção nenhuma operação paga: sem efeito visível. **Não testado** com operação real; parcelas editadas à mão mantêm o desconto original da criação (mesma limitação de alterar/incluir parcela hoje).

## 2026-12-22 · Eventos contábeis por tipo de operação (migração 20261222200000, APLICADA)
- **Pedido do Yuri:** parametrizar Pagamento, Recebimento de principal, Recebimento de juros e provisão para cada tipo de operação, em Configurações › Contabilidade.
- **Desenho:** a regra continua sendo "tipo de lançamento → evento", com variante por tipo (`chave:instrumento`, ex.: `operacao:ccb`). Vale o evento do tipo; sem ele, o padrão (`chave`). Tela "Regras de Lançamento" ganhou a matriz Movimento × (Padrão, Cessão, Nota comercial, CCB, Confissão de dívida, Fluxo futuro).
- Novos movimentos com evento: Recebimento de juros e multa (`recebimento_juros`) e Desconto concedido (`recebimento_desconto`). Sem evento seguem lançando com as contas padrão (a regra de principal liga o recebimento).
- O evento de Pagamento da operação aceita **base por linha** (face / líquido / deságio): D Direitos creditórios = face, C Banco = líquido, C Rendimento a apropriar = deságio. Se não fechar, não lança e aparece em "faltam eventos".
- Botão "Criar eventos padrão": `partner_acct_rules_seed` cria eventos e regras do tipo que faltam, sem trocar regra existente. **Liga** o lançamento automático desses movimentos (pede confirmação).
- Teste local 27/27 e rollback idêntico (`regrastipo-run.sh`); UI `contabil-ui.cjs` tudo certo. **Não testado** em produção com operação real; o editor de evento com base não tem teste de UI próprio; nenhuma regra por tipo foi criada em produção (o seed não foi executado).

## 2026-12-22 · Regras de lançamento reorganizadas, calendário padronizado, Origem removida, "Tudo" na Tesouraria
- Regras de Lançamento: saiu "Debêntures" da tela (as regras gravadas continuam valendo, a tela só não as mostra); nova seção "Comissionamento" (integralização e operação); saiu a coluna "Padrão" e o bloco "Por tipo de operação": uma seção por tipo (Cessão, Nota comercial, CCB, Confissão de dívida, Fluxo futuro) com a mesma tabela das demais. Comissionamento e tipos de operação exigem evento em todas as linhas para salvar; regra padrão antiga vem preenchida no tipo e vira regra do tipo ao salvar. Tesouraria e demais seguem opcionais (hoje vazias; exigir bloquearia o salvar).
- Calendário: os 4 campos de data nativos (tranches na edição e na criação, filtro De/Até do histórico da série) passaram para o mesmo campo com máscara e calendário próprio (dd/mm/aaaa) usado nas outras telas.
- Movimentações: removida a coluna "Origem"; o motivo do travamento ficou como dica na descrição.
- Tesouraria: filtro de datas ganhou "Tudo" (sem limite). **Sem teste de UI** (não há teste da Tesouraria).

## 2026-12-22 · Pagamento de tranche pelo modal da Tesouraria; "Carteira a receber" = soma das cobranças
- Tranche (migração 20261222300000, APLICADA): `_treasury_items` lista cada tranche (kind `tranche`, favorecido = cedente) e deixa de listar a linha `operacao` das operações com tranches; `partner_treasury_pay` aceita `tranche` (conta do fundo + data até hoje; marca a tranche paga, guarda a conta em `operation_tranches.account_id`, define `paid_at` da operação se ainda vazio); `partner_treasury_list` devolve data/conta/método. Contabilidade não muda (sem `fund_payments`; o lançamento da operação segue em `op:`). Pix pela API não vale para tranche (só registro manual). O botão da operação abre o mesmo modal (conta, data, tarifa).
- Testada em transação revertida em produção com uma tranche real (nada gravado) e em UI simulada (`tranches-ui.cjs`). **Não testado** com pagamento real, nem a tarifa de tranche.
- Painel: "Carteira a receber" agora = `partner_receivables(open).totals.open` + saldo atualizado do fluxo futuro (igual ao "A receber" de Cobranças). Se a lista de fluxo futuro falhar, mantém o valor antigo do painel. O relatório (`reports.js`, "Carteira a receber" do `partner_report`) NÃO foi alterado. **Sem teste de UI** do painel.

## 22/12/2026 — Regras contábeis simplificadas, nomes em maiúsculas, UX
- Regras de lançamento: seções recolhíveis (abertas só se faltar evento), 2 colunas, resumo no topo com "Criar eventos padrão".
- Nomes de contraparte (razão social, originador/escriturador) em maiúsculas ao digitar e ao salvar (só front; cadastros antigos não convertidos).
- Pagamento (operação, tranche, agenda): mesmo modal, com "Conta de destino" e "+ Adicionar conta nova".
- Análise de UX completa em `ux-analise.md`.
- 22/12/2026 (Yuri): "Operação já assinada" com PDF opcional. Data da assinatura continua obrigatória; sem PDF a evidência registra que vale a declaração de quem registrou. Migração 20261222400000 aplicada (rollback em `supabase/rollback/20261222_assinado_sem_pdf_reverter.sql`).
- 23/12/2026 (Yuri): PDD. Aba "PDD" em Configurações com % por faixa de dias de atraso (nascem em 0%; quem define é o Yuri). Regra contábil "PDD" por tipo de operação, OPCIONAL (sem evento, só calcula, não lança). Lançamento no último dia de cada mês, por operação paga (fora fluxo futuro): variação da provisão (parcelas em aberto × % da faixa); aumento usa o evento como está, redução inverte. Migração 20261223100000 aplicada; rollback em `supabase/rollback/20261223_pdd_reverter.sql` (não testado).
- 23/12/2026: PDD ajustada após o verificador (aprovada com ressalvas): sem evento para o instrumento não acusa "regra faltando"; parcela com recebimento parcial entra pelo saldo; `partner_pdd_save` exige faixas contínuas a partir de 1 dia, última em aberto. Migração 20261223200000 aplicada. Parcela com cobrança cancelada fica fora da PDD (decisão de regra a confirmar).
- 24/12/2026 (Yuri): a PDD movimenta a contabilidade NO DIA, não no fim do mês. Lança por operação em cada dia em que a PDD requerida muda (parcela entra em faixa maior = vencimento + "de" da faixa; paga, cancelada ou pagamento parcial no dia), pela variação sobre a mudança anterior; fonte `pdd:<op>:AAAAMMDD`. Migração 20261224100000 aplicada; teste revertido em produção bateu com o cálculo manual (305,10 + 590,00 + 1.220,40 + 2.950,00 com faixas de exemplo 10%/50%). Rollback para o modo mensal não foi escrito (o `20261223_pdd_reverter.sql` remove o bloco inteiro da PDD).
- 24/12/2026 (Yuri): PDD vira aba dentro de Política de crédito (#/config/politica/pdd; a rota antiga #/config/pdd redireciona). Pagamento único: o modal de Tesouraria é o único registro de pagamento (operação, tranche e agenda); a contabilização vem da regra (mostra o nome e "Alterar") e a tarifa fica recolhida.

- **Nova operação enxuta:** escriturador, TAC, nota fiscal (XML), tranches e comissão ficam em "Opções avançadas" (recolhido). "+ Cadastrar nova empresa/escriturador" agora abre o cadastro por cima e volta para a operação com o que já foi digitado, selecionando o cadastro novo (antes saía da tela e perdia tudo).

- **Baixa em um passo (Cobrança):** o caminho principal é só conferir as parcelas + valor atualizado + data do recebimento (hoje) e "Registrar recebimento". Extrato do banco e recebimento parcial ficam em "Receber pelo extrato ou só uma parte" (recolhido; abre sozinho quando há crédito do extrato pré-selecionado ou parcial já registrado).

- **Detalhe da operação (ajustes):** removido o quadro "Documentos" da coluna esquerda (os documentos ficam só no cartão "Operação"); documento assinado externamente mostra só "Assinado" (sem data); tranches sem botão "Registrar pagamento" (pagamento só na Tesouraria) e com colunas alinhadas; parcelas vencidas sem " · vencida há N dias". Novo botão "Remover" em documento assinado externamente (RPC `partner_op_external_doc_remove`, admin, registra no histórico).

- **Listas com menos colunas (Onda 2):** Operações passou de 8 para 5 colunas (Cedente + tipo, Período início→término, Valor, Valor atualizado, Líquido; a linha inteira abre a operação) e Exportar/XML em lote foram para "Mais ações". Cobrança passou de 8 para 6 colunas (Tipo sob a operação, Cedente sob o sacado). Cadastros (botões por linha) e padrão único de filtros/calendário continuam pendentes.

- **Tranches (Tesouraria):** (1) tranche paga pode ser estornada ("Desfazer" na Tesouraria › Pagamentos): `partner_payment_reopen('tranche', id)`; se a operação já estava "Ativa", o pagamento é desfeito antes (recusa se houver recebimentos ou conciliação) e a operação volta para Pagamento. (2) Ao pagar a última tranche, a operação passa sozinha para "Ativo" (usa `partner_register_payment`; cria as cobranças; `paid_at` = data da última tranche, e a contabilização "Operação paga" sai nessa data). Migração `20261224400000_partners_tranches_estorno_e_ativo.sql` aplicada em produção após dry-run em transação revertida. A operação real que estava com as 5 tranches pagas e ainda em Pagamento foi completada (agora Ativa).

- **Registrar recebimento (baixa em um passo, v2):** a gaveta mostra só Principal e Juros (editáveis), Multa e Mora (calculadas) e Total, mais a data; sem os textos de "valor atualizado". Padrão: principal = valor da parcela (menos o desconto se for antes do vencimento), juros 0. Dar baixa grava o total como valor recebido (`partner_mark_received_v2`, aplicada em produção); a diferença contra o valor de face é tratada pela contabilização (juros/multa a maior, desconto a menor) e o crédito pode ser conciliado depois na Conciliação bancária. Extrato e recebimento parcial seguem em "Receber pelo extrato ou só uma parte". Principal/juros são só componentes do total: o banco guarda apenas o total recebido.
- **Operações:** aba "Todas" (todas as fases, com coluna Fase) e colunas Tipo, Início e Vencimento; "x em atraso" saiu do Valor atualizado.

- **Código da operação:** campo opcional "Código da operação" na Nova operação e botão "Código …" no cabeçalho do detalhe (editar; vazio volta ao automático). Guardado em `operations.code` (único por fundo sem diferenciar maiúsculas; letras, números, espaço . - / _; até 40). Aparece em Cobrança (código definido > código da nota > 8 primeiros do id). Migração `20261225100000_partners_codigo_da_operacao.sql` aplicada em produção.

- **Cadastro de fundo sem aviso de análise:** o fundo é criado e usado na hora; a interface não mostra mais banner "em análise", selo "Em análise/Aprovado", nem "enviar para análise" (botões: "Criar cadastro"/"Criar fundo"; aviso: "Fundo criado."). A lógica de roteamento no banco (`funder.routing`) não foi alterada.

- **Registrar recebimento (v3) e nomes:** gaveta sem extrato do banco (fica só "Receber só uma parte" para uma parcela); Principal, Juros, Multa e Mora editáveis e o valor muda conforme a **data do recebimento** (desconto por antecipação, multa e mora até a data; `partner_installments_payoff_at`, aplicada em produção). Padronização: "Dar baixa", "Confirmar baixa" e "Baixa registrada" viraram "Registrar recebimento" / "Recebimento registrado". Cobrança: Sacado das notas comerciais e CCB é o próprio cedente (e não o código interno), sem a série sob o cedente e sem o tipo sob o código da operação.

- **Editar operação:** sai o texto da troca de lastro; a tabela "Parcelas em aberto" ganha a coluna "O que paga" (Juros, Principal ou Juros + principal, com os valores), calculada pelo cronograma da nota quando existe, senão por valor líquido, taxa e datas (conferido à mão com a operação real: 7 parcelas só de juros e a última com o principal). Operações sem as condições da nota mostram um resumo (início, vencimento, taxa, valores) em vez de campos vazios, e emissão/vencimento/taxa vêm preenchidos com os dados da operação.

- Tesouraria: tranches pagas de operações ainda estornáveis (aprovada/paga) aparecem mesmo anteriores à data de início da Tesouraria, para permitir o estorno (migração 20261225300000).

- Cadastros: cada linha mostra só "Editar" e um menu "⋯" com Ver score, Convidar e Excluir. Pendente: várias contas bancárias por cadastro (muda o banco; decidir qual conta o pagamento usa) e obrigatoriedade mínima.

- Cadastros: várias contas bancárias. A conta principal fica em `bank` (tudo que já lê `bank` segue igual e paga nela); as outras ficam em `bank.others` (até 9, validadas na RPC). Tela: "Outras contas" com Adicionar, Tornar principal e Remover. Migração 20261225400000. Sem teste do salvamento real no banco (só dry-run de definição e teste de UI com banco simulado).
- Fila (pedidos do Yuri): linha "Resultado" no balancete (receitas − despesas); colunas Valor inicial, Valor final e Valor atualizado em Cobrança.

- Balancete (PDF e CSV): linha "Resultado (receitas − despesas)" no resumo, com saldo anterior e saldo atual (grupo 4 menos grupo 5). Sem teste visual do PDF.

- Cobrança: colunas Valor inicial (face menos desconto da operação), Valor final (a receber no vencimento = face) e Valor atualizado (hoje: desconto se antecipado, multa e mora se atrasado; valor recebido se pago). Fluxo futuro mostra "—". Migração 20261225500000. Para NC/CCB sem desconto, inicial = final. Tabelas redimensionáveis ganharam padding menor até 1500 px.
- Removidos: subtítulo "Os dados preenchem os contratos automaticamente." (cadastro) e o texto "Price: parcela fixa. SAC… Bullet…" (Nova operação).

- Tesouraria: o pagamento de escrituração e da comissão da operação abre com a "Data do pagamento" = data da operação (start_date), editável. Outros itens (ex.: comissão de integralização) seguem com a data de hoje; estender se o Yuri pedir. Migração 20261225600000.

- Contabilidade: cada tranche paga lança "Pagamento da operação · tranche N · cedente" na data do pagamento: D Direitos creditórios a vencer (face proporcional), C Banco (valor pago), C Rendimentos a apropriar (diferença); a última fecha o total. Operações com tranche paga não geram mais o lançamento único "Operação paga". Estornar a tranche remove o lançamento. Verificado na operação real (5 lançamentos balanceados). Migração 20261225700000.

- Filtros: a lista de Operações passa a usar o mesmo painel "Filtros" de Cobrança e Contabilidade (Tipo, Cedente, Início e Vencimento com o mesmo calendário de período). O calendário já era único (`B.mask.rangePicker`). Tesouraria mantém a barra própria (A pagar/Pagos/Tudo + período) por ter fluxo diferente; Cadastros só tem busca.

- Onda 3 (item "barra lateral com rótulos"): cada item do menu lateral mostra o nome embaixo do ícone (Painel, Operações, Cobrança, Debêntures, Tesouraria, Cadastros, Configurações). Verificado em 1280 e 1024 px (sem corte). Abaixo de 760 px o app segue bloqueado: decisão de escopo mobile continua com o Yuri.

- Recebimento do fluxo futuro na tela padrão (data, principal, juros, multa, mora, parcial), sem escolher extrato. O valor abate primeiro os juros; multa e mora entram na receita de juros (rec_dc). Lançamento próprio (`ffp:`), "Desfazer" do último recebimento manual enquanto a cobrança está aberta. Migração 20261225800000.
- Baixa pergunta "Em qual conta recebeu?" (cobrança e fluxo futuro): o lançamento sai na conta escolhida e não em "Bancos a identificar". Colunas novas `receivable_charges.bank_account_id` e `future_flow_payments.account_id`; `_acct_post` usa a conta nos lançamentos `rec`/`recj`/`recd`. Migração 20261225900000 + patch de `_acct_post`. O recebimento da IDEAL-01 foi corrigido para a conta Celcoin (lançamento conferido: D Banco Conta Celcoin). Recebimento parcial (partner_baixa_parcial) ainda não pergunta a conta: pendência P-BX-02.
- Operação (lista de parcelas): removido o "· em N dias" do vencimento.

- Recebimento parcial pergunta a conta; ao fechar a parcela, o lançamento do recebimento usa a conta do último parcial. Parciais anteriores não geram lançamento próprio (comportamento anterior mantido). Migração 20261226100000.

## Contas por tipo de operação (26/12/2026)
- Cada tipo tem 3 contas próprias: direitos a vencer (NC, FF, CCB, CES, CD), `(-) Encargos <sigla>` e `Juros Apropriados <sigla>`. Nota comercial ganhou contas (1.1.03.014, 1.1.03.024, 4.1.01.014); as contas genéricas ficam só como reserva.
- Siglas CCB, CES e CD são sugestão, a confirmar. Eventos de NC repontados; `_acct_ikey` não ignora mais nota comercial; juros efetivos (`jnc:`) e PDD usam o instrumento da operação.
- Lançamentos refeitos com `_acct_sync`: saldos idênticos aos de antes, agora nas contas de NC; contas genéricas zeradas; razão balanceado.
- Pendência: o patch de `_acct_post` (conta do recebimento) não está salvo como arquivo de migração.

## Série valorizada pelo lastro (26/12/2026)
- Opção por série (`debenture_series.valuation_by_ops`, desligada por padrão), no editor da série em Contabilidade. Ligada, o P.U. = valor unitário × índice dos juros das operações vinculadas (NC, CCB, cessão, confissão; fluxo futuro não entra). Vale para P.U. do investidor, valor integralizado e despesa de valorização. Não vale para série "rentabilidade no período".
- Método v1: encadeamento mensal e até a data: juros acumulados das operações no período ÷ (líquido emprestado ponderado pelos dias + juros acumulados antes). Recebimentos de principal não reduzem a base. Linhas "Automático · lastro" refeitas ao ligar/desligar; valores manuais preservados.
- Teste em transação revertida (2ª emissão): P.U. 1.423,37 hoje (contra 1.533,62 pela taxa); despesa até 30/11/2026 R$ 9.263.012,58 (contra R$ 11.254.140,15). A diferença vem de a debênture ter ~R$ 23 mi integralizados contra R$ 30 mi emprestados em NC. Não foi ligada em produção.
- LIGADA em produção na 2ª emissão (série única) em 26/12/2026 a pedido do Yuri: P.U. hoje 1.423,37, despesa até hoje R$ 9.263.012,58.
- LIGADA também na 3ª emissão em 26/12/2026: P.U. hoje 1.340,69; despesa da 3ª passou de R$ 2.738.496,57 para R$ 2.329.358,97.
- Pendência P-DEB-01: confirmar com a escritura se o repasse é permitido; confirmar o método (base e recebimentos).
## Cobrança (26/12/2026)
- Lista só com a coluna "Valor" (valor no vencimento). O valor atualizado (multa, mora, desconto) aparece só na tela de registrar recebimento.
- 26/12/2026: contas "Juros Recebidos" renomeadas para "Juros Apropriados" (competência mensal mantida; o juro só é recebido quando a parcela é paga). Reconhecer só no recebimento foi descartado.
- 26/12/2026 (repasse integral): por orientação do Yuri, a valorização da série segue 100% dos juros das operações lastro. Índice com base no capital aportado + juros já repassados. Resultado: 2ª emissão despesa R$ 11.847.919,53 (juros NC R$ 11.883.101,15), P.U. 1.464,61; 3ª emissão despesa R$ 5.858.726,19 (juros NC R$ 5.892.444,59), P.U. 1.878,25. Diferença de ~0,3% = juros de dias em que a operação já existia e o aporte ainda não.
- ALERTA: na 3ª emissão a NC é de R$ 18 mi e o aporte de R$ 7,2 mi; repassar 100% dos juros dá ~87% de valorização em 17 meses (≈ 3,6% a.m.), acima da taxa da série (1,95% a.m.). Confirmar se o restante da NC foi financiado por outras debêntures/aportes.
- 26/12/2026 (Cobrança): fluxo futuro pode ser selecionado junto com parcelas para registrar o recebimento em conjunto (mesma data e conta; principal/juros sugeridos pela cotação, juros primeiro). Só um FF selecionado abre a tela própria. Não vale para recebimento parcial.
## NC Guapo: juros periódicos e principal no fim (26/12/2026)
- Ideal Guapo, Rede Guapo e Combustíveis Guapo (`operations.juros_periodicos = true`): parcelas intermediárias são só juros (deságio = valor da parcela) e a última traz o principal. Totais iguais (bruto − líquido; valor − deságio = líquido).
- Juros apropriados por mês seguem cada período de juros (capitalizando à taxa mensal): total NC até 30/11/2026 R$ 17.387.403,96 (antes R$ 17.775.545,29); ~R$ 937 mil por mês em nov/2026. Lastro das debêntures acompanha: 2ª despesa R$ 11.537.647,05 (P.U. 1.452,23); 3ª R$ 5.782.961,85 (P.U. 1.865,98).
- Tela de recebimento: NC/CCB abre com Principal = parte de principal da parcela e Juros = o resto.
- Pendência P-NC-BUL-01: ao criar NC/CCB bullet novas, o sistema ainda calcula o deságio por valor presente; é preciso marcar `juros_periodicos` e gravar o deságio como juros na criação (não feito).

## Série valorizada pelo lastro: PUs automáticos refeitos (26/12/2026)
- Causa da diferença mensal: PUs "Automático · lastro" já gravados ficavam desatualizados quando aportes/operações mudavam. `_acct_post_val` agora refaz os PUs automáticos (`_series_autovalue(série, true)`) antes de lançar a valorização das séries com `valuation_by_ops`.
- Resultado (2ª+3ª × juros NC, 09/2026): R$ 996.690,67 × R$ 998.020,66 (diferença 0,13%, antes 3,9%). Resíduo = arredondamento do índice e ponderação por dias.
- Pendência: salvar este patch de `_acct_post_val` e o de `_acct_post` como arquivos em `supabase/migrations/` (aplicados em produção).
- Valorização 1:1 (26/12/2026): séries com `valuation_by_ops` lançam, por mês, exatamente a variação de `_series_ops_cum` (juros das NCs lastro). A diferença residual de ~R$ 40 mil/mês vinha de uma NC da 3ª emissão sem lançamentos de juros (faltava sincronizar a contabilidade); após `_acct_sync` os meses de 03/2025 a 11/2026 fecham com diferença de até R$ 0,02 (arredondamento por operação).
- Pendência: sincronizar a contabilidade automaticamente ao aprovar/pagar operação (P-SYNC-01), para não depender de execução manual.
- P-NC-BUL-01 resolvida (26/12/2026): `partner_manual_create` marca `juros_periodicos` e grava o deságio como juros nas NCs/CCBs bullet com mais de uma parcela. Testado só por dry-run no banco (transação desfeita); não testei a tela de Nova operação nem a edição de operação existente (que ainda recalcula pelo método antigo).
- Tabela de parcelas (26/12/2026): criação e edição de operação mostram Data, Principal e Juros (os três editáveis; valor da parcela = principal + juros). O juros editado é gravado como `operation_items.discount` (`interest` em `partner_manual_*` e `partner_op_amend`). Testes: `tranches-ui.cjs` (criação) e dry-runs no banco; tela de edição de operação existente não foi percorrida no navegador. Na edição, a divisão exibida de parcelas existentes é derivada (cronograma da nota ou cálculo pela taxa), não o juros gravado; só linhas em que principal/juros foram mexidos enviam `interest`.
- Conciliação x Cobrança (26/12/2026): baixas com data de pagamento antiga (> 180 dias) não apareciam em Tesouraria › Conciliação; recebimentos parciais e de fluxo futuro nunca apareciam. Corrigido em `partner_bank_recon`/`partner_bank_reconcile`. Pendência: baixa feita sem conta bancária (`bank_account_id` nulo) aparece em todas as contas; confirmar se é o desejado. Não testei a conciliação de ponta a ponta com um extrato real nem as baixas parcial/FF (não há registros em produção).
- Taxa a.p. (26/12/2026): o campo de taxa alterna a.m. → a.a. → a.p. (ao período das parcelas) na Nova operação (NC, CCB, cessão) e na edição de condições (periodicidade de pagamento de juros). A taxa a.p. é convertida para mensal por (1+r)^(1/meses do período) − 1; não existe em fluxo futuro, confissão de dívida, XML em lote e política de taxas (sem período definido). O banco continua recebendo só a taxa mensal. Código da operação: rótulo reduzido a "(opcional)".
- Fluxo futuro a.p. (26/12/2026): em FF pré-fixada, a unidade a.p. significa juros fixos sobre o valor (ex.: 25%), aplicados de uma vez após a data inicial e mantidos até o vencimento, sem acréscimo diário (`rate_kind = 'periodo'`; `monthly_rate` guarda a taxa do período). Contabilidade apropria o juros inteiro no primeiro fechamento mensal após o início (não verifiquei os lançamentos). Não testei baixa/recebimento de um FF a.p. nem a tela de detalhe; verificação só por dry-run no banco e `tranches-ui`.
- Documento único (27/12/2026): um mesmo CPF/CNPJ não pode ser cadastrado duas vezes na mesma modalidade do fundo (cedente, sacado…) nem em `companies`, mesmo em formatos diferentes (11 dígitos x 14 com 000 na frente). Causa do erro anterior: dois cedentes com o mesmo CPF em formatos diferentes faziam a operação sair no nome errado. Pendência: ainda existe um par de cedentes com o mesmo CPF (cadastrado antes do impeditivo) e, nas empresas, dois nomes parecem trocados em relação aos documentos; precisa de decisão do Yuri sobre qual documento é de quem.
- Duplicidade de cedentes resolvida (27/12/2026): documentos e nomes dos dois cedentes conferem entre cadastro de partes, empresas e a operação em análise que existia. A causa foi um cadastro de parte com o documento em formato de 14 dígitos e outro de 11 dígitos para a mesma pessoa, com nomes trocados nas empresas. Correção feita por UPDATE direto (nomes das empresas e documento de uma parte); sem migração.
- Fluxo futuro sem contrato (27/12/2026): a aprovação não exige mais o documento "Contrato de fluxo futuro". Verificado só na lista de pendências do banco (`_operation_documents_missing`); não testei aprovar uma operação de fluxo futuro de ponta a ponta nem o Admin (`bo_operation_documents`), que usa a mesma função.
