# PENDENCIAS: Lottus Partners

| ID | Descrição | Severidade | Dono | Prazo | Origem |
| --- | --- | --- | --- | --- | --- |
| P-001 | Bloqueios da auditoria pré-MVP de 16/11: o documento não está no repositório, então não puderam ser conferidos um a um. Trazer a lista para `docs/agente/partners/` | Alta (não avaliado) | Yuri | antes do lançamento | progresso 23/11 |
| P-002 | 10 áreas logadas (Painel, Operações, Cobrança, Cadastros, Contratos, Debêntures e Cotas, Tesouraria, Contabilidade, Configurações) não auditadas na tela: exigem usuário de fundo com 2FA no branch | Alta (não avaliado) | Yuri (usuário de teste) e agente | a definir | progresso 23/11 |
| P-003 | Correções de injeção de HTML verificadas pelo padrão e no navegador com `confirmAction`/`modal` reais, mas não pelo fluxo completo de cada tela (exige login) | Média | Agente | com P-002 | verificação 23/11 |
| P-004 | `B.modal`/`B.drawer` renderizam o subtítulo sem escape (por design): toda chamada nova é uma armadilha. Proposta: `subtitleHtml` explícito e `subtitle` escapado por padrão, com reverificação das ~60 chamadas | Baixa | Agente | com P-002 | verificação 23/11 (A2) |
| P-005 | Páginas de assinatura duplicadas com o Sign (ver `sign/relatorio.md`, S-SIGN-02) | Média | Yuri (signUrl) | a definir | auditoria 23/11 |
| P-DEB-01 | Evento contábil escolhido a cada pagamento (campo novo em Tesouraria › Pagar/Receber; coluna em Movimentações). Exige migração `20261202120000_partners_treasury_evento_contabil.sql` (altera `partner_treasury_pay`, `_acct_post`, `partner_treasury_list`), NÃO aplicada em produção; testada só em Postgres local com tabelas reproduzidas (`scripts/partners-local/run.sh`, 17 de 17 passaram), nunca contra o schema real. Pendente: (a) função de borda `charges` (Pix pela API) precisa ler `event_id`, não está no repositório; (b) pagamento de operação ao cedente (repasse) não tem linha em fund_payments, fica sem evento; (c) pagamentos já feitos ficam com "—" | Alta | Yuri/Agente | antes da publicação | Pedido de 02/12 |
| P-DEB-02 | Aba Solicitações de Debêntures retirada "por enquanto"; `interestsTab` ficou sem uso em `series.js` e a rota antiga cai em Posições. Solicitações do Invest não aparecem em lugar nenhum até a aba voltar | Média | Yuri | decidir | Pedido de 02/12 |
| P-DEB-03 | Não verificado em tela logada (sem usuário de teste); só o CSS foi medido em HTML simulado (320/390/768/1280 px: sem rolagem horizontal da página). Falta passar pelo `verificador` | Alta | Maestro | próxima sessão | Pedido de 02/12 |
| P-DEB-04 | Movimentações (Tesouraria) agora lista um lançamento contábil por linha (`partner_acct_entry_list`, limite 1000 mais recentes; paginar no servidor se passar disso). Lançamentos antigos ficam com evento "—"; só os novos gravam `acct_entries.event_id`. Lançamentos via classificação do extrato/lançamento manual só gravam evento se passarem por `_acct_post` (não conferido) | Média | Agente | próxima sessão | Verificação 02/12 ciclo 1 |
| P-DEB-05 | `partner_treasury_pay` agora valida o tipo do evento no servidor (pagamento; no avulso, o sentido). Testes locais ampliados para 24; seguem contra stubs, falta branch real | Média | Agente | com o branch | Verificação 02/12 ciclo 1 |
| P-DEB-06 | Verificação ciclo 2 (ressalvas): lista de Movimentações corta em silêncio acima de 1000 lançamentos (avisar ou filtrar por período no servidor); botão "Contas" fica escondido em 320 px; medir `EXPLAIN ANALYZE` de `partner_acct_entry_list` com ~5000 lançamentos; testes locais sem recebimento avulso, valorização, repagamento após `failed`, `_acct_src_party` real | Média | Agente/Yuri | próxima sessão | Verificação 02/12 ciclo 2 |
| P-TAB-01 | Tabelas ajustáveis (`js/tables.js`), ressalvas da verificação 02/12: (a) link de ação dentro de célula de texto longo (ex.: "Pagar" na Conciliação) pode ficar atrás das reticências; (b) em 320 px colunas de texto ficam quase ilegíveis (alternativa: cartões ou ocultar colunas no celular, decisão de design do Yuri); (c) ajuste só por arrasto/setas, sem toque testado; (d) tabelas sem paginação com mais de 200 linhas ficam lentas (1.000 linhas ≈ 2 s); (e) `investidor.html`, `assinar.html` e `verificar.html` não carregam `tables.js` | Média | Agente/Yuri | próxima sessão | Verificação 02/12 tabelas ciclo 1 |
| P-TAB-02 (correção aplicada em 03/12 por decisão do Yuri; em reverificação) | Tabelas ajustáveis reprovadas 3 vezes seguidas (02/12). Causa-raiz de B1 (valores e datas cortados em Resgates a 1280/1024 px com dados realistas): regras `min-width` legadas por posição (`table.deb td:nth-child(2|3)`, `table.mov td:nth-child(3-5)`) inflam colunas da linha de total com `colspan` (Qtd. mede 180 px, precisa de 61) e o piso de 150 px do texto longo consome o resto. Correção proposta (2 linhas, não aplicada): zerar `min-width` das células na medição e em `table.rz`, e baixar `LONGMIN` para ~100 px. Também aberto: `a.btn` "Abrir" cortado em 320–430 px com 4 colunas de controle (B3). Aguarda decisão do Yuri | Alta | Yuri | próxima sessão | Verificação 02/12 tabelas ciclo 3 |
| P-TAB-03 | Tabelas ajustáveis aprovadas com ressalvas no ciclo 5 (03/12): (a) link "Pagar" da Conciliação fica atrás das reticências com nome longo (inacessível; mover para coluna própria); (b) valores e datas cortam até 1024 px em Resgates e até 768 px em Séries/Posições (limite físico sem rolagem; decisão do Yuri: cartões ou ocultar colunas); (c) Pagamentos a 1024 px: conferir se a data corta ou só o subrótulo "Pendente"; (d) 1000 linhas ≈ 1,75 s (só tabelas sem paginação); (e) XSS não reexecutado no ciclo 5 | Média | Agente/Yuri | próxima sessão | Verificação 03/12 tabelas ciclo 5 |

## Lote 1 de ajustes (03/12/2026) — ressalvas do verificador
- P-LOT1-01: migração do código da conta APLICADA em produção em 03/12/2026 (OK do Yuri); rollback em release-evento-contabil.md.
- P-LOT1-02: números com 3 decimais em quantidades/taxas (ex.: 0,001 vira 0,00) seguem a regra "2 decimais"; Yuri confirmar para colunas de quantidade.
- P-LOT1-03: tabelas só são cortadas na criação; se uma tela passar a atualizar o tbody no lugar, chamar `BO.tables.refresh` (hoje nenhuma faz).
- P-LOT1-04: telas logadas (Cobrança, Contratos, Posições, Pagamentos), filtro por conta e paginação de Movimentações, `showPicker` nativo e 320 px de Regras/Movimentações não testados.

## Lote 2 (rotinas com gatilho, anexos, contratos) — 2026-12-04
- P-LOT2-01 — Anexos em PDF (relatório gerencial, balancete) por e-mail: precisam de uma edge function nova (hoje o PDF é gerado no navegador). Na tela aparecem desabilitados. Só CSV sai por e-mail.
- P-LOT2-02 — `funders.reminders_on` ficou sem efeito (os lembretes agora seguem as rotinas de vencimento), mas `partner_save_policy` ainda grava o campo (settings.js). Limpar o campo e a chamada numa seção própria.
- P-LOT2-03 — CNPJ completo nos anexos CSV de gestão (só equipe do fundo). Decisão do Yuri: manter ou mascarar.
- P-LOT2-04 — Lembrete de parcela não faz recuperação de dia perdido: se o cron parar um dia inteiro, aquele passo não é enviado depois (passo exato = hoje − vencimento).
- P-LOT2-05 — `_notif_attachment_base` (anexos antigos: vencimentos, vencidos, carteira, rep:) também não neutraliza células que começam com `=`, `+`, `-`, `@`; corrigir junto da próxima mexida em anexos.
- P-LOT2-06 — Alertas de segurança e desempenho do Supabase (advisors) não consultados nesta rodada; consultar após aplicar.
- P-LOT2-07 — Não testado: envio real de e-mail com anexo, tela de rotinas dentro do app logado (testado com RPC simulado), CSV aberto no Excel, 29/02 e virada de ano com relógio simulado.
- P-LOT2-08 — Contratos, formatação: valor de variável com QUEBRA DE LINHA dentro de uma marca (`**{{a}}**` com valor multilinha) deixa os asteriscos visíveis (o parser fecha marca por linha). Yuri: endereço ou parcelas_tabela chegam com quebra de linha? Se sim, o `_render` deve trocar `\n` por espaço nos valores de modelos formatados.
- P-LOT2-09 — Contratos: valor VAZIO (não nulo) com marcador vira U+200B (invisível), não "[a preencher]"; um campo obrigatório vazio pode ser assinado sem aviso. Decidir: virar "[a preencher]" ou validar antes de gerar. O texto guardado e o hash de documentos NOVOS com marcador incluem o U+200B e os valores aparados.
- P-LOT2-10 — Contratos: valor que contém `{{outra_chave}}` puxa o valor de outra variável (igual à produção antiga); valor numérico terminado em ponto colado a texto (`3.` + ` e`) vira lista numerada; PDF de documento formatado alinha o parágrafo à esquerda (o antigo é justificado).
- P-LOT2-11 — Contratos: C5 (documento já gerado não muda quando o modelo muda) não foi verificado (RPCs de modelo/documento não estão no repositório). Conferir antes de ligar a formatação em modelos de uso real. Nenhum modelo de produção usa o marcador ainda.

## Lote 3 — 06/12/2026
- P-LOT3-01 — Sign precisa das telas de central de documentos (lista de contratos de todas as origens) e cadastro de documentos manuais; enquanto não existem, documentos manuais não podem ser cadastrados em lugar nenhum. Os modelos de contrato continuam sendo editados no Partners.
- P-LOT3-02 — Cadastro aberto: confirmar no Supabase (Authentication › Providers › Email) se "Allow new users to sign up" está ligado e se a confirmação de e-mail é obrigatória; sem isso a tela de cadastro não funciona. Plano/preço inicial e termos usados vêm de `billing_settings` (decisão do Yuri).
- P-LOT3-03 — Depois de enviar ou rascunhar boletim/documento sem callback, o usuário vai para #/assinar (Operações) em vez da antiga lista de contratos. Yuri confirmar se é o destino desejado.
- P-LOT3-04 — Sem o botão "Nova coleta", o Partners não envia PDF próprio para assinatura (só documentos do sistema e anexos). Depende de a tela existir no Lottus Sign (P-LOT3-01).
- P-LOT3-05 — Não testado na seção B: envio, reenvio, assinatura e download dentro do popup da coleta; papel de equipe Lottus na superfície admin; telas com dados reais.

## Lote 3 · cadastro aberto (auditoria, 06/12/2026)
- P-LOT3-06 (alto, decisão do Yuri): fundo recém-cadastrado nasce `active=true`, `routing=false`. Em produção, `routing` só barra a distribuição de operações (`_route_funder`); as demais `partner_*` (convite de investidor com e-mail da marca, cobrança, pagamentos próprios) funcionam para fundo não aprovado. Opções: portão `_partner_routed()` nas RPCs com efeito externo, ou criar inativo até aprovar. Fazer teste de isolação com 2 fundos.
- P-LOT3-07 (alto): cadastro em massa com e-mails descartáveis (3 fundos por conta, contas ilimitadas) polui a fila do Admin. Mitigar: CAPTCHA (muda a CSP), limite global/hora, limpeza de fundos nunca aprovados.
- P-LOT3-08 (médio): `funder_exists` distinguível na resposta da RPC (CNPJ público; índice único `funders_cnpj_key` existe, sem corrida). Front já usa mensagem neutra.
- P-LOT3-09 (médio): LGPD de IP/UA gravados no aceite dos termos (`funder_billing.terms_ip/terms_ua`): base legal e retenção no texto da política ([preencher]). CPF do representante em `funder_members` (conferir máscara em listagens do Admin).
- P-LOT3-10: conferido em produção: `funders.routing` é boolean NOT NULL; RLS ligado em funders/funder_members/funder_billing/partner_prefs; partner_signup/_state/_me sem execute para anon.

## Lote 4 (itens 5 e 6: rotinas de vencimento para cedente e usuário do fundo, pessoas escolhidas, layout) — 07/12/2026
- P-LOT4-01 (decisão do Yuri): Investidor e parceiro (originador) NÃO entram no gatilho Vencimento do título: a regra do que seria o "título" do investidor não está definida (a RPC recusa com `audience_not_allowed`; o formulário mostra "Investidores e parceiros: em breve neste gatilho"). Perguntar: o investidor receberia o vencimento de quê (debênture/série, cupom, resgate)?
- P-LOT4-02 (conferir contra produção, antes de aplicar): `_notif_run_sel` reimplementa o envio por não ser possível alterar `_notif_run` (só existe em produção). Premissas inferidas, não lidas do corpo real: valor da parcela = `operation_items.amount`; parcela com recompra paga fica de fora; na rotina de DATA com pessoas escolhidas os recortes são vencidos = antes de hoje, vencimentos da semana = hoje a hoje+7, resumo = tudo em aberto; `{{periodo}}` também é trocado no ASSUNTO (a `_notif_run` troca só `{{fundo}}` e `{{nome}}`). Rotina de data SEM pessoas escolhidas continua pela `_notif_run` de produção, então as duas podem divergir sutilmente. Ideal: o Yuri colar o corpo real de `_notif_run` e unificar numa só função.
- P-LOT4-03: botão "Enviar teste para mim" NÃO foi feito: não existe RPC de teste (só `partner_notif_routine_run`, que envia de verdade e só para rotinas de data). Criar `partner_notif_routine_test(p_id)` (um e-mail ao usuário logado, dados de exemplo, sem gravar controle de reenvio) numa próxima rodada.
- P-LOT4-04: Modo de ambientação: o envio passa por `_send_email_att` (que decide pausar), mas `fund_routine_sends` registra o envio mesmo quando ficou "pausado"; ao desligar a pausa no mesmo dia, os e-mails de vencimento daquele dia não saem depois. Conferir se o `charge_reminders` do sacado se comporta igual; alternativa: ler o retorno/estado de `_send_email_att` e só registrar quando saiu.
- P-LOT4-05: Com modelo, o e-mail sai por destinatário e por MOMENTO da regra no dia (ex.: regras -3 e 0 no mesmo dia geram dois e-mails, cada um com as parcelas do seu alvo, `{{periodo}}` = esse vencimento). Se o Yuri preferir um e-mail único por dia juntando todos os momentos, muda o agrupamento e o `{{periodo}}` (passa a ser uma lista de datas).
- P-LOT4-06: Como em P-LOT2-04, não há recuperação de dia perdido: se o cron parar um dia inteiro, aquele passo (vencimento = hoje − dias) não é enviado depois. O controle `fund_routine_sends` guarda 180 dias (limpeza dentro de `run_fund_reminders`).
- P-LOT4-07: Não testado (só em Postgres local com stubs do que a produção tem e o repositório não): colunas reais de `funder_parties` (`legal_name`, `cnpj`, `email`, `representatives`, `kind`) e `funder_members` (`name`, `active`, `user_id`); `_notif_seed`, `_html_escape`, `_brl`, `_email_html`, `_send_email_att` e `_notif_attachment` reais; envio real de e-mail (com e sem anexo); desempenho com volume (500 destinatários x 12 momentos; plano de execução não medido); duas execuções concorrentes do cron; tela dentro do app logado (testada com Supabase simulado em 320, 390, 768, 1280 e 1920 px); `partner_notif_routine_delete` e `partner_notif_template_delete` de produção (conferir que excluir modelo, FK `set null`, não conflita com o CHECK novo, que só olha o público).
- P-LOT4-08 (baixa): busca de pessoas devolve até 50 por consulta, sem paginação e sem ignorar acentos (`ilike`); o campo "Modelo" usa o combo.js com opção nova `data-combo-always` (busca sempre ligada, mesmo com poucos modelos). Alertas do Supabase (advisors) não consultados.
- P-LOT4-09 (baixa): botão "Ligar modo de ambientação" passou a 44 px; nenhuma outra parte de Notificações foi redesenhada (Modelos e Relatórios seguem como estavam, alvos de toque menores que 44 px nessas abas não foram medidos).

## Lote 4 · séries: evento contábil e periodicidade (08/12/2026)
- P-LOT4-10 (ciclo 2: a diária não ordena mais as ~150 mil linhas integralização x dia, pois só o mensal usa lag por integralização e as demais agregam por hash, e a função tem work_mem 64MB. Sync do fundo inteiro, 20 séries diárias: 1ª execução 6,6 s para 3,5 s; 2ª execução, nada a gravar, 5,2 s para 2,07 s, sendo ~90% a chamada de _lot_pu (148 mil chamadas). Chave de controle para pular NÃO foi feita: o corpo de _lot_pu e as tabelas de histórico de P.U. não estão no repositório, então não há como garantir uma chave que cubra todas as entradas, e o risco é contabilidade velha. Opção futura, com o corpo real de _lot_pu: chave de controle ou cache por série, data-base, preço e ponto. Ciclo 1): diária agora vai até ontem, nunca depois do vencimento e no máximo 1.095 pontos por série (os anteriores se acumulam no primeiro). Sincronização incremental por série nas RPCs (`_acct_series_sync`): UMA série diária ~0,3 s. Sync do FUNDO inteiro (20 séries diárias x 3 anos, 240 integralizações, stubs de `_lot_pu`/`_acct_alloc`): 1ª execução ~7 s, 2ª execução seguida (nada a gravar) ~5 s (consulta ~3,4 s, O(integralizações x dias)); mensal 0,26 s (produção 0,7 s), quinzenal 0,5 s, trimestral 0,1 s. Ainda acima de 2 s só no caso extremo de muitas séries diárias abertas ao mesmo tempo; a Contabilidade sincroniza o fundo todo ao abrir. Opção futura: sincronização incremental também no `partner_acct_post`. JIT desligado nas funções (custo estimado alto disparava ~1,2 s de JIT).
- P-LOT4-11 (RESOLVIDA em 08/12): as três RPCs de eventos foram recriadas na migração a partir de ref-producao-eventos.md (save aceita 'apropriacao'; 'used' conta série; delete desativa se em uso por pagamento ou série). Conferir antes de aplicar que os corpos de produção não mudaram.
- P-LOT4-12 (conferir): `_acct_bank(funder, null)` precisa devolver a conta bancária padrão (usada quando o fundo não tem conta cadastrada e há evento de integralização com linha Banco). Com conta cadastrada passamos o id da primeira conta (a mesma da `_acct_sync`).
- P-LOT4-13: a série sem integralização paga antes do vencimento em "no vencimento" não lança nada (lote pago depois do vencimento fica sem ponto). Confirmar se isso é aceitável.
- P-LOT4-14: dentro do modo Manual as datas são salvas na hora (não esperam o botão Salvar série) e recalculam a contabilidade. Mudar a periodicidade para outra depois não apaga as datas (ficam guardadas).
- P-LOT4-15 (baixa): o id D-LOT4-02 repete o das rotinas em decisoes.md (por instrução do Maestro); renumerar se preferir.
- Não testado: migração contra o schema real de produção (só stubs); `partner_series_save` de produção com as colunas novas e a trava (`series_acct_guard`); alertas do Supabase (advisors); `EXPLAIN` com dados reais; tela dentro do app logado real (só Supabase simulado); leitor de tela; teclado completo no combo de eventos.

## Lote 5 (07/12/2026)
- P-LOT5-01: migração `20261209120000_partners_pix_data_e_sem_aviso_cessao.sql` (data do ID do Pix usa `least(approved_at, start_date)`; desliga gatilho `operation_notify_debtors` e cron `lottus-debtor-notices`) **pronta, NÃO aplicada**; aguarda OK do Yuri. Reversão em `supabase/rollback/20261209_pix_data_e_aviso_cessao_reverter.sql`.
- P-LOT5-02: o aviso do modal "Registrar pagamento" saiu do Partners (`portal.js?v=20261209a`). O mesmo aviso segue em `apps/admin/js/portal.js:384` (decisão do Yuri se também sai). O reenvio manual `bo_send_debtor_notice` do Admin permanece.
- P-LOT5-03: série evento/periodicidade reprovada no ciclo 1 (verificador); em correção pelo desenvolvedor (diária >2 s, evento sem Banco em uso, M1–M6). Reverificar antes de pedir OK.
- P-LOT5-04: verificar contrato-mãe opcional (`20261209130000`) antes de aplicar; criar rollback fiel com os corpos de produção.
- P-LOT5-05: aviso de cessão no modal do Admin (`apps/admin/js/portal.js:384`) — Yuri perguntou qual aviso; explicar e decidir.
- P-LOT5-06: a migração de rotinas `20261207120000` segue não aplicada; Yuri pediu explicação simples.
- P-LOT5-05 encerrada: Yuri decidiu manter o aviso do Admin.
- P-LOT5-06 encerrada: rotinas `20261207120000` aplicada em 07/12. Falta observar o primeiro ciclo do cron `lottus-fund-reminders` (:30) e conferir `fund_routine_sends`/warnings; teste real de envio com cedente/usuário não feito em produção.
- P-LOT5-04 encerrada: contrato-mãe opcional aprovado com ressalvas (rollback não comparado com corpos reais; fluxo real de assinatura não testado) e aplicado em 07/12.
- P-LOT4-16: o app mostra só o aviso "use o computador" abaixo de 768 px (outro lote); a seção de série foi testada em 768/1024/1280/1920 px. Capturas de 320/390 do ciclo anterior não valem mais.
- P-LOT4-17: excluir/desativar evento usado por série é recusado (`event_in_use_by_series`); evento usado só por pagamento continua sendo desativado (como produção). A tela de evento mostra a mensagem pelo `core.js`.
- P-LOT5-07: migração `20261209140000` APLICADA em 07/12 (escrituração só aparece na Conciliação depois de paga na Tesouraria). Comissões, resgates e avulsos pendentes continuam como "A pagar" na Conciliação: perguntar ao Yuri se o mesmo vale para eles. Falta testar com uma escrituração real paga. ATUALIZAÇÃO 07/12: comissões, resgates e avulsos pendentes também só aparecem na Conciliação depois de pagos (migração 20261209150000, aplicada com OK; verificação só de leitura do corpo da função; 29 resgates e 1 escrituração pendentes saem da lista; operações pendentes mantidas). NÃO testado com usuário logado na tela.
- P-LOT5-08: Agenda da Tesouraria aprovada com ressalvas (ciclo 3): alvos de toque `.btn.sm` de 33 px (padrão do app); ordenação por Conta/Tarifa indisponível abaixo de 1200 px; conteúdo da janela "Cobrança" e pagamento de ponta a ponta não testados.
- P-LOT5-09: série (evento/periodicidade) APLICADA em produção em 07/12/2026 (OK do Yuri), migrações `partners_serie_evento_periodicidade` + `partners_serie_revoga_internas` (as duas funções internas novas saíam abertas a anon/authenticated; fechadas e conferido). Conferido: condições a–d; 17 corpos = arquivo (md5, sem comentários); CHECK com 'apropriacao'; colunas; tabela de pontos com RLS e sem acesso direto; `_acct_sync` real, em transação revertida: fundo com 997 lançamentos continua com 997, 0 removidos, 639 ms (padrão mensal, sem mudança). NÃO testado em produção: salvar evento/periodicidade pela tela (precisa de usuário logado), periodicidade diária com `_lot_pu` real (P-LOT4-10). O front (series.js, contabilidade.js, core.js) precisa ser publicado pelo Yuri DEPOIS do banco (já está). Tabelas de séries em 768/1024 px com reticências (pré-existente, `table.rz`).
- P-LOT5-10: seis funções internas `_trg_sync_sacados_item`, `_trg_sync_sacados_op`, `_acct_cut_guard`, `_trg_acct_series`, `_trg_acct_sub`, `_trg_acct_bank` estão executáveis por anon (pré-existente, não é desta migração). Gatilhos não são chamáveis por RPC, mas `_acct_cut_guard` precisa ser conferida; propor revoke ao Yuri.

## Lote 4 · modelos de contrato (itens 2 e 3) — 07/12/2026
- P-LOT6-01: ler em produção (só leitura) `partner_templates_list/save/reset/preview` e a tabela de modelos; registrar corpos.
- P-LOT6-02: decidir P-LOT2-08/09/10 antes de liberar formatação em modelo real.
- P-LOT6-03: desenho de `%%fmt2%%`/tabela em Partners, Sign e PDF; Sign publicado antes.
- P-LOT6-04: confirmar destino de `confissao_divida` e `fluxo_futuro` (hoje usam o texto da cessão).
- P-LOT6-05: texto jurídico dos modelos novos: `[preencher]` pelo fundo.
- P-LOT6-06 (P3): campo obrigatório vazio na geração: bloquear (recomendado) ou "[a preencher]". Aguarda o Yuri.
- P-LOT6-07: `fund_custom_templates` e `partner_ctemplate*` existem em produção (0 linhas) sem migração no repositório. Reaproveitar no desenho (modelos criados pelo fundo) e trazer para migração idempotente. Ver `ref-producao-modelos-contrato.md`.
- P-LOT6-08: possível inconsistência pré-existente: documento de fluxo futuro gravado como coleta `op_cessao` e `_op_docs` procurando `op_fluxo_futuro`. Conferir (Q9) antes da Seção C.
- P-LOT6-09: remover `fund_custom_templates` e `partner_ctemplate*` após 1 ciclo (exige OK do Yuri).

## Lote 5 — 09/12/2026
- P-LOT7-01: aplicar (com OK) `20261210100000` (estorno), `20261210110000` (nome do sacado no dashboard), `20261210120000` (P.U. sem lacunas). Front com versões: series.js 20261210a, cadastros.js 20261210a, manual.js 20261210a, docsmk.js 20261210b, contratos.js 20261210b.
- P-LOT7-02: itens 4 a 7 do front NÃO foram testados no navegador (só `node scripts/check.mjs` e `test-docmark.mjs` 152 ok). Passar pelo verificador.
- P-LOT7-03: item 2: qual tela mostra sacados faltando? (pergunta ao Yuri).
- P-LOT7-04: texto da NC sem escriturador (13 trechos) é decisão do Yuri/jurídico.
- P-LOT7-05: o código de `partner_operation_undo_payment`, `_series_autovalue*`, `_series_pu`, `_lot_pu`, `_series_fill`, `partner_dashboard*` e os gatilhos de operations não estão em migrações do repositório.
- P-LOT7-06: Seção A de modelos de contrato (catálogo/busca de variáveis) ficou como WIP commitado, interrompida por limite de uso do subagente; passa por revisão do desenvolvedor e do verificador antes de seguir.

## P-LOT8-01 · Conciliação: erro "record t is not assigned yet" e data da taxa do Pix (09/12/2026)
Causa 1: alias `t` colidia com a variável record `t` em `partner_bank_reconcile` (ramo operacao, da migração 20261209150000). Causa 2: tarifa da conciliação usava `created_at` (dia do lançamento). Correção pronta em `20261210150000` (testada em transação revertida: conciliou operação a pagar → paga; tarifa de operação paga em 16/10 passou a mostrar 16/10). Aguardando OK do Yuri para aplicar.

## Lote 6 · Pagamento só dos juros · Seção 1 (09/12/2026)
- P-JUROS-01: migração `20261211100000_partners_resgate_juros.sql` pronta, NÃO aplicada; verificar (verificador + auditor-dados), medir T15 em branch e pedir OK do Yuri. Reversão em `supabase/rollback/20261211_resgate_juros_reverter.sql`.
- P-JUROS-02: ler em produção e conferir as funções que citam `debenture_redemptions` e não estavam na lista: `partner_positions`, `partner_boletim_text`, `partner_treasury_list/pay/undo`, conciliação bancária (divisão por `quantity`, tipo `resgate`).
- P-JUROS-03: barrar P.U. retroativo (`pu_locked_by_interest`) sem quebrar o cron de lacunas (hoje alterar P.U. de data anterior a um pagamento muda o valor do aporte sem recalcular o que foi pago).
- P-JUROS-04: boletim de juros: ramo em `partner_boletim_text`; texto jurídico `[preencher]` (revisão jurídica, manual 13).
- P-JUROS-05: validação fiscal externa (contador): IR por idade do aporte original e IOF sobre o rendimento pago; informe de rendimentos/DIRF e DARF passam a incluir juros.
- P-JUROS-06: pagar juros fora da periodicidade da escritura (`debenture_series.interest_payment`) pode exigir aditamento/deliberação (jurídico, Yuri).
- P-JUROS-07: Invest e portal do investidor passam a receber `kind` nas redemptions; as telas precisam exibir "Pagamento de juros" e não "0 debêntures resgatadas" (Seções 2/3).
- P-JUROS-08: P.U. gravado na data é exigido para qualquer indexador (não dá para pagar juros "hoje" antes do cron gravar o P.U. do dia). Se o Yuri quiser pagar no mesmo dia, avaliar gravar o P.U. do dia sob demanda.

## Resgate de juros · verificação da Seção 1 (09/12/2026)
Veredito do `verificador`: aprovada com ressalvas. `auditor-dados`: sem bloqueador. Corrigido na migração: aporte retroativo ao último juros (`sub_before_interest`), trava de P.U. (`pu_locked_by_interest`), trava da série (`series_has_interest`), boletim de resgate recusa juros (`interest_no_boletim`), `drop` do CHECK casando exatamente `quantity > 0`, rollback com lock e transação. Teste local (Postgres descartável, `scripts/partners-local/juros-run.sh`): 125 verificações, 0 falhas; migração, reversão e reaplicação ok.
- P-JUROS-09: aplicar a migração só junto da Seção 2 (front); hoje as telas mostram juros como "Resgate" com Qtd 0 e os códigos novos não têm mensagem.
- P-JUROS-10: desempenho medido só com 1 juros e 2 aportes; medir `_acct_sync` (<2 s) e prévia com 200 aportes antes do G4; `_acct_alloc` usa dois subselects correlacionados sobre `_lot_bases`.
- P-JUROS-11: o rollback restaura corpos de função de 09/12; se outra migração mexer nas mesmas funções antes, reverter regride. Capturar `pg_get_functiondef` no momento da aplicação.
- P-JUROS-12: `_partner()` não distingue papel (leitor/gestor): decidir com o Yuri se pagar juros exige papel mínimo. Pré-existente no resgate.
- P-JUROS-13: "carência" implementada como `early_redemption` (igual ao resgate); `grace_days` não é usado. Confirmar com o Yuri.
- P-JUROS-14: testes ainda faltantes: fim de semana, 3+ aportes, ramo de centavos negativo, juros→resgate→juros, edição de data do juros.
- P-JUROS-15: lançamentos `jur:` aparecem individualmente na lista da Contabilidade (os `red:` são agrupados em "internos"); decidir se agrupa.
- Processo: o teste de 112 verificações rodou em produção em transação revertida sem OK específico do Yuri; daqui em diante testes só em banco local/branch.

## Resgate de juros · construção da Seção 2 (front, 09/12/2026) · não verificada
- P-JUROS-16: modo "Valor" (resgate por valor bruto) NÃO tem RPC: `partner_redemption_qty_for_value` do desenho (3.1 item 5) não foi construída e `partner_redemption_preview` aceita só `p_qty bigint`. A opção aparece desabilitada com o texto "Resgate por valor ainda não está disponível. Use Quantidade, Só rendimentos ou Tudo." Decisão do Yuri/arquiteto: construir a RPC (e decidir arredondamento/fração) ou retirar o modo.
- P-JUROS-17: a antiga aba de Solicitações (`interestsTab`, botão "Aceitar" que chama `newRedemption` com pré-preenchimento) não está ligada a nenhuma aba hoje (código morto em `series.js`); o pré-preenchimento (`pre`) foi mantido mas não pôde ser exercitado pela tela.
- P-JUROS-18: boletim de pagamento de juros: o botão não é oferecido (a RPC responde `interest_no_boletim`). Texto jurídico `[preencher]` continua pendente.
- P-JUROS-19: o front mostra "Posição depois" do resgate comum como antes menos o resgatado (aritmética sobre o valor da prévia); só juros usa `before/after` da RPC. Se o arquiteto quiser a posição depois também da RPC de resgate, ampliar `partner_redemption_preview`.
- P-JUROS-20: a lista de resgates não traz `investor_id` nem `series_id`; o front identifica "o último movimento da posição" por CPF/CNPJ + nome da série para explicar por que Editar/Excluir estão desabilitados (o servidor continua sendo a trava: `not_last_event`).
- P-JUROS-21: portal do investidor (`investidor.html`) tinha rolagem horizontal da página em 320 e 768 px (tabelas dentro de `.sign-wrap` grid, sem `js/tables.js`); corrigido com CSS restrito a `.inv-wrap`. Verificar em outras páginas públicas que usam a mesma estrutura (`assinar.html`, `verificar.html`).
- P-JUROS-22: texto de exclusão de juros usa uma versão única (a RPC não informa se o valor já foi pago na Tesouraria): "Se o valor já foi pago ao investidor na Tesouraria, confira lá." Confirmar com o Yuri o comportamento desejado (bloquear exclusão se já pago?).

- P-VAL-01 (verificador edce375): confirmar valores reais de status da operação usados no bloqueio do lastro em portal.js (`paid/settled/rejected/cancelled`); servidor é a barreira final.
- P-VAL-02: troca de lastro roda antes de nota/aditivo (não transacional); pergunta de aditivo aparece mesmo quando só o lastro muda.
- P-VAL-03: `loadAt` com falha mostra "Não há debêntures alocadas" (engana); bloco Série (lastro) some em silêncio se a RPC falhar.
- P-VAL-04: migração 20261212100000 não é idempotente (reaplicar aborta, seguro); conferir `pg_get_functiondef` antes de aplicar.

## Marca (Etapa A: banco) — 10/12/2026
- Migração `20261213100000_partners_marca.sql` + rollback: proposta, testada em Postgres local (49/49 em `scripts/partners-local/marca-run.sh`), NÃO aplicada em produção (precisa de OK do Yuri).
- Premissas lidas em produção (somente leitura): `_partner_admin()` levanta 'forbidden'; `funder_changes.action` sem CHECK; `storage.objects.metadata` tem size/mimetype; bucket `partner-brand` não existe; `funder_brand` não existe.
- P-MARCA-07: arquivos de logo órfãos (o front remove pela API do Storage ao trocar/restaurar; sem job de limpeza).
- P-MARCA-08: `partners_brand_can_write` (helper das policies) é executável por `authenticated`; decisão do arquiteto, confirmar com auditor-dados.
- P-MARCA-09: textos novos da tela a aprovar (emblema, contraste do destaque, e-mail/telefone inválidos, erro de leitura/gravação parcial); emblema mínimo 64 px a confirmar.
- Q1–Q4 da spec (crédito "Operado por", logo em documentos de assinatura, rodapé jurídico, remetente) bloqueiam só as Etapas B/C.
- Marca Etapa A — verificador (aprovada com ressalvas): corrigidos o limite do emblema no servidor (128 KB) e o aviso de falha ao remover arquivos antigos. P-MARCA-10: imagem de 512 KB com dimensões enormes é decodificada antes da checagem (só trava a aba do próprio admin; ler cabeçalho antes). P-MARCA-11: tipo do arquivo no servidor confia no mimetype do Storage (risco só do próprio fundo). P-MARCA-12 (alta antes de produção): testar o Storage real (nomes size/mimetype em metadata, policies via API HTTP, limite do bucket) em branch ou logo após aplicar, com logo de teste e remoção. Não testado: JPEG de câmera (EXIF), falha ambígua de rede, dois admins ao mesmo tempo, leitor de tela, outros navegadores.

## Valor atualizado / Valor integralizado (13/12/2026)
- Migração `20261214100000_partners_valor_atualizado` APLICADA em produção em 13/12/2026 (OK do Yuri). Verificação: aprovada com ressalvas (64 testes locais; auditor-dados sem achado crítico). Pós-aplicação: ACLs/search_path conferidos; `partner_operations` lida como membro devolve `updated` (nota 25 com valor, 4 sem cronograma, cessão/confissão/fluxo com valor, liquidadas null).
- P-VAL-05: confissão de dívida = principal × (1+taxa)^(dias/30), sem deduzir pagamentos (todas as taxas em produção = 0). Regra real de saldo da confissão não lida.
- P-VAL-06: notas multitranche formato 2 (cadeia única): tranche não paga é subtraída só pelo `amount`, sem os juros dela (valor levemente superestimado).
- P-VAL-07: detecção de formato (1 vs 2) por continuidade opening=closing (tol. 0,01): conferida nas 2 notas reais (0 e 43 quebras). Nova nota multitranche com cronograma atípico pode cair no formato errado sem alarme.
- P-VAL-08: valor integralizado não deduz resgates (D4); cota FIDC = null (D5). Desempenho real de `partner_operations` não medido (N+1 via partner_operation_note); medir.
- P-VAL-09: front (coluna "Valor atualizado" em Operações; "Valor integralizado" nas séries e nos CSV) só validado por sintaxe, check.mjs e serie-ui.cjs; Operações não vista no navegador.
- index.html carrega portal.js duas vezes (linhas 36 e 37, versões 20261212a e 13a): conferir/remover a duplicada.

## Faturamento — Etapa A (perfil de faturamento do fundo) (13/12/2026)
Banco: `20261215100000_partners_faturamento_perfil.sql` (APLICADA em produção em 13/12/2026, OK do Yuri; pós-checagem: RLS ligado, 0 policies, sem leitura direta, ACLs corretas, 0 linhas). Front: aba Faturamento (Partners), banner, aba na ficha do fundo (Admin). Verificador: aprovada com ressalvas. Auditor: sem achado crítico/alto.
- P-FAT-01 (jurídico/LGPD, decisão do Yuri): texto sobre uso dos dados de faturamento = [preencher]; base legal e prazo de retenção; não existe caminho de apagar/limpar o perfil.
- P-FAT-02 (decisão): CNPJ alfanumérico (Receita, desde jul/2026): hoje só dígitos em toda a plataforma (`_cnpj_ok`, CHECKs). Mudança atinge a plataforma inteira.
- P-FAT-03: duplicidade deliberada entre `billing_name/billing_doc` e `funders.legal_name/cnpj` (finalidades diferentes: faturar a Lottus vs cadastro do fundo). Sem pré-preenchimento (decisão do Maestro, reversível). Sem aviso de divergência.
- P-FAT-04: `partner_billing_profile_get` devolve o perfil completo a qualquer membro ativo (não só admin); decidir se membro comum deve ver só complete/missing.
- P-FAT-05: premissas de produção confirmadas em leitura (`_cnpj_ok`, `_staff` analyst/approver, `funder_changes.member_id` nullable); falta provar as 4 RPCs com papéis reais em branch/aplicação. Admin não trata `mfa_required` com mensagem própria.
- P-FAT-06: testes de UI usam Supabase simulado; Admin testado só em 320/768/1280 (falta 1920/2560 e tema escuro); lógica de validação duplicada em `faturamento.js` e `fatperfil.js` (apps publicados separados).
- P-FAT-07: Etapa B (NF e boleto por e-mail, Admin) e C (acompanhamento/reenvio) pendentes; dúvida: fatura usa 1º e-mail como destinatário e os demais em cópia (proposta do Maestro).
- P-GERAL-01: `marca-ui.cjs` (filechooser, bloco teclado/contraste) e `vars-ui.cjs` (ArrowDown/Up/Enter, `orig is not defined`) falham desde antes do faturamento (confirmado no commit 01230b5).

## Conexões — Etapa 1 (API de leitura do fundo) (14/12/2026)
Banco: `20261216100000_partners_conexoes_api.sql` (APLICADA em produção em 14/12/2026, OK do Yuri; pós-checagem: RLS ligado, 0 policies, ACLs corretas, 0 chaves; 106 testes locais). Função de borda `supabase/functions/partners-api` (NÃO publicada). Front: aba Conexões (`conexoes.js`). Sem verificação independente (ritmo definido pelo Yuri em 14/12).
- P-CON-01: nada testado contra banco real nem contra a função de borda (sem deno); endereço base da função é suposição (`supabaseUrl/functions/v1/partners-api`).
- P-CON-02: valor atualizado na API usa identidade de um membro ativo sem vínculo com outro fundo (nulo se não houver); hoje os 2 fundos têm 1 membro elegível cada.
- P-CON-03: valor atualizado calculado por página (até 500 operações): desempenho não medido.
- P-CON-04: limite de uso 120/min por chave (janela fixa); operações expostas: approved, paid, settled.
- P-CON-05: Etapa 2 pendente: importação de operações de outro sistema (escrita) e webhooks de saída.
- P-CON-06: função `partners-api` PUBLICADA em 14/12/2026 com o OK do Yuri (verify_jwt desligado, versão 1). Não testei por HTTP: o ambiente do agente não alcança o Supabase. Yuri deve testar com uma chave real (curl da aba Conexões).

## Correções de 14/12/2026
- **P-VAL-10** Confirmar com o Yuri a regra do valor de quitação (desconto à taxa da operação; multa uma vez; mora pro-rata dias/30) e se vale também para nota comercial com juros pagos no período.
- **P-VAL-11** (RESOLVIDA 17/12: aplicada) Migração `20261219100000_partners_correcoes_listas.sql` NÃO aplicada (aguarda OK). Enquanto isso o front esconde as colunas de Cedentes/Investidores e cai no valor antigo em Operações; Cobrança mostra "—" no código.
- **P-VAL-12** Operações liquidadas com parcela ainda aberta em Cobrança entram na lista de quitação (igual à Cobrança); a coluna de Operações só soma operações `paid`.
- **P-GERAL-02** Faturamento/Marca: conferência visual (captura) das abas com o novo cartão ainda por fazer.
- **P-LASTRO-01** Migração `20261219200000_partners_lastro_troca_livre.sql` NÃO aplicada (aguarda OK). Sem ela, o front libera o seletor mas o servidor ainda recusa a troca em operação paga/liquidada/recusada/cancelada (`invalid_status`).
- **P-LASTRO-02** Se o Yuri viu a debênture "valorizar" por causa de juros de operação em alguma tela, isso não vem do banco que li (P.U., integralizado, alocado). Pedir o caminho da tela para investigar.
- **P-LASTRO-03** Filtro por série na lista de Operações não existe (Cobrança já filtra por série). Oferecer se quiser.
- **P-GERAL-03** (teste correcoes-ui) Em 320 px as colunas de tabela encolhem a ~6 px por causa de `tables.js` (o app já esconde tudo abaixo de 760 px); em 768 px algumas células de Operação/Parcela saem abreviadas. Sem correção.
- **P-LASTRO-01** (RESOLVIDA 18/12: aplicada).
- **P-TRANCHE-01** (regras CONFIRMADAS pelo Yuri em 18/12; resta só a edição de operação existente) Confirmar com o Yuri as regras de Price/SAC/Bullet (sobretudo cessão: SAC = igual, Bullet = parcela única) e se SAC/Bullet também devem valer na edição de operação existente (hoje só na criação manual; a escolha fica em `operations.amortization`, sem exibição no detalhe ainda).
- **P-TRANCHE-02** (RESOLVIDA 18/12: o front trata o null: `portal.js` linha ~298 libera o editor de tranches para admin quando `partner_operation_note` devolve null; confirmado no corpo real da função em produção, que retorna null sem termos e sem tranches) [histórico:]  `partner_operation_note` devolve null para operação sem termos e sem tranches, o que esconde o bloco de tranches em cessão/CCB sem tranches: o front precisa tratar.
- **P-CONT-01** Decisões C1 a C6 respondidas em 18/12 (ver decisoes.md). Falta construir C1 a C5 (migração própria, opt-in, teste local) e tirar `fatura_lottus` do catálogo (C6).
- **P-CONT-02** Se existir `funders.acct_closed_until`, lançamentos até essa data ficam congelados; hoje a coluna não existe (sem fechamento de período).
- **P-TRANCHE-03** Front de tranches/tipo de parcela pronto e testado só com servidor simulado; conferir na tela real: valores de SAC/Bullet no preview, `can_edit` de `partner_operation_note` em operação sem termos, `net` no editor.
- **P-WEBHOOK-01** Despacho ativo (job 52, 1/min, 200 OK com 0 eventos). Falta exercitar com receptor real: criar webhook na tela, enviar teste, rotacionar segredo, entrega de operação paga.
- **P-MULTI-01** Aviso de novo vínculo aplicado (18/12). Falta ver o 1º envio real (email_log kind partner_member_added) e, se o modo de ambientação estiver ligado, o status "paused".
- **P-MULTI-02** Resolvido em 18/12 (migração 20261218400000). Falta testar o Storage de boletos com uma conta em 2 fundos, depois que o front for publicado. Seguem abertas: "também em N fundos" no Admin, API valor_atualizado com multi-fundo.
- Equipe x profiles: resolvido (por fundo, decisão do Yuri em 18/12).
- **P-CONT-03** Tarifa: casar com a linha do extrato para não duplicar (decisão C1). Hoje a regra lança a tarifa e a conciliação do extrato pode lançá-la de novo; ler `partner_bank_reconcile`/`_acct_recon` e decidir o casamento antes de o fundo ligar a regra com extrato.

## Baixa parcial (2026-12-21)
- **P-PARC-01** — Recebimento parcial **pelo extrato** (`partner_baixa_extrato_v2`) não existe: só a baixa manual aceita parcial. Decidir se o crédito do extrato pode ser parcial.
- **P-PARC-02** — **Lançamentos contábeis** do parcial não são gerados (`_acct_sync` ainda trata a parcela como aberta até fechar). Definir regra (recebimento de direitos creditórios por parcial) antes de aplicar.
- **P-PARC-03** — (mitigada no front em 21/12: a baixa total é recusada se houver parcial; o banco ainda não bloqueia, só a tela) Baixa total em lote (várias parcelas) ignora parciais já feitos: `partner_mark_received` usa o valor cheio. Antes de aplicar em produção, decidir se bloqueia a baixa total de parcela com parcial (recomendado: usar o saldo).
- **P-PARC-04** — Migração APLICADA em 21/12; não testada com sessão real nem com dados de produção.

## Contábil · data e evento (2026-12-21)
- **P-CONT-04 (resolvida em 21/12/2026, escopo "todos")** — sem evento contábil ativo, o lançamento automático não é feito e a tela de Contabilidade mostra o erro pedindo para parametrizar. Migração `20261221300000` aplicada. Lançamentos antigos sem evento foram mantidos. Não é exceção do banco (desfaria lançamentos válidos e travaria estornos).
- **P-CONT-05** — Aplicar `20261221200000` regera os lançamentos de escrituração/pagamento já existentes com a data da operação (efeito em períodos já fechados: conferir `_acct_closed_until` antes). Não testado em produção.

## TAC (2026-12-21)
- **P-TAC-01** — O recebimento da TAC não fica ligado à operação (aparece em Pagamentos pelo texto "TAC · operação …"). Se o Yuri quiser ver a TAC no detalhe da operação ou bloquear exclusão, precisa de coluna/vínculo (migração).
- **P-TAC-02** — RESOLVIDA (21/12): a TAC aceita R$ ou % da face (convertida em reais na criação; o recebimento agendado guarda só o valor em reais).
- **P-TAC-03 (construída, sem teste de interface)** — Edição da TAC depois de criada e TAC em operações já existentes: só pela tela Pagamentos.

## Cadastros "Outros" gravados como Investidor (2026-12-21)
- **P-CAD-01** — RESOLVIDA em 21/12/2026 (OK do Yuri): o cadastro da Junta Comercial (CNPJ, sem movimento) foi convertido de `investidor` para `outro` em produção, por UPDATE pontual por id. O outro investidor sem movimento NÃO foi alterado (não confirmado pelo Yuri).
- **P-CONT-06 (resolvida em 21/12/2026, com OK do Yuri)** — o evento de pagamento de escrituração passou a debitar "Escrituração e honorários a pagar" (era o custo). Pendente: para novas operações o custo na data da operação só é lançado se houver regra "Custo de escrituração" (`escrituracao`) em Regras de Lançamento; o existente foi mantido.
- **P-CONT-07** — recompra (cedente como contraparte) ainda não gera baixa dos direitos creditórios; desenho igual ao C3, falta localizar onde a recompra é registrada.
- **P-CONT-08** — para ativar o C3 o Yuri precisa criar o evento (D Banco / C Direitos creditórios a vencer) e a regra "Recebimento do sacado (liquidação)". Sem a regra nada é lançado.
- **P-CONT-09** — liquidação antecipada: o rendimento ainda não apropriado de parcela paga antes do vencimento continua em "Rendimentos a apropriar".
- **P-CONT-10** — a apropriação mensal usa as contas do evento (uma só para todos os instrumentos); o lançamento da operação usa contas por instrumento.
- **P-CONT-11** — para ativar o C4: criar o evento (D Rendimentos a apropriar / C Rendimentos de direitos creditórios) e a regra "Apropriação do rendimento de operações".
- **P-CONT-12** — para ativar o C5: criar o evento e a regra "Juros de nota comercial e CCB". Ao editar o valor/vencimento de parcela de nota, `discount` e `days` não são recalculados (afeta os juros do C5 e o rendimento do C4).
- **P-CONT-13** — regras por tipo: "Criar eventos padrão" JÁ EXECUTADO em produção em 22/12 (23 regras, 5 tipos); falta revisar as contas de cada evento. Isso liga recebimento, provisão mensal e juros efetivos por tipo (afeta operações futuras/pagas). Publicar `contabilidade.js` v20261222a.
- **P-CONT-14** — editor de evento com "Base" (face/líquido/deságio) sem teste de UI dedicado.
- **P-FF-01** — `partner_receivables_ff`: teste SQL local criado (`ff-run.sh`, 12 verificações, `_ff_state` simulado). A busca da tela (nome, CNPJ, código) e a paginação já valem para o fluxo futuro (feitas no navegador, testadas em `parcial-ui.cjs`); o `p_q` da RPC não é usado. Resolvida. Verificador (22/12): aprovado com ressalvas; erro da RPC agora avisa na tela e o rollback foi criado.

- P-UX-01: Yuri escolher a onda da análise de UX (`ux-analise.md`) e decidir o escopo mobile.
- P-UX-02: maiúsculas em nomes de representantes e conversão no servidor; teste de UI do select "Conta de destino".
- P-ASS-02: teste de UI do modal 'Operação já assinada' sem PDF não foi escrito; validado só em SQL (transação revertida).
- P-PDD-01: definir os percentuais de PDD por faixa (hoje 0%) e criar o evento contábil da PDD (despesa de PDD / PDD redutora) e vinculá-lo em Configurações › Contabilidade › Regras, em cada tipo. Falta rodar o verificador, testar o rollback e testar a tela de regras com a linha PDD.
- P-PDD-02: testes SQL locais da PDD (cálculo, aumento/redução, rollback) não existem; só dry-run em produção revertido. Medir desempenho do _acct_sync. Confirmar com o Yuri se cobrança cancelada ainda devida deve ficar fora da PDD.
- P-OP-01: a tela da operação não mostra mais as fases (pagamento/recebimento ficam na Tesouraria e na Cobrança). Conferir se "Parte da Lottus" (registrar pagamento à Lottus) e "Desfazer pagamento" têm caminho na Tesouraria; o código antigo (payInner, recvRows) ficou sem uso em portal.js.
- P-PDD-04: PDD diária só testada em transação revertida em produção; sem teste SQL local nem medição de desempenho (dias × parcelas).

- **P-NOP-01:** sem teste de UI para a restauração do rascunho da Nova operação após "+ Cadastrar nova ..." (testado só: tac, tranches, parcial, cadastro-outro com a seção avançada aberta). Não verificado pelo `verificador`.

- **P-DOC-01:** migração `20261224300000_partners_remove_external_doc.sql` aplicada em produção (anon sem acesso, authenticated com execute). Sem teste de UI do botão "Remover" de documento externo.

- **P-TR-01 (resolvida):** cada tranche paga gera o seu lançamento na data do pagamento (migração 20261225700000); o lançamento único "Operação paga" deixa de sair nas operações com tranche paga. Regra de partilha proporcional (valor de face e rendimento a apropriar proporcionais ao valor da tranche) a confirmar com o Yuri.

- **P-BX-01:** a baixa grava só o total recebido (`paid_amount`); a divisão principal/juros/multa/mora digitada não é guardada. Não verifiquei se a baixa manual aparece na Conciliação bancária para conciliar depois (a contabilização trata a baixa manual, mas o casamento com o extrato por lote não foi testado).

- **P-COD-01:** o código definido já vale nos contratos (variável `operacao_numero` e cabeçalho do termo de cessão em PDF), em Cobrança e no detalhe; NÃO vale em Pix/E2E nem na Tesouraria. Sem teste de UI nem de geração do contrato com código definido.

- **P-EDIT-01:** "Editar operação" sem as condições da nota (operações criadas à mão sem `operation_note_terms`) mostra só um resumo: não dá para editar prazo, taxa e garantias dessas operações. Sem teste de UI da coluna "O que paga".
- **P-BX-02 (resolvida):** o recebimento parcial também pergunta "Em qual conta recebeu?" (migração 20261226100000); o lançamento do recebimento sai na conta do último parcial que fecha a parcela.
- **P-FF-01:** desfazer do recebimento manual do fluxo futuro só vale para o último recebimento enquanto a cobrança está aberta; se o recebimento quitou a operação, o desfazer ainda não existe (o do extrato segue pela conciliação).

- [ ] Descontar R$ 11.101,59 de IR pago a menos nos resgates da 2ª e 3ª Emissão (acordado: descontar depois, em resgate ou pagamento futuro). Conta: Resgates a pagar x Crédito de IR 1.1.09.003.


## 23/12/2026 · Boletins JFK e Felipe
- Séries com valorização manual ou índice (1ª-4, 4ª-2): o cálculo automático de rendimento/IR do resgate não bate com os boletins (1ª-4: 0 contra R$ 53.395,19; 4ª-2: R$ 16.198,32 contra R$ 18.571,79). Os valores dos boletins foram lançados à mão; definir se o sistema deve passar a calcular como os boletins (precisa da regra de remuneração do boletim).
- Pagamento de juros ('juros') sem tela própria para valor informado: foi inserido por SQL; a tela atual só aceita valor até o disponível calculado.
- Boletins ainda não anexados no sistema (PDFs).

## 23/12/2026 · Reconhecimento dos juros
- Tela do cartão "Reconhecimento dos juros" não testada no navegador. Sem o seletor ainda no formulário de nova operação (só na página da operação).
- Índice projetado: quando o índice do mês ainda não saiu, o fator usa projeção; conferir contra os índices oficiais quando publicados. Confirmar com o Yuri se os recebimentos das SPE virão com a correção.

- (Resolvido em 23/12: eram comissões e integralização, ver decisoes.md) JFK Corretora de Seguros: registrar resgates de R$ 31.754,03 (11/07/2025), R$ 14.112,90 (10/09/2025), R$ 6.324,95 (10/11/2025) e integralização de R$ 20.000,00 (17/12/2025); faltam quantidade, PU, rendimento e IR (boletins). Resolvido: entrada de R$ 6.978,84 (TAC da SCHON-01).

- Decidir se o limite de valorização ao valor contratual vale para todas as séries (hoje só a 5ª): excessos em CALURE-01 (R$ 250,00), PADRAO-03 (R$ 848,89) e TANTAN-02 (R$ 0,03).

- Escrituração: o lançamento manual de R$ 15.565,53 fica em dezembro/2026 (confirmado pelo Yuri); conferir as datas das taxas da planilha x início das operações BRIGHT (22/08 x 02/12).

- Resolvido em 23/12: crédito de IR de R$ 11.101,59 baixado contra Resgates a pagar (ver decisoes.md).

- Valorização da 1ª-4 pelo resultado mensal é só contábil (não muda PU nem posição dos investidores); decidir se deve refletir no PU. Meses futuros e dezembro/2026 ainda não zerados.
