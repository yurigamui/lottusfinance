# PENDENCIAS: Site e páginas públicas

| ID | Descrição | Severidade | Dono | Prazo | Origem |
| --- | --- | --- | --- | --- | --- |
| S-001 | Rodapé da home mostra "CNPJ [preencher]" e Termos/Privacidade têm `[preencher]` (CNPJ, endereço da sede, encarregado de dados, comarca). Bloqueia o lançamento (manual, seção 13) | Alta | Yuri / jurídico | antes de divulgar | auditoria 23/11 |
| S-002 | Links de Instagram, LinkedIn, App Store e Google Play apontam para as páginas iniciais genéricas (`instagram.com/`, `linkedin.com/`, `apps.apple.com/`, `play.google.com/`), não para os perfis e o app da Lottus | Média | Yuri (fornecer os endereços) | antes de divulgar | auditoria 23/11 |
| S-003 | `build.py` e `legal.py` desatualizados em relação ao `index.html` e ao `termos.html` publicados (Termos 1.2 no ar × 1.0 no gerador). Aviso posto no README; sincronizar exige decidir qual versão é a certa | Média | Agente (com OK do Yuri sobre o texto jurídico) | a definir | auditoria 23/11 |
| S-004 | Formulário de contato sem destino (`formEndpoint` vazio em `main.js`): mostra a mensagem pronta para copiar. Ligar a uma função própria exige decidir o serviço | Baixa | Yuri | a definir | auditoria 23/11 |
| S-005 | `build.py` menciona `solucoes.html`, `sobre.html` e `contato.html`, que não existem no site publicado (página única). Comentário enganoso | Baixa | Agente | com S-003 | auditoria 23/11 |
| S-006 | Home sem páginas próprias por solução (`/partners`, `/sign`): páginas dedicadas ranqueariam melhor por palavra-chave. Exige textos novos e decisão de escopo | Média | Yuri (aprovar escopo) | a definir | SEO 24/11 |
| S-007 | Wealth ganhou página (em breve); Invest removido do site (ver S-020) | Média | Yuri | – | 24/11 |
| S-008 | Após publicar: cadastrar o site no Google Search Console e no Bing Webmaster, enviar `sitemap.xml`, validar o JSON-LD no Teste de Resultados Ricos; medir LCP/INP/CLS em 4G real | Média | Yuri / agente | no lançamento | SEO 24/11 |
| S-009 | `build.py`/`legal.py` seguem desatualizados e NÃO geram o novo SEO nem o bloco do Sign. Rodá-los apagaria as mudanças | Alta (risco) | Agente | com S-003 | 24/11 |
| S-010 | Confirmar `lottusfinance.com.br` sem `www` como endereço canônico (redirecionar o outro na hospedagem) | Baixa | Yuri | no lançamento | SEO 24/11 |
| S-011 | `ciencia.html` e `pagar.html` sem h1 estático (privadas, noindex; título vem do JS?). Conferir | Baixa | Agente | com S-003 | verificação 24/11 |
| S-012 | Não medidos: LCP/INP/CLS, Safari/Firefox, leitor de screen reader, Tab completo, envio real do lead, fluxos de `pagar`/`ciencia`/`descadastrar` com token | Média | Agente / Yuri | antes de divulgar | verificação 24/11 |
| S-013 | **Resolvida em 07/12/2026** (medido com recorte interno, pior pixel p2: eyebrow 4,66:1, links rosa 5,20:1, 320 a 2560 px, 5 páginas). Original: conferir com ferramenta de contraste o eyebrow rosa sobre o gradiente do hero das páginas internas (medida aproximada 4,31:1; escurecido para #a3203f) e o link inline "Política de Preços" no FAQ (alvo de 20 px, texto em linha) | Baixa | Agente | antes de divulgar | verificação 24/11 |
| S-014 | **Revisão jurídica** dos textos de `/invest/` e `/wealth/` (CVM: comunicação de debêntures privadas, "convite do emissor", ausência de oferta/recomendação; LGPD) antes de divulgar | Alta | Yuri / jurídico | antes de divulgar | 24/11 |
| S-015 | Quando Wealth e Invest forem ao ar: trocar "em breve" e o CTA por link do app e atualizar a home, JSON-LD e FAQ. Wealth: incluir preços só depois de W-031 | Média | Agente | no lançamento | 24/11 |
| S-016 | Confirmar na função `site_lead` (fora do repositório) que aceita `wealth` e `invest` em `product`; hoje há reenvio como "ambos" | Baixa | Agente / Yuri | antes de divulgar | 24/11 |
| S-017 | O status do Invest no site ("em breve") assume que o app ainda não está no ar; Yuri confirmar a data e o endereço | Média | Yuri | no lançamento | 24/11 |
| S-018 | "Debêntures privadas" como público do Invest vem do manual (seção 3) e do Projeto, não dos documentos de `docs/agente/invest`. Yuri confirmar o texto | Baixa | Yuri | antes de divulgar | verificação 24/11 |
| S-019 | **Resolvida em 07/12/2026** (área de 44 px pelo rótulo inteiro; logo com 44 px de área). Original: checkbox de consentimento (4×13 px) e logo do cabeçalho (28 px) do formulário abaixo de 44 px; já existiam | Baixa | Agente | com S-012 | verificação 24/11 |
| S-020 | Invest saiu do site a pedido do Yuri. Voltar quando houver app e texto jurídico (S-014, S-017, S-018 ficam adiados). Página antiga recuperável no histórico do git (commit `df401d8`) | Baixa | Yuri | quando decidir | 24/11 |
| S-021 | Faixa "R$ 0" do Partners e plano "Grátis" do Sign aparecem nas tabelas de planos (vêm da Política de Preços). Yuri decide se ficam | Média | Yuri | antes de divulgar | 24/11 |
| S-022 | Wealth: tabela de planos só depois de W-031/W-039 (preço, Grátis com 1 ou 3 carteiras) | Média | Yuri | no lançamento | 24/11 |
| S-023 | Prints têm nomes fictícios ("Alfa Capital Securitizadora" etc.): conferir se algum coincide com empresa real | Baixa | Yuri | antes de divulgar | 24/11 |
| S-024 | Textos do Sign ajustados ao que está documentado: "conta com identidade confirmada" (quem envia) e "signatário assina pelo link com o CPF conferido". A promessa de confirmação de identidade do signatário (OTP, T-04) e o nível da assinatura (J-01) voltam ao site só depois de implementados e aprovados pelo jurídico | Alta | Yuri / jurídico | antes de divulgar | verificação 24/11 |
| S-025 | Texto "a conta confirma a identidade por código de verificação ou certificado digital" depende de P1-02 (canal do código: e-mail, telefone) na Ficha do Sign; ajustar quando decidido | Baixa | Agente | com P1-02 | verificação 24/11 |
| S-026 | CSS/JS do site agora levam `?v=20261124`; ao alterar `style.css`, `hub.css`, `main.js`, `nav.js` ou `lead.js`, trocar a versão em todas as páginas (regra do manual, seção 13). Causa do "header bugado" visto em 24/11: navegador/hospedagem com `hub.css` antigo em cache | Média | Agente | sempre | relato do Yuri 24/11 | Mitigação: `_headers` agora manda revalidar o HTML. Se a hospedagem cachear o HTML, limpar o cache dela ao publicar. |
| S-027 | Links reais da App Store e do Google Play nas páginas `/business/` (botões `data-store`, hoje apontam para o formulário da home; há comentário `[preencher]` no HTML). Ao receber, trocar o `href`, avaliar JSON-LD SoftwareApplication e `lead.js` segue igual | Alta | Yuri (fornecer links) | antes de divulgar | 06/12 |
| S-028 | Revisão jurídica do texto de antecipação do Business (cessão, deságio, "não concede empréstimos") e do rodapé antes de publicar. Textos vieram dos Termos de Uso (seções 2, 3, 4 e 7) e de `desenvolvedores.html` | Alta | Yuri / jurídico | antes de divulgar | 06/12 |
| S-029 | Confirmar que a função `site_lead` (fora do repositório) aceita `product = business`; hoje, se devolver 400, `lead.js` reenvia como "ambos" com "[Interesse: Lottus Business]" | Média | Agente / Yuri | antes de divulgar | 06/12 |
| S-030 | Prints/ilustração do Business: `app-notas.webp` e `app-antecipacoes.webp` mostram nomes e valores de exemplo; Yuri confirmar que são dados de teste e que o app publicado é igual. Trocar se o visual mudar | Média | Yuri | antes de divulgar | 06/12 |
| S-031 | **Resolvida: confirmado pelo Yuri em 07/12 na forma recomendada**: `/fundos/` como URL, Wealth fora do menu, "Visão geral" no submenu e botões de loja levando ao formulário até haver links (S-027) | Baixa | Yuri | – | 06/12 |

## Verificação "Duas frentes" (06/12/2026): ressalvas abertas
- S-032 (M1): conferir visualmente o contraste de "em um só lugar." no h1 do hero da home sobre a foto (medida automática inconclusiva).
- S-033 (B2) **resolvida em 07/12/2026**: alvos abaixo de 44 px no logo, links inline do rodapé e sumário lateral de termos, privacidade e desenvolvedores (já existiam).
- S-034 (B3) **resolvida em 07/12/2026** (og:url, og:type, og:site_name, twitter:card/title/description/image, canonical): páginas legais sem og:url e twitter:title/description.
- S-035 (B4) **resolvida em 07/12/2026** (contêiner com `overflow-x:auto`, `tabindex="0"` e `aria-label`; sem estouro de 320 a 1440 px): tabela e blocos de código passando da borda em desenvolvedores e privacidade; conferir contêiner com rolagem.
- Corrigidos em 06/12: M2 ("sem burocracia" trocado por texto lastreado em /business/) e B1 (Esc fecha o menu mobile).

## Rodada de 08/12/2026 (menu Empresas/Fundos, hero, Wealth fora, estilo único)
- S-036: reativar o Wealth depois (Yuri decide quando). Passos: remover `noindex` e o `Disallow: /wealth/`, recolocar no `sitemap.xml`, na home (seção "Outras soluções", JSON-LD SoftwareApplication, FAQ, opção do formulário), no menu/rodapé se for o caso. Texto antigo recuperável no histórico do git (commit anterior a esta rodada). Média, Yuri.
- S-037: no plano "Grátis" do Sign (nome real do plano, vindo da Política de Preços) a palavra continua na página; o pedido proíbe "grátis" em texto novo. Ver S-021. Baixa, Yuri.
- S-038 (aberta; contraste do botão fantasma, eyebrow e links rosa medido em 07/12 só no Chromium): não testados em Safari/Firefox, leitor de tela, nem em 2560 px com monitor real; contraste do topo medido só no Chromium. Média, Agente.
- S-039: `build.py`/`dev.py`/`legal.py` seguem fora de uso (S-009) e ainda geram o menu e a home antigos. Não rodar.


## Verificação "Menu, hero e estilo" (08/12/2026): aprovada com ressalvas
- Corrigidos em 09/12: M1 (rosa #a3203f em eyebrows e links das faixas bege), M2 (lead.js só aplica ?produto= se a opção existir; ?produto=wealth cai no padrão), B2 (alvo de 44 px nos rótulos do menu mobile). ?v=20261209.
- Abertos: B1 (submenus sem JS só abrem por hover; `:focus-within` foi evitado porque quebra o Esc), B3 (logo 34 px e links de rodapé abaixo de 44 px), B4 (status.md ainda cita Wealth na home), B5 (cabeçalho simples de precos/termos/privacidade difere da home), M3 (`[preencher]` em termos e privacidade = S-001). Medir de novo o contraste do botão fantasma com recorte interno.

## Rodada de 07/12/2026 (resolvidas em 07/12/2026; aguardam verificador)
- B5 resolvida: `precos`, `termos`, `privacidade` e `desenvolvedores` usam `hero-card home sol` com foto e `prod-hero`, igual às demais internas (mesma altura de 84 px, mesma posição do menu). O texto jurídico e o conteúdo não mudaram; o título, o subtítulo e a linha de versão foram movidos para dentro do cartão.
- B3 resolvida: logo, links do índice e checkbox do formulário com 44 px de área. Rodapé já tinha 44 px.
- B1 resolvida: sem JavaScript, `html:not(.js) .has-sub:focus-within .sub` abre o submenu pelo Tab; `nav.js` põe `js` no `<html>`, então com JS a regra não vale e o Esc segue fechando.
- B4 resolvida: `status.md` sem Wealth na home e com tabela coerente.
- Achado e corrigido de passagem: em `desenvolvedores.html` havia dois `id="inicio"` e o item 3 do índice rolava ao topo (o `main.js` trata `#inicio` como topo). O título virou `#integracao-rapida`.
- Abertas: M3 = S-001; S-036 a S-039; medir Safari/Firefox e leitor de tela (S-038).

## Verificação "Pendências técnicas" (07/12/2026): 1ª reprovação, corrigida
- Reprovada por R2 (links do rodapé das páginas legais com 16 px). Corrigido com `.legal-top a, .legal-meta a { min-height: 44px }`, e o submenu sem JS sem atraso de transição (Tab rápido). `hub.css` em `?v=20261211`.
- Datas: as versões `?v=20261209` a `20261211` são rótulos de cache sequenciais, não datas de calendário; a rodada é de 07/12/2026.
- Aberto: breadcrumb "Início" de `/business/` com 35×44 px (anterior). Contraste do botão fantasma sobre a foto: a medição automática foi inconclusiva em duas tentativas (cantos arredondados); conferir com ferramenta externa.

## Produto único (02/01/2027)
- S-027 passa a ser: quando houver link da Google Play ou da App Store, colocar os selos na seção `#baixar` da home. Os outros botões não mudam. Alta, Yuri (links).
- S-030 resolvida: telas novas, com dados fictícios.
- S-040: a função `site_lead` guarda o produto do app como "ambos" (Partners e Sign), que é como aparece no funil do Admin. Por ora o interesse vai escrito no começo da mensagem. Correção: aceitar um valor próprio na função e no Admin. Média, Agente, com OK do Yuri para a migração.
- S-041: o formulário promete o link do app em até um dia útil; alguém da Lottus precisa responder aos contatos com o instalador atual. Alta, Yuri.
- S-042: textos da home sobre cessão, coobrigação, recompra e aviso ao cliente vêm do contrato em vigor; passar pelo jurídico junto com S-028. Média, Yuri / jurídico.
