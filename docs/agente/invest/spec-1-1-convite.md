# Seção: Invest / 1 Acesso e conta / 1.1 Convite
09/12/2026 · micro-especificação (Maestro, a partir da ficha, da revisão do Arquiteto e do desenho do Designer)

## Objetivo e papéis com acesso
Mostrar a quem abre o link do convite quem foi convidado e por qual fundo, sem oferta, taxa ou valor, e levar à criação de conta ou ao login. Pública: visitante com ou sem sessão. Inclui a **casca** de `apps/invest` (HTML, tokens, roteador por hash, cliente Supabase local, CSP) usada por todas as seções.

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Link do e-mail `https://invest.lottusfinance.com.br/#/convite/<token>` | Abre 1.1 | Token `iv_` + 48 hex |
| Botão "Criar conta" | `#/criar` (seção 1.2, ainda não construída: tela "em breve" com volta) | Convite válido |
| Link "Já tenho conta" | `#/entrar` (seção 1.3, idem) | Convite válido |
| Botão "Entrar" (indisponível) | `#/entrar` | Convite indisponível |
| Botão "Pedir novo convite" | `#/sem-acesso` (seção 1.7, idem) | Convite indisponível |
| Link "Termos e Privacidade" (rodapé) | `#/termos` (seção 1.8, idem) | Sempre |
| "Tentar de novo" | Repete a consulta | Erro de rede |

Rotas ainda sem seção construída mostram "Esta etapa ainda não está disponível" com botão "Voltar ao convite" (sem beco sem saída); a verificação as marca como pendências das seções 1.2 a 1.8.

## Elementos e comportamento
- Rota `#/convite/<token>`: valida o formato com `^iv_[0-9a-f]{48}$`; formato inválido vai direto a "Convite indisponível" sem chamar a RPC. Guarda o token em `sessionStorage` da aba (chave própria; nunca `localStorage`) e em memória, troca a barra para `#/convite` com `history.replaceState` **antes** de chamar `invest_invite_get`, sem nova entrada no histórico.
- Rota `#/convite` (sem token na barra): usa o token da aba; sem token, "Convite indisponível" (nunca tela vazia). Recarregar mantém o convite.
- RPC: `invest_invite_get(p_token)` (anon). Retorno `null` = indisponível (inválido, vencido, usado, limite excedido: indistinguíveis). Retorno válido `{name, email, fund}` renderizado só com `textContent` (nada de `innerHTML`); `email` exibido como veio.
- Armazenamento bloqueado: manter só em memória e avisar que, ao recarregar, será preciso abrir o link do e-mail de novo.
- Token nunca em console, mensagem de erro, URL externa, `Referer` (`<meta name="referrer" content="no-referrer">`, links externos com `rel="noopener noreferrer"`).
- Hash do Auth (`#access_token`, `#error_code`, etc.) não é rota: tratar como o Sign (`isAuthHash`) e remover da barra.
- Marca por PNG oficial (copiar de `apps/sign/img`), nunca o nome em texto.

## Estados
- Carregando: título "Abrindo seu convite…", spinner com `aria-label="Carregando"`.
- Sucesso: ver textos.
- Indisponível (um só texto para inválido, vencido, usado, limite): ver textos.
- Erro de rede/servidor: "Não foi possível concluir agora. Verifique sua conexão." + "Tentar de novo".
- Sem permissão: não se aplica (tela pública).
- Vazio: não se aplica. Muitos dados: não se aplica; nome, e-mail e fundo longos quebram sem cortar.

## Dados lidos e escritos
Lê: `invest_invite_get` (nome, e-mail, fundo). Não escreve nada. Fonte única: `funder_parties`, `invest_invites`, `funders`. Chave publicável do Supabase vem de `config.js` (mesmo padrão do Sign; nunca `service_role`).

## Textos (PT-BR)
- Sucesso: título "Você foi convidado(a)"; corpo "Convite para {nome}, e-mail {e-mail}, do fundo {fundo}."; apoio "Crie sua conta com este e-mail para consultar seus investimentos."; botão principal "Criar conta"; link "Já tenho conta".
- Indisponível: título "Convite indisponível"; corpo "Não foi possível abrir este convite. Ele pode ter vencido ou já ter sido usado."; botões "Entrar" (principal) e "Pedir novo convite". Sem dizer qual causa.
- Armazenamento bloqueado: "Seu navegador está bloqueando o armazenamento. Se você recarregar esta página, abra o link do e-mail de novo."
- Rodapé: "Termos e Privacidade". `[preencher]` onde faltar texto jurídico ou contato do fundo.
- Nenhum texto menciona oferta, taxa, valor, rendimento ou recomendação.

## Layout por faixa
Mobile-first (base 320 px): uma coluna, cartão de largura total, botões de 52 px, alvos ≥ 44 px. 768 px: coluna centralizada. 1280 px+: duas colunas como o Sign (painel de marca + cartão de até 440 px, conteúdo limitado a 1040 px); telas sem lateral em 480 px. `min-width: 0`, `overflow-wrap: anywhere`, `100dvh`, `env(safe-area-inset-*)`, sem larguras fixas em px. Tema claro/escuro por `prefers-color-scheme`.

## Orçamento de desempenho
JS da tela inicial ≤ 200 KB comprimido (supabase-js local incluído, medir); LCP ≤ 2,5 s em 4G intermediário; CLS ≤ 0,1; uma única chamada de rede (`invest_invite_get`); RPC p95 ≤ 300 ms.

## Segurança
CSP estrita em `_headers` (modelo `apps/sign/_headers`, sem brasilapi): sem script inline, sem CDN, `supabase-js` servido localmente, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`, HTML sem cache (`no-store`). `README.md` de publicação com a lista de domínios (`invest.lottusfinance.com.br`) e Redirect URLs do Auth como ação do Yuri. Versão de cache nos JS/CSS.

## Critérios de aceite
AC1. Dado um convite válido, quando abro `#/convite/<token>`, então vejo nome, e-mail e fundo e nenhum valor, taxa ou oferta; a barra passa a `#/convite` e o Voltar não mostra o token.
AC2. Dado token inexistente, vencido, usado, com limite excedido ou malformado, então vejo a mesma tela "Convite indisponível", sem dizer a causa, e o malformado nem chama a RPC.
AC3. Dado `#/convite` sem token na aba, então vejo "Convite indisponível" com saída.
AC4. Dado recarregar (F5) em `#/convite` com token na aba, então o convite continua aparecendo.
AC5. Dado nome, e-mail e fundo de 60+ caracteres sem espaço e texto com `<img onerror>`, então nada é cortado nem executado.
AC6. Dado erro de rede, então vejo a mensagem e "Tentar de novo", que repete a chamada.
AC7. Todo botão e link da seção leva ao destino previsto; nenhuma tela sem saída (rotas das seções futuras mostram "ainda não disponível" com volta).
AC8. Em 320, 360, 390, 430, 768, 1024, 1280, 1440, 1920 e 2560 px, sem rolagem horizontal e sem corte; zoom 200% ok.
AC9. Navegação só por teclado, foco visível, `h1` recebe o foco, contraste AA, alvos ≥ 44 px, erro em `role="alert"`.
AC10. O token não aparece em console, histórico, `localStorage`, `Referer` nem URL de rede além do corpo da RPC; resposta da rede contém só nome, e-mail e fundo.
AC11. Cabeçalhos: CSP estrita presente e sem violação no console; `node scripts/check.mjs` limpo.
AC12. JS inicial dentro do orçamento (medido).
