# Nota de construção: 2.2 Detalhe do documento e linha do tempo + pacote C2b

Status: **construída, NÃO verificada** (quem constrói não aprova). Spec: `secao-2-2-detalhe-e-linha-do-tempo.md`. Data: 03/12/2026. Banco só local; nada em produção; migrações não aplicadas.

## O que foi feito
- **Dados:** M5 (`20261201124000_sign_p2_env_create.sql`) editada no lugar: `filename` normalizado entra no `payload_hash` (C2b-4). Nenhuma migração nova.
- **Lógica:** `lib/detalhe.js` (puro: lista branca, SIT, EVENTO, CPF só mascarado, ações, banners), `api.envGet`, `api.idemAlheia`, `lib/envio.js` (chave `{fp,idem,t,u}`, 403 = `semPermissao`), `lib/router.js` (`safeDe` com UUID, `guardarDe` no gate, no MFA e em `sessionEnded`; flash `entrarDoc`), `lib/fmt.js` (data e hora BR).
- **Interface:** `views/detalhe.js` (lazy), cartões Resumo, Signatários, Linha do tempo e Ações; estados carregando, ok, erro, não encontrado, sem permissão, e-mail não confirmado; releitura silenciosa; paginação de 50 em 50 eventos. `views/envio.js`: ícone "i" nos banners informativos, sucesso vai ao Detalhe, aviso ao voltar. `shell.js`: menu ativo por UUID. CSS `.det-*` no fim de `styles.css`.
- **Cache:** `?v=20261202b` em todo `apps/sign`.
- **Testes novos:** `t-detalhe-puro` 105, `t-detalhe` 1225, `t-detalhe-db` 13; `t-envio` (grupos C2b) 1002; `t-p2-db` 251 (4 checks C2b-4).

## Evidências (rodadas em 03/12, sequenciais, bancos únicos)
t-seg 280, t-verif 321, t-texto 837, t-docs 523, t-comp 62, t-perfil 247, t-senha 278, t-ac 95, t-onb 496, t-corr 45, t-layout 99, t-status 35, t-regressao 1, t-envio-no 16, t-envio-db 37, t-docs-db 22, t-seg-db 118, t-verif-db 205, t-onb-db 108, t-perfil-db 141, t-p2-db 251, t-ciclo2-12-db 102, t-ciclo2-13-db 103, t-admin-aal 13, t-shell 190 (10 execuções seguidas, todas verdes). `node scripts/check.mjs`: 0 erro. `node scripts/smoke.mjs sign`: nenhum problema. Capturas 320 a 2560, claro e escuro, de 16 estados (256 PNGs, fora do repositório, em `scratchpad/shots-det`); abertas em tamanho real: recusado com motivo de 500 caracteres (320), nome 140 e e-mail 160 (375), enviado escuro (1280).

## Medidas (declaradas em decisoes.md)
JS de entrada +1.254 B gzip; Detalhe lazy 8.217 B; assistente +823 B; CSS +605 B. `sign_env_get` com 10 signatários e 508 eventos: 90 kB bruto, 22 kB gzip, p95 ~9 ms (banco local). Tetos do `t-seg` e do `t-verif` subiram por declaração.

## Mudanças em testes existentes (regra 14)
`t-seg` AC8: após o código do MFA a volta é ao destino guardado (`#/conta/seguranca`), não a `#/documentos`. `t-envio`, `t-envio-db`, `t-docs`: o sucesso vai ao Detalhe. `t-envio` C2b-3: o fake de falha é armado depois de `abre()`.

## NÃO testado
Leitor de tela real; Safari e Firefox; e-mail real e M6 (link do e-mail); PostgREST real; contraste em dispositivo real; duas abas com servidor real; MFA real; onboarding completo no retorno do e-mail (só `afterLogin` simulado); celular real e memória; `t-regr-pv` (duas rodadas) e `t-regressao` completo contra a base antiga; 3º Voltar do navegador (C2b-5b); desempenho de primeira pintura com CPU 4x e "Mostrar anteriores" (AC20) não medidos nesta rodada; `t-texto` não foi ampliado com os textos do Detalhe (cobertos em `t-detalhe`). Se a recusa também grava `cancelled` no servidor real: não confirmado (P2.2-02).
