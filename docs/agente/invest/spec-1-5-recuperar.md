# Seção: Invest / 1 Acesso e conta / 1.5 Recuperar senha
09/12/2026 · micro-especificação (Maestro)

## Objetivo e papéis
Quem esqueceu a senha pede um link por e-mail (`#/recuperar`) e define uma nova (`#/nova-senha`) sem precisar de convite. Públicas, sem sessão prévia. Reaproveita Auth (`resetPasswordForEmail`, `updateUser`); nenhuma tabela ou RPC nova.

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| `#/entrar` "Esqueci minha senha" | `#/recuperar` | Sempre |
| `#/recuperar` enviar | tela "Verifique seu e-mail" (resposta idêntica para e-mail existente, inexistente ou não confirmado) | E-mail válido |
| `#/recuperar` "Voltar a entrar" | `#/entrar` | Sempre |
| Link do e-mail (`redirectTo` = `origem/#/nova-senha`; hash do Auth com `type=recovery`) | `#/nova-senha` | Hash válido |
| Hash com erro (`otp_expired`, `access_denied`) ou sem token em `#/nova-senha` | tela "Link inválido ou vencido" + "Pedir novo link" → `#/recuperar` | Sempre |
| `#/nova-senha` salvar | senha alterada, sessão local encerrada, `#/entrar` com aviso "Senha alterada. Você saiu dos outros dispositivos. Entre com a nova senha." | Auth ok |
| "Voltar a entrar" em `#/nova-senha` | descarta o token em memória e vai a `#/entrar` | Sempre |

## Comportamento
1. `#/recuperar`: campo e-mail (mesmas regras de `lib/campos.js`: trim, minúsculas, ≤ 254, formato). Inválido: erro no campo, sem chamada. Válido: `auth.resetPasswordForEmail(email, {redirectTo})` no cliente anônimo. Resposta de sucesso **e** erros do tipo "usuário não encontrado" mostram a mesma tela "Verifique seu e-mail" (DOM, texto e foco idênticos); só rede/429/500 mostram erro genérico com "Tentar de novo".
2. Reenvio: 60 s entre envios e 3 por hora por navegador (mesma lib `reenvio.js`, chave própria de recuperação), trava de 3 s por carga; contador só consome se o envio não falhar por rede.
3. Hash do Auth: o roteador (`takeAuthHash`) extrai `access_token`/`refresh_token`/`type` do hash **somente** quando `type=recovery`, guarda só em memória (nunca storage, nunca URL, nunca log), limpa a barra com `replaceState` e vai a `#/nova-senha`. Qualquer outro hash do Auth continua sem criar sessão (regra da 1.2). Hash duplo (`#/nova-senha#access_token=…`) também é tratado.
4. `#/nova-senha`: usa os tokens em memória para criar uma sessão **temporária só em memória** (cliente próprio, `persistSession:false`) e chamar `auth.updateUser({password})`. Campos: nova senha e confirmação, mesmas regras da 1.2 (10 a 72 bytes UTF-8, não só espaços; espaço no fim é aceito), botão mostrar/ocultar, regras visíveis antes de enviar. Sem tokens em memória (F5, abrir direto): estado "Link inválido ou vencido".
5. Sucesso: encerrar em todos os dispositivos (`signOut` global na sessão temporária, falha tolerada), a sessão temporária e qualquer sessão local, limpar tokens, `#/entrar` com aviso uma vez. Não loga automaticamente.
6. Erros do `updateUser`: senha igual à anterior/fraca/curta → mensagem no campo ("Escolha uma senha diferente da atual." / regras); `AAL2 required` ou fator MFA exigido → mostrar o passo do código (reuso de `views/codigo.js` em modo recuperação, marca `recuperacao`) e repetir; token vencido → "Link inválido ou vencido"; rede (sem resposta) → "Tentar de novo" mantendo o digitado; 5xx e 429 → mensagem própria, formulário limpo e foco na senha, sem botão de repetir (429 já tem contagem).
7. Link de recuperação é de uso único; abrir de novo após usar cai em "Link inválido ou vencido".
8. Segurança: resposta idêntica (não revela se a conta existe); sem log; `Referer` nulo; tokens do hash só em memória e descartados ao sair da rota; `textContent`; trava de tentativas no front é só UX.

## Estados
Recuperar: pronto · enviando · "Verifique seu e-mail" (com reenvio e contagem) · erro de rede/limite · armazenamento bloqueado (contador só em memória). Nova senha: verificando link (carregando) · formulário · salvando · link inválido/vencido · erro de senha · passo do código · sucesso (redireciona).

## Textos (PT-BR)
Títulos "Recuperar senha", "Verifique seu e-mail", "Criar nova senha", "Link inválido ou vencido". Corpo da confirmação: "Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. Ele vale por tempo limitado." Sem oferta, taxa, valor ou rendimento. Texto do e-mail enviado é do template do Auth (pendência de painel, registrar).

## Layout, desempenho, segurança de borda
Igual às seções anteriores (cartão centralizado, `h1` com foco, alvos ≥ 44 px, 320–2560 sem corte). JS ≤ 200 KB gzip. Pendência de painel: template do e-mail de recuperação e Redirect URL `…/#/nova-senha` na allow-list (I-019/I-010).

## Critérios de aceite
AC1. E-mail inválido: erro no campo, 0 chamadas ao Auth.
AC2. E-mail válido: 1 chamada a `resetPasswordForEmail` com `redirectTo` = origem + `#/nova-senha`; tela "Verifique seu e-mail".
AC3. E-mail existente, inexistente e erro do tipo "não encontrado": DOM, texto e foco idênticos.
AC4. Reenvio respeita 60 s e 3 por hora; falha de rede não consome tentativa; rede mostra erro e "Tentar de novo"; 500 mostra erro de servidor e 429 pede para aguardar (contagem), sem botão.
AC5. Hash `type=recovery` (simples e duplo) vai a `#/nova-senha`; tokens só em memória, barra limpa, nada em storage/console/rede além do Auth; outros hashes do Auth não criam sessão.
AC6. Hash de erro (`otp_expired`) e `#/nova-senha` sem tokens (F5, direto) mostram "Link inválido ou vencido" com saída para `#/recuperar`.
AC7. Validação da nova senha igual à da 1.2 (10 a 72 bytes, só espaços recusados, confirmação igual) sem chamada ao Auth quando inválida.
AC8. Sucesso: 1 `updateUser`, sessão temporária e local encerradas, tokens descartados, `#/entrar` com aviso uma vez, sem login automático.
AC9. Erros do `updateUser` (senha igual/fraca, token vencido, rede/500, AAL2) têm mensagem própria e saída; passo do código para AAL2.
AC10. Link reutilizado cai em "Link inválido ou vencido".
AC11. Todos os botões e links levam ao destino previsto, sem beco sem saída.
AC12. Sem corte de 320 a 2560 px, só teclado, `h1` com foco, contraste AA claro e escuro, `role=alert` nos erros, alvos ≥ 44 px, movimento reduzido.
AC13. `check.mjs` limpo; CSP sem violação; regressão 1.1 a 1.4 verde; nada fora de `apps/invest` e `scripts/invest-local` alterado; sem `console.*`/`innerHTML`/`eval`.
