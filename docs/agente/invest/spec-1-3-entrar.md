# Seção: Invest / 1 Acesso e conta / 1.3 Entrar
09/12/2026 · micro-especificação (Maestro; baseada na ficha, no desenho, na 1.1 e na 1.2)

## Objetivo e papéis com acesso
Autenticar quem já tem conta com e-mail e senha (com o passo opcional de código de verificação MFA), mostrar os avisos de confirmação/link vencido/sessão terminada e levar o usuário ao vínculo (1.4). Pública. É a porta de entrada da plataforma: raiz `#/` e `#/entrar`.

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Raiz `#/`, `#/entrar`, guarda de rota (privada sem sessão), sessão expirada, "Já tenho conta" (1.1/1.2), "Entrar" (1.1, 1.2, 1.7), link do e-mail de confirmação | Abre 1.3 | Sempre |
| Botão "Entrar" (credenciais certas) | `#/vincular` (1.4; "em breve" até existir) ou, se houver passo de MFA, tela do código e depois `#/vincular` | Sessão criada |
| Já existe sessão válida ao abrir `#/entrar` | `#/vincular` direto | Sessão válida |
| "Esqueci minha senha" | `#/recuperar` (1.5, "em breve") | Sempre |
| "Criar conta" | `#/criar` (1.2) | Só com convite na aba; sem convite o texto "Para criar a conta é preciso um convite do fundo." (sem link) |
| "Termos e Privacidade" (rodapé) | `#/termos` (1.8, "em breve") | Sempre |
| "Reenviar e-mail" (estado não confirmado) | `auth.resend({type:'signup'})` | Após 60 s, 3 por hora |
| "Usar outro e-mail" (no estado não confirmado e no passo do código) | Volta ao formulário | Sempre |

Retorno à origem: ao ser mandado ao login por uma rota privada, a rota pedida é guardada (só em memória, lista branca de rotas internas `#/...`, nunca URL externa nem `javascript:`) e usada depois do vínculo; ausente, vale o Painel da Parte 2 (hoje "em breve").

## Elementos e comportamento
- Campos: "E-mail" (`autocomplete=username`, `inputmode=email`, minúsculo e sem espaços ao enviar; **preenchido e editável** com o e-mail do convite quando há convite válido na aba, e então o alerta informativo "Entre com {e-mail do convite} para usar o convite."), "Senha" (`autocomplete=current-password`, Mostrar/Ocultar com `aria-pressed`). Botão principal "Entrar" (`aria-busy` "Entrando…", sem envio duplo).
- Envio: `auth.signInWithPassword`. Sessão **persistida** (decisão: `localStorage` com `storageKey` próprio `lottus.invest.auth`, para valer entre abas e visitas; `autoRefreshToken: true`; o JWT curto e o refresh são do Auth). `detectSessionInUrl` continua `false`.
- Erros (mensagem única para e-mail inexistente e senha errada): `invalid_credentials` → "E-mail ou senha incorretos." (foco no campo de senha, senha limpa); 429/`over_request_rate_limit` → "Muitas tentativas. Aguarde alguns minutos e tente de novo, ou use Esqueci minha senha."; rede/500 → "Não foi possível concluir agora. Verifique sua conexão." + "Tentar de novo" (mantém e-mail e senha digitados); `email_not_confirmed` → estado "Confirme seu e-mail" ("Confirme seu e-mail para continuar. Enviamos um link para {e-mail}." + "Reenviar e-mail" + "Usar outro e-mail"); `user_banned`/outros → erro genérico "Não foi possível concluir agora. Tente de novo.".
- UX anti-força-bruta: depois de 3 falhas seguidas no mesmo navegador, o botão fica desabilitado por 3 s a cada nova falha (contagem sem `aria-live` por segundo; anuncia ao liberar). Só UX: a defesa é do Auth (por IP).
- Campo vazio: "Informe seu e-mail." / "Informe a senha." / "Confira o e-mail digitado." ao lado do campo, foco no primeiro inválido, sem chamada ao Auth.
- Avisos do topo (de `lib/aviso.js`, exibidos uma vez): `confirmado` → "E-mail confirmado. Entre com seu e-mail e senha." (sucesso); `link_vencido` → "Este link venceu ou já foi usado. Peça um novo." (aviso, com link "Reenviar e-mail" se houver e-mail conhecido, senão para "Esqueci minha senha"); `recuperacao` → mantém a marca para a 1.5 e leva a `#/recuperar`; sessão terminada (guarda de rota por expiração, ou saída feita em outra aba) → "Sua sessão terminou. Entre de novo para continuar." (aviso).
- **Passo do código de verificação (MFA opcional, P1-01):** depois do login, `mfa.getAuthenticatorAssuranceLevel()`; se `nextLevel = aal2` e `currentLevel = aal1` (usuário tem fator TOTP verificado), mostra "Código de verificação" ("Digite o código de 6 dígitos do seu aplicativo autenticador."), campo numérico (`autocomplete=one-time-code`, `inputmode=numeric`, 6 dígitos), botão "Confirmar", usa `mfa.challengeAndVerify`; erro "Código incorreto. Confira e tente de novo."; 429 como acima; "Usar outro e-mail" faz `signOut` local e volta ao formulário. Sem fator inscrito, o passo não aparece (não é possível inscrever até a 1.6). Sem MFA ativo, nenhuma exigência (opcional).
- Sessão válida ao abrir: `getSession()` com sessão (não expirada) vai a `#/vincular`. O roteador trata o evento `storage` (outra aba entrou ou saiu): ao sair em outra aba, esta aba vai a `#/entrar` com o aviso de sessão terminada; ao entrar em outra aba, vai a `#/vincular`.
- Convite na aba: continua guardado até o vínculo (1.4) ou até ficar indisponível; **não** é descartado no login.
- Dado do servidor/Auth só com `textContent`. Nunca logar senha, e-mail em console, token ou tokens de sessão. A guarda de rota deixa de tratar `#/conta` como "em breve" para quem tem sessão.

## Estados
Carregando (verificando sessão: "Verificando sua sessão…"; enviando: botão ocupado) · erro de rede com "Tentar de novo" · credenciais erradas · limite · e-mail não confirmado · passo do código · avisos do topo · armazenamento bloqueado (sem `localStorage`: aviso "Seu navegador está bloqueando o armazenamento. Ative cookies e dados do site para entrar." e login só na aba; não quebra) · e-mail de 200 caracteres quebra sem cortar.

## Dados lidos e escritos
Só Supabase Auth (`auth.users`, fonte única). Não chama RPC nenhuma do Invest nesta seção (o vínculo é da 1.4). Não escreve em tabelas.

## Textos (PT-BR)
Título "Entrar" · lead "Acesse seus investimentos." · rótulos "E-mail", "Senha" · botão "Entrar" · links "Esqueci minha senha", "Criar conta" (com convite), "Termos e Privacidade" · demais textos acima. Nada de oferta, taxa, valor, rendimento.

## Layout por faixa
Igual às seções anteriores (mobile-first 320 px; 768 centralizado; 1280+ duas colunas com formulário de até 440 px), teclado virtual sem cobrir campo e botão, `100dvh`, safe-area, zoom 200% sem perda.

## Orçamento de desempenho
Sem biblioteca nova; JS inicial total ≤ 200 KB gzip; no máximo 1 chamada de rede para entrar (mais 1 de MFA quando existir); INP ≤ 200 ms; verificação de sessão ao abrir sem requisição desnecessária quando não há sessão guardada.

## Segurança
CSP inalterada. Resposta e tela idênticas para e-mail inexistente e senha errada (comparar byte a byte). Tokens de sessão só no armazenamento do Auth (`lottus.invest.auth`); nunca no DOM, console, URL, título ou `Referer`. Nenhum dado de investimento é lido aqui. Retorno à origem só para rotas internas da lista branca. Senha limpa do DOM depois de erro e de sucesso.

## Critérios de aceite
AC1. Dadas credenciais certas, quando envio, então há exatamente 1 chamada `signInWithPassword`, a sessão é guardada em `lottus.invest.auth` e vou a `#/vincular`; clique duplo/Enter repetido não duplica.
AC2. Dados e-mail inexistente e senha errada, então a tela, a mensagem e o foco são idênticos (comparação byte a byte do DOM), e a senha é limpa.
AC3. Dado `email_not_confirmed`, então vejo "Confirme seu e-mail…" com "Reenviar e-mail" (60 s, 3 por hora, 1 chamada por clique) e "Usar outro e-mail".
AC4. Dado 429, 500 e queda de rede, então a mensagem certa e "Tentar de novo" (mantendo os dados digitados); 3 falhas seguidas travam o botão por 3 s.
AC5. Campos vazios ou e-mail malformado bloqueiam o envio, com erro ao lado do campo e foco no primeiro inválido, sem chamada ao Auth.
AC6. Com convite válido na aba, o e-mail vem preenchido (editável) com o alerta "Entre com … para usar o convite."; sem convite aparece o texto sem link para criar conta; o convite continua na aba depois do login.
AC7. Avisos do topo: `confirmado`, `link_vencido`, `recuperacao` (vai a `#/recuperar`) e sessão terminada aparecem uma vez e não reaparecem ao recarregar.
AC8. Com sessão válida, abrir `#/entrar` vai direto a `#/vincular`; com rota privada sem sessão vai a `#/entrar` e, depois do login, a rota pedida só se estiver na lista branca (testar `#/conta`, URL externa e `javascript:`).
AC9. Sair/entrar em outra aba (evento `storage`) é refletido nesta aba sem recarregar.
AC10. MFA: com nível aal1→aal2 mostra o passo do código (6 dígitos, `one-time-code`), código certo conclui e vai a `#/vincular`, código errado mostra o erro, "Usar outro e-mail" faz signOut local; sem fator, o passo não aparece.
AC11. Senha, e-mail e tokens de sessão nunca em console, DOM após o envio, título, URL de rede ou `Referer` (exceto o corpo da requisição ao Auth e o armazenamento do Auth); `detectSessionInUrl` segue `false`.
AC12. `localStorage` bloqueado: aviso e login só na aba, sem exceção não tratada.
AC13. Todos os links e botões levam ao destino previsto; nenhuma tela sem saída; Voltar/F5 funcionam.
AC14. Em 320 a 2560 px, sem rolagem horizontal ou corte, e-mail de 200 caracteres, teclado virtual simulado, zoom 200%, tema escuro, movimento reduzido.
AC15. Só teclado, foco visível, `h1` com foco, rótulos, `aria-describedby`/`aria-invalid`, erro em `role=alert`, contraste AA, alvos ≥ 44 px.
AC16. `node scripts/check.mjs` limpo; CSP sem violação; JS dentro do orçamento; nada fora de `apps/invest` e `scripts/invest-local` alterado; regressão das seções 1.1 e 1.2 verde.
