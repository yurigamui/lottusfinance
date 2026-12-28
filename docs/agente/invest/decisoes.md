# DECISÕES: Lottus Invest
| Data | Decisão | Motivo | Quem decidiu |
| --- | --- | --- | --- |
| 09/12/2026 | v1 é só consulta; aplicar, resgatar e ofertas ficam na v2 | Teste do enxuto; risco CVM | Yuri |
| 09/12/2026 | Front web estático responsivo em `apps/invest` (sem Expo) | Sem código Expo no repo; padrão do repositório | Yuri |
| 09/12/2026 | Login por conta Supabase vinculada por convite (`invest_claim`); link pessoal legado segue só com posição | Extrato e informe são dados sensíveis | Yuri |
| 09/12/2026 | Informe de rendimentos sai como "documento informativo, sem valor fiscal oficial" até validação; validador a indicar | Implicação fiscal/CVM | Yuri |
| 09/12/2026 | MFA (TOTP) opcional no Invest na v1 (P1-01) | Dado financeiro, sem travar o acesso | Yuri |
| 09/12/2026 | Domínio do Invest: `invest.lottusfinance.com.br` com rotas por hash (P1-02) | Já é o usado no convite em produção | Yuri |
| 09/12/2026 | Maestro redige o texto do e-mail do convite (A5), sem promessa de oferta; vai ao jurídico antes de entrar em produção | Regra CVM: oferta só com convite do emissor; v1 só consulta | Yuri (autorizou a redação) |
| 09/12/2026 | G2 da Parte 1 fechado com suposições marcadas: aceite versionado, limites de reenvio (60 s, 3/h), SMTP e remetente seguem `[preencher]`/hipótese até o Yuri (P1-03, P1-04, P1-08, P1-09) | Gate G2(d): decisões abertas registradas como suposição | Maestro |
| 09/12/2026 | Sem aba Criar no Entrar; `#/criar` exige convite; rota `#/nova-senha` e `#/conta` adicionadas | Becos sem saída B1, B5, B6 do Designer | Maestro |
| 09/12/2026 | Migração de acesso aplicada direto em produção, sem branch | Escolha do Yuri entre branch de teste e aplicação direta; rollback salvo e corpos conferidos | Yuri |

## 09/12/2026 · 1.4 Vincular (Maestro)
- Sem aviso "Sua sessão terminou" para quem nunca teve sessão em `#/vincular`; aviso só se havia sessão.
- "Conta vinculada." não avança sozinha quando o aceite falha (dá tempo de ler o aviso); sem erro avança em 3 s.
- 401/JWT em `invest_me` leva a `#/entrar` com aviso de sessão, não a `#/sem-acesso`.
- Os dois clientes Supabase (persistido e anônimo) geram o aviso "Multiple GoTrueClient instances" no console; esperado, sem dado pessoal.

## 09/12/2026 · 1.5 Recuperar senha (Maestro)
- Espaço no fim da senha é aceito (igual criar/entrar; gerenciadores e frases-senha). Spec corrigida.
- 429 não oferece "Tentar de novo" (contagem de 60 s e trava já impedem); 5xx limpa formulário; rede mantém o digitado. Spec corrigida.
- Troca de senha por recuperação encerra a sessão em todos os dispositivos (`signOut` global): o Auth não revoga sessões ao trocar a senha e recuperar a conta costuma ser a resposta a acesso indevido. Mensagem informa o usuário.

## 09/12/2026 · 1.6 Conta e sair (Maestro)
- Desativar a verificação em duas etapas sempre exige o código atual (também garante aal2).
- Cancelar a inscrição ou sair com a chave à mostra faz `unenroll` do fator não verificado (melhor esforço).
- Falha do logout global (rede/5xx) mantém a sessão com "Tentar de novo"; 401/403/404 contam como sessão já inválida.
- "Voltar" da Conta só devolve `#/painel` ou rota privada anterior da lista branca.
- Saída pela Conta limpa tudo do Invest (estado, aceite, token do convite, storages `lottus.invest.*`, exceto contadores de reenvio/recuperação). Ordem: `signOut` primeiro, depois limpeza (senão o logout não chega ao servidor).
- P1 (decisão do Maestro, aplicar na 1.7): "Sair" da tela sem-acesso variante padrão limpa tudo como a Conta; na variante "e-mail diferente", "Sair e entrar com outro e-mail" mantém o token do convite na aba (é o que o usuário precisa para reusar o convite).

## 10/12/2026 · Migração 2 aplicada em produção
`20261212100000_invest_aal2_termos_parciais` aplicada (autorização geral do Yuri + "Pode seguir"; verificador: segura). Antes: 0 contas/aceites/versões, hashes iguais à migração 1. Depois: anon só `invest_invite_get`; helpers sem anon/authenticated; 4 RPCs só authenticated; `DEFAULT NULL` nos 2 parâmetros; índice novo presente, antigo removido. Resolve I-032 e I-034; I-035 pronta (guarda de termos para as RPCs de dado). A-01/I-024 só fecha quando as RPCs legadas (`invest_interest/offers/portfolio/redeem_request`, sem aal2/termos) forem substituídas ou protegidas: gate da Parte 2 (I-037). Não publicar termos nem vincular contas reais antes disso (M1/M2).

## 10/12/2026 · Refatoração visual etapa A, casco de autenticação (Desenvolvedor)
- Casco novo `div.auth.iv-page` (painel `aside.auth-side` + `div.auth-main` + `footer.auth-foot` dentro do `.iv-page`), igual a Partners/Wealth/Admin; formulário sem cartão (`section.auth-card.iv-card`, sem classe `.card`). Opção `single` removida de `pagina()`; `cartaoI(icone, titulo, ...)` e `cartaoX({icone, largo}, ...)` criados em `ui.js`; ícones por DOM em `js/lib/icones.js`.
- Copy do painel lateral (aguarda OK do Yuri): título "Lottus Invest"; subtítulo "Consulte os seus investimentos." (sem oferta, taxa, valor ou rentabilidade).
- Rodapé: "Lottus Invest" + link "Termos e Privacidade". O desenho pedia `[preencher]` para dado não confirmado (razão social e CNPJ), mas a regra da 1.7 (AC5) e do projeto é que `[preencher]` nunca apareça na tela; por isso a linha de razão social/CNPJ NÃO foi exibida e ficou registrada como pendência (P-VIS-01). A frase "Para criar a conta é preciso um convite do fundo." (Entrar sem convite) foi para o rodapé.
- Divergências deliberadas do Partners (design, achado 4): borda do campo em `--line-strong`; olho de 44 px; botão desabilitado a 0,75; sem `white-space:nowrap` no botão; `<h1>` no título; sem `aria-live`; tema segue o sistema (Partners força claro).
- Subtítulo do painel é `div` (não `p`) para o teste de convite (`#invest p` primeiro = frase do convite) continuar valendo; o painel é `aria-hidden`.
- Blob decorativo do painel é fundo do `::after` (não passa da borda: sem "cortado" nas medições). Animação do modal só com `transform` (com opacidade o contraste medido no primeiro quadro dava falso negativo).
- Botão principal com seta: texto em `span.btn-t`; `busy()` e `rotulo()` escrevem nele. "Sair de todos os dispositivos" ficou `.btn.danger` e o modal recebeu `perigo`.
- Testes ajustados só onde o DOM mudou de propósito: a medição de corte ignora `.sr-only` (texto do olho) e `d.btn` de termos usa filtro por texto (o `text-is` achava o span do rótulo). Versão de cache `?v=20261213a` em tudo.

## 10/12/2026 · Migração 2.1/2.2 aplicada em produção
`20261213100000_invest_painel_gate` aplicada (autorização geral do Yuri; verificador e auditor com ressalvas, sem bloqueio). Efeito: `invest_interest`, `invest_offers`, `invest_redeem_request`, `invest_portfolio` sem execute para clientes (v1 só consulta; I-037 fechada); `invest_painel(p_funder)` criada (aal2 + termos + vínculo, lista branca de chaves, cotas fora). Conferido: anon só `invest_invite_get`; authenticated executa `invest_painel` e as 4 RPCs da Parte 1; helpers sem acesso. Desempenho medido em produção: 135 ms (1 investidor). Reverter: `supabase/rollback/20261213_invest_painel_gate_reverter.sql` (antes do rollback da migração 2).

## 10/12/2026 · Design da casca interna e do Painel (2.3 a 2.7) aceito
Aceitas as divergências propostas pelo designer: sem `role=status` nos avisos; aviso de aporte pendente sem ação (sem destino existente); sem "Ver mais" nas posições (contrato sem paginação; pendência ao arquiteto); rótulo visível na sidenav; sem botão "Voltar" na Conta; seletor de fundo só em `#/painel`; `--focus-forte` dentro da casca (candidato a token compartilhado, I-039). Textos D1 a D9 dependentes do Yuri/jurídico ficam `null` e fora da tela (`textos-painel.js`). Rendimento/juros pagos fora da tela até P2-03.

## 11/12/2026 · Construção da casca (2.3) e Painel (2.4 a 2.7): divergências aceitas pelo Maestro
1. Seletor de fundo com "Todos os fundos" + cada fundo (segue P2-06; `invest_painel(null)` já devolve totais por fundo, sem somar entre fundos; h3 por fundo).
2. `terms_unavailable` só em `MSGS` e tratado só por `painel()`; nas demais telas vale como `rede`.
3. Guarda com `me()`: falha de rede/5xx não bloqueia (erro inline na Conta, erro global no Painel); `sessao`, `forbidden`, `mfa_required`, `terms_pending` bloqueiam antes da casca.
4. `perfilSemPendencia`: vincular e termos limpam `pendente` após aceite (evita releitura e laço).
5. `sair({keepReturn})` preserva a rota atual como `returnTo` (corrige também o 401 da Conta).
6. Marca da sidenav fora do Tab (`tabindex=-1`); rodapé oculto enquanto o painel carrega (CLS 0).
7. Avisos sem texto aprovado ficam fora da tela (D3 `null`).
Suítes da Parte 1 ajustadas só onde o DOM mudou (Conta AC2/AC8/AC10/AC11; mocks de `invest_painel` vazio). Construtor: 8 suítes + painel 160/160 verdes, check 0 erro, JS 98 KB gzip, cartões ~1,7 s em 4G simulado.

## 11/12/2026 · Correções do ciclo 1 (2.3 a 2.7)
Pontos de quebra: tabela de Posições a partir de 821 px (cartões até 820; antes 761/760); grade de 2 colunas a partir de 1181 px (antes 1100). Colunas numéricas, datas e cabeçalhos em `nowrap`; só o nome da série quebra. Valores monetários em `span.vlr` (sinal e R$ juntos; até 260 px o número pode quebrar). Fonte do KPI proporcional ao cartão (`clamp(14px,8cqi,28px)`, container query), no lugar de 20 a 28 px do design, para não estourar com R$ 999.999.999,99 (aceito; suporte Safari 16+ não testado). Seletor sincronizado após retry (`sincronizarSeletor`). `?v=20261214b`.

## 12/12/2026 · Verificação 2.3 a 2.7 ciclo 2: aprovada com ressalvas
R-01 (valor em R$ quebra no meio do número de 160 a 220 px): ACEITO como está (dentro do que a ficha 2.4 AC5 prevê para 160 px; fonte 14 px legível; sem corte nem rolagem). R-02/R-03 (rolagem interna da tabela sem sinal visual e sem acesso por teclado, só com dados extremos em 821 a 840 e 1181 a 1200 px): corrigir (role=region, aria-label, tabindex=0 e sinal visual) antes de fechar a Parte 2. V-05 segue em I-039.
- 23/12 · invest_evolucao APLICADA em produção (OK do Yuri); grants conferidos: anon=false, authenticated=true, public=false. Sem medição de p95 real.

## 23/12/2026 · Parte 3, construção enxuta (Evolução)
- Rota `#/evolucao` na casca, item "Evolução" entre Painel e Conta (ícone `evolucao`), link "Ver evolução" no Resumo do Painel. Rota liberada só se `TXE.valor` (E-T01) não for nulo.
- Gráfico SVG próprio (`lib/grafico-svg.js`, sem biblioteca): desenhado na largura real do contêiner, janela dos K pontos mais recentes, cor/traço/fonte só por classes CSS, `fill="url(#...)"` como única exceção; quadro de leitura sempre no DOM; tabela equivalente com todos os pontos.
- Textos do grupo B: propostas neutras do design como provisórias, em arquivo único (ver `pendencias.md`).
- Movimentações e Informe de rendimentos: construídos por outro agente em paralelo (fora desta entrega); nenhuma migração criada por esta construção.

## 23/12/2026 — `invest_conta_aceites` sem `_invest_require_terms` (decisão do Maestro, apontada pelo auditor)
A RPC exige aal2 e vínculo, mas não termos em dia, de propósito: o investidor com termo pendente ou sem versão publicada precisa ver o que já aceitou e pedir seus dados (LGPD). Devolve só versões e datas de aceite do próprio usuário. Reversível.

## 23/12/2026 — Timeout das RPCs de dado (achado A1 do auditor)
`set statement_timeout to '5s'` dentro da função não interrompe a consulta em andamento; o teto efetivo é o `statement_timeout = 8s` do papel `authenticated` (conferido em produção). Texto e testes devem dizer isso. Custo de `invest_serie`/`invest_informe` é linear nos aportes do cadastro; maior cadastro hoje: 12 aportes e 7 resgates (risco baixo).

## 24/12/2026 — 4 migrações aplicadas em produção, com OK do Yuri ("Aplicar as 4")
`invest_movimentos`, `invest_informe`, `invest_serie_detalhe`, `invest_conta`, uma por vez, nessa ordem. Antes: as 4 funções não existiam (nada a copiar de backup; só funções novas, sem alteração de dados; reversão em `supabase/rollback/20261223_*`). Depois: SECURITY DEFINER, search_path vazio, anon=false, public=false, authenticated=true. A `invest_conta` teve uma colisão de versão no registro de migrações do Supabase na 1ª tentativa (nada criado); repetida com sucesso. Não testado em produção: chamada real com usuário aal2 (nenhum investidor tem termos publicados, ver I-033).

## 28/12/2026 · Publicar as minutas jurídicas COMO ESTÃO, com [preencher] visíveis (decisão do Yuri)
O Yuri revisou as minutas de 23/12 (`juridico/termos-de-uso.md`, `juridico/politica-de-privacidade.md`) e autorizou publicá-las sem alterar o texto, deixando os `[preencher]` (J-xx) visíveis por enquanto; o domínio está certo e há OK para publicar a plataforma quando estiver concluída.
- O que foi feito: páginas estáticas `apps/invest/termos.html` e `privacidade.html`, geradas por `node scripts/invest-legal-build.mjs` (texto intocado; **só o banner "MINUTA, NÃO REVISADA POR ADVOGADO, NÃO PUBLICAR" é retirado do que vai ao ar**; os `.md` mantêm o banner). `config.js`: `termsUrl '/termos'`, `privacyUrl '/privacidade'`, versões `2026-12-28`. `supportEmail` segue vazio; nenhum contato inventado. Migração `20261228100000_invest_legal_versions_publicar.sql` preparada e **NÃO aplicada**.
- Risco aceito: o texto publicado tem lacunas (razão social, CNPJ, foro, e-mail, prazos, encarregado etc.) e sem revisão de advogado. O que sai no ar também inclui, sem edição, as "Nota ao revisor" e o bloco final da minuta (texto curto do aceite e itens de conformidade). Quando os `[preencher]` forem preenchidos, é **nova versão** (novo identificador, novo `content_hash`, nova linha em `invest_legal_versions`) e **novo aceite de todos os investidores**; a versão 2026-12-28 aceita não vale para o texto preenchido.
- Efeito ao aplicar a migração (com OK do Yuri): `_invest_require_terms()` deixa de dar `terms_unavailable`; cada investidor vê `terms_pending` e precisa aceitar antes de ver dados. Aplicar migração e publicar o front juntos (I-033).
- Atualizar o texto = editar o `.md`, subir `VERSAO` em `scripts/invest-legal-build.mjs`, regenerar, nova migração, `scripts/invest-release.sh --aplicar`.
- **Ajuste no mesmo dia (autorizado pelo Yuri via coordenação):** saiu do HTML publicado, e do conteúdo que gera o `content_hash`, só o material interno que a própria minuta declara fora do texto final: blocos "Nota ao revisor", linha "Minuta v0.1 · ... revisão de advogado humano", seção "Texto curto do aceite (tela #/termos)" e bloco "Itens de conformidade a validar pelo advogado". Nenhum outro texto foi alterado; os `[preencher]` ficam; os `.md` seguem intactos. Hashes novos: terms `f40d09ac...`, privacy `91d72336...` (`node scripts/invest-legal-build.mjs --hashes`). Em seguida (coordenação) saiu também o parágrafo "Versionamento: ..." dos Termos (instrução técnica interna); terms passa a `f40d09ac...`, privacy inalterado.


## 28/12/2026 — versões legais publicadas em produção, com OK do Yuri
`invest_legal_versions`: terms e privacy `2026-12-28` ativas (hash terms f40d09ac…758f3e, privacy 91d72336…bd9c7; antes a tabela estava vazia). Efeito: cada investidor recebe `terms_pending` até aceitar; nenhum aceite foi criado. Reversão: `supabase/rollback/20261228_invest_legal_versions_publicar_reverter.sql` (desativa). Os `[preencher]` seguem visíveis nos textos (17 em cada), por decisão do Yuri; preencher = nova versão e novo aceite. Verificação independente de casca, cartões, páginas legais e migração: aprovada com ressalvas (achados baixos: tabindex do table-wrap em cartões, alvos de 32 px de largura a 160 px, offline sem casca; smoke.mjs invest não concluiu por timeout na máquina do verificador).
