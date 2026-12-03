# Verificação: Sign 2.6 (Lembrar, cancelar e copiar link) + C2 da 2.2, ciclo 2 · 2026-12-03
[VERIFICADOR] · Postgres local 127.0.0.1:54350 (bancos ver26b_*), fake do Supabase, Chromium headless · Versão: 2a4e6d7 (HEAD, nada editado por mim, nada comitado, evidências 1-3/1-4/1-5 revertidas com git checkout; git status limpo)

## Veredito: Reprovada
Um achado alto (N-01: envio sequencial pode travar para sempre, em silêncio, e o teto de e-mails vira vetor de abuso entre donos). Todos os 15 achados dos ciclos anteriores (A-01..A-09, M-1, M-2, B-1..B-6) estão corrigidos no que a correção se propôs; os problemas novos nascem do desenho do M-2 e da escolha do B-3.

## Os 15 achados anteriores
| ID | Resultado | Evidência |
|---|---|---|
| A-01 diálogo do lote | Corrigido | `acao-dlg-lembrar-lote10-320-claro.png` aberta: o aviso de 6 h e o do link vêm antes da lista; só a lista rola |
| A-02 capturas 768 e diálogos | Corrigido | cartão 768 (`...acoes-768-claro.png`) aberto, cartão inteiro; diálogos nas 8 larguras, claro e escuro: ver "Capturas" |
| A-03 campo do link | Corrigido | 320 claro: link inteiro à vista (5 linhas), sem rolar |
| A-04 toasts sobre o diálogo | Corrigido | `limpaAvisos()` ao abrir; capturas sem toast cobrindo "Fechar" |
| A-05 spec 2.2 | Corrigido | linhas D2.2-f, RN12, AC13, R2.2-8, P2.2-01 e `sign_env_get` marcadas como substituídas |
| A-06 linha de base | Corrigido | decisoes.md, 03/12 (hipóteses de 1,0 e 4,0 kB caíram) |
| A-07 my_link sem trava | Corrigido (ver B-1) | |
| A-08 lacunas de teste | Corrigido | t-acoes-db 72 (era 33); cobre email_limit, sequencial, concluído, volatilidade |
| A-09 "6 horas" duplicado | Corrigido | `prazo1/prazoN` montados de `INTERVALO_LEMBRETE_H` |
| M-1 deadlock | Corrigido | meu harness (5 conexões: submit ou decline público x remind x2, cancel, my_link, 1.150 rodadas no banco novo): 0 deadlock, desfechos misturados (ok, not_open, link_invalid). Controle positivo: mesma bateria com a M6 antiga (f132dfe) em cópia do banco: 126 deadlocks em 300 rodadas |
| M-2 teto | Corrigido no que pede, com efeito colateral (N-01) | create no 21º convite do mesmo destinatário e no 301º do dono: `email_limit` com details dest/owner, create recusado inteiro; em lembrete o diálogo mostra "Esta pessoa já recebeu muitos e-mails hoje. Tente de novo amanhã." e fica aberto com "Voltar"; no lote vira motivo curto; cancelamento e aviso ao dono não contam. Custo medido: 7,7 ms com 2.700 envelopes e 21.600 eventos em 24 h; índice por lower(email) existe |
| B-1 my_link TOCTOU | Corrigido | provado: envelope travado, my_link espera, signatário vira `signed`; resultado `not_open`, `token_hash` nulo |
| B-2 cancel vencido | Corrigido | cancela, grava evento, 0 e-mail; cancel normal 2 e-mails; remind e my_link em vencido = not_open |
| B-3 link_issued e attempts | Corrigido, mas ver N-02 | evento `link_issued` com meta `{}`, nenhum `env_`+64 hex em eventos, email_log (0); my_link não zera attempts (4 continua 4); remind zera |
| B-4 assinar.js sem env_ | Aberto por desenho | segue como dependência da 3.1 (P2.3-A1) |
| B-5 volatilidade | Corrigido para as 5 listadas | `provolatile='v'` em pdf, inbox, my_documents, contacts_list, me; `_sign_env_item` continua `s`; ver N-04 |
| B-6 filename | Corrigido (marcas e NBSP), com resíduo N-03 | hindi, tailandês, hebraico e árabe com marcas preservados; NBSP e U+3000 viram espaço; `p<RLO>txt.fdp<LF>x` = `ptxt.fdpx`; só invisíveis = `documento.pdf`; NFC; 250 caracteres cortam em 200 |

Corrida do remind (8 conexões, 5 rodadas): sempre 1 ok, 7 too_soon, 1 e-mail, 1 evento.
Reversão em cadeia por md5 (nome, definição, volatilidade e ACL de 123 funções, mais índices e tabelas): `reversao-p2-m7.sql` sobre o banco completo = idêntico ao banco até a M6; `reversao-p2-tudo.sql` = idêntico ao banco antes da Parte 2 (113 funções). Ambos sem diferença.

## Testes (todos verdes, exceto uma intermitência: N-05)
t-acoes-puro 100 · t-acoes 1382 · t-acoes-db 72 · t-detalhe-puro 104 · t-detalhe 1236 · t-detalhe-db 13 · t-p2-db 264 (inclui os 13 casos de filename) · t-envio 1002 · t-envio-no 16 · t-envio-db 37/37 em 2 de 3 execuções · t-docs-db 22 · t-seg-db 118 · t-seg 280 · t-verif-db 205 · t-verif 321 · t-texto 837 · t-layout 99 · t-docs inteiro 530/530 em 6 execuções seguidas (inclui C2-05) · t-shell 30 vezes, 0 falhas.
Parte 1 (regra 14): t-ac 95, t-comp 62, t-corr 45, t-status 35, t-regressao 1, t-admin-aal 13, t-senha 278, t-onb 496, t-perfil 247, t-regr-pv 5, t-onb-db 108, t-perfil-db 141, t-ciclo2-12-db 102, t-ciclo2-13-db 103: todos verdes.
`node scripts/check.mjs`: 487 arquivos, 0 erro, 0 aviso.

## Achados novos
| ID | Severidade | O que acontece | Como reproduzir | Esperado |
|---|---|---|---|---|
| N-01 | **Alto** | **Beco sem saída silencioso no envio sequencial.** Quando o convite ao próximo signatário é barrado pelo teto (`email_limit`), a assinatura do anterior vale, mas o próximo fica com `notified_at` nulo para sempre. O dono vê "Aguardando a vez" (o selo mente: é a vez dele), não há botão Lembrar (exige `notified_at`), `sign_env_remind` responde `not_your_turn` mesmo 72 h depois (o teto já expirou), e nada reenvia. Única saída: cancelar, o que descarta a assinatura já colhida. Agravante de abuso: o teto por destinatário conta eventos de TODOS os donos; qualquer conta cria 30 envelopes/dia, então 20 convites a um e-mail alheio bastam para travar assim os envios sequenciais de terceiros a essa pessoa (e fazer o create deles falhar). Mensagem do create também revela que "um destinatário já recebeu muitos e-mails" | `seq.cjs` no scratchpad (banco local): envelope sequencial Bruno, Carla; 20 eventos `sent` para Carla nas últimas 24 h; Bruno assina; Carla `pending`, `notified_at` nulo; remind = `not_your_turn`, também após envelhecer os eventos 72 h; `sign_env_get`: status open, sem novo `sent`. Registrado pelo dev como P2.6-C2-5 (aberta) | Convite pendente deve ser reenviável (remind tratando `notified_at` nulo na vez como convite), ou retentado quando o teto liberar, ou o teto não valer para o convite sequencial; e a tela deve dizer "convite ainda não enviado". Para o abuso: contar por destinatário só envios do mesmo dono, ou decisão do Yuri/DPO (P2.6-C2-3) |
| N-02 | Médio (latente até a 3.1) | Dono que é signatário e erra o CPF 5 vezes fica travado: `my_link` já não zera `attempts` (B-3), o novo link responde `too_many_attempts`, e a tela não oferece Lembrar para `is_me` (D2.6-h). O servidor permitiria `remind` em si mesmo (zera), mas só por chamada direta | `own.cjs`: 5 submits com CPF errado, my_link, submit com CPF certo = `too_many_attempts`; remind no próprio signatário = ok, attempts 0 | Saída pela interface: zerar attempts em `my_link` (ação autenticada do próprio signatário) ou permitir Lembrar a si. Risco de o dono zerar attempts via lembrete: baixo (cada lembrete gira o token, então quem desbloqueia precisa da caixa de e-mail do signatário; o dono já conhece o CPF; máximo teórico 20 palpites/dia por signatário). O risco real é o oposto, o travamento |
| N-03 | Baixo | `filename` remove ZWNJ e ZWJ (faixa U+200B a U+200F): `می‌خواهم.pdf` vira `میخواهم.pdf`, emoji de família vira 3 emojis, conjunto indiano muda | `fn.cjs` | preservar U+200C e U+200D (são Cf mas legítimos), ou documentar |
| N-04 | Baixo | A-3/B-5 ainda incompleto: continuam STABLE e executáveis por `authenticated` `sign_company_docs`, `sign_company_requests`, `sign_company_doc_open`, `signature_receipt`, `sign_otp_delivery`, `sign_messaging_get`, `sign_roots_list`; anon STABLE: `sign_public_get`, `sign_collection_get`, `verify_*` (já declarado como Parte 3) | `select proname from pg_proc where provolatile='s' and prosecdef and has_function_privilege('authenticated',oid,'execute')` | VOLATILE nas autenticadas com dado pessoal (fora do escopo da 2.6; registrar) |
| N-05 | Baixo | `t-envio-db` falhou 1 de 3 execuções (grupo "erros reais do servidor traduzidos na tela": `waitForFunction` 15 s) quando rodou com minha carga concorrente no mesmo Postgres; 2 reexecuções 37/37. Causa não isolada | `node t-envio-db.cjs` | investigar espera frágil |

## Capturas abertas (dir /tmp/sign-shots-acoes-P9R2dh, 632 PNGs)
Abertas individualmente: lote de 10 em 320 (topo e rolado até o fim), cartão Ações 768 claro, cópia manual 320 claro. Montagens das 8 larguras (320, 360, 375, 768, 1024, 1280, 1920, 2560) abertas para os 4 diálogos: lote10 e cancelar (nome 140) em claro, cópia manual e lembrar-1 em escuro. Sem corte, sem sobreposição, rodapé sempre visível, nome de 140 quebra em todas as larguras. Não abri uma a uma as outras (lembrar-1 e cópia em claro, lote e cancelar em escuro, cartões, indisponíveis); confiei nas medições do t-acoes (alvos 44 px, contraste, rolagem horizontal) que passaram.

## O que não foi testado
Link do e-mail abrindo e assinando (3.1); e-mail real e pg_net real; PostgREST real (GET x POST, details do `raise exception`, mensagens, Cache-Control); Postgres do Supabase real (M5, M6, M7 só no local com stubs); MFA e 401 reais; clipboard em Safari, Firefox e iOS; leitor de tela; zoom 200% e relógio errado em aparelho; desempenho de tela em CPU 4x (não repeti); custo do teto de dono além de 2.700 envelopes sintéticos; capturas restantes uma a uma; t-envio-db (causa da falha intermitente); `sign_env_create` com sequential e teto no meio do lote de convites (não-sequencial barra o create inteiro, conferido pelo t-acoes-db).

## Pendências
N-01 e N-02: Arquiteto e Desenvolvedor, antes da reverificação (nova migração ou edição da M6/M7 com reteste de reversão). N-01 também com o Yuri/DPO (valores do teto). N-03, N-04: Arquiteto. N-05: Desenvolvedor.
