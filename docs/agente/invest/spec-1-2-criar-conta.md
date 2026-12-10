# Seção: Invest / 1 Acesso e conta / 1.2 Criar conta
09/12/2026 · micro-especificação (Maestro, a partir da ficha, da revisão do Arquiteto, do desenho e da verificação da 1.1)

## Objetivo e papéis com acesso
Quem abriu um convite válido (1.1) cria a conta de acesso com o e-mail do convite e uma senha, aceita Termos e Privacidade e recebe o e-mail de confirmação. Pública, mas só com convite na aba. Inclui o **tratamento do hash do Auth** (I-016/B5) no roteador.

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Botão "Criar conta" da 1.1 | `#/criar` | Convite válido |
| `#/criar` sem token na aba, ou convite indisponível | Tela "Precisa de convite" (variante da futura 1.7; texto abaixo) com "Entrar" → `#/entrar` | Sem convite válido |
| Botão "Criar conta" (formulário) | `auth.signUp` → estado "Verifique seu e-mail" | Campos válidos |
| "Já tenho conta" | `#/entrar` | Sempre |
| "Voltar ao convite" | `#/convite` | Sempre |
| "Termos de uso" e "Política de Privacidade" (links do aceite) | `#/termos`, `#/privacidade` (em breve), abrem na mesma aba e voltam por "Voltar" | Sempre |
| "Reenviar e-mail" | `auth.resend({type:'signup'})` | Estado "Verifique seu e-mail", após 60 s |
| Link do e-mail de confirmação (vira `#access_token=…&type=signup` ou `#error_code=…`) | Roteador lê o resultado, apaga o hash e vai a `#/entrar` com aviso | Sempre |

## Elementos e comportamento
- Ao abrir `#/criar`: lê o token da aba; chama `invest_invite_get` (cache em memória; recarregar refaz a chamada) para obter o e-mail do convite. Sem token ou `null`: tela "Precisa de convite".
- Campo "E-mail do convite": `readonly` (não `disabled`), preenchido com o e-mail do convite, ajuda "Não pode ser alterado". Comparação no servidor é `lower(btrim())`; o front envia o e-mail minúsculo e sem espaços.
- Campo "Senha": `type=password`, `autocomplete=new-password`, botão Mostrar/Ocultar com `aria-pressed`, ajuda "Mínimo de 10 caracteres." com contagem do que falta ("Faltam N"); validação também ao enviar.
- Caixa de aceite: "Li e aceito os [Termos de uso] e a [Política de Privacidade]." (links para `#/termos` e `#/privacidade`). Sem marcar, o botão fica ativo mas o envio mostra o erro ao lado do campo (e foco nele). O aceite fica **em memória/sessionStorage da aba** (versões lidas de `config.js`; `[preencher]` até o jurídico) e só é gravado por `invest_accept_terms` depois do vínculo (seção 1.4, pois a RPC exige vínculo); enquanto não houver versão publicada em `invest_legal_versions`, nada é gravado e isso é pendência de lançamento.
- Envio: `supabase.auth.signUp({ email, password, options: { emailRedirectTo: <origem>/#/entrar } })`. Botão `aria-busy` "Criando…"; clique duplo não envia duas vezes.
- Resposta do Auth tratada de forma **idêntica** para e-mail novo, e-mail já cadastrado (resposta ofuscada do Auth) e sucesso: estado "Verifique seu e-mail". Erros: rede/500 → "Não foi possível concluir agora…" + "Tentar de novo"; limite de e-mails/tentativas do Auth (429, `over_email_send_rate_limit`) → "Muitas tentativas. Aguarde alguns minutos e tente de novo."; senha fraca/inválida segundo o Auth → mensagem de campo "Escolha uma senha mais forte." Se o Auth devolver uma **sessão** (confirmação desligada no painel): encerrar a sessão localmente, não vincular, mostrar erro genérico e registrar no README que o painel precisa estar com "Confirm email" ligado.
- "Reenviar e-mail": espera de 60 s (contagem sem `aria-live` por segundo; anuncia só ao liberar), máximo de 3 por hora por navegador (contador em `sessionStorage`; ao atingir: "Você atingiu o limite de reenvios. Tente em 1 hora.").
- Estado "Verifique seu e-mail": título "Verifique seu e-mail"; corpo "Se este e-mail puder ser usado, enviamos um link de confirmação para {e-mail}. Abra o e-mail e depois volte para entrar. Se abrir em outro aparelho, tudo bem: entre com o mesmo e-mail e senha."; ações "Reenviar e-mail", "Entrar", "Voltar ao convite". A senha digitada é descartada da memória e do DOM ao entrar neste estado.
- **Hash do Auth (roteador):** antes de apagar, ler `error_code`/`error` e `type`. `type=signup` sem erro → aviso `confirmado` ("E-mail confirmado. Entre com seu e-mail e senha."); `otp_expired`/`access_denied` ou qualquer erro → aviso `link_vencido` ("Este link venceu ou já foi usado. Peça um novo."); `type=recovery` → guarda `recuperacao` para a seção 1.5; outro → nenhum aviso. **Nunca** logar nem guardar `access_token`/`refresh_token` e **nunca** criar sessão a partir do hash (`detectSessionInUrl` segue `false`; o usuário entra com e-mail e senha). O aviso vive só em memória e é exibido uma vez, no alerta do topo de `#/entrar` (hoje a tela "em breve" também o exibe, para ser testável).
- Tela "Precisa de convite": título "Para criar a conta é preciso um convite do fundo"; corpo "Abra o link que você recebeu por e-mail. Se você já tem uma conta, entre."; botão principal "Entrar".
- Todo texto vindo do servidor/Auth só com `textContent`. Nunca logar senha, e-mail em console, token ou hash.

## Estados
Carregando (obtendo o convite: "Abrindo seu convite…"; enviando: botão ocupado) · erro de rede com "Tentar de novo" · sem convite → "Precisa de convite" · limite excedido do Auth · "Verifique seu e-mail" (sucesso) · armazenamento da aba bloqueado (aviso da 1.1; aceite e contador de reenvio em memória) · vazio/muitos dados: e-mail de 200+ caracteres quebra sem cortar.

## Dados lidos e escritos
Lê `invest_invite_get`. Escreve só via Supabase Auth (`auth.users` é a fonte única de login). Não cria `profiles` (L11). Não grava aceite aqui (1.4).

## Textos (PT-BR)
Título "Criar conta" · lead "Use o e-mail do convite para consultar seus investimentos." · rótulos "E-mail do convite", "Senha" · erros "Informe a senha." / "A senha precisa ter pelo menos 10 caracteres. Faltam N." / "Aceite os Termos e a Política para criar a conta." / "Escolha uma senha mais forte." · botão "Criar conta" (ocupado: "Criando…") · links "Já tenho conta", "Voltar ao convite" · estado "Verifique seu e-mail" como acima. Nada de oferta, taxa, valor, rendimento.

## Layout por faixa
Igual à 1.1 (mobile-first 320 px, cartão de largura total, botões de 52 px, ≥ 44 px; 768 centralizado; 1280+ duas colunas como o Sign, formulário de até 440 px). `min-width: 0`, `overflow-wrap: anywhere`, teclado virtual não cobre campo nem botão (formulário rolável; `scrollIntoView` do campo com foco), `100dvh`, safe-area.

## Orçamento de desempenho
Sem biblioteca nova; JS inicial total ≤ 200 KB gzip (hoje 35,7 KB); no máximo 2 chamadas de rede na seção (convite e signUp); INP ≤ 200 ms.

## Segurança
CSP inalterada (connect-src já cobre `/auth/v1` do projeto). Cliente com `persistSession:false` até o login (1.3). Sem enumeração de e-mail (resposta e tela idênticas). Rate limit do Auth como defesa; limite de reenvio por navegador só como UX. Senha nunca em log, storage ou URL.

## Critérios de aceite
AC1. Dado convite válido na aba, quando abro `#/criar`, então vejo o e-mail do convite travado (`readonly`) e nenhum campo de e-mail editável.
AC2. Dado sem token na aba ou convite indisponível, então vejo "Precisa de convite" com saída para Entrar e nenhum campo de senha.
AC3. Dada senha vazia, de 9 caracteres ou sem aceite, então o envio é bloqueado com a mensagem ao lado do campo, foco no primeiro campo inválido e nenhuma chamada ao Auth.
AC4. Dados válidos, quando envio, então há exatamente 1 chamada `signUp` com `emailRedirectTo` terminando em `/#/entrar`, e vejo "Verifique seu e-mail"; clicar duas vezes não duplica a chamada.
AC5. Dado e-mail já cadastrado (resposta ofuscada do Auth), então a tela é idêntica à do sucesso (mesmo texto e mesma estrutura).
AC6. Dado erro 500, queda de rede e 429, então vejo a mensagem correspondente e posso tentar de novo; os dados digitados permanecem (a senha também, até o sucesso).
AC7. Dado que o Auth devolve sessão no `signUp`, então a sessão é descartada, nada vincula e aparece erro genérico.
AC8. Reenvio: bloqueado por 60 s, 3 por hora, mensagens corretas, 1 chamada por clique.
AC9. Hash do Auth: `#access_token=…&type=signup` → vai a `#/entrar` com aviso "E-mail confirmado…"; `#error_code=otp_expired` → aviso "Este link venceu…"; `type=recovery` guarda a marca; em todos o hash some da barra e do histórico, e nenhum token aparece em console, storage, DOM ou URL de rede; nenhuma sessão é criada.
AC10. Senha e token nunca aparecem em console, `localStorage`, DOM após o envio, título, Referer ou requisição que não seja o corpo do `signUp`.
AC11. Todos os links e botões levam ao destino previsto; nenhuma tela sem saída; Voltar/F5 funcionam (F5 em `#/criar` refaz a consulta do convite).
AC12. Em 320 a 2560 px, sem rolagem horizontal ou corte, com e-mail de 200 caracteres e HTML no nome do convite; teclado virtual simulado não cobre o campo ativo nem o botão; zoom 200% ok.
AC13. Só teclado, foco visível, `h1` com foco, rótulos, `aria-describedby`/`aria-invalid` nos campos com erro, erro em `role=alert`, contraste AA, alvos ≥ 44 px.
AC14. `node scripts/check.mjs` limpo; CSP sem violação; JS dentro do orçamento; nada fora de `apps/invest` e `scripts/invest-local` alterado.
