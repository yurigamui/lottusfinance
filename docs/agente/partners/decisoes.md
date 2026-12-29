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
- Fluxo futuro igual às demais operações (27/12/2026): a aprovação volta a exigir o termo assinado (Termo de cessão, sem modelo próprio de fluxo futuro). Corrigidos dois defeitos que impediam o processo: o tipo da coleção do termo (`op_fluxo_futuro` x `op_cessao`) e a busca do cadastro do cedente por documento em formatos diferentes (efeito do impeditivo de documento duplicado). Pendência: não percorri o envio do termo nem a assinatura de um fluxo futuro de ponta a ponta; não existe modelo de contrato específico de fluxo futuro.
- Pagamentos que não conciliavam nem lançavam (27/12/2026): operações pagas manualmente com data anterior a `treasury_since` não entravam em "Lançado na Lottus" (4 operações: 2 fluxos futuros e 2 notas comerciais, R$ 6,48 mi no total); passaram a entrar. A contabilidade desses pagamentos existia, mas só nascia quando alguém abria a Contabilidade; agora gatilhos sincronizam ao marcar como pago (P-SYNC-01 resolvida para operações, pagamentos e integralizações; não cobre resgates nem edição de parcelas). Varredura: nenhum pagamento, integralização, resgate, tranche ou operação paga sem lançamento. Corrigido também meu retrabalho anterior que deixava toda sincronização 6,5 s mais lenta. Não testei a conciliação desses itens contra uma linha de extrato real.
- Erro "Não encontrado" ao conciliar operações antigas (27/12/2026): o ramo novo de `partner_bank_reconcile` ficou inalcançável (vinha depois de outro `elsif` igual). Corrigido como fallback dentro do ramo `operacao`; verificado com conciliação de teste revertida (ok). Lição: testar a função de gravação, não só a de listagem.
- Conciliação do extrato da conta (27/12/2026): 49 saídas de despesas recorrentes (R$ 79.022,87) viraram pagamentos avulsos na Tesouraria e foram conciliadas 1 a 1, usando os eventos já existentes de cada fornecedor (assistência contábil e fiscal, taxas de junta comercial, salários, sistemas, despesas diversas, despesa bancária, custo de escrituração). Criados a conta 5.1.03.007 "Taxa de Gestão" e o evento "Pagamento de Taxa de Gestão" (débito na conta, crédito no banco). Ficaram de fora, a pedido: seguradora/corretora (3 saídas), repasses entre cedentes, aportes de debenturistas, transferências com empresa ligada, operações sem cadastro e entradas pequenas de cedentes (59 linhas pendentes). Ainda não está decidido o que são nem a classificação.
- "Lançado na Lottus" continuava mostrando pagamentos avulsos já conciliados (27/12/2026): o lote guardava o item como `avulso` e a lista só escondia `pagamento`. Corrigida a lista (esconde os dois) e reescritos os 49 lotes. Verificado: a lista de itens da conta ficou vazia. Não visto na tela.
- Parcelas conciliadas em lote sem baixa contábil (27/12/2026): 3 parcelas de notas comerciais (R$ 3.131.528,66) estavam pagas e casadas com o extrato, mas o recebimento não gerava lançamento (o laço ignorava parcelas em lote). Corrigido em `_acct_sync`: todo recebimento de parcela paga é lançado, usando a conta do lote quando a parcela não tem conta. Resultado: notas comerciais de R$ 86,00 mi para R$ 82,87 mi; banco de −R$ 131 mil para +R$ 3,00 mi. Abertos: diferença de cerca de R$ 13 mil entre juros de notas e valorização das debêntures não explicada; fluxo futuro sem juros no balancete (aguarda decisão).
- "Lançado na Lottus" ainda mostrava 6 parcelas já casadas com o extrato uma a uma (27/12/2026): a lista só olhava lotes. Corrigida (esconde parcela com linha casada). Extrato ao analisar: 124 linhas pendentes, de 17/06/2025 a 18/12/2026 (entradas R$ 17,72 mi, saídas R$ 18,65 mi). Nada conciliado ainda desta rodada; aguarda a classificação do Yuri para os grupos sem padrão.
- Conciliação do extrato, rodada 2 (27/12/2026): aplicados (a) 28 avulsos: pagamentos a contabilidade/auditoria e à gestão, tarifas e rendimentos de aplicação financeira, criados e conciliados 1 a 1; (b) 1 integralização de debêntures da 3ª emissão (entrada de 22/01/2026, R$ 1.137.709,23, financia a operação TANTAN-02 paga no mesmo dia; PU do dia, quantidade fracionária 6 casas, pendente confirmar); (c) 10 baixas de parcelas pelo extrato (9 da DSPERS-01 e 1 da REDE-01, excesso = juros). Linhas pendentes: 124 → 85. `_acct_sync` não duplica o recebimento de parcelas baixadas por `partner_baixa_extrato_v2` (migração de registro 20261227800000). Sem duplicidades de `rec:`/`bank:baixa:` na verificação.
- NÃO aplicado: aditivo da confissão de dívida CALURE-01 (remover parcelas 1–6 e reescrever 7–20) e baixas das parcelas 8–11. Motivo: `partner_op_amend` com `removes` falha com `protected_delete` em operação paga (guard `_guard_delete` em `operation_items`); contornar o guard foi barrado pelo modo automático. Aguarda decisão do Yuri (autorizar bypass pontual ou ajustar a RPC por migração). Parcela 7 (R$ 84.908,59, paga por terceiro) fica em aberto.
- Mantidos pendentes por instrução: grupo D (garantidoras, UFV, CLR, Pulse, Credit4Sure, securitizadora, DARF), seguradora/corretora, Schon, Vault/J3fk.
- Aditivo da confissão de dívida CALURE-01 aplicado (27/12/2026), com autorização expressa do Yuri para o bypass pontual do guard de exclusão (`lottus.allow_purge`, só nesta transação e só para remover as parcelas 1–6). Parcelas 1–6 removidas; 7–20 reescritas conforme o aditivo (parcela 7 = juros capitalizados R$ 84.908,59 em 30/07/2026; parcelas 8–19 = juros R$ 11.250,00/mês; parcela 20 = principal + juros R$ 461.250,00 em 31/08/2027). Total R$ 681.158,59, juros R$ 231.158,59, conferido com o documento. Simulado antes por dry-run. Baixadas pelo extrato as parcelas 8–11 (excesso de R$ 250,00 da parcela 10 lançado como juros). Parcela 7 segue em aberto (pagamento de terceiro). Achado: `removes` de `partner_op_amend` em operação paga depende do guard; pendência de decidir se a RPC deve ter caminho próprio autorizado.
- Tela Operações (27/12/2026): removida a coluna "Valor atualizado"; colunas agora "Valor inicial" (líquido), "Juros" (valor final − líquido) e "Valor final" (valor de face). Ordenação por coluna acompanha. O CSV exportado não foi alterado (ainda tem "Valor atualizado"). Não visto no navegador.
- Excluir operação (27/12/2026, pedido do Yuri: qualquer operação, revertendo tudo): nova RPC `partner_operation_delete(p_op, p_confirm)` (migração 20261227900000, aplicada). Exige can_sign e o código da operação digitado. Desfaz antes toda conciliação do extrato que toque a operação (reusa `partner_bank_line_undo`, que desfaz o lote inteiro: linhas de outros itens do mesmo lote também voltam a pendente), abre a exceção `lottus.allow_purge` só dentro da função (transação local) para a trava `_guard_delete`, apaga recebimentos, pagamentos de fluxo futuro, estornos, itens, notas sem outro uso e a operação, registra `operation_deleted` em `funder_changes` e sincroniza a contabilidade. Recusa operação com derivada (parent_id) ou novação. Botão "Excluir operação" na tela da operação (ao lado do código).
- Testes: só dry-runs revertidos no banco (CALURE-01, LSOI-01, DSPERS-01, REDE-01, TANTAN-02 numa transação; DSPERS-01 isolada: 0 lançamentos, 0 cobranças e 0 operação restantes). Não testei o botão na tela, a recusa por código errado/novação/derivada, nem excluir operação de série com valorização.
- Pendência: desfazer a conciliação de um lote desfaz também as linhas de outros itens do mesmo lote; avisar na tela. Exclusão de operação não apaga arquivos já enviados ao armazenamento.
- Conciliação linha a linha (27/12/2026, pedido do Yuri): `partner_bank_reconcile` agora, com várias linhas e vários itens, casa cada linha com um item de mesmo valor, e cada par vira um lote próprio (desfazível sozinho). Sobra é conciliada em grupo só se a soma fechar. Uma linha ou um item só: igual a antes. A função antiga virou `_bank_reconcile_one` (interna). Migração 20261228000000, aplicada.
- Retroativo: 17 lotes agrupados foram desfeitos e refeitos pela nova regra; 15 ficaram 100% linha a linha. Restam 2 lotes agrupados porque não há como casar 1 a 1 (um com 2 itens para 7 linhas de R$ 400 e R$ 100; outro com 6 itens para 9 linhas, 1 pagamento de R$ 17.447,09 e R$ 9.000 sem par). Lotes de 1 item para várias linhas (um pagamento recebido em vários Pix) seguem agrupados, por natureza. Conferido: 475 lançamentos, débito total e 306 linhas conciliadas iguais antes e depois. As datas de pagamento criadas pela conciliação passaram a ser a data de cada linha. Não testei a tela de conciliação.
- Tranches (e outros) sem lançamento em "Movimentações" (27/12/2026): os 20 pagamentos de tranche estão pagos, lançados na contabilidade (`trn:`) e conciliados; não há tranche pendente. O defeito era na lista de movimentações (`partner_recon_movements`), que só ligava a conciliação ao lançamento para operação e integralização. Corrigida para tranche, pagamento, parcela, recebimento de fluxo futuro e baixa pelo extrato (migração de registro 20261228100000). Verificado no banco: das 279 movimentações da conta, 41 apareciam sem lançamento; agora 0. Não olhei a tela.
- Datas das tranches alinhadas ao extrato (27/12/2026): o pagamento de cada tranche usava a data digitada na operação, diferente da linha do extrato (até 12 dias). Na desagregação dos lotes, tranches de mesmo valor tinham sido casadas fora de ordem. Refeito por operação: tranches (por data de liberação) × linhas do extrato (por data), e `paid_at` da tranche = data da linha. 19 tranches (IDEAL-01, COMB-01, REDE-01, SCHON-01); 475 lançamentos e débito total iguais antes e depois, 0 divergência de data. A data de liberação prevista (`release_date`) não mudou. Não olhei a tela.
- Pendência: conciliação automática de tranche de mesmo valor deve parear por ordem de data (hoje o pareamento é pelo primeiro item de mesmo valor).
- JUROS SÓ NO RECEBIMENTO (28/12/2026, decisão do Yuri; substitui a decisão de 26/12 de manter a competência mensal): nada de apropriação automática; o pagamento da operação lança só o principal (líquido); cada recebimento (parcela, baixa pelo extrato, recebimento de fluxo futuro) divide principal (direito creditório) e juros (conta "Juros Recebidos"). A valorização das séries lastreadas em operações (`valuation_by_ops`) e o P.U. automático passam a seguir o juros efetivamente recebido (`_series_ops_cum`). Refeito o histórico inteiro. Migração de registro 20261228200000.
- Efeito no balancete (conta Celcoin): banco igual; notas comerciais 62,46 mi (já líquido de encargos) -> 58,62 mi; juros de NC 20,46 mi -> 16,61 mi; passivo das debêntures 2ª+3ª emissões -3,85 mi, com a despesa de valorização -3,85 mi; resultado líquido igual. Antes de aplicar, simulei em transação revertida. Não vi a Contabilidade na tela.
- Efeitos colaterais conhecidos: (1) os eventos "Provisão do rendimento" e "Juros efetivos" ficam sem uso (mantidos na tela de regras); (2) a conta "(-) Encargos" não recebe mais lançamentos; (3) parcela de juros recebida como multa/mora ou acima do previsto vai para a mesma conta de juros; (4) PDD (sem evento configurado) não lança, e hoje seria sobre o valor de face; (5) telas de dashboard/relatórios que somem "juros apropriados" não foram revisadas.
- Revisão das telas após "juros só no recebimento" (28/12/2026): em Contabilidade › Regras, as linhas "Provisão do rendimento" (apropriação) e "Juros efetivos" saem da matriz por tipo, pois não são mais usadas (os eventos continuam cadastrados). Dashboard, relatórios e Cobrança não calculam juros apropriados (busca no código: nenhuma referência); "Carteira a receber" segue pela soma das cobranças em aberto. Não vi a tela no navegador.

## Fluxo futuro: recebimento acima do devido não gera principal negativo (aplicado em produção)
- Causa: em operação de fluxo futuro liquidada, o recebimento real superou principal + juros calculados em R$ 11,12 (taxa por período); `_ff_state` lançava a diferença como principal negativo.
- Correção: `_ff_state` agora limita o principal a zero (`greatest(..., 0)`); o excesso continua contabilizado como receita no recebimento. Permissões da função inalteradas.
- Não testado na tela do detalhe do fluxo futuro.
- Pendente (aguarda o Yuri): recebimento de 19/02/2026 (R$ 257.589,58) e saída de 20/02/2026 (R$ 250.000) de uma securitizadora seguem sem conciliação; parecem liquidar a operação de 19/01 e abrir uma nova, que ainda não está cadastrada.

## Trio Securitizadora: liquidação da 03 e nova operação 04 (aplicado em produção)
- Recebimento de 19/02/2026 (R$ 257.589,58) conciliado como baixa do fluxo futuro da operação de 19/01: principal 249.989,58, juros 7.600,00 e desconto concedido de R$ 10,42 (face combinada em 257.589,58). Operação passou a liquidada.
- Saída de 20/02/2026 (R$ 250.000) conciliada à nova operação de fluxo futuro TRIOSEC-04 (cadastrada por SQL, copiando a estrutura da 03, parcela única em 2099). Lançamento `op:` gerado e banco conferido.
- Pendência: taxa da TRIOSEC-04 e valor de face estão `[preencher]` (taxa gravada como 0). Sem a taxa, o saldo atualizado fica igual ao principal.
- Pendência: chave de acesso da nota de fluxo futuro da 04 é um número gerado, como nas anteriores.
- Não testado na tela.

## Tabela de Operações: ordem final das colunas
- Cedente, Tipo, Início, Vencimento, Valor inicial, Juros, Valor final; na aba "Todas" a coluna Fase passa para o fim. O CSV da lista segue a mesma lógica (Valor inicial, Juros, Valor final no lugar de "Pago ao cedente"/"Valor atualizado"). Não testado no navegador.

## Operações liquidadas: Valor final = valor efetivamente recebido (aplicado)
- `partner_operations` devolve `received` nas liquidadas (fluxo futuro: soma dos recebimentos; demais: soma das cobranças pagas). Tabela e CSV usam `received` como Valor final e Juros = recebido − valor inicial. Demais fases seguem com a face. Não testado no navegador.

## Trio Securitizadora: taxas do fluxo futuro em a.m. (aplicado em produção)
- Operações 02 e 03 passaram de "juros fixos por período" para pré-fixada a.m., equivalente composta calculada pela face e pelo vencimento da cessão: 3,04% a.m. (face 257.086,12 em 28 dias) e 3,51% a.m. (face 257.589,58 em 26 dias). A coluna guarda 4 casas, então sobra resíduo de centavos no cálculo da 02.
- `partner_ff_status` passou a devolver saldo/principal/juros zerados para operação liquidada (evita centavos de resíduo na tela). Recebimentos e lançamentos contábeis não foram alterados.
- A operação 01 já era pré-fixada (1,88% a.m.). A operação 04 segue com taxa `[preencher]`, em "por período".
- Não testado na tela do fluxo futuro.

## Tabela de Operações: coluna Liquidação
- Nova coluna "Liquidação" entre Vencimento e Valor inicial, com a data em que a operação foi liquidada (`settled_at`); "-" quando ainda não liquidada. Não testado no navegador.

## Data de liquidação = data do último recebimento (aplicado em produção)
- Causa: `_settle_operation` gravava `settled_at = now()`, então toda baixa mostrava a data do dia em que foi dada.
- Correção: a função usa a data do último recebimento da operação (cobranças pagas ou pagamentos de fluxo futuro), e só usa `now()` se não houver nenhum. As 5 operações liquidadas que tinham a data do dia foram corrigidas (C4S-02/03/04, TRIOSEC-03 e DSPERS-01).
- Limite: a data vem do que foi lançado como data do recebimento; se na baixa manual a data digitada for gravada em outro campo, o resultado segue o campo gravado. Não testado dando uma baixa nova.

## Versão dos arquivos no index.html
- Os scripts usam `?v=` manual; se um arquivo muda e o número não muda, o navegador comum fica com a versão antiga (a aba anônima não). Todo arquivo alterado precisa ter o `?v=` trocado no `index.html`. Nesta data os arquivos alterados nos últimos dias foram renumerados para `20261228a`.

## Fluxo futuro: recebimento dá baixa sempre; "Quitação parcial" mantém o saldo (aplicado em produção)
- Na tela Registrar recebimento do fluxo futuro, a operação é baixada mesmo que o valor seja menor que o saldo; a diferença (principal restante) vira desconto concedido. A opção "Quitação parcial" mantém o saldo em aberto.
- Banco: `partner_ff_receive_manual` ganhou `p_partial` (padrão false); `_acct_sync` lança o desconto concedido no recebimento manual (`ffp:`). Dry-run revertido: operação de R$ 250 mil com recebimento de R$ 100 mil → liquidada, lançamento 100.000 (banco) + 150.000 (desconto concedido) = 250.000 baixados de Direitos creditórios; com parcial → saldo de R$ 150 mil, aberta.
- A baixa conjunta com parcelas (várias de uma vez) não tem a opção parcial: sempre baixa. Para parcial use a tela da própria operação. Não testado no navegador.

## Tesouraria: recebimentos da Cobrança e desfazer a baixa (aplicado em produção)
- A agenda da Tesouraria passa a listar os recebimentos (parcelas pagas, fluxo futuro e recebimentos parciais) como entradas "Recebido", em "Pagos"/"Tudo" com o filtro de entradas. Sem filtro de data de início da tesouraria.
- "Desfazer" num recebimento chama `partner_receipt_undo`: reabre a parcela (status aberto, sem data/valor pago), volta a operação de liquidada para paga (se estava), apaga o pagamento de fluxo futuro/parcial correspondente e recompõe a contabilidade (`_acct_sync`). Recebimentos conciliados pelo extrato não têm o botão: desfazer pela Conciliação. Fluxo futuro e parcial só desfazem o último.
- `_operation_documents_gate` deixou de exigir documentos na volta de liquidada para paga.
- Não restaurado ao desfazer: recompra e caso de pagamento ao cedente cancelados na baixa original. Testado só em dry-runs revertidos (parcela manual e fluxo futuro); não testado na tela.

## Tesouraria: telas com versão antiga do script desfaziam pelo caminho errado (aplicado)
- Causa do "Esta ação não vale para a situação atual": a lista já trazia os recebimentos (banco), mas o navegador ainda tinha o `tesouraria.js` antigo, que chamava `partner_payment_reopen` com tipo `recebimento`, desconhecido para ela.
- Correção de segurança no banco: `partner_payment_reopen` agora encaminha qualquer tipo `recebimento*` para `partner_receipt_undo`, então o Desfazer funciona mesmo com a tela antiga. Não testado na tela.

## Fluxo futuro: principal e juros independentes no recebimento manual (aplicado em produção)
- Antes, a tela mantinha a soma e repartia "juros primeiro", e o banco só recebia a soma. Agora `partner_ff_receive_manual` grava principal e juros como informados (principal limitado ao saldo de principal; juros livres, o que passa do acumulado é receita), e `_ff_state` usa a divisão gravada em cada recebimento (`interest_part`/`principal_part`) para o saldo. Recebimentos via extrato continuam com a divisão que já tinham gravada.
- Dry-run revertido: principal 100.000 e juros 500 numa operação de 250.000 → saldo de principal 150.000 e juros acumulados reduzidos em 500; principal 200.000 (acima do saldo) é recusado. Teste de tela simulado passa; não testado no navegador real.
- Observação: os recebimentos das C4S e da TRIOSEC-02 foram desfeitos pelo Yuri na Tesouraria (22/12 de madrugada); esses títulos estão reabertos.

## Extrato OFX da Trio: boleto e campos vazios (aplicado)
- O leitor já entendia o OFX da Trio (SGML sem fechamento, FITID repetido entre a tarifa FEE e o valor OUT/IN, datas com fuso). Faltava o boleto, que vem com CNPJ, ISPB, agência e conta vazios ("OUT CNPJ  ISPB  AG  CC - B… EXTERNAL ID Boleto Console …") e saía como "Pix enviado · CNPJ ISPB · Ag CC".
- Agora cada campo é lido à parte e o boleto vira "Boleto pago" / "Boleto recebido" / "Tarifa boleto". A linha já importada do extrato de 05/2026 (R$ 1.000,00 de 22/05) foi ajustada para "Boleto pago". As chaves (FITID) não mudaram, então reimportar o arquivo não duplica linhas.
- Observação: o nome das contas cadastradas não traz o número da conta bancária, então o arquivo não escolhe a conta sozinho; selecione a Conta Trio IP antes de importar. Não testado no navegador.

## Extrato CSV da Trio (aplicado)
- O importador lê o CSV exportado pelo console da Trio (colunas End To End ID, Tipo de transação, Tipo de documento, Valor, CPF/CNPJ da contrapartida). Descrição: "Pix recebido/enviado · CNPJ…", "Tarifa Pix", "Boleto pago". CPF mascarado vem como "CPF ***.xxx.xxx-**".
- A chave de cada linha é igual à do OFX (final do End To End ID + IN/OUT/FEE): o mesmo movimento por OFX ou CSV não duplica.
- As linhas já importadas só com o código (jun–nov/2026) tiveram a chave ajustada no banco; reimportar o CSV do mês atualiza a descrição das pendentes (conciliadas não são tocadas). Novembro já foi reimportado. Não testado no navegador.
- Prefixo T no End To End ID aparece como "Transferência recebida/enviada" por dedução (sem amostra no CSV de novembro): conferir com um CSV que tenha essas linhas.

## Conciliação em lote (extratos Celcoin e Trio) — grupos 1, 5 e 7
- Grupo 1: 9 entradas da Trio (Schon, Ideal, Combustíveis, Rede, Tan Tan) ligadas a cobranças já baixadas, por `partner_bank_reconcile` (parcela). Nas duas parcelas da Tan Tan o extrato trouxe 1 centavo a mais que a cobrança: o valor recebido da cobrança foi ajustado para o do extrato.
- Grupo 5: as 8 entradas da Garantiza (parcelas 2 a 9) baixadas e conciliadas por `partner_baixa_extrato_v2`, uma a uma, na data do extrato. As 12 parcelas da operação estavam com vencimento um ano antes do correto (2025); foram corrigidas para 2026/2027. A parcela 1 (R$ 108.333,33, 25/03/2026) segue aberta: não há entrada correspondente no extrato.
- Grupo 7: pagamentos avulsos gerados na tesouraria e conciliados: JTJ e Audifactor (Assistência Contábil e Fiscal), 96 tarifas Pix (Despesa bancária) e 2 pagamentos ao Ministério da Fazenda no evento "A classificar" (não há evento de impostos no plano; pendente decidir o evento correto). O boleto de R$ 2.815,50 de 06/07 não foi incluído por não ter beneficiário no extrato.

## Baixa pelo extrato com evento contábil
- A baixa pelo extrato lançava direto, sem evento. Agora gera um lançamento por componente: principal (evento "Recebimento de principal") e juros (evento "Recebimento de juros e multa"), este com origem `bank:baixa:<lote>:j`. Vale para baixas de um só instrumento, uma só conta e sem desconto; os demais casos seguem o lançamento único antigo, sem evento.
- Desfazer a conciliação e a tela de movimentos passaram a considerar a origem `:j`.
- As 22 baixas já feitas foram reprocessadas. Fica sem evento 1 baixa de fluxo futuro com desconto de R$ 10,42 (19/02/2026): o evento de desconto não tem perna de banco; decidir o tratamento.

## Notas comerciais Tan Tan 3ª a 8ª (TANTAN-03 a TANTAN-08)
- Cadastradas pelo mesmo caminho da tela de nova operação (nota comercial, 1,95% a.m., bullet, juros trimestrais, 8 parcelas): sete parcelas só de juros e a última com principal + juros, conforme o Anexo II de cada termo. Valor líquido = valor nominal de cada nota.
- Série vinculada: 2ª emissão, série única (mesma das operações de mar–set/2026). Escolha por precedência; confirmar.
- TANTAN-04 a 07: termo marcado como assinado na data da última assinatura do certificado (27/07, 27/07, 28/07 e 28/09/2026), aprovadas e pagas na data de emissão. Os PDFs não foram anexados (sem upload possível a partir daqui).
- TANTAN-03 e 08: cadastradas e NÃO aprovadas. O PDF da 8ª não traz assinaturas e o da 3ª não traz o certificado de assinatura; não foi registrada data de assinatura. Aguardam confirmação.

## Notas comerciais Schon 3ª e 4ª (SCHON-03 e SCHON-04)
- Mesmo caminho da tela de nova operação: nota comercial, 1,95% a.m., bullet, juros trimestrais (8 parcelas), série vinculada à 2ª emissão (por precedência; confirmar).
- SCHON-03 (R$ 64.042,26, liberação 22/07/2026, vence 22/07/2028): termo assinado em 27/07/2026 (última assinatura do certificado), aprovada e paga na data de liberação. O texto do termo cita emissão e vencimento em junho, mas a liberação e o Anexo II usam julho; foi seguido o Anexo II.
- SCHON-04 (R$ 106.737,11, liberação 22/12/2026, vence 22/12/2028): o PDF não traz assinaturas; ficou em análise, sem aprovação nem pagamento.
- Pendente: a planilha enviada como SCHON-02 (R$ 1.789.444,95) já está dentro da SCHON-01 (tranche 2 e parcelas 9 a 16). Aguarda decisão de separar.
- Decisão do Yuri: a 2ª nota da Schon (R$ 1.789.444,95) permanece dentro da SCHON-01; não será criada SCHON-02 separada.

## Pagamentos, baixas e conciliações das notas novas (Tan Tan e Schon)
- Desembolsos conciliados com a operação paga (Conta Trio IP): TANTAN-05 (25/06), SCHON-03 (22/07), TANTAN-06 (27/07), TANTAN-07 (25/09), pelo valor e data do extrato.
- Baixas de juros pelo valor do extrato: TANTAN-04 parcelas 1 e 2 (27/07 e 26/10), TANTAN-06 parcela 1 (26/10), SCHON-03 parcela 1 (22/10) e SCHON-01 parcela 11 (22/09, cobrança já baixada; só vinculada à linha).
- 49 tarifas Pix de setembro lançadas como despesa bancária e conciliadas.
- Ficam pendentes por dependerem de decisão: recebimentos de 25/06 (R$ 169.655,67) e 25/09 (R$ 179.775,32) da Tan Tan, iguais ao valor líquido das notas 05 e 07 emitidas no mesmo dia (devolução ou liquidação antecipada das notas 03 e 05?); saída de 26/10 (R$ 152.398,87) da TANTAN-08, que está sem aprovação.
- O ajuste do razão foi recalculado (diferença 0,00).
- Decisão do Yuri: os recebimentos de 25/06 (R$ 169.655,67) e 25/09 (R$ 179.775,32) da Tan Tan são liquidação antecipada das notas TANTAN-03 e TANTAN-05. Baixadas as 8 parcelas de cada uma com o valor do extrato; a diferença (juros dos trimestres não decorridos, R$ 66.850,07 e R$ 70.837,55) foi lançada como desconto concedido. Resultado líquido de juros reconhecido: R$ 9.550,01 e R$ 10.119,65. Notas com status liquidada.
- TANTAN-03 foi aprovada (assinatura registrada pelo Yuri) e paga na data de emissão (25/03/2026), sem linha de extrato correspondente (como a TANTAN-04); a conciliação desses desembolsos sem caixa segue pendente.
- Correção (pedido do Yuri): dar baixa apenas nas cobranças efetivamente pagas e manter as demais em aberto. A baixa das 8 parcelas com desconto foi desfeita. Agora só a parcela 8 de cada nota (TANTAN-03: R$ 169.655,67; TANTAN-05: R$ 179.775,32, iguais ao valor do extrato) está baixada; as parcelas 1 a 7 seguem em aberto e as notas voltaram a "paga". Sem lançamento de desconto concedido.
- Correção final dos recebimentos de 25/06 e 25/09 da Tan Tan (apontada pelo Yuri): não eram liquidação nem parcela 8. 25/06 (R$ 169.655,67) = TANTAN-01 parcela 3 (R$ 160.105,66) + TANTAN-03 parcela 1 (R$ 9.550,01). 25/09 (R$ 179.775,32) = TANTAN-01 parcela 4 (R$ 160.105,66) + TANTAN-03 parcela 2 (R$ 9.550,01) + TANTAN-05 parcela 1 (R$ 10.119,65). Cada linha foi conciliada em lote com essas parcelas; as parcelas de juros das notas 03 e 05 foram baixadas. A baixa da parcela 8 foi desfeita. Parcela 8 e demais seguem em aberto.
- Observação: as parcelas 3 e 4 da TANTAN-01 já estavam baixadas antes, sem linha de extrato.
- TANTAN-08: aprovada (assinatura registrada pelo Yuri em 22/12/2026), paga na data de emissão (26/10/2026) e conciliada com a saída de R$ 152.398,87 do extrato da Conta Trio IP.

## Conciliação do bloco 1 (dezembro/2026)
- Pagas na data de emissão e conciliadas com a saída do extrato (Conta Trio IP): SCHON-04 (22/12), PADRAO-04 (26/06) e PADRAO-05 (25/09, duas saídas: R$ 14.231,61 e R$ 253.723,80).
- Linhas de entrada vinculadas a cobranças já baixadas: SCHON-01 parcela 12 (22/12), IDEAL-01 parcela 6 (25/09), COMB-01 parcela 5 (28/09) e PULSE-01 parcela 1 (05/11, Celcoin).
- PULSE-01: as duas saídas de 06/10 (R$ 178.910,89 e R$ 3.178,30) conciliadas com a operação, por indicação do Yuri.
- PULSE-02: já conciliada pelo Yuri (linha de R$ 28.000,00 de 07/12 + pagamento avulso de R$ 582,32); a soma fecha o líquido de R$ 28.582,32, mas o avulso de R$ 582,32 não tem linha de extrato.
- ID CTVM (01/12: R$ 5.000,00, R$ 1.065,53 e R$ 500,00): lançados com o evento "Custo de escrituração" (baixa "Escrituração e honorários a pagar", 2.1.01.002). Saldo a pagar caiu de R$ 6.667,94 para R$ 102,41.
- 25 tarifas Pix de dezembro como despesa bancária e 1 pagamento ao Ministério da Fazenda como "A classificar".
- Ficam aprovadas e não pagas: PADRAO-03 e PITANGA-01 (março; extrato da Trio de março/abril não importado).

## Integralizações de debêntures (dezembro/2026)
- 14 boletins de subscrição lidos (um deles é aditivo de cronograma). Série definida pelo texto de cada boletim; investidores cadastrados como "investidor" (CPF/CNPJ do boletim; o investidor do exterior sem endereço, por orientação do Yuri).
- 1ª emissão 4ª série: R$ 20.000,00 (06/10) e R$ 500.000,00 (17/09). 4ª emissão 1ª série: R$ 2.000.000,00 (04/09) e R$ 300.000,00 (22/09). 5ª emissão: 11 integralizações pagas (R$ 20.490.030,00) + 1 pendente de R$ 713.000,00 em 01/03/2027, conforme o aditivo; o saldo do total subscrito (R$ 2.796.970,00) foi estornado, segundo o Yuri, e não foi lançado.
- 6ª emissão: três investidores com 640 mil (02/12), 935 mil (07/12) e 1,17 mi (14/12) cada. As emissões 7ª e 8ª não existem (decisão do Yuri): tudo na 6ª, cujo total subiu de R$ 1.920.000,00 para R$ 8.235.000,00; as séries 7ª e 8ª vazias foram apagadas.
- Conciliação: entradas de 02/12 e 07/12 ligadas por conta de origem (mesma conta = mesma pessoa; mapeamento inferido, não confirmado). 14/12: duas transações por pessoa (R$ 1.000.000,00 + R$ 170.000,00). Aditivo de setembro: boletim R$ 1.574.344,00 x extrato R$ 1.574.343,55 (R$ 0,45 de diferença, ligadas manualmente). Investidor do exterior: 6 Pix de R$ 45.000,00 (14 a 21/09) + R$ 30.000,00 (22/09), mesma conta de origem. JFK 1: R$ 4.380,00 (06/10) + R$ 15.620,00 (09/11).
- Não verificado: assinaturas da maioria dos boletins (só a página 1 foi lida); tela não testada no navegador.

## Operações SPE-01 a SPE-05 (cedente UFV Porangatu, cadastradas em 23/12/2026, status "em análise")
- Fonte: 4 termos de emissão de nota comercial + 1 compromisso de cessão de fluxo futuro (14/09/2026). Numeração por data: SPE-01 (1ª nota, 17/06, R$ 2.500.000,00, tranches R$ 1.000.000,00 em 17/06 e R$ 1.500.000,00 em 22/06, venc. 17/06/2032), SPE-02 (2ª nota, 31/08, R$ 3.000.000,00, venc. 01/06/2032), SPE-03 (fluxo futuro, R$ 1.150.000,00, IPCA + 12% a.a., sem vencimento), SPE-04 (3ª nota, 22/09, R$ 5.000.000,00, venc. 01/06/2032), SPE-05 (4ª nota, 29/10, R$ 1.000.000,00, CDI + 7% a.a., carência de 12 meses, juros mensais depois, venc. 29/10/2030).
- Notas 1ª a 3ª: bullet, parcela única no vencimento pelo valor do Anexo II de cada termo (R$ 4.934.556,71; R$ 5.727.650,10; R$ 9.481.904,67), que só traz a parte fixa de 12% a.a.; a correção pelo IPCA não está incluída. SPE-05: 36 parcelas mensais de juros (estimativa do Anexo II, com CDI projetado) e principal capitalizado na última (R$ 1.221.028,25); soma de parcelas R$ 1.809.906,53 contra R$ 1.809.906,49 do anexo (arredondamento).
- Limitação: o sistema só indexa (IPCA/CDI) no fluxo futuro. As notas ficaram com taxa equivalente mensal prefixada (12% a.a. = 0,95% a.m.; 7% a.a. = 0,57% a.m., arredondada a 4 casas). Pendência: indexação de nota comercial por IPCA/CDI.
- Sem série de debêntures vinculada (decisão do Yuri pendente). Sem tranches em SPE-02 e SPE-04 (o boletim não traz datas; "[•]"). Não aprovadas, não pagas, não conciliadas.
- Indícios no extrato para a próxima etapa (não aplicados): saídas para o CNPJ da cedente em 18/06 (R$ 1.000.000,00, Celcoin, destinatário com outro nome), 02/07 (R$ 840.000,00) e 24/07 (R$ 660.000,00); 04/09 (2 x R$ 1.000.000,00), 11/09 (R$ 500.000,00 e R$ 1.150.000,00 na Celcoin), 22/09 (2 x R$ 1.000.000,00), 23/09 (R$ 400.000,00), 02/10 (R$ 700.000,00), 08/10 (R$ 340.000,00), 26/10 (2 x R$ 500.000,00), 29/10 (R$ 1.000.000,00) e 26/11 (R$ 300.000,00); entrada de R$ 1.159.832,59 em 08/10.
- Cadastros: cedente criada com conta Itaú do termo de cessão. PDFs não anexados às operações.

## SPE-01 a SPE-05: aprovação, pagamento e conciliação (23/12/2026)
- Série vinculada: 5ª emissão, série única (cabe o bruto das cinco: R$ 23,1 mi de R$ 24 mi; 4ª emissão 2ª série, IPCA + 12%, não comporta o bruto das notas). Reversível por `partner_set_operation_series`. Decisão técnica do agente, a confirmar pelo Yuri.
- Aprovadas as cinco. Datas de assinatura: SPE-02 a SPE-05 pela última assinatura dos certificados; SPE-01 pela data do termo (26/06/2026), sem certificado lido.
- SPE-01: tranches pagas 18/06 (R$ 1.000.000,00, Celcoin, destinatário no extrato com outro nome de SPE do grupo) e 24/07 (R$ 1.500.000,00 em duas saídas: 02/07 R$ 840.000,00 e 24/07 R$ 660.000,00). SPE-02 (tranches definidas pelo extrato): R$ 2.000.000,00 em 04/09 (2 saídas), R$ 500.000,00 em 11/09 e R$ 500.000,00 em 26/10. SPE-03: R$ 1.150.000,00 em 11/09 (Celcoin). SPE-05: R$ 1.000.000,00 em 29/10. Todas as saídas conciliadas com a operação; contabilidade regenerada sem erro.
- SPE-04 segue aprovada e NÃO paga: o extrato mostra R$ 4.240.000,00 possíveis (22/09 R$ 2.000.000,00, 23/09 R$ 400.000,00, 02/10 R$ 700.000,00, 08/10 R$ 340.000,00, 26/10 R$ 500.000,00 e 26/11 R$ 300.000,00) contra R$ 5.000.000,00 da nota. Diferença de R$ 760.000,00 sem lastro no extrato; decisão do Yuri.
- Entrada de R$ 1.159.832,59 em 08/10 da cedente: provável liquidação da SPE-03; a cotação do sistema para 08/10 é R$ 1.164.353,59 (diferença de R$ 4.521,00). Não baixada; decisão do Yuri (desconto ou recebimento parcial).
- Ferramentas usadas: o "pagamento por tranche" direto não registra conta nem finaliza a operação; foi necessário ajustar `account_id` das tranches e chamar `partner_register_payment`. Pendência: usar o caminho da Tesouraria (`kind: tranche`).

## Nota comercial e CCB indexadas ao CDI ou IPCA (migração 20261230200000, aplicada)
- `partner_manual_create` aceita `rate_kind = 'pos'` e `rate_index` (cdi/ipca) em nota comercial e CCB; `monthly_rate` guarda o spread mensal equivalente. As parcelas continuam as informadas (projeção só com o spread).
- Nova RPC `partner_op_indexer(op, data)`: fator do índice, fator total e valor liberado atualizado (usa `index_rates` e a mesma conta do fluxo futuro); marca "índice projetado" quando faltam dados recentes.
- Tela: o formulário de nova operação mostra "Tipo de taxa" e "Indexador" também para nota comercial e CCB; o detalhe da operação mostra "IPCA/CDI + x% a.a." e o valor liberado atualizado. SPE-01, 02 e 04 (IPCA) e SPE-05 (CDI) foram ajustadas para pós-fixada; SPE-03 já era.
- Limitações: a coluna `monthly_rate` tem 4 casas, então 12% a.a. aparece como 12,01% a.a. e 7% como 7,06% a.a.; as parcelas e a cobrança não são recalculadas pelo índice (só o valor liberado atualizado é exibido); não testado no navegador.

## Ajustes das SPE e integralização parcial de nota comercial ("Conta Corrente Cedente") — 23/12/2026
- Confirmado pelo Yuri: a empresa do mesmo grupo que aparece como destinatário em 18/06 vale como a mesma cedente.
- SPE-02 movida para a 4ª emissão 1ª série (IPCA + 10%); SPE-01, 03, 04 e 05 seguem na 5ª emissão. Alocação por série fica a conferir pelo Yuri (reversível).
- Nova regra: nota comercial/CCB pode ter o valor definido de uma vez e ser integralizada aos poucos (`operations.funding_cc`). Juros correm sobre o valor todo desde o início.
- Contabilidade: início D Nota Comercial / C Conta Corrente Cedente (2.1.01.005, criada sob demanda); cada integralização D Conta Corrente Cedente / C Banco; saldo zero = operação paga (gera as cobranças). Pagar a operação inteira de uma vez é recusado enquanto houver saldo (`funding_incomplete`).
- RPCs: `partner_op_cc_set`, `partner_op_fund` (valor, data, conta, linhas de extrato opcionais que já ficam conciliadas), `partner_op_fund_undo`, `partner_op_fundings`. Tabela `operation_fundings` (RLS ligada, sem acesso direto). Migração 20261230210000 aplicada.
- SPE-04 em conta corrente: R$ 5.000.000,00 lançado; integralizados R$ 4.240.000,00 (22/09 R$ 2.000.000,00, 23/09 R$ 400.000,00, 02/10 R$ 700.000,00, 08/10 R$ 340.000,00, 26/10 R$ 500.000,00, 26/11 R$ 300.000,00), com as linhas do extrato conciliadas; saldo da conta corrente R$ 760.000,00 a integralizar. Contabilidade regenerada sem erro.
- Testado por dry-run revertido: pagar antes de zerar é recusado, passar do saldo é recusado, completar R$ 760.000,00 leva o saldo a zero e conclui a operação. Não testado: tela no navegador; apropriação de juros da SPE-04 sobre o valor total (conferir no balancete); `partner_op_tranches_set` ainda aceita tranches em operação de conta corrente (a evitar).

## Integralizações da 4ª emissão 2ª série (23/12/2026)
- 12 subscrições pagas, R$ 4.782.000,00 no total, a partir de 13 boletins (o boletim original do Pedro Linhares, que constava como 1ª série, foi substituído pela retificação de 29/09 e só esta foi lançada). 10 investidores novos cadastrados (CPF/CNPJ; endereço do boletim quando existe); JFK Corretora 1 e Alexandre Fernandes já existiam.
- Datas = data do boletim; extrato conciliado por valor (±3 dias): 11 linhas automáticas e 2 manuais.
- Diferença a registrar: subscrição de R$ 240.000,00 (24/06) conciliada com 2 entradas (26/06 R$ 200.000,00 e 27/06 R$ 40.373,40), sobra de R$ 373,40 no extrato. Inferência: a entrada de 27/06 inclui valor alheio; a confirmar.
- Boletim sem valor/data (Felipe Ikeda, só a página de assinaturas): lançado R$ 300.000,00 em 26/11, o único Pix daquele dia com o mesmo CPF no extrato. A confirmar com o boletim completo.
- Boletim da A.R.Z. (R$ 2.000.000,00, 22/09) indica 4ª emissão 1ª SÉRIE (IPCA+10%), divergindo da orientação de lançar tudo na 2ª série: NÃO lançado; aguarda decisão do Yuri. Extrato: 2 Pix de R$ 1.000.000,00 em 22/09 do CNPJ da empresa, pendentes.
- A.R.Z. (R$ 2.000.000,00, 22/09): decisão do Yuri, 4ª emissão 2ª série (apesar do boletim indicar 1ª). Já havia uma subscrição dela na 1ª série com as 2 linhas do extrato conciliadas; foi movida para a 2ª série (sem duplicar). 4ª/2ª: R$ 6.782.000,00 integralizados; 4ª/1ª volta a R$ 2.300.000,00. Pendência: boletim da A.R.Z. diz 1ª série; pedir retificação como a do outro investidor.

## Operações BRIGHT-01 a BRIGHT-03 (cedente Brightled, cadastradas em 23/12/2026, status "em análise")
- Notas comerciais em série única, 24 meses, 2,65% a.m. com juros compostos pagos no vencimento (bullet), sem correção monetária, liberação em tranche única na data da emissão. Valores conferidos com o Anexo II de cada termo.
- BRIGHT-01: emissão 02/12/2026, líquido R$ 1.920.000,00, bruto R$ 3.596.798,58, vencimento 02/12/2028. BRIGHT-02: 07/12/2026, R$ 2.805.000,00, bruto R$ 5.254.697,92, vencimento 07/12/2028. BRIGHT-03: 14/12/2026, R$ 3.510.000,00, bruto R$ 6.575.397,40, vencimento 14/12/2028.
- Vinculadas à 6ª emissão série única (2,65% a.m.), por coincidência das taxas e dos valores: os três subscritores da 6ª integralizaram em 02/12, 07/12 e 14/12 valores que somam exatamente cada nota. Decisão técnica do agente, reversível.
- Cedente cadastrada com a conta do boletim (Bradesco). Os PDFs não trazem assinaturas digitais: não aprovadas nem pagas. Códigos pelo modelo BRIGHT-XX.

## BRIGHT-01 a BRIGHT-03: aprovação e pagamento (23/12/2026)
- BRIGHT-01: aprovada (data do termo 02/12, sem assinatura digital nos PDFs), paga em 02/12 (R$ 1.920.000,00) e conciliada com a saída do extrato; contabilidade regenerada sem erro.
- BRIGHT-02 e BRIGHT-03: aceite registrado, mas NÃO aprovadas, porque o bruto delas não cabe na 6ª emissão série única (total R$ 8.235.000,00; alocado R$ 3.596.798,58; bruto BRIGHT-02 R$ 5.254.697,92 e BRIGHT-03 R$ 6.575.397,40; os três brutos somam R$ 15.426.893,90). Resolver exige aumentar o total da série ou usar outra série: decisão do Yuri (tamanho da emissão).
- Extrato já tem as saídas: 07/12 R$ 1.000.000,00 + R$ 1.000.000,00 + R$ 805.000,00 (BRIGHT-02) e 14/12 R$ 1.510.000,00 + R$ 1.000.000,00 + R$ 1.000.000,00 (BRIGHT-03), pendentes até a aprovação.

## Alocação das séries pelo valor líquido (23/12/2026)
- Decisão do Yuri: a alocação das debêntures usa o valor LÍQUIDO (liberado) das operações aprovadas/pagas, não o bruto. Aplicado a `_series_allocated`, ao gatilho de série, a `partner_manual_create`, `partner_operation_series` e `partner_set_operation_series` (migração `20261230220000_partners_alocacao_serie_liquido.sql`, aplicada). Listagem de séries e ofertas do Invest acompanham.
- Efeito: 6ª emissão com R$ 8.235.000,00 passou a caber BRIGHT-01..03 (líquidos somam exatamente o total). Os "alocados" de todas as séries mudaram (menores que antes).
- BRIGHT-02 e BRIGHT-03 aprovadas, pagas (07/12 e 14/12) e conciliadas com as 3 saídas de cada; BRIGHT-01 já estava. Contabilidade regenerada.

## Operação CONTE-01 (cadastrada em 23/12/2026, "em análise")
- Nota comercial de R$ 24.000.000,00 (1ª emissão, série única, emissão 22/05/2026, início da rentabilidade 01/06/2026, vencimento 01/06/2028), 1,95% a.m. (base 30 dias), conforme o 2º aditivo de 04/11/2026 (substitui o fluxo do 1º aditivo). Bruto R$ 33.941.811,71 = principal + remuneração de R$ 9.941.811,71, conferido com o Anexo I.
- 12 tranches de R$ 2.000.000,00 (01/06/2026 a 01/03/2027; as 11ª e 12ª foram remarcadas para 01/12/2026 e 01/03/2027). Nas tranches 7, 11 e 12 parte é paga por compensação com a remuneração (R$ 425.000,00, R$ 1.085.000,00 e R$ 1.287.000,00), e só o restante vai em caixa (R$ 1.575.000,00, R$ 915.000,00 e R$ 713.000,00). O cadastro guarda as tranches pelo valor cheio; a parte compensada ainda não é tratada à parte no pagamento nem na contabilidade.
- Parcelas de juros cadastradas: 01/09/2026, 01/12/2026, 01/03/2027 (valores reintegrados), depois trimestrais em caixa até 01/06/2028 (a última com o principal).
- Sem série vinculada: nenhuma série aberta comporta R$ 24 mi líquidos de uma vez. Decisão do Yuri. Sem aprovação nem pagamento. Cedente cadastrada sem conta bancária (o termo não traz).

## CONTE-01 vinculada à 5ª emissão série única (23/12/2026)
- Decisão do Yuri: total da 5ª Única corrigido de R$ 24.000.000,00 para R$ 50.000.000,00 e CONTE-01 vinculada a ela (alocado após aprovação: R$ 7.150.000,00 + R$ 24.000.000,00 = R$ 31.150.000,00 líquidos). Continua sem aprovação e sem pagamento.

## CONTE-01: aprovação, pagamentos e recebimentos (23/12/2026)
- Aprovada (data do aditivo assinado: 11/11/2026) e paga: 11 tranches de R$ 2.000.000,00 (01/06/2026 a 01/12/2026) pela conta Trio IP, com lançamentos contábeis por tranche (R$ 22.000.000,00). A 12ª tranche (01/03/2027) segue pendente, por ser futura.
- Extrato: 20 saídas de Pix para a cedente, somando R$ 22.059.530,89, conciliadas como "operação". Diferença de R$ 59.530,89 sobre as tranches: em 01/12 saíram R$ 1.143.844,89 + R$ 915.686,00 = R$ 2.059.530,89 (tranche 11 de R$ 2.000.000,00). Não há lançamento contábil para essa diferença; pendente de decisão.
- Recebimentos baixados nas parcelas de juros: 01/09 R$ 425.656,45 (parcela de R$ 425.000,00; excesso de R$ 656,45 como juros) e 01/12 R$ 1.143.844,89 (parcela de R$ 1.085.000,00; excesso de R$ 58.844,89 como juros). O aditivo prevê R$ 1.085.000,00 em 01/12, então o excedente precisa de confirmação.
- A compensação das tranches 7, 11 e 12 foi tratada em valor cheio (saída de caixa integral e juros recebidos em separado), sem o encontro de contas do aditivo.
- Sem cobranças geradas (o fundo não tem chave Pix cadastrada), como nas demais operações.

## CONTE-01: diferença de 01/12 (23/12/2026)
- Decisão do Yuri: a diferença de R$ 59.530,89 nas saídas de 01/12 foi o estorno de valor recebido a mais na cobrança; não será movimentada. Nenhum lançamento novo. As saídas seguem conciliadas à operação e a baixa da parcela de 01/12 ficou como está (excesso de R$ 58.844,89 lançado como juros recebidos).

## SPE-03: baixa do recebimento de 08/10/2026 (23/12/2026)
- Recebimento de R$ 1.159.832,59 (Pix da cedente, 08/10/2026) conciliado com a SPE-03 (fluxo futuro): R$ 14.353,59 de juros e R$ 1.145.479,00 de principal. Saldo atualizado em 08/10/2026 era de R$ 1.164.353,59, então ficam R$ 4.521,00 de principal em aberto; a operação não está quitada. Perdoar o saldo (desconto) ou aguardar novo recebimento: decisão do Yuri.

## SPE-03 quitada (23/12/2026)
- Decisão do Yuri: perdoar o saldo de R$ 4.521,00. Lançado como desconto concedido (débito em descontos concedidos, crédito no principal do fluxo futuro, em 08/10/2026), registrado como perdoado no recebimento, cobrança baixada e operação em "quitada". Saldo em 23/12/2026: R$ 0,00. Contabilidade regenerada e o lançamento do desconto permaneceu.

## SPE-03: ajuste da baixa (23/12/2026)
- Decisão do Yuri: reduzir os juros da baixa para o recebimento de R$ 1.159.832,59 quitar a operação. Baixa ajustada para R$ 9.832,59 de juros e R$ 1.150.000,00 de principal; os R$ 4.521,00 de juros calculados a mais não foram cobrados (perdoados). SPE-03 liquidada; lançamento contábil da baixa corrigido na mesma proporção (ajuste direto no banco, sem tela).

## Tesouraria: pagamentos pendentes (23/12/2026)
- Corrigidas 5 tranches que apareciam "a pagar" em operações já pagas e conciliadas (BRIGHT-01 a 03, PADRAO-05): marcadas como pagas nas datas do extrato, conta Trio IP. Contabilidade regenerada: o valor lançado por operação não mudou, só a origem passou de lançamento da operação para o da tranche.
- Não pagos, por não haver saída correspondente no extrato ou por regra: PADRAO-03 (R$ 238.592,66) e PITANGA-01 (tranches de R$ 1.445.162,39 e R$ 447.361,24) sem saída no extrato; SPE-04 (R$ 5.000.000,00) segue pela conta corrente do cedente, não por pagamento único; tranche 12 da CONTE-01 é de 01/03/2027.
- Escrituração (8 itens pendentes: R$ 500,00 ×3, R$ 1.000,00, R$ 1.892,52, R$ 2.000,00, R$ 2.684,17, R$ 7.500,00): os de COMB-01, TANTAN-01 e PADRAO-01 coincidem com boletos de 30/01/2026 já conciliados em lote; os demais têm boletos "Boleto pago" sem identificação no extrato (08/2026). Não pagos até confirmar a correspondência, para não pagar duas vezes.

## Conciliação do extrato da conta Trio IP — rodada de 23/12/2026

- **Integralização 4ª/2 (investidor de CNPJ final 08)**: R$ 700.000 conciliados com 2 linhas (R$ 500.000 e R$ 200.000).
- **Transferências entre contas do fundo**: criada a conta contábil 1.1.01.950 "Transferências entre contas (em trânsito)" e os eventos "Transferência enviada/recebida entre contas". Pares Trio IP ↔ Celcoin lançados e conciliados pelos dois lados; saldo do trânsito = 0.
- **Conta XP** (conta bancária manual, 1.1.01.003): as linhas sem par (Trio IP e Celcoin) foram espelhadas nela como contrapartida; 38 linhas, R$ 2.722.222,56. Sem extrato próprio.
- **Taxa de gestão**: 10 Pix ao CNPJ 61.387.800/0001-00 (R$ 92.400,00) conciliados com o evento "Pagamento de Taxa de Gestão".
- **Junta Comercial do Paraná**: R$ 404,05 (14/12) com o evento "Pagamento de Taxas de Junta Comercial".
- Trio Securitizadora: mantida pendente por decisão do Yuri.
- Pendentes desta rodada: Pitanga/Padrão de março, baixa das cobranças de março, resgates de debêntures com IR.

## Pitanga e cobranças de março (23/12/2026)

- **PITANGA-01**: tranches de R$ 1.445.162,39 (25/03) e R$ 447.361,24 (26/03) pagas pela Conta Trio IP e conciliadas como "operação". Parcelas 1 e 2 (R$ 112.885,56 em 25/06 e 25/09) baixadas com as entradas do extrato, sem diferença. Parcela 3 (25/12) segue em aberto.
- **Cobranças de março já pagas** conciliadas por "parcela" às entradas do extrato: SCHON-01 #9, GARANTIZA-01 #1, TANTAN-01 #2, IDEAL-01 #4, COMB-01 #3.
- **Não conciliadas**: DSPERS-01 #3 (R$ 11.425,88, sem entrada correspondente); PADRAO-01 #2 + PADRAO-02 #1 (2 × R$ 119.296,33 contra entrada de R$ 238.586,66, R$ 6,00 a menos); PADRAO-03 (saída de R$ 238.592,66 com devolução de R$ 238.586,66 no mesmo dia, aguardando decisão do Yuri).

- **Padrão (26/03)**: entrada de R$ 238.586,66 conciliada às cobranças PADRAO-01 #2 e PADRAO-02 #1. Por decisão do Yuri, a diferença de R$ 6,00 foi absorvida: o valor pago da PADRAO-02 #1 passou de R$ 119.296,33 para R$ 119.290,33 e o lançamento de juros recebidos caiu em R$ 6,00. PADRAO-03 continua sem pagamento.

## Resgates de debêntures dos 3 investidores pessoa física (23/12/2026)

- **Critério (Yuri):** cada Pix é um resgate retirado do primeiro lote integralizado de cada investidor (FIFO, menor alíquota de IR) e o IR incide só sobre o ganho (juros). Série: 2ª Emissão, série única (lote mais antigo).
- **Cadastro:** 18 resgates (6 por investidor: 22/06, 25/06 ×2, 26/06, 22/07, 22/10) com o líquido igual ao Pix. A quantidade é fracionária (resolvida para o líquido fechar no centavo); IR, P.U. e bruto saem do cálculo do sistema (`_redemption_calc`). Por investidor: líquido R$ 1.362.301,52, IR R$ 66.737,19, bruto R$ 1.429.038,71, 1.047,683234 debêntures.
- **Conciliação:** as 18 linhas do extrato da Conta Trio IP ficaram conciliadas ao resgate correspondente (match_kind `lote`).
- **Contabilidade:** NÃO gerada. O motor exige regras parametrizadas `resgate` e `pg_resgate` (Contabilidade → regras) e o fundo não as tem; `_acct_sync` informa "missing". Pendente decisão do evento.
- **IR pago:** o IR calculado pelo sistema (R$ 200.222,57 no total) não bate com os boletos candidatos (01/07 R$ 55.578,57; 05/08 R$ 32.333,52; 02/10 R$ 74.911,83; 05/11 R$ 46.817,61). Boletos não conciliados; aguardando o Yuri.
- **Pix de setembro (ISPB) e 09/12:** não tratados (não confirmado que sejam resgates).

## Evento de resgate por série (23/12/2026)

- Migração `20261230230000_partners_serie_evento_resgate.sql` (aplicada): `debenture_series.redemption_event_id` (evento de pagamento sem linha de banco), trava de banco, `partner_series_acct_get/save` com o novo campo e `_acct_post` usando o evento da série no lançamento `red:` (mantém as linhas calculadas: bruto no passivo, IR/IOF retidos, líquido a pagar).
- Tela da série (Contabilidade): novo campo "Evento de resgate" (`series.js`, `?v=20261230a`). Não testado no navegador.
- Fundo: criado o evento "Resgate | 2ª Emissão - Série Única" (D passivo da série 2ª Emissão / C Resgates a pagar), ligado à série; regra `pg_resgate` aponta para "Pagamento de resgate" (D Resgates a pagar / C Banco).
- Resultado dos 18 resgates: passivo D R$ 4.287.116,13; IR retido C R$ 200.211,57; banco C R$ 4.086.904,56 (= soma dos Pix); Resgates a pagar zerado.
- Pendente: pagamento do IR (DARF) e as demais séries ainda sem evento de resgate.

- **IR dos resgates (23/12/2026):** 4 boletos conciliados no evento "Recolhimento de IR retido" (01/07 R$ 55.578,57; 05/08 R$ 32.333,52; 02/10 R$ 74.911,83; 05/11 R$ 46.817,61 = R$ 209.641,53). IR retido pelos 18 resgates: R$ 200.211,57; a conta 2.1.03.001 fica com saldo devedor de R$ 9.429,96 (pago a mais que o calculado). Não ajustado; aguarda o Yuri. Boletos de 21/09 (R$ 9.344,16) e 15/05 (R$ 61.579,20) seguem sem conciliar.

## Resgates refeitos pelo controle do Yuri (23/12/2026)

- **Base:** planilha de controle (principal + juros − IR de 17,5% sobre os juros = líquido). Os 18 resgates anteriores (calculados pelo sistema) foram desfeitos (linhas voltaram a pendentes, pagamentos e lotes apagados) e refeitos: 11 eventos × 3 investidores = 33 resgates (22/06, 25/06 ×2, 26/06, 22/07, 22/09, 25/09, 28/09 e 22/10 ×3), série 2ª Emissão, lote mais antigo.
- **Regra de cadastro:** bruto = principal + juros do controle; IR = valor do controle (mesmo que o cálculo do sistema difira); líquido = Pix. Quantidade = bruto ÷ P.U. do sistema (P.U. correto); custo e ganho saem do lote.
- **Ajustes de centavos:** líquido = Pix em todos. SCHON-02 de 22/09 (IR R$ 1.151,34 em vez de 1.151,33), SCHON-01 de 22/10 (R$ 877,46 em vez de 877,47) e SHON-03 de 22/10 (R$ 47,84 em vez de 47,83), para a soma dos 3 itens de 22/10 bater com o Pix único de R$ 364.903,87.
- **Investidor dos Pix de setembro:** os Pix identificados só por ISPB foram atribuídos por conta (25738-2, 00794-1 e 281091-1) a cada investidor, de forma consistente nas 3 datas; os valores são idênticos entre eles, mas a atribuição individual não foi confirmada.
- **Conciliação:** 27 linhas Pix conciliadas aos resgates (18 por CPF + 9 por ISPB). IR: boletos de 23/06, 01/07, 05/08, 02/10 e 05/11 conciliados no evento de recolhimento; IR retido ficou com saldo de R$ 0,03; Resgates a pagar zerado.
- **Fora do controle (não tratado):** Pix de R$ 14.393,14 em 09/12 (ISPB 33264668, conta 407699-4) e boleto de R$ 9.344,16 em 21/09.

- **Pix de R$ 14.393,14 (09/12) e boleto de R$ 9.344,16 (21/09):** pertencem a outro controle (Yuri); seguem pendentes até o envio dele.

## 2026-12-23 · Trio Securitizadora (fluxo futuro): baixas e precisão da taxa

- Conferidos os 5 termos de cessão da Trio Securitizadora contra o banco: TRIOSEC-01 (R$ 1,5 mi, face 1.687.850,93, venc. 24/02/2026), TRIOSEC-02 (face 257.086,12, venc. 14/01/2026), TRIOSEC-03 (face 257.589,58, venc. 14/02/2026), TRIOSEC-04 (250.000,00, venc. 04/03/2026). A 5ª cessão (R$ 200.000, venc. 14/03/2026) ainda não existe como operação (TRIOSEC-05).
- Baixas refeitas com `partner_ff_receive_v2`: TRIOSEC-01 (extrato 24/02, Trio IP), TRIOSEC-02 (14/01, Celcoin), TRIOSEC-04 (04/03 R$ 200.000 + 05/03 R$ 50.000, Trio IP). As três ficaram `settled`. Havia baixas sem ligação com a linha do extrato (lote apontando para registro inexistente); foram removidas e refeitas.
- Migração `20261231000000_operations_taxa_mensal_precisao.sql` (aplicada): `monthly_rate` e `effective_monthly_rate` passam a 8 casas. Com 4 casas o saldo do fluxo futuro não reproduzia o valor de face dos termos. Taxas das TRIOSEC-01 e 02 recalculadas para bater com a face; diferença de centavos (R$ 0,08 na TRIOSEC-01) lançada como desconto.
- TRIOSEC-05 não foi criada: a trava de documentos (contrato de fluxo futuro e aceite da cessionária) exige anexos que ainda não estão no sistema. Não contornei a trava.
- Pendente: a linha de 01/09 (+130.464,96, Trio IP, pagador Trio Securitizadora) corresponde à 1ª parcela da nota comercial da Trio Tecnologia (TRIOTEC); falta decidir como registrar. Tarifas Pix de R$ 0,99 (04/03, 05/03, 17/03) seguem pendentes.
- J3FK: termos 2603020001 (R$ 1.500.000, venc. 02/03/2026) e 2604100001 (R$ 500.000, venc. 10/04/2026) ainda não lançados; há saídas de 02/03 (2 × 750.000) e 13/04 (500.000), mas nenhuma entrada da J3FK no extrato. Saídas de 18/05 (500.000) e 31/08 (201.000, devolvida em 03/09) sem termo correspondente.

## 2026-12-23 · Credit4Sure (fluxo futuro): baixas, renovação sem caixa e confissão de dívida

- Base: relatório de cobranças do sistema da cessionária (QPROF) enviado em 23/12. Cobranças com principal, deságio (juros) e mora; mora lançada como multa/mora.
- C4S-01 a 04 quitadas em 03/09/2025 com o recebimento único de R$ 206.349,82 (soma exata das quatro cobranças).
- C4S-05, 06 e 08 quitadas em 18/05/2026: R$ 12.768 em dinheiro (= mora) e R$ 190.000 de principal pela renovação sem caixa. Criada a C4S-09 (R$ 190.000, 2,5% a.m., início 18/05/2026), em aberto; a compensação foi lançada em duas linhas manuais de 18/05 na conta Trio IP (-190.000 pagamento da C4S-09, +190.000 baixa do principal), sem efeito no saldo.
- C4S-07 (R$ 250.000): liquidada em 16/06/2026 por confissão de dívida em 6 parcelas de R$ 53.469,44 (15/07 a 15/12/2026). Recebidas e conciliadas 5 parcelas (15/07, 17/08, 24/09, 16/11, 16/12); principal e juros rateados igualmente por parcela (41.666,67 + 11.802,77). Falta a parcela 4 (15/10). Interpretação minha: a confissão refere-se à C4S-07; confirmar.
- Novas operações de fluxo futuro a 2,5% a.m., em aberto: C4S-10 (R$ 250.000, saída de 16/03/2026) e C4S-11 (R$ 320.000, saída de 18/12/2026).
- Recebimentos de juros avulsos (evento "Recebimento de juros e multa · Fluxo futuro"): R$ 7.441,44 (17/06/2025) e R$ 11.109,00 (11/02/2026). O de 11/02 equivale a 0,07% ao dia sobre C4S-05, 06 e 08 (R$ 5.208 + 4.704 + 1.197). O de 17/06 é muito próximo de 0,07% ao dia sobre as faces de C4S-01 a 03 (R$ 7.441,17).
- Termos das operações novas registrados como assinados fora do sistema, sem PDF anexado.
- Trio Securitizadora: TRIOSEC-05 criada (R$ 200.000, 25/02 a 17/03/2026) e quitada.
- Pendente: tarifa Pix de R$ 0,99 (16/03) da Credit4Sure; J3FK e Trio Tecnologia.

## 2026-12-23 · J3FK (fluxo futuro)

- Lançadas J3FK-01 (R$ 1.500.000, 02/03/2026), J3FK-02 (R$ 500.000, 10/04/2026) e J3FK-03 (R$ 500.000, 18/05/2026), todas em aberto, sem juros (face = valor pago). Vencimento = data de início, conforme o relatório da cessionária.
- Saídas conciliadas na conta Celcoin: 02/03 (2 × 750.000), 13/04 e 18/05 (500.000 cada, lançadas como transferência interna no extrato).
- Pendente: par de 31/08 (-201.000) e 03/09 (+201.000) com a J3FK, sem operação; Trio Tecnologia (nota comercial) segue sem lançar por falta da saída de R$ 1.500.000.

## 2026-12-23 · Trio Tecnologia (nota comercial)

- A saída de R$ 1.500.000 de 27/04/2026 (Celcoin) é o pagamento da nota comercial. Desfeito o espelho de transferência entre contas que eu havia criado para essa saída (linha manual na conta XP e os dois pagamentos avulsos de transferência).
- Criada a TRIOTEC-01 (R$ 1.500.000, início 27/04/2026, 2,5% a.m., Price) com o plano do 1º Aditivo: parcela de 01/09/2026 (R$ 130.464,96) e 11 parcelas de R$ 172.639,91 de 01/01 a 01/11/2027 (carência de 01/10 a 01/12 com juros capitalizados). O sistema recalculou a divisão entre juros e principal de cada parcela por conta própria; o total (R$ 2.029.503,97) confere com o termo.
- Saída conciliada como pagamento da operação; a parcela de 01/09 (+130.464,96, pagador Trio Securitizadora) baixada e conciliada.
- Termo registrado como assinado fora do sistema, sem PDF anexado.

## 2026-12-23 · Conta contábil dos resgates e idas e voltas com a J3FK/JFK

- Os resgates da 2ª Emissão debitavam a conta de sistema "Debêntures · 2ª Emissão · Série Única" (2.1.02.02.001), enquanto integralização e valorização usam "2ª Emissão - Série Única" (2.1.02.002.01). Migração `20261231010000_partners_resgate_conta_da_serie.sql` (aplicada): no lançamento do resgate, quando a série tem evento de resgate, a conta de débito do principal passa a ser a do evento (e a valorização, a despesa do evento de valorização da série). Contabilidade regenerada: os R$ 6.233.108,46 de resgates agora estão em 2.1.02.002.01; a conta de sistema ficou sem movimento. Vale para as demais séries que ganharem evento de resgate.
- Idas e voltas com a J3FK e a JFK sem efeito líquido, lançadas com os eventos de transferência entre contas (conta em trânsito, saldo zero): 09/01/2026 (-100.000 e -900.000), 13/01 (+1.000.000), 31/08 (-201.000) e 03/09 (+201.000). A conciliação em lote do sistema não aceita seleção com soma zero e sem itens.

## 2026-12-23 · Conciliação do extrato: tarifas, contabilidade e operações Padrão/Tan Tan
- Tarifas Pix (38 linhas de R$ 0,99 e a tarifa de R$ 3,50 de 01/06) lançadas com o evento "Despesa bancária" e conciliadas 1 a 1. Pix de R$ 424,00 (JTJ) e R$ 2.815,50 (Audifactor) de 18/03 e o boleto de R$ 2.815,50 de 06/07 (mesmo valor da mensalidade da Audifactor) lançados com "Assistência Contábil e Fiscal".
- Março (Trio IP, 25 a 30/03): as 9 linhas de Tan Tan e ISPB 33264668 fecham em R$ 398.698,32 = TANTAN-03 (R$ 160.105,66) + PADRAO-03 (R$ 238.592,66); idas e voltas somam zero. Conciliadas em lote como "operação".
- 26/06 (R$ 253.673,16): PADRAO-01 #3 + PADRAO-02 #2 + PADRAO-03 #1. A diferença de R$ 848,89 sobre a parcela de R$ 14.231,61 ficou como valor pago da PADRAO-03 #1 (R$ 15.080,50), tratada como juros recebidos. Interpretação minha: confirmar com o Yuri.
- 25 e 28/09 (R$ 14.231,61 + R$ 253.723,80): PADRAO-03 #2 + PADRAO-04 #1 + PADRAO-01 #4 + PADRAO-02 #3, soma exata.
- Pendentes por falta de identificação: Pix de R$ 214,00 (05/05, CNPJ 58.147.501/0001-85) e demais "Boleto pago" sem favorecido; "Gestão Ideal" e "1825" não aparecem no extrato pendente.

## 2026-12-23 · "Lançado na Lottus" ainda listava itens já conciliados
- Causa: os recebimentos de fluxo futuro baixados pela linha do extrato (TRIOSEC-01 a 05 e SPE-03) ficam ligados à linha (`line_id`), mas não entram em lote de conciliação; a lista só escondia o que estava em lote. Migração `20261231020000_partners_conciliacao_ff_linha_conciliada.sql` (aplicada): o recebimento some da lista quando a linha ligada já está conciliada.
- As 7 cobranças da Credit4Sure (C4S-01 a 04 em 03/09/2025; C4S-05, 06 e 08 em 18/05/2026) duplicavam recebimentos já conciliados por lote; foram dispensadas da lista (reversível).
- Seguem na lista, sem linha de extrato correspondente: TANTAN-04 (27/04, saída de R$ 135.724,54), operação de R$ 5.000.000,00 de 23/12, cobranças de 22/04 (SCHON-01 #2, TANTAN-02 #1, REDE-01 #3), tranches, resgates e tarifas.

## 2026-12-23 · Saldo contábil dos bancos não batia com o extrato
- Causa: a contabilidade lançava integralização de debêntures e operação paga sempre na primeira conta cadastrada (Celcoin), mesmo quando o dinheiro passou pela Trio IP. Resultado: Celcoin em +R$ 36,7 mi e Trio IP em −R$ 32,9 mi, contra extrato próximo de zero nas duas.
- Correção (migração `20261231030000_partners_contabil_banco_pela_conciliacao.sql`, aplicada): integralização, operação e tranche passam a lançar no banco da linha do extrato em que foram conciliadas (função `_acct_ref_bank`). Contabilidade regenerada: Celcoin R$ 2.666.740,53; Trio IP R$ 1.268.273,58; XP R$ 1.222.222,56 (igual ao extrato).
- Diferença que sobra contra o extrato conciliado: Celcoin ≈ R$ 2,08 mi e Trio IP ≈ R$ 1,29 mi. Trio IP: R$ 1.273.433,76 de recebimentos de 22/04 sem linha (extrato de abril não importado). Celcoin: lançamentos de 26/12/2025 (integralizações, operações Padrão e Schon, recebimentos) sem linha nessa data na conta, e R$ 10.000 de 29/04/2026. O restante são diferenças de data que se compensam. Não corrigido; aguarda análise e o extrato de abril.

## 2026-12-23 · Integralizações de 26/12/2025 ajustadas ao Pix recebido (decisão do Yuri)
- Quatro integralizações da série Única da 3ª emissão estavam lançadas pelo valor total das saídas do dia (R$ 3.789.444,94), acima do Pix recebido (R$ 1.720.598,00). Ajustadas ao extrato: três de R$ 286.766,33 (287 debêntures cada, PU R$ 999,1858) e uma de R$ 860.299,00 (860 debêntures, PU R$ 1.000,3477), quantidade inteira com o PU mais próximo de R$ 1.000. Nenhuma tinha resgate vinculado.
- Efeito: passivo de debêntures e Celcoin reduzidos em R$ 2.068.846,95. Saldo contábil da Celcoin: R$ 597.893,58, contra R$ 587.893,58 do extrato conciliado; os R$ 10.000 restantes são a transferência para a Vault de 29/04/2026, que depende do extrato de abril da Trio IP.

## 2026-12-23 · Extrato de abril da Trio IP conciliado
- Pix de R$ 1.500.000,00 (27/04) e de R$ 10.000,00 (29/04) com a própria Vault: eram o repasse entre Celcoin e Trio IP. A saída de 27/04 da Celcoin estava conciliada como pagamento da TRIOTEC-01 (a operação foi paga pela Trio IP, R$ 1.500.000,00 para a Trio Tecnologia) e a de 29/04 estava ligada a um pagamento de gestão. Desfeitas e relançadas como transferência enviada (Celcoin) e recebida (Trio IP); conta em trânsito zerada.
- Cobranças de 22/04 recebidas: SCHON-01 #2 (R$ 64.042,26), REDE-01 #3 (R$ 1.073.666,97) e TANTAN-02 #1 (R$ 135.724,54 em 27/04; valor da cobrança ajustado em R$ 0,01 ao extrato).
- Audifactor (08/04) e Junta Comercial do Paraná (13/04) lançadas com os eventos de cada um; 7 tarifas Pix de R$ 0,99 lançadas como despesa bancária.
- Pendentes: 3 Pix de R$ 359.302,06 de 22/04 para as contas dos três investidores (parecem resgates de debêntures; não há resgate cadastrado em abril, e o custo/ganho/IR dependem do Yuri).
- Boletos: o OFX da Trio (maio) traz "OUT CNPJ  ISPB  AG  CC" vazios para boleto; o favorecido não vem no arquivo, só um ID. Descrições dos boletos não podem ser enriquecidas por esse arquivo.

## 2026-12-23 · Resgates de 22/04/2026 (2ª Emissão, série única)
- Os 3 Pix de R$ 359.302,06 de 22/04 (Trio IP) são resgates dos três investidores da família Koltun, confirmados pelo Yuri. Cadastrados com a data de 22/04/2026 e quantidade 291,549120 debêntures cada (a que dá líquido de R$ 359.302,06 exato): bruto R$ 373.673,90, custo R$ 291.549,12, ganho R$ 82.124,78, IR R$ 14.371,84, PU R$ 1.281,6842. Conciliados com as 3 linhas do extrato.
- Saldo contábil da Trio IP: R$ 61.563,79 (antes R$ 1.139.469,97). IR retido a recolher aumentou R$ 43.115,52.
- Ainda há R$ 14.714,69 entre a contabilidade da Trio IP e as linhas conciliadas, e R$ 453.561,07 em "Bancos a identificar". Em análise.

## 2026-12-23 · Alocação das séries 2ª/3ª e resgates por quantidade inteira
- **Alocação (pedido do Yuri):** total da 3ª Emissão subiu de R$ 30 mi para R$ 50 mi. As operações de rolagem de 2026 (PADRAO-03, 04 e 05; TANTAN-03 a 08; SCHON-03 e 04; R$ 1,87 mi líquidos), financiadas por recebimentos de operações da 3ª, passaram da 2ª para a 3ª. PITANGA-01 ficou na 2ª (financiada por recebimentos da 2ª; a conferir). As integralizações já estavam na série das operações que financiaram. Valorização das duas séries recalculada.
- **PU antes → depois:** 2ª em 31/12/2025 R$ 1.207,29 → 1.185,84 e em 22/10/2026 R$ 1.423,16 → 1.383,40; 3ª em 31/12/2025 R$ 1.148,56 → 1.052,07 e em 22/10/2026 R$ 1.373,61 → 1.272,61. Parte da queda vem de valorizações que estavam desatualizadas (integralizações de 26/12/2025 ajustadas antes).
- **Resgates refeitos (36 = 12 Pix × 3 investidores):** quantidade inteira de debêntures, tirada da série da operação que gerou o recebimento (2ª: IDEAL, COMB, PITANGA; 3ª: REDE, SCHON). Alvo = parcelas recebidas ÷ 3; a sobra de arredondamento de cada resgate é levada ao seguinte do mesmo investidor e série. Bruto, custo, ganho e IR saem do sistema (tabela regressiva por lote). Os Pix pagos e as conciliações não mudaram.
- **Evento novo:** "Resgate | 3ª Emissão - Série Única" ligado à série (debita a conta da série 3ª, credita Resgates a pagar).
- **IR:** IR calculado pelo sistema R$ 280.703,67 contra R$ 272.074,17 do controle (17,5% fixo): R$ 8.629,50 a mais a recolher. Lançado à mão (23/12) em conta nova 1.1.09.003 "Crédito de IR (diferença dos resgates)", com saldo credor, contra IR retido a recolher. O IR retido ficou com R$ 59.803,08 em aberto = IR do controle dos 3 resgates de 22/04, sem DARF conciliado (o boleto de R$ 61.579,20 de 15/05 segue sem conciliar).
- **Sobra com os investidores:** Resgates a pagar com saldo devedor de R$ 6.754,74 (os Pix somaram R$ 7.098.966,51 e o líquido calculado R$ 7.092.211,77). Decisão do Yuri pendente sobre o acerto com os investidores.
- Não visto na tela.

## 2026-12-23 · Evento de retenção de IR na série e resgates com quantidade fracionária
- **Evento de retenção de IR por série** (migração `20261231040000_partners_serie_evento_retencao_ir.sql`, aplicada): campo `ir_event_id` na série e na tela (Contabilidade da série, `series.js?v=20261231a`, não testado no navegador). No resgate, o IR retido credita a conta do evento (IR retido a recolher) e debita a conta da debênture da série. Eventos "Retenção de IR | 2ª/3ª Emissão - Série Única" criados e ligados; saldos conferidos iguais antes e depois.
- **Quantidade fracionária (decisão do Yuri):** os 36 resgates voltaram a quantidade fracionária (6 casas), com o bruto igual ao valor das parcelas ÷ 3 no centavo. IR calculado pelo sistema: R$ 280.621,44 contra R$ 272.074,17 do controle, diferença de R$ 8.547,27 (lançamento manual na conta 1.1.09.003 ajustado). Resgates a pagar com saldo devedor de R$ 8.547,27 (investidores com IR retido a menos que o devido).
- **Pendência jurídica:** confirmar nas escrituras da 2ª e 3ª Emissão se o resgate parcial com quantidade fracionária é permitido. O sistema aceita; o agente não consegue afirmar o que as escrituras permitem.

## 2026-12-23 · Análise da diferença da Trio IP e de "Bancos a identificar" (só leitura, nada alterado)
- **Trio IP:** contábil R$ 61.563,79 contra extrato conciliado R$ 46.849,10 (diferença R$ 14.714,69). Fora diferenças de data que se anulam, restam quatro grupos: (1) junho: −R$ 15.453,90 = integralização de R$ 240.373,40 no extrato contra R$ 240.000,00 lançados (R$ 373,40) e R$ 15.080,50 de recebimento PADRAO-03 no extrato que o razão lançou em outra data; (2) 01/09: +R$ 0,45; (3) setembro: −R$ 29.362,75 (R$ 14.231,61 em 25/09 e R$ 15.131,14 em 25 a 28/09, recebimentos PADRAO-04 e relacionados); (4) 01/12: +R$ 59.530,89 = dois Pix para a Conte somando R$ 2.059.530,89 conciliados a uma tranche de R$ 2.000.000,00 (e Pix de volta de mesmo total, R$ 1.143.844,89 + R$ 915.686,00). A origem dos R$ 59.530,89 não aparece nos dados: aguarda o Yuri.
- **Bancos a identificar (R$ 453.561,07):** R$ 385.000,00 em 7 recebimentos da Credit4Sure (03/09/2025 a 18/05/2026) e R$ 68.561,07 em 10 juros/multa de recebimentos (Padrão e outros, até 28/09/2026), lançados nessa conta por não terem conta bancária na cobrança.

## 2026-12-23 · Trio IP fechada com o extrato e "Bancos a identificar"
- **Integralização de R$ 240.000,00 (junho):** o extrato trouxe R$ 240.373,40 (26 e 27/06) e o excesso de R$ 373,40 foi estornado em 29/06. As duas entradas e o estorno ficaram conciliados juntos à integralização.
- **Devolução à Conte (01/12):** os dois Pix de saída somam R$ 2.059.530,89 = tranche de R$ 2.000.000,00 + R$ 59.530,89 devolvidos por valor recebido a maior (informação do Yuri). Lançamento manual de 01/12: débito em Juros Recebidos NC e crédito no banco Trio IP.
- **Padrão e Ideal/Comb (setembro):** recebimentos PADRAO-01, PADRAO-02 e COMB-01 passaram de 26/09 para 28/09 (data do extrato); juros de PADRAO-03 (×2) e PADRAO-04 ligados à conta Trio IP, que saíram de "Bancos a identificar".
- **Resultado:** razão da Trio IP R$ 46.476,15 contra extrato conciliado R$ 46.475,70. Resta R$ 0,45: integralização de R$ 1.574.344,00 em 01/09 contra Pix de R$ 1.574.343,55.
- **Bancos a identificar (R$ 409.117,82):** só restam as 7 cobranças da Credit4Sure (C4S-01 a 06 e 08). Os mesmos recebimentos já estão lançados pela baixa do fluxo futuro (03/09/2025 na Celcoin, R$ 206.349,82; 18/05/2026 na Trio IP, R$ 202.768,00), então lançar a cobrança dobra o caixa, o fluxo futuro e os juros (R$ 24.117,82). Ligar essas cobranças ao banco dobraria o saldo; aguarda decisão do Yuri (cancelar as cobranças duplicadas).
- **Cobranças duplicadas da Credit4Sure canceladas (23/12/2026, OK do Yuri):** C4S-01 a 06 e 08 (R$ 385.000,00 de principal e R$ 24.117,82 de juros) passaram a "cancelada" com o motivo "duplicada do recebimento de fluxo futuro". Os recebimentos continuam lançados pela baixa do fluxo futuro. "Bancos a identificar" ficou zerado; Celcoin R$ 587.893,58, Trio IP R$ 46.476,15, XP R$ 1.222.222,56. Reversível: voltar o status para "paid".

## 2026-12-23 · Extrato da Trio IP: boletos de escrituração e C4S-07
- **Escrituração paga e conciliada por valor:** 6 boletos sem favorecido de agosto de 2026 (R$ 1.892,52, R$ 2.000,00 e R$ 1.000,00 em 10/08; R$ 500,00 ×2 em 10/08 e R$ 500,00 em 18/08) foram ligados às escriturações pendentes de mesmo valor, pagas pela conta Trio IP na data do boleto. A correspondência é por valor (o boleto não traz favorecido); o par entre linhas de mesmo valor (R$ 1.000,00 e R$ 500,00) pode estar trocado, sem efeito no saldo. Sobram pendentes as escriturações de R$ 7.500,00 e R$ 2.684,17.
- **Trio IP:** razão R$ 40.083,63 contra extrato conciliado R$ 40.083,18 (R$ 0,45 da integralização de 01/09). Pendentes no extrato: 24 linhas, −R$ 37.237,54.
- **C4S-07:** a confissão de dívida prevê 6 parcelas de R$ 53.469,44 (vencimentos de 15/07 a 15/12/2026). Foram recebidas 5 (15/07, 17/08, 24/09, 16/11, 16/12); a que falta é a parcela 4, com vencimento em 15/10/2026 (vencida).
- **DARF de 15/05/2026 (Celcoin, R$ 61.579,20):** conciliado no evento "Recolhimento de IR retido" (era o IR dos 3 resgates de 22/04). Celcoin: razão = extrato conciliado = R$ 526.314,38. IR retido a recolher ficou com saldo devedor de R$ 1.776,12 (pago a mais que o IR do controle, R$ 59.803,05 + 0,03); não ajustado.
- **C4S-07, parcela 4 (15/10/2026):** não há Pix da Credit4Sure em outubro em nenhum extrato; está em aberto. As entradas de R$ 53.469,44 de "Vault Securitizadora" em agosto, setembro e outubro são transferências entre contas do próprio fundo.
- **Ainda pendentes na Trio IP (23 linhas, −R$ 37.237,54):** Pix de R$ 0,01 ×2 (23/03), Pix de R$ 214,00 (05/05, CNPJ 58.147.501/0001-85), boletos sem favorecido (R$ 9.344,16 em 21/09 e valores menores de maio a novembro) e Pix de R$ 14.393,14 em 09/12 (ISPB 33264668, CC 407699-4). Sem dado para identificar; aguardam o Yuri.

## 2026-12-23 · Valorização da 5ª Série não refletia os juros recebidos da Conte
- **Causa:** a valorização por rendimento das operações só preenchia dias que ainda não existiam. Os juros da CONTE-01 (R$ 425.656,45 em 01/09 e R$ 1.143.844,89 em 01/12) foram conciliados em 23/12 com data passada; o histórico gravado já existia e ficou em PU 1.000 de 28/08 a 22/12 (só o dia 23/12 refletiu).
- **Correção dos dados:** histórico da 5ª recalculado: PU 1.035,47 a partir de 01/09 e 1.094,69 a partir de 01/12 (81 dias alterados). A contabilidade foi regenerada.
- **Outros casos:** simulei o recálculo completo em todas as séries com valorização por operações (2ª, 3ª, 5ª, 6ª); só a 5ª mudava. As séries indexadas (1ª-3, 4ª-1, 4ª-2) e manuais usam fórmula e não têm esse problema.
- **Correção da causa:** migração `20261231050000_partners_revalorizacao_ao_baixar_cobranca.sql` (aplicada): gatilho em `receivable_charges` recalcula a série ao mudar status, data ou valor pago de uma cobrança. Testado com baixa e desfazer (revertido).
- Não testado na interface.

## 2026-12-23 · Valorização das séries por operações no dia do recebimento dos juros
- **Regra (decisão do Yuri):** nas séries com valorização atrelada aos juros das operações (2ª, 3ª, 5ª, 6ª), o PU e a despesa de valorização andam no dia em que o juro é recebido, sem esperar o fechamento do mês.
- **PU:** ganho do dia = juros recebidos / valor atual das debêntures integralizadas antes daquele dia (cada lote pelo seu PU). Integralização posterior (PU 1.000) só participa das valorizações seguintes; só dilui um recebimento passado se for cadastrada com data de pagamento anterior a ele.
- **Contabilidade:** um lançamento por data de recebimento (débito em despesa da série, crédito no passivo da série), valor = juros recebidos no dia. Totais conferem: 2ª R$ 10.515.079,58 (igual ao anterior); 3ª R$ 6.375.331,00 (antes R$ 6.268.593,89, +R$ 106.737,11 do recebimento de 22/12, mês aberto); 5ª R$ 1.569.501,34 (01/09 e 01/12).
- **Efeito no PU histórico:** o PU da 2ª e da 3ª mudou na 4ª casa decimal em diante (ex.: 3ª em 23/12: 1.277,84 -> 1.278,68; 2ª: 1.383,40 -> 1.383,65). Os resgates já lançados mantêm quantidade e valor pagos.
- **Pendente (não alterado):** a base do cálculo ainda não desconta as debêntures já resgatadas (2ª e 3ª), o que subestima o ganho após os resgates; ajustar muda o PU histórico e exige reavaliar os resgates.
- Migração `20261231060000_partners_valorizacao_no_dia_do_recebimento.sql` aplicada. Não testado na interface.

## 2026-12-23 · PU das séries por operações desconta os resgates; resgates refeitos
- **Regra:** o ganho de cada recebimento de juros é dividido pelo valor das debêntures ainda em circulação no dia: integralizadas antes do dia, menos os resgates com data anterior (baixados por lote, na ordem das integralizações de cada investidor), cada lote pelo seu PU. Migração `20261231070000_partners_valorizacao_desconta_resgates.sql`.
- **Gatilhos:** qualquer inclusão ou alteração de resgate ou integralização de uma série por operações recalcula a valorização dela (`20261231080000_partners_revalorizacao_ao_mudar_resgate_ou_integralizacao.sql`). Antes disso, a baixa de cobrança já recalculava (`20261231050000`).
- **Resgates corrigidos (36):** os valores brutos pagos foram mantidos; as quantidades foram refeitas em ordem de data para fechar o bruto com o novo PU (2ª: 2.845,992147 -> 2.841,473199; 3ª: 2.945,576928 -> 2.935,603521). Pagamentos e conciliações bancárias não foram tocados (saldos dos bancos iguais aos de antes).
- **PU em 23/12:** 2ª 1.383,65 -> 1.388,64; 3ª 1.278,68 -> 1.287,77; 5ª e 6ª sem mudança.
- **IR:** pelo sistema, R$ 283.175,76 (antes R$ 280.621,44); o controle segue R$ 272.074,17. Diferença de R$ 11.101,59 (antes R$ 8.547,27): lançamento manual em "Crédito de IR" ajustado para esse valor, igual ao saldo de "Resgates a pagar". IR retido a recolher voltou a R$ 1.776,12 a mais pago que o controle (sem mudança).
- **Pendente (jurídico):** resgate fracionário continua a confirmar com as escrituras. Não testado na interface.
- **IR a menos nos resgates (R$ 11.101,59):** decisão do Yuri em 23/12/2026: descontar dos investidores depois, em resgate ou pagamento futuro. Segue em "Resgates a pagar" (saldo devedor) contra "Crédito de IR" até o desconto; nenhum lançamento novo agora.

## 2026-12-23 · Valorização contábil diária das séries pré e pós-fixadas
- **Regra (decisão do Yuri):** debêntures pré ou pós-fixadas (pre, cdi, cdi_plus, ipca, ipca_plus) sem valorização pelas operações lançam a valorização (despesa x passivo da série) todos os dias, até o dia anterior, qualquer que seja a periodicidade cadastrada. Por operações: no dia do recebimento dos juros. Manuais: na periodicidade escolhida.
- **Dados:** 1ª-3 (CDI+), 4ª-1 e 4ª-2 (IPCA+) passaram de lançamentos mensais para diários (4ª-1: 77 lançamentos, R$ 90.790,69; 4ª-2: 135, R$ 359.506,20; 1ª-3: 39, R$ 24.585,37, até 21/12 por limite do CDI publicado). Os totais subiram porque dezembro (mês aberto) agora entra.
- **Automático:** tarefa agendada `lottus-series-acct-daily` às 09:55 (depois do PU das 09:45) lança o dia na contabilidade. Migração `20261231090000_partners_valorizacao_diaria_series_indexadas.sql`.
- **Tela:** em Séries, a periodicidade fica travada com aviso quando a regra é automática (arquivo `apps/partners/js/series.js`). Não testado no navegador.

## 2026-12-23 · 1ª Emissão 1ª Série (25% ao período): valorização só no resgate
- **Regra (decisão do Yuri):** séries com rendimento por período valorizam o passivo e lançam a despesa de valorização apenas na data de cada resgate, só sobre a quantidade resgatada (ganho = bruto resgatado menos custo). Em circulação, ficam ao custo. Migração `20261231100000_partners_valorizacao_so_no_resgate_periodo.sql`; tela de Séries mostra "feita só no resgate" e trava a periodicidade.
- **Teste:** com resgate fictício de 100 debêntures em transação revertida: valorização de R$ 25.000,00 na data do resgate (bruto 125.000 menos custo 100.000); sem resgate, a série não tem nenhum lançamento (hoje: 0). Não testado na interface nem com resgate real.


## 23/12/2026 · Resgates lançados pelo boletim (JFK 4ª Série e juros do 4ª Emissão - 2ª Série)
- Resgate de 457 debêntures da 1ª Emissão - 4ª Série (17/09/2026): o sistema calculou PU 1.000 (série de valorização manual, sem valorização cadastrada), ou seja, rendimento e IR zerados. Por decisão do Yuri, vale o boletim: principal R$ 457.000,00, rendimentos R$ 53.395,19, IRRF 17,5% R$ 9.344,16, líquido R$ 501.051,03. Registro ajustado a esses valores; pagamento conciliado com a linha da Celcoin de 17/09 e o DARF de R$ 9.344,16 (Trio IP, 21/09) conciliado ao evento de recolhimento de IR.
- Pagamento de rendimentos (sem principal) da 4ª Emissão - 2ª Série (09/12/2026): bruto R$ 18.571,79, IRRF 22,5% R$ 4.178,65, líquido R$ 14.393,14 (Pix de 09/12 na Trio IP, conciliado). O sistema calculava R$ 16.198,32 de rendimento até a data; diferença de R$ 2.373,47 a explicar (forma de capitalização do boletim: IPCA + 12% a.a., pro rata). Valem os valores do boletim.
- Criados os eventos "Resgate" e "Retenção de IR" das séries 1ª-4 e 4ª-2 (como já havia na 2ª e na 3ª Emissão) e ajustado o lançamento de pagamento de juros ('jur:') para usar a conta do passivo da série. Migração registrada: 20261231110000.
- IR retido a recolher: saldo credor de R$ 2.402,53 = R$ 4.178,65 (juros 4ª-2) menos R$ 1.776,12 pagos a mais anteriormente; a recolher no próximo DARF.

## 23/12/2026 · Reconhecimento periódico dos juros das operações
- Nova opção por operação (nota comercial e CCB): periodicidade do reconhecimento dos juros (diária, mensal, trimestral, semestral, anual); padrão continua sendo só no recebimento. Fica no cartão "Reconhecimento dos juros" da página da operação (só administradores alteram).
- Contabilidade: apropriação em "Juros a receber das operações" (nova conta 1.1.09.004) contra "Juros Recebidos"; no recebimento de cada parcela o juros já apropriado passa de "Juros a receber" para "Juros recebidos" (sem contar a receita duas vezes). Os juros correm linearmente nos dias de cada parcela, a partir do início da operação, e só são lançados a partir do dia do pagamento da operação.
- SPE-01, SPE-02, SPE-04 e SPE-05 ligadas em "diária". SPE-04 (conta corrente do cedente) não gera lançamentos, pois a opção não se aplica a esse tipo.
- Posição em 23/12: apropriado SPE-01 R$ 209.913,88 (153 lançamentos), SPE-02 R$ 148.001,96 (59), SPE-05 R$ 2.305,40 (55). Teste em simulação: a receita a mais é igual ao saldo de "Juros a receber", e nenhum lançamento ficou desbalanceado.
- Limitação: o valor segue as parcelas cadastradas; a correção pelo índice (IPCA/CDI) das operações pós-fixadas não entra. Migração: 20261231120000.

## 23/12/2026 · Reconhecimento dos juros inclui a correção do índice
- Decisão do Yuri: nas operações pós-fixadas (IPCA/CDI) o reconhecimento passa a incluir a correção pelo índice, além dos juros contratuais das parcelas. Fórmula: (principal da parcela + juros contratuais proporcionais ao tempo) × fator do índice desde o início da janela da parcela − principal da parcela.
- Posição em 23/12: SPE-01 R$ 247.982,26 (antes R$ 209.913,88); SPE-02 R$ 197.514,95 (antes R$ 148.001,96); SPE-05 R$ 2.349,12 (antes R$ 2.305,40). Nenhum lançamento desbalanceado. Migração: 20261231130000.
- No recebimento, o valor apropriado (com correção) passa de "Juros a receber" para "Juros recebidos"; a receita final é o que foi efetivamente recebido. Se o cedente pagar só o valor da parcela sem correção, a diferença sai da receita.

## 23/12/2026 · Juros previstos em "(-) Encargos" (substitui a regra de 27/12)
- Decisão do Yuri: para todas as operações com juros previstos nas parcelas, o direito creditório entra pelo valor total e todos os juros ficam em "(-) Encargos NC/CCB", apropriados contra "Juros Recebidos" na periodicidade da operação (padrão mensal; SPE diária). Substitui "juros só no recebimento".
- Lançamentos novos: pagamento (D direito creditório / C encargos pelo total dos juros), apropriação contratual (D encargos / C juros recebidos), correção do índice nas pós-fixadas (D Juros a receber / C juros recebidos) e baixa no recebimento da parcela (restante dos encargos, direito creditório dos juros, receita já apropriada e correção). Os lançamentos de recebimento existentes não mudaram. Migração: 20261231140000.
- Posição em 23/12: direito creditório NC R$ 141.381.875,57 (igual ao valor total das parcelas em aberto + R$ 3.000.000,00 de diferença antiga já existente); (-) Encargos NC R$ 30.406.428,18; Juros a receber (correção) R$ 95.857,36; Juros Recebidos NC R$ 24.017.454,09 (antes R$ 19.145.226,95: os juros passaram a ser reconhecidos ao longo do tempo). Nenhum lançamento desbalanceado. Bancos inalterados.
- Operações com recebimento anterior ao pagamento registrado (ex.: CONTE-01, parcela recebida em 01/09 e operação paga em 01/12) tiveram o juros apropriado só a partir do pagamento; o total final é o mesmo.

## 23/12/2026 · Diferença de R$ 3.000.000,00 no direito creditório NC: explicada
- Não é erro de lançamento. Direito creditório NC (R$ 141.381.875,57) = valor total das parcelas em aberto (R$ 138.381.875,58) + R$ 5.000.000,00 da SPE-04 (conta corrente do cedente: integralizado pelo principal, sem juros previstos lançados) − R$ 2.000.000,00 da CONTE-01 (tranche 12 de R$ 2.000.000,00 ainda a pagar, então o fundo ainda não desembolsou).

## 23/12/2026 · Valor final do contrato, encargos e conta corrente do cedente
- Decisão do Yuri: nas operações em conta corrente do cedente (SPE-04) e nas com tranches ainda a pagar (CONTE-01), o direito creditório NC entra pelo valor final do contrato, os juros previstos ficam em "(-) Encargos" e o líquido se divide entre o banco (já desembolsado) e a "Conta Corrente Cedente" (a desembolsar). Os juros passam a ser apropriados também na operação em conta corrente.
- Posição em 23/12: direito creditório NC R$ 147.863.780,24 (igual às parcelas em aberto R$ 138.381.875,58 + SPE-04 R$ 9.481.904,67, com R$ 0,01 de arredondamento); (-) Encargos NC R$ 34.689.999,41; Conta Corrente Cedente R$ 2.760.000,00 (SPE-04 R$ 760.000,00 + CONTE-01 R$ 2.000.000,00); bancos inalterados; nenhum lançamento desbalanceado. Fica resolvida a pendência dos juros da CONTE-01 e da SPE-04. Migração: 20261231150000.

## 23/12/2026 · Juros da CONTE-01 e operações em tranches: início no primeiro desembolso
- Pedido do Yuri: a receita da CONTE-01 não pode aparecer na data da integralização completa. Ajuste: nas operações pagas em tranches, a apropriação e os juros previstos começam na data da primeira tranche paga (CONTE-01: 01/06/2026, antes era 01/12/2026, data em que a operação foi marcada como paga). Total de receita da CONTE-01 inalterado (R$ 1.569.501,34 = recebido); mudou só o mês de cada parte. Migração: 20261231160000.
- Resolvido na decisão seguinte: CONTE-01 só na baixa.

## 23/12/2026 · CONTE-01: receita só na baixa da cobrança
- Decisão do Yuri: a receita da CONTE-01 é contabilizada só no dia da baixa de cada cobrança, sem apropriação mensal. Nova opção de periodicidade "Só na baixa da cobrança" (disponível para qualquer operação); a CONTE-01 foi ligada nela. Os juros previstos continuam em "(-) Encargos" e são baixados por inteiro na baixa de cada parcela.
- Resultado: nenhuma apropriação na CONTE-01; receita de R$ 425.656,45 em 01/09 e R$ 1.143.844,89 em 01/12 (recebido). Saldos gerais inalterados (direito creditório NC R$ 147.863.780,24; encargos R$ 34.689.999,41; conta corrente do cedente R$ 2.760.000,00; juros recebidos NC R$ 24.267.993,72); nenhum lançamento desbalanceado. Migração: 20261231170000.

## 23/12/2026 · Apropriação sem recebimento só nas operações da SPE
- Decisão do Yuri: só as operações da SPE têm os juros apropriados antes do recebimento (diária). Todas as outras reconhecem a receita apenas na baixa da cobrança. O padrão passou a ser "só na baixa" (substitui o mensal); continua possível escolher outra periodicidade por operação. Operações futuras da SPE precisam ser ligadas em "Diária" no cartão da operação.
- Posição em 23/12: direito creditório NC R$ 147.863.780,24; (-) Encargos NC R$ 39.553.994,28; Juros a receber (correção, SPE) R$ 148.063,55; Conta Corrente Cedente R$ 2.760.000,00; Juros Recebidos NC R$ 19.403.998,85 (= R$ 18.756.911,51 recebidos + apropriado da SPE − devolução à Conte R$ 59.530,89). Nenhum lançamento desbalanceado. Migração: 20261231180000.

## 23/12/2026 · Boletos da conta Trio IP lançados e conciliados (20 linhas)
- Decisão do Yuri: ID Corretora = custo de escrituração (6 boletos, R$ 9.275,42); DARF 385 = PIS (menor valor) e COFINS (maior valor) (5 pares; saldo das contas PIS R$ 447,77 e COFINS R$ 2.755,47 = só estes lançamentos); Junta Comercial do Paraná = taxas de junta (3 boletos, R$ 807,60); Gestão Ideal = despesas diversas (Pix R$ 214,00).
- Criadas as contas 5.1.03.008 PIS e 5.1.03.009 COFINS e os eventos de pagamento correspondentes. Pagamentos avulsos criados e ligados às linhas do extrato; contabilidade regenerada, nenhum lançamento desbalanceado.
- Trio IP: razão R$ 2.846,07 x extrato R$ 2.845,64 (diferença R$ 0,43 = R$ 0,45 antigo − dois Pix de R$ 0,01 de 23/03 ainda sem lançamento). Migração: 20261231190000.

## 23/12/2026 · TAC da SCHON-01 e esclarecimento sobre as transações da JFK Corretora de Seguros
- Decisão do Yuri: o Pix de R$ 6.978,84 de 31/10/2025 (Celcoin) é a TAC da operação SCHON-01. Criados a conta 4.1.02.003 "Receita de TAC" e o evento "Recebimento de TAC"; lançamento criado e conciliado. Migração: 20261231200000.
- Esclarecimento do Yuri: as transações com a JFK Corretora de Seguros (Celcoin) são resgates e integralizações de debêntures da 1ª Emissão 4ª Série. Linhas ainda sem lançamento: Pix enviados de R$ 31.754,03 (11/07/2025), R$ 14.112,90 (10/09/2025) e R$ 6.324,95 (10/11/2025) e entrada de R$ 20.000,00 (17/12/2025). Faltam quantidade de debêntures, PU, rendimento e IR de cada uma (boletins) para registrar; não inventar.

## 23/12/2026 · Valorização da 5ª Emissão limitada ao valor contratual
- Decisão do Yuri: a valorização da 5ª Emissão - Série Única deve usar o valor contratual das parcelas da CONTE-01, não o valor recebido a mais. Valorização de 01/09: R$ 425.000,00 (era 425.656,45); de 01/12: R$ 1.085.000,00 (era 1.143.844,89). PU da série em 23/12: 1.091,589863 (era 1.094,692301). Resultado de dezembro: R$ 25.792,21 (era −R$ 33.052,68), antes de qualquer outra mudança.
- Aplicado só à 5ª Emissão. Outras séries ainda valorizam pelo recebido: CALURE-01 +R$ 250,00 (1ª-4), PADRAO-03 +R$ 848,89 e TANTAN-02 +R$ 0,03 (3ª). Pendente decidir se vale a mesma regra para todas. Migração: 20261231210000.

## 23/12/2026 · Pix de R$ 4.206,22 ao Ministério da Fazenda classificado como IR
- Decisão do Yuri: o pagamento de 17/12/2026 (Trio IP) passou do evento "A classificar" para "Recolhimento de IR retido". "Valores a classificar" zerou. IR retido a recolher passou de saldo credor R$ 2.402,53 para saldo devedor de R$ 1.803,69, ou seja, o IR pago já supera o retido registrado; ver pendência sobre R$ 11.101,59 pagos a menos em resgates (desconto futuro) e conferir se o tributo era IR de resgates.

## 23/12/2026 · Escrituração a pagar da Vault ajustada para R$ 10.735,00
- Pedido do Yuri (planilha de taxas): devemos R$ 10.735,00 de escrituração da Vault = SPE-01 R$ 2.500,00 + BRIGHT-01 R$ 1.920,00 + BRIGHT-02 R$ 2.805,00 + BRIGHT-03 R$ 3.510,00 (taxa = 0,1% do valor de aquisição de cada operação). As linhas do outro fundo da planilha não entram.
- Feito: escrituração informada nas 4 operações (provisões geradas pelo sistema, C "Escrituração e honorários a pagar" / D "Custo de escrituração") e um lançamento manual de R$ 15.565,53 em 23/12/2026 para reconhecer como despesa os pagamentos à escrituradora que não tinham provisão. Saldo credor da conta 2.1.01.002: R$ 10.735,00.
- Efeito no resultado: despesa de escrituração de R$ 26.300,53 no total (R$ 10.735,00 nos meses das operações e R$ 15.565,53 em dezembro/2026). Pendência: conferir se esses R$ 15.565,53 pertencem a competências anteriores; as datas das taxas na planilha (22/08, 07/12, 14/12) diferem das datas de início das operações BRIGHT no sistema.
- Confirmado pelo Yuri em 23/12/2026: o ajuste de R$ 15.565,53 permanece em dezembro/2026.

## 23/12/2026 · JFK Corretora de Seguros: comissões e integralização (Celcoin)
- Correção do Yuri: os três Pix enviados à JFK Corretora de Seguros (R$ 31.754,03 em 11/07/2025, R$ 14.112,90 em 10/09/2025 e R$ 6.324,95 em 10/11/2025; total R$ 52.191,88) são repasses/comissões, não resgates. Lançados como "Comissão de originação" (D Comissões de originação / C banco) e conciliados.
- A entrada de R$ 20.000,00 de 17/12/2025 é integralização da 1ª Emissão 4ª Série: criada subscrição de 20 debêntures a PU 1.000 (investidor JFK Corretora de Seguros) e conciliada. A subscrição de mesmo valor de 06/10/2026 (paga pela Trio IP) continua separada.
- Celcoin: nenhuma linha pendente; razão = extrato = R$ 50,31. Nenhum lançamento desbalanceado.

## 23/12/2026 · Crédito de IR baixado contra Resgates a pagar
- Pedido do Yuri: zerar o crédito de IR (diferença dos resgates, conta 1.1.09.003) contra Resgates a pagar (2.1.01.003). Lançamento manual de 23/12/2026: D 1.1.09.003 / C 2.1.01.003, R$ 11.101,59. Ambas as contas ficaram em R$ 0,00. O item de desconto futuro dos R$ 11.101,59 em resgates deixa de existir no razão. Nenhum lançamento desbalanceado.

## 23/12/2026 · Demais TAC reclassificadas para "Receita de TAC"
- Pedido do Yuri: os recebimentos de TAC que estavam em "Outras receitas" passam para a conta 4.1.02.003 "Receita de TAC". Reclassificados 6 recebimentos rotulados "TAC" (R$ 243.029,41: R$ 101.250,00 em 09/04/2025, R$ 33.750,00 em 08/07/2025, R$ 81.000,00 em 25/08/2025, R$ 9.000,00 e R$ 17.447,09 em 30/09/2025 e R$ 582,32 em 08/12/2026), trocando o evento para "Recebimento de TAC". Receita de TAC total: R$ 250.008,25 (inclui os R$ 6.978,84 da SCHON-01).
- Ficou em "Outras receitas" apenas R$ 2.000,00 de 05/12/2025 (DS Personalize), que não está rotulado como TAC; confirmar se também é TAC.
- Confirmado pelo Yuri em 23/12/2026: os R$ 2.000,00 de 05/12/2025 (DS Personalize) também são TAC e foram para "Receita de TAC". Receita de TAC total: R$ 252.008,25; "Outras receitas" ficou sem lançamentos.

## 23/12/2026 · Resultado mensal levado à 1ª Emissão - 4ª Série (março/2025 a novembro/2026)
- Pedido do Yuri: valorizar (resultado positivo) ou desvalorizar (negativo) a 1ª Emissão - 4ª Série no último dia de cada mês, pelo valor do resultado do mês, de março/2025 a novembro/2026, para zerar o resultado mensal.
- Feito por 21 lançamentos manuais (sem fonte, sobrevivem à regeneração): D Despesas 1ª Emissão - 4ª Série (5.1.02.001.04) / C Debêntures 1ª Emissão - 4ª Série (2.1.02.001.04) quando positivo; o inverso quando negativo. Líquido: R$ 686.914,49 de valorização. Resultado de cada mês até novembro/2026: R$ 0,00; dezembro/2026 fica em R$ 1.991,68 (não incluído). Passivo da série: R$ 6.702.443,33.
- Atenção: são lançamentos contábeis, não alteram o PU da série nem a posição dos investidores. Em março/2025 a série ainda não tinha debêntures integralizadas, então a desvalorização de R$ 22.500,00 deixou saldo devedor temporário no passivo da série. Se algum resultado mensal mudar depois (novos lançamentos ou ajustes), o mês deixa de ficar zerado e precisa de novo ajuste.

## 23/12/2026 · Balancete: Resultado (receitas − despesas) corrigido
- O PDF/CSV do balancete somava a conta redutora "(-) Descontos concedidos" (4.1.01.002, natureza D, grupo 4) como receita em vez de subtraí-la: o Resultado de 01/01 a 30/11/2026 saía R$ 9.063,00 (2 × R$ 4.531,50) quando o razão dá R$ 0,00. O sinal do Resultado agora vem do grupo (4 = saldo credor líquido, 5 = saldo devedor líquido), não da natureza da conta. Só o cálculo do rodapé "Resultado" mudou; os saldos por conta e o resumo já estavam certos. Não testado no navegador.

## 23/12/2026 · Valorização da 1ª Emissão - 4ª Série passa a refletir no PU
- Decisão do Yuri: a valorização/desvalorização mensal que zera o resultado deve aparecer no PU da série. Os 20 lançamentos manuais de abril/2025 a novembro/2026 foram removidos e substituídos por 20 PUs de fim de mês (`debenture_valuations`, 30/04/2025 a 30/11/2026), calculados um a um (secante + bisseção contra `_acct_sync`) até o resultado de cada mês fechar em R$ 0,00; o sistema gera os lançamentos `val:` sozinho. PU em 30/04/2025: 1.589,5468; em 30/11/2026: 1.552,6400 (partindo de 1.000,00). Nenhum ajuste de centavos foi necessário. Passivo da série inalterado (R$ 6.702.443,33).
- Março/2025 (desvalorização de R$ 22.500,00) continua como lançamento manual: ainda não havia debêntures integralizadas (a primeira é de 03/04/2025), então não há PU a mover.
- Dezembro/2026 fica de fora (resultado R$ 1.991,68) e o PU continua o de 30/11/2026. Se algum resultado mensal mudar depois (novos lançamentos, conciliações, ajustes), o mês deixa de fechar em zero e os PUs seguintes precisam ser recalculados.
- Efeito: o PU agora afeta o valor das posições e dos resgates futuros dessa série; o resgate de 17/09/2026 (457 debêntures, R$ 510.395,19) já estava pago e não muda.

## 2026-12-24 · Resgate com quantidade quebrada
- Causa do "Confira os valores informados": a prévia `partner_redemption_preview` recebia a quantidade como `bigint`, então o PostgREST recusava qualquer fração. A criação do resgate e o cálculo já aceitavam até 6 casas.
- Correção: a prévia passou a receber `numeric` (migração `20261231220000_partners_resgate_quantidade_fracionada.sql`, já aplicada). Grants: só `authenticated`.
- Verificado: o cálculo com 10,5 debêntures devolve valor bruto. Não testado: a tela no navegador.

## 2026-12-28 · Notas TANTAN-01, PADRAO-01 e PADRAO-02 em bullet; conta bancária no resgate
- O fluxo dessas 3 notas estava com principal diluído nas parcelas. Corrigido para bullet (como COMB-01): parcelas 1 a 7 só juros (`discount` = valor da parcela); a última parcela carrega o principal. O total de juros de cada nota não mudou. Contabilidade regenerada; resultado de mar/2025 a nov/2026 segue 0,00 e nenhum lançamento ficou desbalanceado.
- Efeito: os R$ 304.203,76 que tinham ido ao principal no recebimento de 28/12 passaram a Juros Recebidos NC.
- Novo resgate: campo "Conta bancária que paga". Com a conta, registra o pagamento na Tesouraria na data do resgate (movimenta o banco); sem conta, fica pendente como antes.
- Pendência: a tela de baixa permite editar principal e juros, mas grava só o total. A divisão digitada ainda não é usada na contabilidade. Os 3 resgates de 28/12 seguem sem pagamento registrado (pagar pela Tesouraria).

## 2026-12-29 · Conta bancária na integralização e no pagamento da operação
- Novas colunas `debenture_subscriptions.bank_account_id` e `operations.pay_account_id` e RPC `partner_set_pay_account(kind, ref, conta)` (só quem assina; recalcula a contabilidade). Migração `20261231230000_partners_conta_integralizacao_e_pagamento_operacao.sql`, já aplicada.
- O banco do lançamento segue esta ordem: extrato conciliado, depois a conta escolhida na tela, depois a conta padrão. Lançamentos existentes não mudam (nenhum tem conta escolhida).
- Telas: Nova integralização e Adicionar/editar posição (campo "Conta que recebe"); Registrar pagamento ao cedente e pagamento da operação na Tesouraria (campo "Conta que pagou").
- Não testado no navegador. Em edição, deixar o campo em branco não limpa a conta já escolhida.
