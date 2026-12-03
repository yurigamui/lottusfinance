# Verificação: Sign 2.6 (Lembrar, cancelar e copiar link), ciclo 3 · 2026-12-03
[VERIFICADOR] · Postgres local 127.0.0.1:54350 (bancos ver26c3_*, já removidos), fake do Supabase, Chromium headless · Nada editado, nada em produção, esquema real só em /root/sign-schema.sql (fora do repositório). Evidências 1-3/1-4/1-5 revertidas com git checkout; git status limpo.

## Veredito: Aprovada com ressalvas
Nenhum achado bloqueante ou alto. N-01 a N-05 do ciclo 2 estão corrigidos (provados de forma independente). Ficam 4 achados baixos e a lista do que não foi testado.

## N-01 a N-05 (ciclo 2), reverificados por mim
| ID | Resultado | Evidência |
|---|---|---|
| N-01 sequencial travado | Corrigido | Probe próprio (vp.cjs): envelope sequencial, 20 eventos `sent` ao destinatário, o 1º assina, o 2º fica com `notified_at` nulo. `sign_env_get` devolve `invite_block='dest'` e `invite_retry_at` (+24 h) e o evento `invite_deferred`. `remind` = `email_limit` (detail dest). Com os eventos envelhecidos 25 h: `remind` ok, 1 e-mail (assunto de convite, não "Lembrete"), evento `sent` novo, `notified_at` e `last_remind_at` preenchidos; segundo `remind` imediato = `too_soon`. Segundo da fila: `not_your_turn`. Outro dono cria para o mesmo destinatário apesar dos 20 de outro (teto por dono). Corrida de 8 conexões no "reenviar convite": 1 ok, 7 `too_soon`, 1 e-mail. Corrida do teto (19 eventos, 8 lembretes paralelos a signatários com o mesmo destinatário): 1 ok, 7 `email_limit`. Tela: capturas do convite bloqueado abertas (320 claro, signatários 1280 escuro, ações 768 claro): selo "Convite ainda não enviado", texto com motivo e hora, botão "Reenviar convite" |
| N-02 my_link travava attempts | Corrigido | `attempts` 4 vira 0 após `my_link`; evento `link_issued` com meta `{}` (sem token); dono que é signatário tem `is_me` true |
| N-03 ZWNJ no filename | Corrigido | `می‌خواهم.pdf` volta de `sign_env_get` com U+200C preservado |
| N-04 volatilidade | Corrigido | Restam STABLE só `sign_public_get`, `sign_collection_get`, `verify_*` (anônimas com token, Parte 3) e `signature_receipt` (declarado fora) |
| N-05 t-envio-db intermitente | Não reproduzido | 37 de 37 em execução em série (1 execução; causa original não isolada) |

## Outros fatos de servidor conferidos (probe próprio)
- Dono suspenso: `remind` = `account_suspended`; `cancel` ok, `token_hash` nulo, 0 e-mail a terceiros. Sem identidade: `remind` = `identity_required`; `cancel` ok, 0 e-mail.
- `cancel` x8 em 8 conexões: 1 ok, 7 `not_open`, 1 e-mail.
- IDOR: outro usuário recebe `not_found` em remind, cancel e my_link, igual ao id inexistente. `anon`: `permission denied` nas 3. `_senv_cap`, `_senv_email_norm`, `_senv_owner_ok` sem grant a anon e authenticated.
- Normalização do destinatário: `Jo.Ao+t@GMAIL.com` = `joao@gmail.com`; `googlemail` = gmail; teto de 20 vale para variações do mesmo Gmail.
- Reversão: `reversao-p2-m7.sql` e depois `reversao-p2-tudo.sql` sobre o banco completo deixam as 113 funções públicas com o mesmo md5 (nome, definição, volatilidade, ACL) do banco anterior à Parte 2.

## Testes (todos verdes, executados em série por mim)
`node scripts/check.mjs`: 490 arquivos, 0 erro, 0 aviso. `node scripts/smoke.mjs sign`: nenhum problema (3 páginas x 7 larguras).
t-acoes-puro 104 · t-acoes 1621 · t-acoes-db 97 · t-detalhe-puro 120 · t-detalhe 1236 · t-detalhe-db 13 · t-p2-db 277 · t-docs-db 22 · t-seg-db 118 · t-seg 280 · t-texto 837 · t-layout 99 · t-envio-db 37 · t-envio 1002 · t-envio-no 16 · t-verif-db 205 · t-verif 321 · t-docs 530 (1 execução) · t-shell 8 execuções, 0 falhas (190 de 190).
Regressão da Parte 1 (regra 14): t-ac 95, t-comp 62, t-corr 45, t-status 35, t-regressao 1, t-admin-aal 13, t-senha 278, t-onb 496, t-perfil 247, t-regr-pv 5, t-onb-db 108, t-perfil-db 141, t-ciclo2-12-db 102, t-ciclo2-13-db 103.
Código novo: sem `innerHTML`, `console`, `localStorage` nem `sessionStorage` (só em comentários); nenhum `[preencher]`.

## Checklist (11 blocos, resumo)
1 Funcional, 2 Vínculos, 3 Estados, 5 Segurança, 11 Regressão: cobertos por t-acoes, t-acoes-db e pelos probes acima. 4 Dados: sem duplicidade de e-mail ou evento nas corridas. 6/7/8: capturas e medições do t-acoes (alvos 44 px, contraste, rolagem horizontal) passaram; abri só as 3 capturas citadas. 9 Desempenho: ver abaixo. 10 Conteúdo: nenhum `[preencher]`; teto de e-mails (20 por destinatário e 300 por dono) segue provisório (P2.6-C2-3, decisão do Yuri/DPO).

## Achados novos
| ID | Severidade | O que acontece | Como reproduzir | Esperado |
|---|---|---|---|---|
| V3-01 | Baixo | Módulo lazy de ações pesa 7,4 kB gzip (lib 3.076 B + view 4.329 B), contra a hipótese original de ≤ 4,0 kB da spec | `gzip -9c` nos dois arquivos | Confirmar que a nova linha de base está em decisoes.md (não li esse arquivo) |
| V3-02 | Baixo | Captura `acao-convite-bloqueado-320-claro.png` mostra um toast "Envio cancelado" residual sobre a linha do tempo (a fixture é trocada sem recarregar a página; o toast vem de um estado anterior do teste) | Abrir a captura em /tmp/sign-shots-acoes-* | Captura limpa; provável artefato de teste, não do produto |
| V3-03 | Baixo | Cópia manual usa `textarea` (A-03, link inteiro à vista) em vez do `input readonly` da spec | `views/detalhe-acoes.js`, função `manual` | Aceitável; registrar o desvio da spec |
| V3-04 | Baixo | Teto de e-mails de 20 e 300 em 24 h é valor provisório e a janela da contagem exclui envelopes com mais de 91 dias (validade máxima é 90, sem efeito hoje) | `_senv_cap` na M3 | Decisão do Yuri/DPO (P2.6-C2-3) |

## O que não foi testado
Link do e-mail ou copiado abrindo e assinando (3.1; `assinar.js` ainda não aceita `env_`); e-mail real e pg_net real; PostgREST real (GET x POST, mensagens, detail do `raise exception`); Postgres do Supabase real e M3, M5, M6, M7 fora do local; MFA e 401 reais; clipboard em Safari, Firefox e iOS; leitor de tela; zoom 200% e relógio errado em aparelho; desempenho de tela em CPU 4x e os p95 de banco do orçamento (não medi); t-docs 30 vezes e t-shell 30 vezes (rodei 1 e 8); abri apenas 3 das 740 capturas, o resto confiei nas medições automáticas do t-acoes; EXPLAIN do custo de `_senv_cap` em `sign_env_get` com volume; dono com muitos pendentes sem convite; duas abas com servidor real.

## Pendências
V3-01 e V3-03: Desenvolvedor registra em decisoes.md. V3-02: Desenvolvedor, baixa prioridade. V3-04: Yuri/DPO. Publicação de Lembrar e Copiar link segue a P2.3-A1.
