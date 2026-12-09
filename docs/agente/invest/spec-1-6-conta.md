# Seção: Invest / 1 Acesso e conta / 1.6 Conta e sair
09/12/2026 · micro-especificação (Maestro)

## Objetivo e papéis
Quem está logado e vinculado vê com que conta está, troca a senha, liga ou desliga a verificação em duas etapas (TOTP, opcional) e sai. Rota privada `#/conta` (exige sessão válida). É também o "menu da conta" que as Partes 2 a 5 vão linkar; o "Sair" provisório das telas "em breve" passa a vir daqui.

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Rodapé/cabeçalho das rotas privadas (link "Conta") e `#/conta` direto | `#/conta` | Sessão válida |
| `#/conta` sem sessão | `#/entrar` (aviso se havia sessão) | Sem sessão |
| "Trocar senha" | pede o link de recuperação para o e-mail da sessão (`resetPasswordForEmail`) e mostra "Enviamos um link para <e-mail>…"; o link abre `#/nova-senha` (1.5) | Sempre |
| "Sair" | confirmação "Sair da conta?" → `signOut` local, limpa estado e `#/entrar` | Sempre |
| "Sair de todos os dispositivos" | confirmação → `signOut({scope:'global'})`, `#/entrar` com aviso | Sempre |
| "Ativar verificação em duas etapas" | fluxo TOTP (abaixo) | Sem fator verificado |
| "Desativar verificação em duas etapas" | confirma com código atual e remove o fator | Com fator verificado |
| "Voltar" | rota de onde veio (lista branca) ou `#/painel` | Sempre |

## Comportamento
1. Identificação: "Você entrou como <e-mail>" (da sessão) e, se houver perfil em memória (`estado.js`), nome e fundos vinculados. Tudo com `textContent`. Se o perfil não estiver em memória (F5), chamar `invest_me` uma vez; `forbidden` → `#/sem-acesso`; 401 → `#/entrar`.
2. Trocar senha: reaproveita `lib/reenvio.js` (chave de recuperação, 60 s e 3 por hora). Mesma regra de erro da 1.5 (rede com "Tentar de novo"; 429 pede aguardar; 5xx texto de servidor). Nenhuma senha é digitada nesta tela.
3. Sair: modal de confirmação ("Sair da conta?" / "Você precisará entrar de novo para ver seus investimentos."; "Sair" e "Cancelar"; foco preso no modal, Esc cancela, foco volta ao gatilho). Falha do `signOut` não impede sair localmente. Limpa `estado.js`, aceite e o token do convite da aba, e todos os storages do Invest, exceto o contador de reenvio.
4. Sair de todos os dispositivos: igual, com `scope:'global'`; falha de rede da chamada global → mostra erro e mantém a sessão (não sair pela metade); aviso final em `#/entrar`: "Você saiu de todos os dispositivos."
5. Verificação em duas etapas (TOTP, opcional; decisão G1): ativar = `mfa.enroll({factorType:'totp'})` → mostrar a chave para digitar no aplicativo (e o QR somente se couber na CSP atual sem afrouxar `script-src`; se não couber, só a chave) → campo de 6 dígitos → `mfa.challengeAndVerify` → "Verificação em duas etapas ativada." Cancelar no meio remove o fator não verificado (`mfa.unenroll`). Desativar exige código atual (aal2) e confirmação; sem aal2 pede o código primeiro. Códigos erram → mensagem do campo e contador de tentativas só UX. A chave secreta só vive em memória/DOM da tela e some ao sair da tela; nunca em storage, URL ou log.
6. Estado do fator lido de `mfa.listFactors` (só TOTP verificados contam). Falha de leitura → bloco de MFA mostra "Não foi possível carregar agora." com "Tentar de novo" e não bloqueia o resto da tela.
7. Estado da tela por bloco (conta, senha, MFA, sair), cada um com carregando/erro/sucesso próprio.
8. Segurança: nenhuma RPC recebe id de usuário; a escrita de MFA é pelo Auth; sem dado pessoal em log, URL, título; `Referer` nulo.

## Estados
Carregando (perfil) · pronto · senha: enviando, enviado, erro · sair: modal, saindo, erro (global) · MFA: sem fator, inscrevendo (chave + código), ativo, desativando, erro de código, erro de leitura · sem sessão · sem acesso.

## Textos (PT-BR)
"Minha conta" · "Você entrou como <e-mail>" · "Segurança" · "Trocar senha" / "Enviamos um link para <e-mail>. Ele vale por tempo limitado." · "Verificação em duas etapas" (opcional) · "Sair" · "Sair de todos os dispositivos". Sem oferta, taxa, valor ou rendimento.

## Layout, desempenho
Cartão centralizado, blocos empilhados, 320–2560 sem corte, alvos ≥ 44 px, modal acessível (`role=dialog`, `aria-modal`, `aria-labelledby`). JS ≤ 200 KB gzip.

## Critérios de aceite
AC1. Sem sessão, `#/conta` vai a `#/entrar`.
AC2. Com sessão: mostra e-mail e, quando houver, nome e fundos (só `textContent`); sem perfil em memória chama `invest_me` uma vez; `forbidden` → `#/sem-acesso`; 401 → `#/entrar`.
AC3. "Trocar senha" faz 1 `resetPasswordForEmail` com `redirectTo` = origem + `#/nova-senha`, mostra confirmação com o e-mail, respeita 60 s e 3 por hora, erros como na 1.5.
AC4. "Sair" pede confirmação; Cancelar e Esc mantêm a sessão e devolvem o foco; confirmar encerra a sessão local mesmo se o `signOut` falhar, limpa estado, aceite, token do convite e storages do Invest, e vai a `#/entrar`; Voltar não reabre área privada.
AC5. "Sair de todos os dispositivos": `scope=global`; falha mantém a sessão com erro e "Tentar de novo"; sucesso vai a `#/entrar` com o aviso.
AC6. Ativar MFA: enroll, chave visível, código de 6 dígitos verifica; sucesso mostra "ativada"; cancelar no meio faz `unenroll` do fator não verificado; chave nunca em storage, URL, console ou rede além do Auth.
AC7. Desativar MFA exige código atual/aal2 e confirmação; código errado dá erro no campo sem remover; sucesso volta ao estado sem fator.
AC8. Falha ao listar fatores não bloqueia o resto; "Tentar de novo" funciona.
AC9. Evento `storage` de logout em outra aba leva esta a `#/entrar` com aviso.
AC10. Todos os botões e links levam ao destino previsto; sem beco sem saída; rotas privadas "em breve" passam a ter link "Conta".
AC11. Sem corte de 320 a 2560 px, só teclado, modal com foco preso, `h1` com foco, contraste AA claro e escuro, `role=alert` nos erros, alvos ≥ 44 px, movimento reduzido.
AC12. `check.mjs` limpo; CSP sem violação (sem afrouxar); regressão 1.1 a 1.5 verde; nada fora de `apps/invest` e `scripts/invest-local` alterado; sem `console.*`/`innerHTML`/`eval`.
