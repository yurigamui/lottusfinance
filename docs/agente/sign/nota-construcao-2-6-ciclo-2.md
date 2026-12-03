# Nota de construção: Sign 2.6, ciclo 2 (A-01..A-09, M-1, M-2, B-1..B-6)

Desenvolvedor, 03/12/2026. Entradas: `verificacao-2-6-ciclo-1.md`, `auditoria-2-6-ciclo-1.md`, linhas P2.6-C2-1 a C2-4. **Status: construído, NÃO verificado.** Nada comitado, nada aplicado fora do Postgres local, nada em produção. Decisões em `decisoes.md` (03/12, duas linhas).

## O que mudou
**Banco (arquivos, editados no lugar, não aplicados):**
- M6 `20261201125000`: `sign_env_public_submit` e `sign_env_public_decline` travam envelope e depois signatário (M-1); o token é conferido de novo depois da trava; `email_limit` no convite ao próximo (sequencial) não derruba a assinatura.
- M7 `20261203120000`: `sign_env_my_link` (B-1 relê com trava, B-3 evento `link_issued`, sem zerar `attempts`), `sign_env_cancel` (B-2 vencido não envia e-mail), `_senv_notify` (M-2 teto `c_dest`=20 e `c_dono`=300 em 24 h, constantes no topo da função), B-5 VOLATILE em `sign_env_pdf`, `sign_env_inbox`, `sign_my_documents`, `sign_contacts_list`, `sign_me`.
- M5 `20261201124000`: filename (B-6) preserva marcas combinantes e converte NBSP e demais Zs em espaço.
- `gerar-reversao-p2.sh`: M7 inclui cancel, my_link e a volatilidade lida do banco de origem.

**Front:** `lib/detalhe-acoes.js` (`email_limit` em `emailDest`/`emailDono`, prazo montado de `INTERVALO_LEMBRETE_H`), `views/detalhe-acoes.js` (aviso de 6 h antes da lista, textarea `rows=5` com altura automática, avisos dispensados ao abrir diálogo), `lib/detalhe.js` (evento `link_issued`), `lib/envio.js` e `views/envio.js` (`email_limit` no envio). `?v=20261203a` para `20261203b` em todo `apps/sign`.
**Docs:** spec 2.2 atualizada no corpo (A-05), `decisoes.md`, `pendencias.md` (P2.6-C2-5 a C2-9), `mapa-de-vinculos.md`, `status.md`.

## Evidência (Postgres local, bancos únicos; fake do Supabase)
| Achado | Prova |
| --- | --- |
| M-1 | Reproduzido ANTES com a RPC real (código do HEAD): T1 trava o envelope, T2 `sign_env_public_submit`, T1 pede o signatário: `40P01 deadlock detected` em T2. DEPOIS (`t-acoes-db`): submit e decline reais contra T1 terminam sem deadlock; 8 rodadas de cancel + remind + submit + decline em 4 conexões distintas, zero 40P01, nos dois bancos |
| B-1 | ANTES: `my_link` grava token em signatário já assinado; DEPOIS: `not_open`, token nulo |
| B-2 | ANTES: 1 e-mail ao cancelar vencido; DEPOIS: 0, cancelado e 1 evento |
| B-3 | 1 evento `link_issued` sem token, cadeia de hash íntegra, `attempts` mantido em `my_link`, zerado em `remind` (decisão registrada) |
| M-2 | 19 eventos passam, o 21º dá `email_limit/dest`; entre donos; 24 h expira; dono 300/301; `create` recusado inteiro; assinatura não falha. Conta do teto com 1.000 envelopes e 5.000 eventos: p95 4,2 ms (por destinatário 1,0 ms) |
| B-5 | 5 funções `v` depois, `s` antes; grants idênticos |
| B-6 | 13 casos no `t-p2-db` (hindi, tailandês, hebraico, NFC, NBSP, CJK, emoji, bidi, replay) |
| A-08 | aal1 com MFA, sem `sub`, vencido, concluído, e-mail não confirmado, tempos com 10 signatários (get 3,4, page 5,4, my_link 1,1, remind 3,1, cancel 4,9 ms p95) |
| Reversão | `reversao-p2-m7.sql` deixa o banco com o mesmo md5 do banco até a M6; `tudo` com o mesmo md5 do banco anterior à Parte 2; M7 reaplicável |
| A-01/A-03/A-04 | `t-acoes` C2 (320x568: prazo e link dentro da área visível; campo sem rolagem; nenhum aviso sobre o diálogo) |
| A-02 | capturas por cartão a 768 e diálogos nas 8 larguras, claro e escuro, mais `lote10-fim`; abri 768 (cartão), lote 320 escuro e claro rolado, cópia manual 320, cancelar nome 140 a 768 escuro, topo 2560 escuro |

Suítes: ver o relatório de entrega (números desta execução). `node scripts/check.mjs`: 486 arquivos, 0 erro, 0 aviso; `smoke.mjs sign`: nenhum problema.

## Deltas e tetos (regra 14)
Ciclo 2: +687 B gzip -9 em todo o JS (lazy: detalhe-acoes 344 + lib 245, detalhe 36, envio 56), entrada ≈ +6 B; CSS sem mudança. `t-seg` desce de 15.371 para 15.150 B (medido 15.094). `t-verif` 79,2 kB mantido. A-06 registrado.

## O que NÃO foi testado
Postgres e PostgREST reais do Supabase (M5, M6, M7 só no local com stubs); e-mail real e `net` real; MFA e 401 reais; Safari, Firefox, iOS (clipboard); leitor de tela; zoom 200% à mão; CPU 4x e metas de tela não reisoladas; o link `env_` assinando (3.1); `t-docs` inteiro 30 vezes; reversão da M7 sobre dados já gravados com `link_issued`; teto de e-mail com carga concorrente (a conta não é serializada: dois envios paralelos podem ultrapassá-lo por poucas unidades); valores de 20 e 300 são provisórios.

## Depois das suítes
`git checkout docs/agente/sign/evidencias-1-3 docs/agente/sign/evidencias-1-4 docs/agente/sign/evidencias-1-5`.
