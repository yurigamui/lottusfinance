# Seção AL: Alinhamento do Sign ao modelo das outras plataformas (login, cadastro, onboarding, perfil)

Origem: `designer` (texto, sem código), 11/12. Estado: **não verificado**. Pedido do Yuri: "deixar o Sign no mesmo modelo das outras plataformas" e "dados solicitados no mesmo estilo do cadastro".

## 0. Contexto
- O shell logado do Sign já segue o Wealth (`ux-alinhamento.md`, 25/11); tokens idênticos (diff vazio contra Wealth e Partners).
- Divergem: (a) telas sem sessão (entrar/criar) usam `.sg-*`, abas e botão de texto "Mostrar", enquanto Wealth/Partners/Admin usam `.auth`; (b) o cadastro (quais dados, ordem, passo) difere do Wealth; (c) o onboarding roda no shell `minimal`, e o Wealth usa página `.auth` sem menu.
- Esta seção cobre (a), (b), (c) e máscaras/validação. Shell e menu não mudam.
- Lido: Wealth (`app.js`, `mask.js`, `styles.css`), Partners (`app.js`, `cadastros.js`, `mask.js`), Admin (login), Sign (`entrar.js`, `shell.js`, `onboarding.js`, `perfil-form.js`, `perfil.js`, `verificacao-contato.js`, `senha.js`, `campo-senha.js`, `styles.css`). **Não verificado:** o que `w_finish_signup` (produção, fora do repo) grava em `profiles`/`w_profiles`.

## 1. Comparação (resumo)
- **Entrar:** Sign adota `.auth` (painel escuro com `logo-creme.png` + `.auth-card` 420 px; no mobile `.auth-logo-sm`); título `.auth-head/.auth-title`; e-mail e senha com `.input-ico` (envelope, cadeado) altura 50; olho `.pw-toggle` (aria-label "Mostrar senha"/"Ocultar senha", aria-pressed); sem abas: "Esqueci minha senha" à esquerda, "Criar conta" à direita; `.btn lg block` "Entrar"; erro em `.error-box` (mantido); rodapé `.auth-foot` com "Verificar um documento".
- **Criar conta:** campos E-mail, Senha (mín. 10 do Sign; contador "Faltam N" mantido), Repita a senha, aceite. Nome sai desta tela. Subtítulo "Crie sua conta para enviar e acompanhar documentos."; rodapé "Depois do e-mail confirmado você completa o cadastro com nome e CPF."; "Já tem conta? Entrar". Manter o pós-envio do Sign (resposta neutra anti-enumeração, reenviar 60 s/3 por hora), só trocando o contêiner.
- **Finalizar cadastro (passo 1):** h1 "Finalize seu cadastro", subtítulo "Precisamos de poucos dados para liberar seus envios.", campos Nome completo e CPF, botão "Continuar" (Perfil: "Salvar dados"), link "Sair". Máscara de CPF a cada tecla com placeholder `000.000.000-00`; celular `(11) 90000-0000`. Regras de validação do Sign mantidas (R5/RN8, mais exigentes).
- **Perfil:** cartão "Dados pessoais", botão "Salvar dados", toast "Dados salvos". Regras de CPF travado mantidas.
- **Verificação (passo 2):** celular pré-preenchido com `me.phone` mascarado + "Usar outro número". `.otp` de 6 caixas fica fora (PD-AL-4).

## 2. Matriz de dados (fonte única)
E-mail/senha: `auth.users`. Aceite/versões: metadados do Auth. Nome e CPF: `profiles` (passo 1 e Perfil; R5: CPF preenche, nunca troca; trava após 1º envio). Celular: `profiles.phone` (não pedido no passo 1; aparece preenchido no passo 2). Prova de contato/nível/certificado: `sign_identity`. Empresa: `companies`, **não pedida na v1** (P1-06).

## 3. Regras
- **AL-01** Telas sem sessão (entrar, criar, confirme e-mail, recuperar, nova senha, código MFA) em `.auth`; não apagar `.sg-*` ainda usadas por `assinar.html`/`verificar.html`.
- **AL-02** Sem abas; rotas `#/entrar` e `#/criar` mantidas; links como acima.
- **AL-03** Criar conta pede só credenciais; `signUp` não envia `name`; versões de Termos/Política como hoje.
- **AL-04** `.input-ico`, `.pw-toggle`, "Repita a senha" com "As senhas não são iguais." no campo.
- **AL-05** Um só lugar para o celular: passo 2/Verificação já preenchido com `me.phone`; nunca pedir de novo o que está em `profiles`.
- **AL-06** Máscaras como as outras plataformas: reaproveitar `fmtCpf/maskCpf/maskPhone/onlyDigits` de `lib/fmt.js`; cursor estável ao editar no meio; colar com pontos funciona; `inputmode`, `autocomplete`.
- **AL-07** Rótulos: "E-mail", "Senha", "Repita a senha", "Nome completo", "CPF", "Celular com DDD"; botões "Entrar", "Criar conta", "Continuar", "Salvar dados"; opcional marcado "(opcional)".
- **AL-08** Sem dado de empresa nem coluna/tabela nova.
- **AL-09** Onboarding `#/onboarding/1..3` em `.auth` sem shell/topbar/avatar; `.ob-steps` acima do título; passo 3 `.auth-card.wide` (560 px) com resumo abaixo; link "Sair" respeitando `canLeave`.
- **AL-10** Se `profile_complete`, passo 1 é pulado (RN-OB1); nome preenchido e CPF vazio: nome nasce preenchido.
- **AL-11** `.ob-steps`, rótulos dos passos, RN-OB1/OB2 inalterados; só o h1 do passo 1 muda.
- **AL-12** Uma ação principal por tela; destrutivas continuam com confirmação.
- **AL-13** Estados completos e sem beco sem saída.
- **AL-14** Sem texto jurídico inventado (`[preencher]` onde faltar); frase do painel é operacional, sem promessa de validade jurídica.

## 4. Estados
Carregando (aria-busy, `.skel`); vazio; erro de campo (`.ferr`, `aria-invalid`, foco no 1º inválido); erro de rede (`.error-box` com "Tentar de novo"); sessão encerrada ("Sua sessão terminou. Entre de novo para continuar."); e-mail não confirmado (banner + reenviar); limite de tentativas com minutos; sucesso (toast "Dados salvos"); CPF travado; onboarding já concluído redireciona.

## 5. Layout 320–2560
320/360: 1 coluna, sem painel, `.auth-logo-sm`, campos 48–50 px com fonte 16 px, botões 52 px, alvos 44 px, `.ob-steps` quebra linha, sem rolagem horizontal. 390/430: teclado virtual não esconde campo/botão (`100dvh`, `scroll-margin-block`). 768/1024: cartão centralizado, painel oculto até o ponto de quebra. 1280/1440: painel à esquerda. 1920/2560: centralizado, cartão ≤ 420/560 px. Zoom 200%, celular deitado, nome de 60+ caracteres sem espaço, e-mail longo. O `scripts/smoke.mjs` não cobre 1280 e 2560 (PD-AL-7).

## 6. Critérios de aceite (em 320, 360, 390, 768, 1024, 1280, 1440, 1920, 2560; capturas em `docs/agente/sign/evidencias-al/`)
- AC-AL1 `#/entrar` renderiza `.auth`+`.auth-card`; sem `[role=tablist]`/`.sg-tabs`; links "Esqueci minha senha" e "Criar conta".
- AC-AL2 `#/criar` só com E-mail, Senha, Repita a senha, aceite; sem `#nome`; `signUp` sem `name`; senhas diferentes: mensagem no campo e foco nele.
- AC-AL3 olho com `aria-label` "Mostrar senha"/"Ocultar senha", `aria-pressed`, alvo ≥ 44×44 em 320.
- AC-AL4 passo 1: título "Finalize seu cadastro", Nome e CPF nessa ordem, botão "Continuar"; `52998224725` vira `529.982.247-25` durante a digitação; colar formatado funciona; CPF inválido mostra "CPF inválido. Confira os números." e foca.
- AC-AL5 passo 2 com WhatsApp e `me.phone`: campo preenchido `(11) 90000-0000` + "Usar outro número"; sem `me.phone`: vazio com placeholder.
- AC-AL6 usuário seed completo: `#/onboarding/1` redireciona ao passo 2.
- AC-AL7 `#/onboarding/1..3` sem `.shell/.sidenav/.topbar/.avatar`, com "Sair"; `#/documentos` e `#/conta/*` inalterados.
- AC-AL8 `scrollWidth <= innerWidth`; nada com `right > innerWidth`; imagens carregam; `.auth-side` visível acima do ponto de quebra e oculto abaixo.
- AC-AL9 Contraste AA medido por ferramenta (painel escuro, `.ob-steps li.on`, selos).
- AC-AL10 Teclado: ordem visual, Enter envia, foco visível; erros por `role=alert`, sucesso por `role=status`.
- AC-AL11 `node scripts/check.mjs` ok; sem `style=""` novo nem script inline; sem innerHTML com dados.
- AC-AL12 Regra 14: suíte completa e `smoke.mjs sign` sem erro; capturas das telas não alteradas (Documentos, Conta, Detalhe) iguais antes/depois.

## 7. Impacto em testes e regra 14
Quebram e devem ser atualizados **declarando o que mudou**: `t-ac`, `t-corr`, `t-regressao`, `t-layout`, `t-texto`, `drv`, `lib` (`.sg-*`, `[role=tab]`, `#nome`, `#aceite`, "Salvar e continuar"); `t-onb`, `onb-lib`, `t-onb-db` (shell, h1, botão, passo 3); `t-perfil`, `perfil-lib`, `t-perfil-db`; `t-verif`, `t-verif-db`; `t-senha`, `t-seg`; `t-shell`. Compartilhados que disparam reverificação: `lib/fmt.js`, `lib/ui.js`, `views/campo-senha.js`, `views/shell.js`, `lib/router.js`, `api.signUp`. Reverificar 1.1–1.6, 2.1, 2.2, 2.3–2.5, 2.6, 2.8. Não alterar o `styles.css` de Wealth/Partners/Admin. Incrementar `?v=`.

## 8. Decisões do Maestro (11/12) e pendências
- **D-AL-1 (sim):** retirar o nome do cadastro; pedi-lo uma vez no passo 1.
- **D-AL-2 (não agora):** celular não entra no passo 1 (exigiria migração em `sign_profile_save`); vale AL-05.
- **D-AL-3 (sim):** onboarding fora do shell.
- PD-AL-1 (arquiteto): senha mín. 10 (Sign) vs 8 (Wealth) — política única do Auth, não verificado. PD-AL-2: o que `w_finish_signup` grava (quem completa pelo Sign pode ver `/finalizar` no Wealth; não verificado). PD-AL-3 (Yuri/jurídico): aceite, versões, suporte `[preencher]`. PD-AL-4: `.otp` de 6 caixas fora. PD-AL-5: seta no botão (design system). PD-AL-6: ícones envelope/cadeado/olho em `ICON`. PD-AL-7: 1280 e 2560 no smoke.

## 9. Fora de escopo
Empresa/CNPJ/`companies` (v2), conta PJ, troca de e-mail/CPF, plano e cobrança, certificado ICP (ficha própria), `.otp`, mudanças em Wealth/Partners/Admin, migração em produção.

## 10. Ordem de construção
(a) `.auth` nas telas sem sessão (AL-01/02/04); (b) Criar conta sem nome e com "Repita a senha" (AL-03); (c) máscaras (AL-06); (d) passo 1 e celular pré-preenchido (AL-05/07/10); (e) onboarding fora do shell (AL-09); (f) atualizar testes; (g) `verificador` e reverificação.
