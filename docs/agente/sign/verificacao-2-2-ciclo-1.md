# Relatório de Verificação: Sign 2.2 (Detalhe do documento e linha do tempo) + pacote C2b, ciclo 1

Verificador (contexto limpo). Data: 03/12/2026. Commit verificado: d526c26. Banco: Postgres local 127.0.0.1:54350 (SIGN_DB=ver2_a1, ver2_a2). Nada em produção, nada commitado, nenhum código editado.
Fontes: `secao-2-2-detalhe-e-linha-do-tempo.md` (inclui C2b) e `secao-2-3-a-2-5-novo-envio.md` (D2.3-b, AC9, AC21, AC11, RN5.7). Não li nota de construção.

## Veredito: APROVADA COM RESSALVAS
Nenhum achado bloqueante ou alto. 1 médio (visual a 320 px), 6 baixos. Todas as suítes em série ficaram verdes, exceto 1 falha intermitente em t-docs que não se repetiu em 3 reexecuções.

## Suítes (em série; `node scripts/check.mjs`: 474 arquivos, 0 erro, 0 aviso)
| Suíte | Resultado |
| --- | --- |
| t-detalhe-puro | 105/105 |
| t-detalhe-db | 13/13 |
| t-p2-db | 251/251 (inclui C2b-4a/4b: filename diferente = idem_mismatch; 250 vs corte em 200 = replay) |
| t-detalhe | 1225/1225 (inclui AC17, 256 capturas) |
| t-envio / t-envio-no / t-envio-db | 1002/1002, 16/16, 37/37 |
| t-docs-db | 22/22 |
| t-docs | 1a execução 522/523 (falha: "AC10 voltar mantém busca e filtro do mesmo usuário"); reexecuções 1, 2, 3: 523/523 (ver B-05) |
| t-seg-db / t-seg | 118/118, 280/280 |
| t-verif-db / t-verif | 205/205, 321/321 |
| t-texto | 837/837 |
| t-shell | 190/190; 30 execuções seguidas: 0 falhas |
| Parte 1 (regra 14) | t-ac 95, t-onb 496, t-perfil 247, t-senha 278, t-comp 62, t-layout 99, t-regressao 1, t-status 35, t-corr 45, t-admin-aal 13, t-regr-pv 5, t-onb-db 108, t-perfil-db 141, t-ciclo2-12-db 102, t-ciclo2-13-db 103: todas verdes |

`git checkout` das evidencias-1-3/1-4/1-5 feito (as suítes as regeneraram); árvore limpa.

## Testes à mão (script próprio em Playwright contra o fake, e psql local)
- Troca A para B por hash: conteúdo troca; Voltar do navegador reabre A; F5 mantém o Detalhe. OK.
- Título da aba "Detalhe do documento" (sem nome do documento); localStorage/sessionStorage/console sem nome, e-mail, CPF. OK.
- Teclado: Tab percorre pular para o conteúdo, logo, menu, avatar, "Voltar para Documentos", "Atualizar", os 5 botões de ação, todos com foco visível. Cliques, Enter e Espaço nos 5 botões: 0 chamadas de rede, sem navegar; `aria-disabled="true"` com `aria-describedby` válido. OK.
- Sem `[preencher]`, `undefined`, `null`, `NaN`, `Invalid Date` no texto do Detalhe. OK.
- Sair da conta apaga `lottus.sign.idem` e leva a `#/entrar`. OK.
- Banco (SELECT/chamada de RPC em transação com rollback, ver2_a2): usuário B pedindo o envelope de A = `not_found/P0001`, idêntico a uuid inexistente (mesma mensagem e SQLSTATE); `anon` = "permission denied for function"; dono recebe CPF `***.444.777-**` (nenhum de 11 dígitos), sem `pdf_b64`; `events[].ip/hash` e `owner_*` existem no payload mas a lista branca do cliente os descarta (RN17).
- Retorno pós-login (AC11): cobertura da suíte (a, b, c MFA, c2, e outra conta, f valores inválidos, g maiúsculas) passou. Código lido: `onboarding.js:107` chama `ctx.afterLogin`, que consome o `de`.

## Desempenho (AC20)
- Medido por mim (Chromium, CDP, CPU 4x, fake local, `#hash` até `.det-grid` presente; inclui roteador, import() e ida e volta ao fake): 10 signatários: 110 a 160 ms (1x: 34 a 87 ms); 500 eventos (50 visíveis): 133 a 211 ms (1x: 33 a 52 ms). Tarefas longas: 60 e 98 ms (nenhuma > 200 ms). "Mostrar eventos anteriores" com 500 eventos: 21 ms (1x), 67 ms (4x).
- Hipóteses da spec: primeira pintura ≤ 100 ms de script em 4x e "Mostrar anteriores" ≤ 50 ms. Medida de parede em 4x passa de 100 ms na carga fria e o clique de "mostrar mais" passa de 50 ms em 4x. O tempo só de script não foi isolado. Ver B-03.
- Banco: t-detalhe-db mediu EXPLAIN/p95/payload com 10 signatários e 500 eventos (13/13, sem `pdf_b64`); não repeti os números.
- Tamanhos gzip -9 (medidos por mim): `views/detalhe.js` 4.880 B + `lib/detalhe.js` 3.399 B = 8.279 B lazy (hipótese 7 kB); entrada: fmt +295, api +372, router +265, ui +144, app +157 (+ shell, entrar) = o delta declarado de +1.254 B; CSS +616 B (limite 1,0 kB: OK). Tetos subidos: t-seg = 11.895 + 307 + 1.915 + 1.254 = 15.371 B (medido + folga anterior, sem acréscimo escondido); t-verif 59,4 para 69,6 kB = +10,2 kB declarados (1,25 de entrada + 8,0 do Detalhe lazy + 0,8 do assistente lazy). Justificativa razoável: valores medidos, declarados em decisoes.md, sem folga extra; o Detalhe lazy não pesa no caminho de entrada. Ressalva B-02.

## Capturas olhadas (de fato abertas)
320 claro: recusado com motivo de 500 caracteres; nome 140/e-mail 160/XSS; 375 claro: aguardando; 320 escuro: carregando; 375 escuro: erro; 768 claro: não encontrado e 10 signatários (recusado); 1024 claro: sem permissão; 1280 escuro: enviado; 2560 claro: cancelado (teto de ≈1.160 px centrado, OK). Assistente: banner "Retomamos…" com ícone "i" em 320 claro e 1280 escuro (C2b-3b OK, ícone de informação, ≤ 32 px). Demais combinações (256 arquivos) verificadas só pelas medidas automáticas do AC17 (sem rolagem horizontal, alvos ≥ 44 px, ícones ≤ 32 px, contraste AA dos selos muted), todas verdes.

## Achados
### B-01 (Médio) Datas dos signatários quebram no meio do número a 320 px
- Reproduzir: `#/documentos/<id>` de um envelope recusado ou com 2 signatários, viewport 320 px, tema claro. Na lista de datas do signatário ("Convite enviado em", "Abriu em", "Recusou em") a data/hora vira "02/12/20" + "26 19:26" (quebra dentro do ano).
- Evidência: `det-recusado-motivo500-320-claro.png` (também visível em `det-nome140-email160-320-claro.png`). As verificações automáticas não pegam (não há rolagem horizontal).
- Causa provável: `.det-sig { overflow-wrap: anywhere }` herdado por `.det-datas dd` com coluna `minmax(0,1fr)`. Sugestão: `white-space: nowrap` no `<time>` ou empilhar rótulo e valor até 360 px.

### B-02 (Baixo) Orçamento acima das hipóteses, declarado
Entrada +1,25 kB contra a hipótese de ≤ 0,35 kB (+0,10 do C2b-3); Detalhe lazy 8,28 kB contra ≤ 7 kB. `fmtDataHoraBR`/`fmtHoraBR` (+295 B em `fmt.js`) só são usadas pelo Detalhe e poderiam ficar no módulo lazy, tirando esses bytes do caminho de entrada.

### B-03 (Baixo) Metas de desempenho de tela não demonstradas
Ver "Desempenho". Hipóteses (não metas do manual), sem tarefa longa > 200 ms. Pedir medição de script isolado (Performance trace) ou ajustar a hipótese.

### B-04 (Baixo) Capturas a partir de 1024 px cortam o conteúdo
O shell tem rolagem interna; o `fullPage` mostra só a altura da janela em 1024 a 2560. Signatários e Linha do tempo abaixo da dobra nessas larguras não aparecem nas capturas (só nas medidas). Sugestão: capturar o `.content` com altura ampliada.

### B-05 (Baixo) t-docs intermitente
1 falha em 4 execuções, em "AC10 voltar mantém busca e filtro do mesmo usuário" (volta do Detalhe para a lista). Tem cara de corrida do teste (`pronta` antes de o filtro reaparecer), mas não descartei corrida no produto. Reexecuções 1 a 3 verdes.

### B-06 (Baixo) Spec 2.3 a 2.5 com texto antigo ao lado do novo
Linha 36 (D2.3-b) e linha 139 (RN5.7, `go('#/documentos', true)`) seguem com o texto antigo; a correção entrou como anexo nas linhas 412 a 414. Quem lê só a seção original se engana. Sugestão: editar no lugar ou marcar "substituído".

### B-07 (Baixo, observação de código, não reproduzida) Normalização do filename
O cliente normaliza com `String.trim()` (remove tab, nbsp, quebra de linha) e o servidor com `trim()` do Postgres (só espaço). Nomes de arquivo que diferem só nesses caracteres geram a mesma chave no cliente e impressões diferentes no servidor: resultado é `idem_mismatch` tratado com chave nova (sem dano). Edge improvável.

### Notas (sem severidade)
- `[preencher]` aparece no passo 3 do assistente (aviso J-04, jurídico); pendência J-04 já registrada em `pendencias.md` e fora desta seção. No Detalhe: zero (busca no código e varredura de texto em t-detalhe e t-texto).
- AC11d (onboarding) na suíte conclui o onboarding por atalho (força `onboarding_done` e navega a `#/onboarding/3`); o caminho real de término foi lido, não executado de ponta a ponta.

## Checklist por bloco
1. Funcional: OK (tabela elemento por resultado = t-detalhe 1225 verificações + meus testes; 3 caminhos de erro: 500, 403, not_found, 429, badBody, módulo).
2. Vínculos: OK (mapa de vínculos tem as linhas do Detalhe; Voltar, F5, sessão expirada, MFA, outra conta, sair). Onboarding de ponta a ponta: parcial (ver notas).
3. Estados: OK (carregando, erro, não encontrado, sem permissão, e-mail não confirmado, vazio, 10 signatários, 500 eventos, texto 140/160/500). 29/02 e virada de ano: não testado.
4. Dados: OK (t-detalhe-db, t-p2-db, consultas do auditor-dados não repetidas por mim).
5. Segurança: OK (IDOR idêntico a inexistente, anon negado, CPF mascarado, sem pdf_b64, XSS literal, `idem` apagada na saída e na troca de usuário). Alertas do Supabase real: não rodados.
6. Design/UX: OK com B-01.
7. Responsivo: OK exceto B-01 e B-04 (evidência).
8. Acessibilidade: OK (teclado, foco visível, alvos ≥ 44 px, ícone e texto nos selos, contraste dos muted por cálculo). Leitor de tela: não testado.
9. Desempenho: ver B-02 e B-03.
10. Conteúdo: OK no Detalhe; J-04 pendente no assistente.
11. Regressão: toda a lista acima verde (Parte 1, 2.1, 2.3 a 2.5, shell 30x).

## Não testado
Leitor de tela (NVDA, VoiceOver); Safari e Firefox; zoom de 200% à mão; 29/02 e virada de ano; duas abas com servidor real; PostgREST/Auth reais e mensagens reais de 403; e-mail real e link do e-mail (M6 não aplicada); MFA real; onboarding completo de ponta a ponta com retorno ao Detalhe; alertas do Supabase (security/performance advisors) e `sign_env_get` em Postgres real com volume; desempenho em 4G/LCP e em dispositivo real; capturas abaixo da dobra em 1024 a 2560; chamada a 1.000 registros na lista; nenhuma ação (lembrar, cancelar, baixar) existe nesta seção.
