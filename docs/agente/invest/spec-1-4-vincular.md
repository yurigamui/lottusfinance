# Seção: Invest / 1 Acesso e conta / 1.4 Vincular ao cadastro
09/12/2026 · micro-especificação (Maestro)

## Objetivo e papéis com acesso
Depois do login, ligar a conta ao cadastro de investidor (`invest_claim`), confirmar o vínculo (`invest_me`), registrar o aceite pendente (`invest_accept_terms`) e levar ao Painel (Parte 2) ou à tela certa de falha. Tela de passagem, sem formulário. Exige sessão.

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Fim da 1.3 (login ou MFA), sessão válida ao abrir `#/entrar` | `#/vincular` | Sessão válida |
| `#/vincular` sem sessão | `#/entrar` (aviso de sessão terminada) | Sem sessão |
| Vínculo confirmado, sem aceite pendente | Painel (`#/painel`, Parte 2, "em breve" até existir) ou a rota pedida (lista branca) | `invest_me` ok |
| Vínculo confirmado com `pending_legal` não vazio e sem aceite na aba | `#/termos` em modo aceite (1.8) | Versões pendentes |
| Falha de vínculo (nada vinculado, `forbidden` de `invest_me`) | `#/sem-acesso` (1.7) com a variante certa | Sempre |
| "Tentar de novo" | Repete só `invest_claim` | Erro de rede |
| "Sair" | `signOut` e `#/entrar` | Sempre |

## Elementos e comportamento
1. Sem sessão válida (`getSession`) → `#/entrar`.
2. Com convite na aba: `invest_claim(token)`; sem convite: `invest_claim()` (vínculo por e-mail confirmado com convite emitido, RN6).
3. Resultado de `invest_claim` (`{linked, accounts}`): ok com qualquer `linked`. Erros do servidor (`message`): `invite_unavailable` → descartar o token da aba; `email_not_confirmed` → `signOut` local e `#/entrar` no estado "Confirme seu e-mail"; `forbidden` → `signOut` local e `#/entrar` (sessão inválida); rede/500/timeout → tela de erro com "Tentar de novo" (repete só o claim, sem pedir senha).
4. Depois do claim (ok ou `invite_unavailable`), sempre `invest_me()`: `forbidden` → `#/sem-acesso`: variante **"e-mail diferente"** só quando houver convite em cache cujo e-mail difere do e-mail da sessão (exibe o e-mail do convite mascarado `j***@e***.com`); caso contrário a variante **padrão**. Nada no servidor revela a causa; a comparação é feita no front com dados que o usuário já viu na 1.1.
5. `invest_me` ok: `{email, name, funds, pending_legal}`. Guardar nome e fundos só em memória para o menu da conta (Parte 2); nunca em storage. Se `pending_legal` for não vazio: se há aceite na aba (1.2, `aceite.js`) cujas versões coincidem com as pendentes → `invest_accept_terms(terms, privacy)` (idempotente) e limpar o aceite da aba; se as versões pendentes não coincidem, ou não há aceite → `#/termos` em modo aceite. Se `pending_legal` for vazio (nenhuma versão publicada, estado de hoje) → segue sem registrar nada (pendência de lançamento).
6. Sucesso: mostra "Conta vinculada." por até 3 s com botão principal "Ir para o painel" (também avança sozinho); limpa o token do convite da aba; destino = rota pedida (lista branca) ou `#/painel`.
7. Idempotência: abrir `#/vincular` de novo, F5 ou Voltar não duplica vínculo (o servidor é idempotente) nem repete o aceite.
8. Dado do servidor só com `textContent`; nunca logar token, e-mail, nome ou tokens de sessão.

## Estados
Carregando ("Vinculando sua conta ao seu cadastro…") · erro de rede com "Tentar de novo" · sucesso · falhas com saída para `#/sem-acesso` ou `#/entrar` · erro de aceite (`version_unavailable`/rede) → segue ao Painel com aviso "Não foi possível registrar seu aceite agora. Você poderá aceitar de novo ao entrar." e mantém o aceite na aba para a próxima tentativa.

## Dados lidos e escritos
Lê/escreve via RPC: `invest_claim`, `invest_me`, `invest_accept_terms` (grava `invest_acceptances` só com versão publicada). Fonte única: `auth.users`, `invest_accounts`, `invest_legal_versions`. Nenhum dado de investimento é lido.

## Textos (PT-BR)
Carregando "Vinculando sua conta ao seu cadastro…" · sucesso "Conta vinculada." + "Ir para o painel" · erro "Não foi possível concluir agora. Verifique sua conexão." + "Tentar de novo" · "Sair" no rodapé. Sem oferta, taxa, valor, rendimento.

## Layout por faixa
Igual às seções anteriores (cartão centralizado, `h1` com foco, alvos ≥ 44 px, sem corte de 320 a 2560 px).

## Orçamento de desempenho
No máximo 2 RPCs em sequência (`invest_claim`, `invest_me`) mais 1 de aceite quando houver; RPC p95 ≤ 300 ms; JS ≤ 200 KB gzip.

## Segurança
Nenhuma RPC recebe id de usuário; `invest_claim` já exige e-mail confirmado e `invite_unavailable` é único para todas as causas. O front não diferencia causa a partir do servidor. Sem segredo no front.

## Critérios de aceite
AC1. Sem sessão, `#/vincular` vai a `#/entrar`.
AC2. Com sessão e convite na aba: 1 chamada `invest_claim(token)` e depois 1 `invest_me`; sucesso mostra "Conta vinculada." e leva ao Painel/rota pedida; o convite sai da aba.
AC3. Com sessão e sem convite: `invest_claim()` sem token e depois `invest_me`.
AC4. `invite_unavailable`: o token sai da aba e o fluxo continua em `invest_me`; `forbidden` de `invest_me` leva a `#/sem-acesso` (variante "e-mail diferente" com e-mail mascarado quando o convite em cache difere do e-mail da sessão; variante padrão caso contrário); nada vai a "Conta vinculada.".
AC5. `email_not_confirmed` e `forbidden` do claim fazem `signOut` local e vão a `#/entrar` com a tela correspondente.
AC6. Erro de rede/500: tela de erro e "Tentar de novo" repete só `invest_claim` (1 chamada por clique) sem pedir senha.
AC7. `pending_legal` não vazio com aceite compatível na aba: 1 chamada `invest_accept_terms` e o aceite sai da aba; sem aceite: vai a `#/termos` em modo aceite; vazio: nenhuma chamada de aceite. Erro do aceite não impede o acesso e mostra o aviso.
AC8. F5, Voltar e reabrir `#/vincular` não duplicam chamadas de aceite nem quebram a tela.
AC9. Rota pedida fora da lista branca (URL externa, `javascript:`) é ignorada e vale `#/painel`.
AC10. Nome, e-mail, fundos, tokens do convite e da sessão nunca em console, URL, título, storage (exceto o do Auth) nem `Referer`.
AC11. Todos os botões e links levam ao destino previsto, sem beco sem saída; "Sair" encerra a sessão.
AC12. Sem corte de 320 a 2560 px, só teclado, `h1` com foco, contraste AA, `role=alert` nos erros, alvos ≥ 44 px.
AC13. `node scripts/check.mjs` limpo; CSP sem violação; regressão das seções 1.1, 1.2 e 1.3 verde; nada fora de `apps/invest` e `scripts/invest-local` alterado.
