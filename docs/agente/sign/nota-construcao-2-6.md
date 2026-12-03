# Nota de construção: Sign 2.6 (Lembrar, cancelar e copiar link) + pacote C2 da 2.2

Desenvolvedor, 03/12/2026. Spec: `secao-2-6-acoes-do-envelope.md`. **Status: construída, NÃO verificada.** Nada comitado, nada aplicado fora do Postgres local, nada em produção.

## O que foi feito
- **Banco (arquivos, não aplicados):** M7 `supabase/migrations/20261203120000_sign_2_6_acoes.sql` (`sign_env_remind` trava o envelope e relê o signatário; `_senv_notify` não sobrescreve `notified_at` em lembrete). M2/M3/M5 editadas no lugar (A-1 sem `ip`/`hash`/`owner_*`; A-2 `_sign_text_safe` no filename; A-3 VOLATILE em page/list/get; `is_me` em `sign_env_get`). `reset.sh` (rótulo `2.6`, modo `antes26`) e `gerar-reversao-p2.sh` (`reversao-p2-m7.sql`).
- **Front:** `lib/detalhe.js` (elegibilidade, `lembreteDe`, `acoesDoEnvelope`, `quandoBR`, datas movidas de `fmt.js`), `lib/detalhe-acoes.js` e `views/detalhe-acoes.js` (lazy: diálogos, três ações, cópia em 3 níveis), `views/detalhe.js` (cartão Ações, botões por signatário, região de resultado, releitura, timer de 6 h), `lib/api.js` (`envRemind`, `envCancel`, `envMyLink`), `views/documentos.js` (C2-05), `styles.css` (C2-01 e bloco 2.6). `?v=20261202b` para `?v=20261203a` em todo `apps/sign`.
- **Spec 2.3-2.5** editada no lugar (C2-06). **Spec 2.6** corrigida onde o banco divergiu (seção "Correções após o banco local").

## Divergência da spec encontrada no banco
`sign_env_remind` tinha corrida: 8 chamadas em 8 conexões distintas = 8 e-mails sem a M7; 1 com ela. A spec dizia "sem migração". O teste usa conexões próprias (o fake HTTP usa uma só e esconde a corrida).

## Decisões da construção
Ver `decisoes.md` (03/12, duas linhas). Em resumo: erros recusados antes de agir não releem; token só em memória; uma ação por vez; nunca reexecuta sozinho; cancelar sem motivo.

## Evidência (suítes, Postgres local, fake Supabase; números desta execução)
| Suíte | Resultado |
| --- | --- |
| t-acoes-puro / t-detalhe-puro | 97/97, 103/103 |
| t-acoes (UI, AC6 a AC29, capturas 320 a 2560 claro/escuro) | 1374/1374 |
| t-acoes-db (AC31 a AC34, corrida ANTES x DEPOIS, IDOR, grants, orçamento) | 33/33 |
| t-detalhe (AC13 e AC18 atualizados; C2-01 novo, mostra o defeito sem a regra) | passou nas execuções locais (1223 antes do C2-01; 13 casos do C2-01) |
| t-detalhe-db, t-p2-db (M1..M6), t-seg-db, t-docs-db, t-verif-db, t-envio-db | 13, 251, 118, 22, 205, 37: todas verdes |
| t-seg, t-verif, t-texto | 280/280, 321/321, 837/837 depois de ajustar os tetos e um `replaceChildren` |
| t-docs, t-envio, t-envio-no | 530/530, 1002/1002, 16/16 |
| Parte 1 (regra 14) | t-ac, t-perfil, t-senha, t-comp, t-layout, t-regressao, t-status, t-corr, t-admin-aal, t-regr-pv, t-onb-db, t-perfil-db, t-ciclo2-12-db, t-ciclo2-13-db verdes; t-onb 494/495 numa execução (AC7, timeout de clique) e 496/496 na repetição: **intermitente, não investigado** |
| check.mjs / smoke.mjs sign | 483 arquivos, 0 erro, 0 aviso / "nenhum problema" |
Repetições de t-shell (30x), t-docs (10x) e t-acoes (3x): ver o relatório de entrega.

## Deltas e tetos (regra 14)
gzip -9: JS total +9.784 B; entrada ≈ +0,1 kB (t-seg mede 15.088 B, teto 15.371 B inalterado); lazy novo 6,4 kB (ações) + 3,3 kB (crescimento do Detalhe); CSS +358 B. `t-verif` 69,6 para 79,2 kB (medido 78,1 kB), declarado em `decisoes.md`; `t-seg` só passou a tratar os dois módulos novos como lazy. Metas de desempenho por tela (B-03) **não medidas** nesta entrega.

## O que NÃO foi testado
Leitor de tela; Safari (ClipboardItem) e Firefox; área de transferência em dispositivo real; PostgREST/Auth reais e mensagens reais de 403/409; e-mail real; MFA real (portão aal2 só pelo código; `t-admin-aal` é da Parte 1); o link novo assinando (`assinar.js` ainda não aceita `env_`, 3.1); 29/02 e virada de ano; zoom 200% à mão; duas abas com servidor real; desempenho em 4G e celular real; B-03 (script isolado em 4x) e B-07 (trim cliente x servidor) não tratados; M7 e as edições de M2/M3/M5 nunca rodaram em Postgres real do Supabase (só no local com stubs).

## Observações
- Nas capturas do diálogo de cópia manual aparecem toasts de passos anteriores do mesmo cenário (artefato do roteiro do teste, não do produto).
- Em < 1024 px a ordem de Tab (Ações antes da Linha do tempo) difere da ordem visual (herdada da 2.2; P2.6-06).
- Depois das suítes: `git checkout docs/agente/sign/evidencias-1-3 evidencias-1-4 evidencias-1-5` (regeneradas pelas suítes).
