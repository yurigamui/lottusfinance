# Seção: Invest / 1 Acesso e conta / 1.7 Sem acesso
09/12/2026 · micro-especificação (Maestro)

## Objetivo e papéis
Explicar, sem culpa nem jargão, por que a pessoa não tem acesso e o que fazer. Rota `#/sem-acesso`. Não lê nem mostra dado de investimento. Variantes: **padrão** (conta sem cadastro de investidor), **e-mail diferente** (convite em cache é de outro e-mail) e **precisa de convite** (sem sessão e sem convite na aba). Sem formulário.

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| 1.4: `invest_me` com `forbidden` | `#/sem-acesso` (variante padrão ou e-mail diferente, pelo estado em memória) | Sessão |
| Conta (1.6): `invest_me` com `forbidden` | `#/sem-acesso` padrão | Sessão |
| F5 ou link direto em `#/sem-acesso` com sessão | revalida com `invest_me`: `forbidden` → variante padrão (e-mail diferente só se o convite em cache da aba ainda existir e seu e-mail diferir do da sessão); sucesso → `#/painel`; 401 → `#/entrar` com aviso; rede/500 → erro com "Tentar de novo" | Sessão |
| `#/sem-acesso` sem sessão, com convite na aba | variante "precisa de convite": "Voltar ao convite" `#/convite` e "Entrar" `#/entrar` | Sem sessão |
| `#/sem-acesso` sem sessão e sem convite | variante "precisa de convite": "Entrar" `#/entrar` | Sem sessão |
| `#/criar` sem convite ou convite indisponível | continua como na 1.2 (não muda); "Precisa de convite" pode apontar para esta tela | n/a |
| Padrão: "Sair" | modal da 1.6, saída com limpeza total, `#/entrar` | Sessão |
| E-mail diferente: "Sair e entrar com outro e-mail" | `signOut` local, mantém o token do convite na aba, `#/entrar` com o convite ainda válido (decisão P1) | Sessão |
| "Falar com o fundo" | `mailto:` do contato do fundo, só se configurado; senão texto neutro sem link | Config |
| "Termos e Privacidade" | `#/termos` / `#/privacidade` | Sempre |

## Comportamento
1. Textos por variante (sem revelar a causa real do servidor):
   - Padrão: "Esta conta ainda não está ligada a um cadastro de investidor. Peça um convite ao fundo para continuar."
   - E-mail diferente: "Este convite é para outro e-mail (<j***@e***.com>). Saia e entre com o e-mail correto." O e-mail vem mascarado de `estado.js`; nunca o e-mail completo do convite.
   - Precisa de convite: "Para criar sua conta, você precisa do link de convite enviado pelo fundo. Se já tem conta, entre."
2. Contato do fundo: `config.contatoFundo` (e-mail, `[preencher]` hoje). Se vazio ou `[preencher]`: mostrar "Fale com o fundo pelo canal em que você recebeu o convite." sem link e sem placeholder visível. Se válido (formato de e-mail): botão "Falar com o fundo" com `mailto:` e `rel="noopener noreferrer"`. Nunca pré-preencher assunto/corpo com dado pessoal.
3. Revalidação (F5): usa `invest_me` uma vez; resposta guardada em `estado.js`; nenhum dado de investimento.
4. Mensagens com `h1` "Sem acesso por enquanto" e foco; `role="status"`.
5. Tela de revalidação: carregando "Verificando seu acesso…".
6. Corrige itens da 1.6 (I-030): modal em 160 px sem rolagem horizontal; texto de servidor no erro do logout global 5xx; fator TOTP órfão limpo na próxima inscrição quando o DELETE falhar no cancelar; `inert` também no link de pular e no rodapé com o modal aberto.

## Estados
Carregando (revalidação) · padrão · e-mail diferente · precisa de convite · erro de rede com "Tentar de novo" · sessão perdida → `#/entrar` · sucesso → `#/painel`. Contato configurado / não configurado.

## Layout, desempenho, segurança
Cartão centralizado, mesmo padrão; 320–2560 sem corte; alvos ≥ 44 px; dado do servidor com `textContent`; sem log; sem `Referer`. Máx. 1 RPC (`invest_me`). JS ≤ 200 KB gzip.

## Critérios de aceite
AC1. Chegando da 1.4 com estado em memória: mostra a variante certa sem nova chamada ao servidor; e-mail diferente mostra só o e-mail mascarado.
AC2. F5/link direto com sessão: 1 `invest_me`; `forbidden` → padrão; sucesso → `#/painel`; 401 → `#/entrar` com aviso; rede/500 → erro e "Tentar de novo" (1 chamada por clique).
AC3. Sem sessão: variante "precisa de convite", com "Voltar ao convite" só se houver convite na aba; sempre com "Entrar".
AC4. "Sair" (padrão) abre o modal da 1.6 e limpa tudo; "Sair e entrar com outro e-mail" mantém o convite na aba e leva a `#/entrar`.
AC5. Contato: sem configuração, texto neutro sem link e sem `[preencher]` visível; com e-mail válido, `mailto:` sem dado pessoal e `rel` seguro.
AC6. Links "Termos e Privacidade" levam às rotas corretas (ainda "em breve" até a 1.8) sem beco sem saída.
AC7. Nenhum dado de investimento, e-mail completo do convite ou nome em console, URL, título, storage ou `Referer`; o token do convite só em `sessionStorage` da aba (RN17), nunca em `localStorage`, URL ou título.
AC8. Sem corte de 320 a 2560 px e 160 px, só teclado, `h1` com foco, contraste AA claro e escuro, alvos ≥ 44 px, movimento reduzido.
AC9. Correções da 1.6: modal "Sair de todos os dispositivos" sem rolagem horizontal em 160 px; 5xx do logout global usa texto de servidor; cancelar inscrição com DELETE falho limpa o fator órfão na próxima inscrição; `inert` cobre link de pular e rodapé com modal aberto.
AC10. `check.mjs` limpo; CSP sem violação; regressão 1.1 a 1.6 verde; nada fora de `apps/invest` e `scripts/invest-local` alterado; sem `console.*`/`innerHTML`/`eval`.
