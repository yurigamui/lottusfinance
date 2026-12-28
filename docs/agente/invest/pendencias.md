# PENDÊNCIAS: Lottus Invest
| ID | Descrição | Severidade | Dono | Origem |
| --- | --- | --- | --- | --- |
| I-001 | Código Expo fora do repositório (D-02); v1 proposta como web em `apps/invest` | Decisão | Yuri | G1 |
| I-003 | Informe de rendimentos: fonte oficial e validador (contador/jurídico) | Alta, jurídico | Yuri | Ficha |
| I-004 | Textos legais (termos, privacidade, CNPJ do emissor) `[preencher]` | Bloqueia lançamento | Yuri | Ficha |
| I-005 | `invest_claim` nunca exercitado com dados reais (0 contas) | Média | Maestro | Ficha |
| I-006 | Regra para lacunas em `debenture_valuations` na evolução | Média | Arquiteto | Ficha |
| I-007 | A1–A4: `invest_invite_get`/`invest_claim` não cobrem convite usado, e-mail confirmado no ramo com token, token usado por outra conta, limite de uso (migração a escrever, não aplicada) | Média | Arquiteto | Revisão da Parte 1 |
| I-008 | A5: rascunho do novo texto do e-mail em `email-convite-rascunho.md`; falta revisão jurídica e migração para trocá-lo (não aplicada) | Alta, jurídico | Yuri | Revisão da Parte 1 |
| I-009 | A6: `portal_investor_view` (link legado) anônima, sem limite, com documento completo | Média, pré-existente | Yuri | Revisão da Parte 1 |
| I-010 | Config do Auth não verificada (confirmar e-mail, mínimo de senha, rate limit, JWT, SMTP, Redirect URLs com o domínio do Invest) | Média | Yuri (painel) | Revisão da Parte 1 |
| I-011 | Convite legado com `expires_at` nulo (1 registro) | Baixa | Arquiteto | Revisão da Parte 1 |
| I-012 | `scripts/test-db.sh` completo falha antes dos testes: `20261123125000_wealth_v2…` chama `_w_pos(uuid,date)` que o stub local não tem (preexistente, sem relação com o Invest); regressão rodada com `PG_ONLY` | Média | Maestro | Construção migração acesso |
| I-013 | Limite por IP na borda (Cloudflare) para `invest_invite_get`. O purge agora é agendado pela própria migração (se houver pg_cron) e só tokens existentes gravam contagem | Baixa | Yuri | Verificação ciclo 1 (M1 resolvido) |
| I-014 | B1: `invest_acceptances.user_id` é `ON DELETE RESTRICT` e protegido por `_guard_delete`: depois do primeiro aceite o usuário não pode ser excluído do Auth. Decidir guarda dos aceites x pedido de apagamento (LGPD) | Baixa, jurídico | Yuri | Verificação ciclo 1 |
| I-015 | Conferir no branch/produção os privilégios padrão do Supabase para função e tabela nova, o índice `invest_invites_token_hash_idx` e comparar os corpos de produção do rollback antes de aplicar | Média | Desenvolvedor | Verificação ciclo 1 |
| I-016 | B5: tratar o hash do Auth (confirmação de e-mail, recuperação) antes de apagá-lo; `detectSessionInUrl:false` hoje | Alta p/ 1.2 e 1.3 | Desenvolvedor | Verificação 1.1 |
| I-017 | B2/B3: logo com largura de 640 px sem CSS; fontes em px (usar rem) | Baixa | Desenvolvedor | Verificação 1.1 |
| I-018 | B6: título da aba "Lottus Invest" em texto; aceitar ou trocar | Baixa | Yuri/Designer | Verificação 1.1 |
| I-019 | Publicar `apps/invest` (Cloudflare Pages, domínio `invest.lottusfinance.com.br`) e adicionar `https://invest.lottusfinance.com.br/**` aos Redirect URLs do Auth | Média | Yuri | Verificação 1.1 |
| I-020 | Medir LCP em 4G e p95 da RPC com o app publicado; testar em Firefox/Safari e aparelho real | Média | Verificador | Verificação 1.1 |
| I-021 | M1 da 1.2: tratar o hash duplo do Auth `#/<rota>#access_token=…` no roteador; confirmar o formato real do hash com o Auth de verdade antes do release | Média | Desenvolvedor (1.3) | Verificação 1.2 |
| I-022 | L1, L3, L4 da 1.2 (texto "Faltam N" duplicado; reenvio que falha não deve consumir tentativa; limite e espaços na senha) | Baixa | Desenvolvedor (1.3) | Verificação 1.2 |
| I-023 | L2, L5, L6, L7, L8 da 1.2 (Voltar de Termos perde a senha; leitura em dobro de erros com leitor real; `Failed to fetch` no console; fontes em px; e-mail > 254) | Baixa | Desenvolvedor/Verificador | Verificação 1.2 |
| I-024 | MFA opcional: o passo do código é exigido só pelo front; as RPCs `invest_*` não checam `aal2` para quem tem fator verificado, então uma sessão aal1 chama RPC sem o código. Antes de a Parte 2 expor dados: exigir `aal2` nas RPCs de leitura quando o usuário tiver fator TOTP verificado | Alta (antes da Parte 2) | Arquiteto | Construção 1.3 |
| I-025 | 1.3: aviso "Sua sessão terminou" também aparece quando a renovação falha por rede; trava de 3 s é por carga da página, não persistente; login sem `maxlength` | Baixa | Desenvolvedor | Construção 1.3 |
| I-026 | 1.3: L-A (e-mail do convite não preenchido em `#/entrar` após F5; 1.4 trata), L-B ("Criar conta" visível com token inválido após F5), I-1 (`mfaNivel` falha aberta no front; ver I-024) | Baixa | Desenvolvedor (1.4) | Verificação 1.3 |
| I-027 | 1.4 M1: `#/termos` provisório forma laço com `#/vincular` sem "Sair"; a 1.8 deve entregar aceite e "Sair" (opcional antes: "Sair" provisório). B1 rótulo "Ir para o painel" quando destino é `#/conta` (usar "Continuar"); B3 `#/sem-acesso` perde variante no F5 (1.7) | Média (bloqueio da 1.8) | Desenvolvedor | Verificação 1.4 |
| I-028 | 1.5: conferir no painel do Auth (a) template do e-mail de recuperação em PT-BR, (b) Redirect URL `https://<domínio>/#/nova-senha` na allow-list, (c) validade do link de recuperação e se a troca de senha invalida sessões; (d) comportamento real de `setSession`/`updateUser` (insufficient_aal, same_password, reuso do link) com Auth real. B2: hash simples `#error_code=otp_expired` cai em `#/entrar` com aviso (aceitável) | Média | Yuri (painel) / Verificação Auth real | Verificação 1.5 |
| I-029 | 1.5 A1: "Tentar de novo" em `#/recuperar` sem feedback durante a trava de 3 s (corrigir na 1.6); A2 fallback `scope=local` do logout (sem defeito) | Baixa | Desenvolvedor (1.6) | Verificação 1.5 ciclo 2 |
| I-030 | 1.6 (resolver na 1.7): M1 modal em 160 px com 5 px de rolagem horizontal; B1 texto de servidor no logout global 5xx; B2 fator TOTP órfão se o DELETE falhar no cancelar; B3 `inert` também no link de pular e rodapé | Baixa | Desenvolvedor (1.7) | Verificação 1.6 |
| I-031 | 1.7 (resolver na 1.8): M1 variante `sem-acesso` velha (limpar no sucesso do vínculo e na revalidação ok); B2 regex do contato (excluir `:/\`); B4 texto de servidor no 500; B5 README desatualizado (linhas 4 e 18). Contato do fundo `contatoFundo` segue `[preencher]` (Yuri) | Baixa/Média | Desenvolvedor (1.8) | Verificação 1.7 |
| I-032 | 1.8: `invest_accept_terms` exige as duas versões, mas `pending_legal` traz só o tipo pendente; o front usa a versão do outro tipo vinda de `config.js`. Melhor: migração futura em que o servidor aceite só os pendentes ou devolva as versões ativas (arquiteto; produção só com OK) | Média (antes de publicar termos) | Arquiteto | Construção 1.8 |
| I-033 | 1.8: publicar `config.js` (URLs e versões de Termos/Privacidade) e `invest_legal_versions` juntos (I-032); M-1 depende também de I-024 (aal2 no servidor) | Média | Yuri/jurídico + Arquiteto | Verificação 1.8 |
| I-034 | Auditoria da Parte 1 (`auditoria-parte-1-banco.md`): migração 2 (aal2 no servidor + aceite parcial/versões vigentes + índice parcial do claim + `row_count`) antes de a Parte 2 expor dado; A-02 aceite fail-open sem versão publicada (gate no release); M-02 rollback incompatível com o front; M-04 LGPD (I-014) | Alta (antes da Parte 2) | Arquiteto / Yuri | Auditoria 10/12 |
| I-035 | Fase 5 N2: aceite de termos é etapa do vínculo, não guarda de rota; Parte 2 precisa de guarda no roteador e no servidor (`_invest_require_terms` ou equivalente na migração 2) | Alta (antes da Parte 2) | Arquiteto/Desenvolvedor | Fase 5 |
| I-036 | Fase 5: N3 texto do 5xx em `vincular.js` ("Verifique sua conexão" vs "serviço com problema"); N6 código morto em `em-breve.js`; N8 `#/convite` logado mostra "Criar conta"; textos de erro duplicados em ~8 arquivos (centralizar) | Baixa | Desenvolvedor (Parte 2) | Fase 5 |
| I-037 | Migração 2: conferências de produção feitas em 10/12 (leitura): `auth.mfa_factors` com enums `factor_status (unverified, verified)` e `factor_type (totp, webauthn, phone, recovery_code)`; postgres lê `auth.mfa_factors`; anon executa só `invest_invite_get`; índices atuais conferidos; `invest_accounts` 0 contas (0 com fator). Hash normalizado de produção bate com a migração 1 em `invest_accept_terms`, `invest_me`, `invest_legal_pending`, `_invest_pending_legal`; `invest_claim` difere só por comentários (corpo igual). Antes de aplicar: salvar `pg_get_functiondef` de produção fora do repo, aplicar, repetir grants e conferir `DEFAULT NULL` nos 2 parâmetros. Existem RPCs legadas `invest_interest`, `invest_offers`, `invest_portfolio`, `invest_redeem_request` (authenticated, sem aal2 nem termos): a Parte 2 deve substituí-las ou protegê-las | Média | Maestro/Arquiteto | Auditoria migração 2 |

- 10/12 · I-034 RESOLVIDA (migração 2 aplicada). I-032 resolvida. I-024 parcial: falta proteger RPCs legadas (I-037, gate da Parte 2). I-035: usar `_invest_require_aal2(); _invest_require_terms();` em toda RPC de dado.

| P-VIS-01 | Rodapé do casco: razão social e CNPJ da Lottus `[preencher]` (não exibidos; `[preencher]` não pode aparecer na tela). Incluir quando o Yuri confirmar | Baixa | Yuri | Refatoração visual A |
| P-VIS-02 | OK do Yuri para o subtítulo "Consulte os seus investimentos." e para o rodapé | Média | Yuri | Refatoração visual A |
| P-VIS-03 | Etapa B (casca interna: sidenav, topbar; Conta e Painel migram) junto com a Parte 2. Sugestão: verificador em `scripts/check.mjs` que compare os valores do bloco de login copiados entre apps | Baixa | Desenvolvedor/Designer | Refatoração visual A |

- 10/12 · Visual etapa A VERIFICADA (com ressalvas). I-038 checkbox do aceite 24 px (M1); I-039 anel de foco 2,3:1 no claro (B1, token compartilhado: tratar com os outros apps); I-040 "?" órfão do modal em 160 px (B2). P-VIS-01/02: OK do Yuri para rodapé e subtítulo. P-VIS-03: etapa B (casca interna) na Parte 2.

- 10/12 · Parte 2: decisões do Yuri em aberto (padrão de trabalho = recomendação da ficha): P2-02 cotas FIDC no Invest; P2-03 definição de "rendimento" (juros pagos, IR/IOF; rótulo bruto/líquido); P2-05 mostrar taxa/indexador; P2-13 textos (vazio, aviso, atraso, nota do painel). Sem elas, a tela não mostra taxa nem cotas e usa só texto aprovado.

- 10/12 · I-041 desempenho de `invest_painel` (M1 da 2.1/2.2): medir em branch com corpos reais; plano: limitar a um fundo por chamada se >300 ms. I-042 teste de aporte pendente em cota (B1) e do 2º fundo em truncamento (B2). I-043 corrigir README de migrações ("NÃO APLICADA" da 20261212100000).

- 10/12 · I-037 FECHADA (legadas revogadas). I-041 desempenho: medido 135 ms em produção (escala atual); reavaliar com crescimento. I-044 (B3 do auditor): série vencida com posição aberta não aparece em "próximos": decidir com o Yuri (aviso `maturity_overdue`). I-045 front precisa de estado "sem acesso" para conta só em fundo inativo.

- 11/12 · Ao Arquiteto: paginação de posições (hoje truncamento em 200 sem "Ver mais"); confirmar formato de `truncated`/`as_of`/`since`. I-046: valor negativo quebra "-" em 160 px (estético). I-047: textos D1 a D9 aguardam Yuri/jurídico; sem eles os avisos não aparecem.

- 11/12 · Verificação 2.3 a 2.7 ciclo 1: REPROVADA (V-01 alto: tabela de Posições quebra números/palavras em 761 a 801 e 1101 a 1141 px). V-02 rótulo "Fundo" quebra com nome longo; V-03 sinal negativo solto; V-04 seletor inconsistente após `forbidden`; V-05 "pular para o conteúdo" com foco rosa (I-039); V-06 margem de desempenho. Relatório: verificacao-2-3-a-2-7-ciclo-1.md.

- 12/12 · Ciclo 2 aprovado com ressalvas. R-02/R-03 a corrigir (tabela rolável: tabindex=0, role=region, aria-label, indicação visual); R-01 aceito; sem teste dos pontos de quebra 821/1181 (baixo). V-05 em I-039.

## Registro de fechamento da Parte 2 (12/12/2026), com dono
| ID | Pendência | Dono | Prazo |
| --- | --- | --- | --- |
| I-024 / I-035 | Guardas aal2 e termos no servidor e no roteador: FECHADAS | Maestro | feito |
| I-043, I-045, I-046, R-02, R-03, V-02, V-03, V-04 | FECHADAS (README, front, correções do ciclo 1/2) | Maestro | feito |
| I-041 | p95 de `invest_painel` com volume real (hoje 135 ms em 1 medição); medir em branch/produção publicada | Maestro | antes do release (Fase 7) |
| I-042 | Testes: aporte pendente em cota; 2º fundo no truncamento; pontos de quebra 821/1181 com teste próprio já adicionados em 0c2503e | Desenvolvedor/Arquiteto | Parte 3 |
| I-044 | Série vencida com posição aberta não aparece em "próximos" | Yuri (decisão) | antes do release |
| I-047 | Textos D1 a D9, rendimento/juros pagos, taxa/indexador, cotas (P2-02, P2-03, P2-05, P2-13) | Yuri/jurídico | antes do release |
| V2-04 | Margem do LCP simulado (9 ms); reavaliar com o app publicado (I-020) | Maestro | Fase 7 |
| V2-06 | Rótulo "Entrar" na 404 logado | Designer/Desenvolvedor | baixa |
| V2-07 | `tabindex=0` permanente na tabela de posições | Desenvolvedor | baixa |
| I-036 N6 | Remover `em-breve.js` morto | Desenvolvedor | baixa |
| I-039/V-05 | Foco rosa baixo contraste (token compartilhado) e "Pular para o conteúdo" | Maestro (todas as plataformas) | pós-Parte 3 |
| Paginação | Posições acima de 200 sem "Ver mais" | Arquiteto | se a carteira crescer |

- 13/12 · Parte 3 (Evolução): decisões do Yuri/jurídico em aberto: P3-01 mostrar "Aplicado" ao lado do valor e como definir; P3-11 textos (nota informativa, aviso de ajuste, queda após juros, lista de palavras proibidas); P3-12 "Encerrada". Sem elas só aparece o que não é texto aprovado.
- 13/12 · I-048 (dado): 1 resgate pago com pay_date anterior ao 1º aporte da mesma série/investidor em produção; Yuri/Partners conferir. I-049: check `status<>'paid' or pay_date is not null` (not valid) em aportes/resgates (decisão do Yuri). A1 abuso de recurso: acrescentar `statement_timeout` e trava por usuário na `invest_evolucao`.
- 13/12 · Verificação 3.1 a 3.3 ciclo 1: REPROVADA (A1 alto: erro 21000 com 2 cadastros do mesmo usuário no mesmo fundo e série em comum; produção hoje: 0 usuários nessa situação, mas é previsto pelo convite por cadastro). M1 fixtures de fronteira de data; M2 desempenho só no stub; B1 pay_date futuro; B2 teste L2; B3 ficha desatualizada.

## Parte 3 (Evolução): construção em 23/12/2026
Processo enxuto liberado pelo Yuri (sem ciclos de verificação por seção). Nada abaixo foi verificado por subagente independente.
- **E-T01 a E-T09 (texto do grupo B), APROVAÇÃO DO YURI PENDENTE.** Estão na tela com as propostas neutras do design (`design-parte-3-evolucao.md`, seção 7.2) como texto aprovado provisório, só em `apps/invest/js/lib/textos-evolucao.js`. Para retirar qualquer um, basta trocar o valor por `null` (o bloco some; E-T01 nulo desliga a rota). Textos atuais:
  - E-T01 "Valor da posição" (bloqueante) · E-T02 "Valor aplicado" (distinto de "Investido" do Painel; P3-01) · E-T03 definição de "valor aplicado" · E-T04 "Posição informada pelo fundo em {data}." · E-T05 "Pagamentos de juros e resgates saem da posição: o valor da posição pode mudar na data do pagamento." · E-T06 resgate pendente (explica por que o último ponto pode diferir do Painel) · E-T07 "Valores de datas anteriores podem ser ajustados pelo fundo." · E-T08 "Encerrada" · E-T09 movimento pago sem data de pagamento.
  - A lista de palavras proibidas (P3-11) segue sendo a de partida do design; a lista final é do jurídico.
- **Divergências do design aceitas (registrar na verificação):** janela do gráfico (K = piso de plotW/16 pontos mais recentes; a tabela sempre traz todos, frase E-A13); pontos não são alvos de 44 px (a área do gráfico é o alvo; o acesso por teclado é a tabela); uma só tabela rolável em todas as larguras; seletor de Série só com um fundo em escopo; sem esqueleto para o seletor de Série na primeira carga (evita salto quando não há séries); altura da área do eixo X passou de 26 para 30 px (rótulo do zero e rótulo de data se tocavam em margem lateral).
- **Reverificação (regra 14):** o Painel mudou (link "Ver evolução" e esqueleto do botão) e a sidenav ganhou o 3º item e CSS próprio; suítes antigas rodadas, ver `status.md`. Mapa de Vínculos atualizado.
- **Movimentações e Informe de rendimentos: fora desta construção.** Na hora em que esta entrega foi feita já existiam migrações novas, NÃO aplicadas (`20261223100000_invest_movimentos.sql`, `20261223110000_invest_informe.sql`), e outro agente construía em paralelo, na mesma árvore, as telas `movimentacoes.js`, `informe.js`, `debenture.js` e a mudança da `casca.js`. Esta entrega (Evolução) não toca nesses arquivos e não os verificou; reverificar a sidenav inteira (Painel, Evolução, Movimentações, Conta) quando eles forem commitados.
- **P3-CONTRATO:** o contrato de nomes do front é o da migração `20261213110000_invest_evolucao.sql` do working tree (ainda em correção pelo Arquiteto). Se o corpo aplicado em produção diferir (a pendência de 23/12 diz que foi aplicada), reconferir chaves: `points[].date|value|invested|quantity`, `flows[].month|contributions|redemptions_net|interest_net`, `period_totals`, `undated_paid`, `series_list[]`, `series_data`, `truncated`, `limits`. `busy` e `invalid_period` viram erro com "Tentar de novo".
- **Não testado:** Safari/Firefox (`paint-order` do halo dos rótulos, `cqi`), toque real em aparelho (só eventos sintéticos de ponteiro), leitor de tela, p95 da RPC com volume real, desempenho em 4G com CPU 4x da Evolução (só tarefas longas e JS medidos), captura em escala de cinza, `smoke.mjs` sem sessão (só chega a telas públicas).

- 23/12 · Informe (#/informe): I-003 validador do informe a indicar pelo Yuri; até lá a tela e o papel levam "Documento informativo, sem valor fiscal oficial." (texto dado pelo Yuri). I-050 (jurídico): título "Informe de rendimentos" e rótulos ("Valor acima do custo", "IOF registrado", "IR registrado", "Custo") aguardam revisão. Faltam no banco e NÃO são mostrados: alíquota, IR retido na fonte de forma validada, códigos de declaração, CNPJ da fonte pagadora e CPF/CNPJ do investidor (lista branca da RPC os exclui). A migração 20261223110000_invest_informe.sql está NÃO APLICADA; precisa do OK do Yuri. Dados: ano corrente mostra "até hoje" (parcial). Aportes/resgates pagos sem pay_date são só contados (undated_paid).
- Conta (23/12/2026): canal de pedido LGPD (exportação/exclusão de dados) depende de `contatoFundo` e do texto jurídico; hoje a Conta mostra só o texto neutro "será informado aqui em breve". Migração `20261223130000_invest_conta.sql` (invest_conta_aceites) NÃO aplicada; sem versões legais publicadas a lista de aceites fica vazia. QR do TOTP vem do Auth (SVG, já funciona com a CSP atual); sem QR a chave é exibida para digitação.
- **Detalhe da debênture (23/12/2026)**: `invest_serie` (migração `20261223120000_invest_serie_detalhe.sql`, NÃO aplicada) e a rota `#/debenture/<series_id>` entregues. Pendências: (1) cronograma de juros e amortização: não existe tabela de cronograma no banco, então a tela não tem a seção (`TXD.cronograma = null`); precisa de decisão do Yuri sobre a origem do dado; (2) taxa e indexador seguem FORA da tela (I-050, P2-05); (3) `issue_pu` (P.U. de emissão) e as datas de emissão/vencimento são mostrados: confirmar com o Yuri que podem aparecer; (4) a tabela ROUTES ganhou a chave `#/debenture` (só abre com UUID); a matriz de QA (`qa-lib.cjs`) a visita sem parâmetro e cai em "Página não encontrada".

- MOV-1 (Movimentações): migração 20261223100000_invest_movimentos.sql NÃO aplicada; precisa de OK do Yuri. Textos da tela são só rótulos de interface (sem texto jurídico). Decisão provisória: cancelados ficam fora do extrato; rótulo da sidenav e título "Extrato" (curto, cabe nos 84 px); exportação CSV limitada a 2.000 linhas; impressão sai com a página exibida (25 linhas). Ideias novas (PDF, exportar tudo sem teto) ficam fora do escopo.

## Verificação 23/12/2026 (ciclo 1, telas novas)
- ~~V4-M1~~ FEITO 28/12 (cartões até 640 px nas tabelas de Aportes, Resgates, PU e Evolução; de 160 a 240 px, zoom de 200%, volta a tabela com rolagem interna para os números não quebrarem). Original: colunas "Valor" das tabelas Aportes/Resgates (Debênture) e Evolução ficam fora da vista a 390 px; avaliar cartões. Dono: Maestro/desenvolvedor.
- ~~V4-M2~~ FEITO 28/12 (barra inferior fixa até 640 px; Yuri aprovou; abaixo de 280 px só ícone). Original: barra de 5 itens no topo e só ícones a 320 px; confirmar com o Yuri se quer barra inferior.
- ~~V4-B1~~ FEITO 28/12. Original: foco visível em `input type=date` e skip link.
- ~~V4-B2~~ FEITO 28/12 (ano de Brasília via Intl; invalid_year volta ao ano anterior). Original: anos do Informe pela data de Brasília (ou tratar `invalid_year`).
- ~~V4-B3~~ FEITO 28/12 (rótulo "Resgates e juros pendentes (líquido)"). Original: rótulo "resgates pendentes" do Extrato inclui juros pendentes (C1 do auditor também).
- V4-B4: 18 achados aria-live.
- Reavaliar CLS da Conta a 390 px e P11 do Painel com o app publicado (I-020).
