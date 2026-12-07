# Relatório de Verificação: Sign 2.8 Inbox, ciclo 1

Verificador (contexto limpo), 07/12/2026. Insumos: spec `secao-2-8-inbox.md`, desenho, construído (`views/inbox.js`, `lib/inbox.js`, router, shell, app, api, `.ins-*`, migração `20261203130000`), testes e checklist da Fase 4. Não li nota-construcao. Nada em produção; Postgres local (127.0.0.1:54350) com bancos `ver28c1*`, já apagados; schema real fora do repo; evidências reescritas pelas suítes revertidas com `git checkout` (árvore limpa).

## Veredito: APROVADA COM RESSALVAS (só para a origem Sign; origem Fundos NÃO VERIFICADA no banco)
Nenhum achado bloqueante nem alto. Ressalvas abaixo (médio e baixo) e o que não foi testado.

## Suíte rodada (resultado real)
- `node scripts/check.mjs`: 501 arquivos, 0 erro, 0 aviso. `node scripts/smoke.mjs sign`: nenhum problema (e das demais plataformas).
- 2.8: `t-inbox-puro` 78/78; `t-inbox-db` 63/63 (ANTES=M7, DEPOIS=+M8); `t-inbox` 420/420 (inclui 8 larguras x 2 temas, teclado).
- Regressão (regra 14), em série, bancos isolados: t-shell 190, t-docs 530, t-detalhe 1235, t-detalhe-puro 120, t-acoes 1621, t-acoes-puro 104, t-envio-no 16, t-ac 95, t-seg 280 (teto de JS), t-verif 325 (orçamento), t-layout 99, t-comp 62, t-corr 45, t-status 35, t-regressao 1, t-texto 837, t-perfil 248, t-onb 496, t-senha 278, t-regr-pv 5/5 (rodada à parte), e as de banco: docs 22, detalhe 13, acoes 97, envio 37, p2 277, seg 118, verif 205, onb 108, ciclo2-12 102, ciclo2-13 103, perfil 141, admin-aal 13: todas passaram.
- `t-shell` 30 execuções seguidas: 30 de 30 (AC20).
- Exceção: `t-envio` falhou 1 verificação na 1a rodada (1001/1002: "AC19 passo 3: 1 ocorrência de [preencher] (J-01)") e passou 1002/1002 em 2 reexecuções. Intermitente; ver M-1.

## Achados
**Bloqueante / Alto:** nenhum.

**Médio**
- M-1. `t-envio` AC19 passo 3 é intermitente (1 falha em 3 rodadas). Não reproduzi nem localizei a causa; o código tocado pela 2.8 não mexe no assistente além do bump de `?v=`. Reproduzir: rodar `t-envio.cjs` várias vezes com SIGN_DB único. Evidência: saída da 1a rodada (`FALHA AC19 passo 3`). Possível corrida do teste ao esperar o passo 3 (`ate3`). Dono: desenvolvedor, investigar antes de fechar a Parte 2.
- M-2. Origem Fundos sem verificação de banco (T-06): `sign_my_documents` e `sign_my_link` (incl. a trava `for update of s` da M8) só tiveram ACL, volatilidade e corpo conferidos; comportamento real não testado. `sign_my_documents` não exclui `draft` (a tela trata) e a ordem não tem desempate por id (M8 só desempatou o lado Sign). Aprovação vale só para Sign.
- M-3. Subtítulo enganoso em falha parcial. Por leitura de `views/inbox.js` (`pintar`): `.page-sub` só some quando as duas fontes falham. Se uma falha e a outra vem vazia, aparece "Nenhum documento aguardando a sua assinatura agora." junto do aviso; com itens, a contagem N subestima. Não reproduzi em tela. Sugestão: ocultar ou qualificar o subtítulo quando alguma fonte falhou.

**Baixo**
- B-1. Payload de `sign_env_inbox` com 1.000 itens = 254,9 kB bruto, a 1,1 kB do gatilho de 256 kB (P2.8-07). Gzip 26 kB; p95 12,1 ms. Sem paginação no servidor, qualquer usuário acima de ~1.000 envelopes recebidos cruza o gatilho. Acompanhar.
- B-2. EXPLAIN local usa Seq Scan (todas as linhas casam); o índice `sign_env_signers_email_idx` existe, mas seu uso com volume real não foi provado.
- B-3. Ícone `check` do menu "Para assinar" é o mesmo de "Verificar" (built:false), já registrado no desenho.
- B-4. Aviso do token uma vez por faixa (decisão do Maestro, desvio consciente da spec literal "por item"); aceito, ligado por `aria-describedby`.

## Orçamento de JS (avaliação independente)
- Entrada: +270 B declarados (app +98, api +97, router +34, shell +52). Hipótese da spec 0,3 kB: dentro. Teto `t-seg` 15.420 B (medido 15.364, folga 56 B): razoável e declarado, mas a folga é mínima; a próxima seção vai precisar subir de novo.
- Lazy: medi gzip -9 de `views/inbox.js` 4.942 B + `lib/inbox.js` 2.882 B = 7,8 kB somados (7.454 B juntos). Contra a hipótese de 4 kB é +86%, estouro real; mas fica fora do caminho crítico (import() só ao abrir a rota), é coerente com 2.2 (10,2 kB) e 2.6 (9,6 kB), e o teto de `t-verif` subiu de 81,0 para 89,1 kB (medido 87,9, folga ~1,2 kB). Avalio como razoável e aceitável; sem ação além de manter o registro. Não medi CSS gzip separado nem LCP em 4G.

## Evidências por bloco do checklist
1. Funcional: AC3 a AC10 em `t-inbox` passam (faixas, "Assinar" Sign e Fundos com corpo exato `{p_signer}`, 1 chamada por intenção, token inválido, erros RN8, duas fontes em paralelo, estados). Prova própria: `lerLista` descarta `cpf`, `email`, `token`, `pdf_b64`, item sem UUID, `null`, array; `declined` vira "Situação desconhecida" sem botão; objeto não-array lança `resposta_invalida`.
2. Vínculos: rota na WHITELIST, `entrarDoc` na entrada fria, menu "Para assinar" com aria-current e "Documentos" apagado (AC2, AC11 passam; t-docs, t-detalhe, t-ac, t-shell sem regressão). Mapa de vínculos: conferido por teste, não preenchi o arquivo (fora dos insumos).
3. Estados/borda: carregando, vazio, parcial, erro total, sem permissão, abrindo, erro ao abrir, 200 itens, nome 140 e `from` 160 sem espaço: capturas abertas e olhadas (ex.: sucesso 320 claro, sucesso 1280 escuro, longos 320 escuro, parcial 768 claro, erro-abrir 375 claro, vazio 2560 claro). 1.000 itens: tempo no front verificado por AC12; sem tarefa longa > 200 ms.
4. Dados: Inbox só lê. M8 sem dado novo. Sem duplicidade; `from`/`fund` são texto do envelope/coleção.
5. Segurança: nas 4 funções `SECURITY DEFINER`, VOLATILE, `search_path=""`, sem execute para anon/public, com authenticated (consulta própria em pg_proc). RLS ligado em `sign_envelopes`, `sign_env_signers`, `fund_collection_signers`. Banco: IDOR de `p_signer` = `not_found`; anon negado; sem e-mail confirmado = `email_not_confirmed`; MFA aal1 = `aal2_required` (leitura e my_link); caixa mista casa; cancelado/recusado/vencido não aparece, assinado permanece; sequencial `waiting` e `not_your_turn`; JSON sem CPF/PDF/id de envelope; hash guardado = sha256 do token. CPF nunca na tela, storage, URL, console, title, data-* (AC4/AC13 passam; grep sem innerHTML/eval/console/storage no código novo, passa). Alertas do Supabase: não consultados (sem produção).
6/7. Design e responsivo: 8 larguras (320 a 2560) x 2 temas, sem rolagem horizontal e sem sobreposição nos testes; nas capturas que abri, sem cortes visíveis. As 160 capturas não foram todas abertas por mim (olhei ~7 representativas).
8. Acessibilidade: AC16 passa (Tab, foco visível, "Mostrar mais" por teclado, sem armadilha); contraste do selo muted >= 4,5:1 medido nos dois temas. Leitor de tela e zoom 200% não testados.
9. Desempenho: `sign_env_inbox` p95 3,5 ms (200) e 12,1 ms (1.000), payload 51 kB e 255 kB.
10. Conteúdo: `t-inbox`/`t-texto` sem `[preencher]`, null, undefined, NaN, Invalid Date ou código cru em todos os estados e larguras.
11. Regressão: lista acima.

## O que NÃO foi testado
- Banco de Fundos (`sign_my_documents`, `sign_my_link`, trava da M8): sem tabelas do Partners (T-06). Origem Fundos só com fake no front.
- Ponta a ponta com `assinar.html` e token `env_` (DEP-3.1): hoje mostra "Link indisponível"; a 2.8 não pode ir a produção antes da Parte 3 (R2.8-1). Só a URL e o formato do token foram conferidos.
- Navegador real contra Supabase real, e-mail real, leitor de tela, zoom 200% manual, dispositivos reais, LCP em 4G, CPU 4x, CSS gzip.
- Alertas de segurança e desempenho do Supabase; migração M8 em produção/branch (só Postgres local).
- `t-envio` intermitente não diagnosticado (M-1).
- Reprodução em tela do M-3 (achado por leitura de código).
- Mapa de vínculos preenchido (arquivo fora dos insumos).
