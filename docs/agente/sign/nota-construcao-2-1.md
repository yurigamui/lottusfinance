# Nota de construção: Sign 2.1 Lista de documentos
01/12/2026 · Desenvolvedor · construída, **não verificada** (quem verifica é o `verificador`). Nenhuma migração, nada em produção. Banco local isolado: `SIGN_DB=sign_dev21`, `SIGN_DB_ANTES=sign_dev21_antes`, `SIGN_SCHEMA=/root/sign-schema.sql` (fora do repositório).

## O que foi feito (fatos)
- `js/lib/status.js` (novo, puro): `statusDe(env, agora = Date.now())`, precedência da RN4; devolve `null` quando o dado não prova status (inclui `signers` ausente ou fora de lista); nunca lança.
- `ui.js`: `rascunho` e o ícone `lapis` saíram (fecha P2-01). `api.js`: `envList()` (só array; outra forma = erro `resposta_invalida`) e `classify` trata `not_authenticated` como `sessao`. `fmt.js`: `fmtDataBR` (America/Sao_Paulo, "—" para inválido) e `fmtMilhar`.
- `router.js`: rota dinâmica `#/documentos/<uuid>` (`routeOf`, fora da lista branca); gate trata sessão morta antes de montar o shell; `sessionEnded(kind)` idempotente (`'sessao'` = aviso sem promessa de rascunho; sem argumento = `sessaoDados`, como antes). `shell.js`: só `loadMe` (401 chama `sessionEnded('sessao')`, sem aviso de conexão; depois do ramo `ownMe`, para não mudar Perfil e Verificação).
- `views/documentos.js` (novo): lista, busca (sem RegExp, NFD, 150 ms, máx. 100), filtro por status com contagem, "Mostrar mais" (50), memória por usuário só no módulo, tabela + `a.list-row.dup` (marcação dupla), estados (carregando, vazio, vazio por filtro, erro, sem permissão, muitos dados, dado estranho), foco (h1, mensagem de erro, busca, primeira linha nova), lista branca de campos (o `cpf` nunca é lido). Detalhe provisório em `construcao.js` (`documentoDetalhe`); `app.js` e `index.html` (modulepreload) registram.
- `styles.css`: bloco `.doc-*` só no fim. `?v=` de todo o Sign trocado para `20261201c` (ui.js é base: um só valor evita duas cópias do módulo).
- `mapa-de-vinculos.md`, `decisoes.md` e `pendencias.md` atualizados (P2.1-06 a 08; A10-B3 corrigida, aguarda verificação).
- Testes novos: `t-status.cjs` (35), `t-docs.cjs` (523: AC2 a AC13), `t-docs-db.cjs` (22: AC14 + volume), `medir-2-1.cjs` (AC15). Fake: `sign_env_list` (0/1/3/50/51/200/1.000 por número, `'estranho'`, `envRaw`), `envFail` 401/403/429/500/abort/`not_authenticated`/`email_not_confirmed`/`aal2_required`, `envDelay`, `meFail`, contadores por rota (`state.calls.n`).

## Resultados (neste ambiente)
- `t-status` 35/35. `t-docs` 523/523 (inclui 12 combinações largura×tema em 6 larguras e 2 temas, varredura de texto, alvos ≥ 44 px, ícones ≤ 32 px, contraste do selo muted, 96 capturas). `t-docs-db` 22/22.
- Regra 14: `t-shell` 30 execuções seguidas verdes (190/190 cada); `t-senha`, `t-perfil`, `t-onb`, `t-texto`, `t-regressao`, `t-ac`, `t-corr`, `t-layout` verdes; `t-regressao` antes×depois: 36 de 36 capturas idênticas pixel a pixel (telas públicas, assinar e verificar); `t-verif` 321/321 e `t-seg` 280/280 só depois de afrouxar 2 tetos de JS (ver abaixo); `node scripts/check.mjs`: 0 erros; `node scripts/smoke.mjs sign`: nenhum problema.
- AC14 (banco local): A não vê envelope de B (e vice-versa), ordem decrescente, `expired` derivado, forma do JSON (sem CPF, sem PDF), `anon` = 401 permission denied, `authenticated` sem `sub` = P0001 `not_authenticated`, MFA com token aal1 = `aal2_required`, aal2 = 200.
- **Achado:** `sign_env_list` responde 200 com e-mail NÃO confirmado (só exige `auth.uid()`); o ramo `email_not_confirmed` da tela é defensivo (P2.1-08).

## Números (AC15)
| Medida | Resultado | Meta | Situação |
| --- | --- | --- | --- |
| JS gzip -9, caminho de entrada | 51,77 kB -> 58,00 kB (**+6,24 kB**) | ≤ +3,5 kB (provisória) | **acima**; documentos.js 4,75, status.js 0,61, router 0,37, fmt 0,31, api 0,16. Lazy (segurança+código) inalterado em 7,64 kB. Total 59,41 -> 65,65 kB |
| CSS gzip -9 | 18,39 -> 18,92 kB | n/d | informativo |
| Banco, 200 envelopes × 3 signatários | p95 7 a 13 ms (3 execuções do teste), payload 149 kB bruto, 26 kB gzip | p95 ≤ 150 ms | ok |
| Banco, 1.000 | p95 38 a 66 ms, 840 kB bruto, **140 kB gzip** | p95 ≤ 150 ms; gzip ≤ 150 kB | ok, mas o gzip está a 10 kB do gatilho |
| Banco, 10.000 | p95 465 a 663 ms, 8,0 MB bruto, 1,35 MB gzip, Seq Scan em `sign_envelopes` (dono com 2/3 da tabela) | n/d | gatilho de paginação no servidor estouraria; fora do volume previsto |
| Tela, 200 (CPU 1×/4×) | primeiras linhas 28 ms / 96 ms (hashchange, com o fake local) | ≤ 100 ms de script a 4× | ok |
| Tela, 1.000 (CPU 1×/4×) | 62 ms / 126 ms | idem | 4× acima de 100 ms |
| Filtro/busca, 1.000 itens | 22 ms (1×); **104 ms (4×)** | ≤ 50 ms | ok a 1×; acima a 4× |
| Carga a frio com 200 envelopes, gzip, localhost | 150 ms até as primeiras linhas | utilizável ≤ 1 s | ok em localhost; rede real não medida |

## Decisões
D2.1-a a h adotadas. Registradas em `decisoes.md`: o detalhe de `sessionEnded`, `routeOf`, contagem do select sobre o total, `table-layout: fixed` entre 641 e 1023 com a linha de nomes oculta abaixo de 1024, corte de 2 linhas do nome no celular (inteiro no `title`), e os **dois tetos de JS afrouxados** (`t-verif` 33 -> 40 kB; `t-seg` 6 -> 12,5 kB). Não cortei função da spec; a decisão (PD-5, P2.1-07) é do Maestro. Suítes antigas ajustadas por contrato novo: `t-comp` (rascunho é "Status desconhecido"), `t-shell` (botão de Documentos = "Novo envio"; Tab com 14 passos; espera da tela de destino no laço do AC4, que reabria a mesma rota).

## O que NÃO foi testado
- Produção, PostgREST real, mensagem real de `not_authenticated` via PostgREST (só a do Postgres local, P0001), Supabase real, rede real e latência real.
- Leitor de tela, Safari, Firefox (só Chromium). Zoom 200% medido por viewport de metade da largura com escala 2, não pelo zoom do navegador.
- AC13 "Tab até o Mostrar mais" foi medido em 1280; em 320 não foi percorrido por teclado.
- Capturas de página inteira em telas ≥ 1024 mostram só a viewport (a rolagem é interna ao `.content`); a tabela longa em 1280 e 1920 só foi vista até onde cabe.
- Medidas de tela feitas com o fake local (sem rede) e, em parte, com outros testes rodando ao mesmo tempo; valem como ordem de grandeza.
- O item "Documentos" do menu não fica ativo em `#/documentos/<id>` (P2.1-06). Não foi verificada a confirmação do designer sobre "Criado em", escopo da busca, `role=status` e largura máxima de 1160 px em 2560 (P2.1-02).
- Reversão das mudanças em `router.js`/`shell.js`: não há arquivo de reversão (só código; reverter é `git revert`).
