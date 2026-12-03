# Nota de construção: Sign 2.6, ciclo 3 (N-01 a N-05 da verificação; N-1 a N-8 da auditoria)

Desenvolvedor, 03/12/2026. Entradas: `verificacao-2-6-ciclo-2.md`, `auditoria-2-6-ciclo-2.md`, decisões do Maestro no pedido. **Status: construído, NÃO verificado.** Nada comitado, nada aplicado fora do Postgres local, nada em produção. Decisões em `decisoes.md` (03/12, "2.6, ciclo 3"); pendências P2.6-C3-1 a C3-6 e atualização de C2-3, C2-5, C2-7, C2-8.

## O que mudou
**Banco (arquivos editados no lugar, não aplicados; sem M8):**
- M3 `20261201122000`: `_senv_email_norm` (forma canônica só para contar) e `_senv_cap(owner, email)` (UM lugar do teto: 20 por destinatário e 300 por dono em 24 h, só do MESMO dono, devolve o bloqueio e QUANDO libera); `sign_env_get` ganha `invite_block` e `invite_retry_at` por signatário (só para quem está pendente, na vez e sem convite).
- M5 `20261201124000`: filename preserva ZWNJ/ZWJ entre dois caracteres visíveis e remove fillers Hangul U+3164, U+115F, U+FFA0 (N-03).
- M6 `20261201125000`: `sign_env_public_submit` grava o evento `invite_deferred` quando o convite ao próximo é barrado (a assinatura vale).
- M7 `20261203120000`: `sign_env_remind` (vez pela ordem real; na vez e sem convite = reenvio do convite que respeita o teto; N-3: `account_suspended`/`identity_required`), `sign_env_cancel` (sem e-mail a terceiros se suspenso ou sem identidade; segue possível), `sign_env_my_link` (zera `attempts`, N-02), `_senv_notify` (trava do dono por `pg_advisory_xact_lock` antes de contar; usa `_senv_cap`), `_senv_owner_ok` (helper novo), VOLATILE em mais 6 autenticadas.
- `gerar-reversao-p2.sh`: m7 remove `_senv_owner_ok` e devolve a volatilidade das 6; m3 remove os 2 helpers e RECUSA se a M7 ainda os citar.

**Front (tudo lazy, módulos do Detalhe):** `lib/detalhe.js` (`lerEnvelope` com `invite_block`/`invite_retry_at`, `aVez`, `situacaoDe` pela ordem real, `lembreteDe` com o caso convite, `textoConvite`, evento `invite_deferred`), `lib/detalhe-acoes.js` (erros `suspensa` e `identidade`, textos do convite), `views/detalhe.js` (bloco "convite ainda não enviado" com "Reenviar convite"), `views/detalhe-acoes.js` (diálogo de convite, "Verificar agora"), `styles.css` (4 regras `.det-convite`). `?v=20261203b` para `20261203c` em todo `apps/sign`. `api.js` e a entrada não mudaram.

## Como cada achado foi atendido
| Achado | O que foi feito | Prova |
| --- | --- | --- |
| N-01 | ver acima; a tela nunca diz "Aguardando a vez" a quem está na vez; o convite adiado deixa evento, explicação e saída | `t-acoes-db` (bloco N-01: assinatura vale, evento, `sign_env_get`, teto ainda valendo = `email_limit`, 72 h depois = 200 com e-mail e evento `sent`, 6 h depois do convite, fora da vez), `t-acoes` (grupos C3: estado, desativado, timer, diálogo, erros) |
| Aud. N-2 | teto por dono, endereço normalizado, sem oráculo; teto de dono 300 mantido | `t-acoes-db`: 5 grafias da mesma pessoa contam; outras pessoas livres; terceiro não é bloqueado |
| Aud. N-1 | trava do dono (só ela; ver decisão: trava por destinatário seria redundante) | `t-acoes-db`: controle sem a trava estoura (25 passam, 39 na janela); com a trava, 3 rodadas de 25 conexões = 6 passam, 19 `email_limit`, 20 na janela |
| Aud. N-3 | remind revalida; cancel segue possível sem e-mail (decisão) | `t-acoes-db` (suspensa, sem identidade, controle) |
| N-02 | `my_link` zera `attempts` | `t-acoes-db`: 5 CPFs errados, my_link, assina |
| N-03 | ZWNJ/ZWJ entre visíveis; fillers Hangul | `t-p2-db` (persa, família, indiano, bordas, 3 fillers, braille preservado) |
| N-04/N-6/N-8 | 6 VOLATILE; resto registrado | `t-acoes-db` (provolatile e ACL iguais ao ANTES) |
| N-05 | ver "N-05" abaixo | |


## N-05 (t-envio-db intermitente)
Causas isoladas reproduzindo carga (4 execuções paralelas + 4 consumidores de CPU): (a) depois de sair e entrar o roteador pode levar a `#/envio/novo/N` (rota anterior) e a espera do teste só aceitava `#/documentos` ou `#/onboarding`; (b) o teste alterava o banco logo após o seletor do passo 3, antes de a conferência de conta da tela terminar, que então lia o banco já alterado. Correções só no teste (espera aceita a rota; espera "Conferindo sua conta" terminar antes de alterar; diagnóstico nas esperas). Depois: 12 execuções sob estresse 37/37 e 6 execuções em loop 37/37 (antes: 2 falhas em cerca de 8). As causas estavam no teste, não no produto.

## Evidência final (banco local, 03/12)
Segurança de banco e telas da 2.6: t-acoes-puro 104, t-detalhe-puro 120, t-acoes-db 97, t-detalhe-db 13, t-p2-db 277, t-seg-db 118, t-docs-db 22, t-verif-db 205, t-envio-db 37, t-seg 280, t-texto 837, t-docs 530, t-envio 1002, t-envio-no 16, t-layout 99, t-detalhe 1236, t-acoes 1621, t-verif 321 (após teto declarado). Parte 1 (regra 14): t-ac 95, t-onb 496, t-perfil, t-senha 278, t-comp 62, t-regressao 1, t-status 35, t-corr 45, t-admin-aal 13, t-regr-pv 5, t-onb-db 108, t-perfil-db 141, t-ciclo2-12-db 102, t-ciclo2-13-db 103: todos verdes. `node scripts/check.mjs`: 490 arquivos, 0 erro, 0 aviso. `node scripts/smoke.mjs sign`: nenhum problema. Reversão por md5: m7 sobre banco completo = banco até a M6 (125 funções); tudo = banco anterior à Parte 2 (113); guarda da m3 recusa com a M7 aplicada. Deadlock: 300 rodadas x 7 conexões, 0 deadlocks. Capturas abertas uma a uma: convite-bloqueado 320 claro e escuro, convite-bloqueado-sigs 1024 claro, dlg-convite 320 escuro.

## Deltas e tetos
JS: +1.240 B gzip, todo lazy, entrada +-0; CSS +85 B. t-verif: teto da tela 79,2 para 81,0 kB (medido 79,96 kB), declarado em decisoes.md. t-seg inalterado.

## Decisões tomadas
Sem trava por destinatário (redundante e arriscada para deadlock no create); cancel segue possível se suspenso/sem identidade, sem e-mail a terceiros; +tag removido em todos os domínios na normalização; `signature_receipt`, `is_staff` e anônimas com token seguem STABLE (Parte 3).

## O que NÃO foi testado
Supabase real (Postgres, PostgREST, Auth/MFA: M3, M5, M6, M7 só no local com stubs); e-mail e pg_net reais; Safari, Firefox e iOS (clipboard); leitor de tela; zoom 200%; CPU 4x; link `env_` assinando (3.1); teto de dono (300) em concorrência além da trava por dono; trava por destinatário (não implementada, decisão); valores 20/300, opt-out e texto ao destinatário dependem de Yuri/DPO (P2.6-C2-3); aviso por e-mail ao dono do convite adiado (P2.6-C3-2); capturas geradas em 320 a 2560, só parte aberta uma a uma; N-05 só reproduzida sob carga artificial; log do Postgres local cresceu a 50 GB (mitigado). Seção NÃO declarada verificada: cabe ao `verificador`.
