# Nota de construção: Seção AL (Alinhamento do Sign ao modelo das outras plataformas)
Desenvolvedor, 11 a 13/12/2026. Estado: **construída, NÃO verificada** (quem verifica é o `verificador`). Spec: `secao-alinhamento-modelo-plataformas.md`. Decisões: D-AL-1 sim, D-AL-2 não, D-AL-3 sim. Nada em produção; nenhuma migração; nada commitado.

## O que foi feito (ordem a a e da seção 10)
- **(a) `.auth` nas telas sem sessão:** `authPage()` e `authTitle()` em `views/campo-senha.js` (painel escuro decorativo `aria-hidden`, `.auth-logo-sm` com `role=img` "Lottus", cartão, rodapé `.auth-foot`). Usado por Entrar, Criar, Confirme seu e-mail, Código de verificação (`codigo.js`), Recuperar e Nova senha (`senha.js`). Abas removidas; links "Esqueci minha senha" (esquerda), "Criar conta" (direita), "Verificar um documento" no rodapé; "Já tem conta? Entrar" e aviso do cadastro em Criar. `pwField` virou `.input-ico` com cadeado e olho `.pw-toggle` 44x44 (aria-label "Mostrar senha"/"Ocultar senha", aria-pressed); e-mail com envelope. Ícones `envelope` e `cadeado` em `ICON`.
- **(b) Criar conta:** só E-mail, Senha, Repita a senha e aceite; "As senhas não são iguais." no campo (ao digitar e ao enviar, com foco); `api.signUp(email, senha, versions)` sem `name`.
- **(c) Máscaras:** `fmtPhone` em `lib/fmt.js`; `bindMask` em `lib/ui.js` (cursor fica no mesmo dígito; colar com pontos/espaços/+55 funciona); CPF com placeholder `000.000.000-00` e maxlength 24; celular `(11) 90000-0000`.
- **(d) Passo 1 e celular:** h1 "Finalize seu cadastro", subtítulo novo, botão "Continuar" (Perfil: "Salvar dados"; cartão "Dados pessoais"); `contatoCard` (passo 2 e Conta > Verificação) preenche `me.phone` e oferece "Usar outro número"; o valor digitado agora sobrevive a redesenhos.
- **(e) Onboarding fora do shell:** `views/onboarding.js` sem `shell`, em `.auth`; `.ob-steps` acima do título; passo 3 em `.auth-card.wide` com o resumo abaixo; "Sair" no rodapé respeitando `canLeave`; `update()` troca de passo sem remontar a página (e o roteador passa a chamar `stamp()` nesse caminho); o aviso "Você entrou como X" vai para o cartão.
- `?v=20261203d` -> `20261211a` em todo `apps/sign`. CSS: bloco AL; removidas `.sg-tabs/.sg-pw/.sg-toggle` (sem uso). `.sg-page/.sg-card` ficam (404 pública e `assinar.html`/`verificar.html`).

## Desvios e escolhas que o verificador deve olhar
1. Cartão alinhado ao **topo** (não centralizado como no Wealth) para preservar AC-R4/V-02 da 1.2.
2. Erros no cartão seguem `.sg-alert.err` (não `.error-box`).
3. AC-AL6 vale pela ENTRADA (login/link do e-mail). Abrir `#/onboarding/1` digitado com perfil completo ainda mostra o passo 1 (RN-OB2, e o "Voltar" do passo 2 depende disso). Spec e AC divergem aqui: decisão do Maestro.
4. `pwField` com ícones também em Conta > Segurança (compartilhado).
5. Painel marcado `aria-hidden` (texto decorativo).
6. Erro "senha fraca" do Auth no Criar agora tem texto próprio (antes "Faltam 0").
7. Pré-existente observado, fora do escopo: `phone_in_use` de `sign_phone_send` cai na mensagem genérica; "Faltam N" aparece duas vezes em Criar com senha curta; selos do resumo do passo 3 ficavam desalinhados (corrigido com `align-self:center`).

## Testes: o que mudou em cada um (nenhuma asserção foi enfraquecida; as trocadas passam a provar o novo modelo)
- **Novo `t-al.cjs`** (699 verificações): AC-AL1 a AL11, máscaras (cursor, colar), celular preenchido, onboarding sem shell, contraste medido (claro/escuro), capturas e anti-corte em 9 larguras x 2 temas, extremos (zoom 200%, deitado, altura 300).
- `t-ac`: `criar()` sem `#nome` e com `#confirma`; AC1 sem aba (prova ausência de tablist e links); AC2 h1 "Finalize seu cadastro" e sem avatar; AC16 ordem de Tab nova (olho, Criar conta) e saída das setas de aba (substituídas por clique nos links); AC19 logo por fundo CSS; AC6 preenche a repetição; AC8 acrescenta "signUp sem name".
- `t-corr`: AC16 e AC14 (onboarding sem shell); AC18 olho por `aria-label` "Mostrar senha"/"Ocultar senha" em `.pw-toggle`.
- `t-layout`, `t-regressao`, `t-perfil`, `t-texto`: preenchimento do cadastro sem nome e com repetição; `t-layout` AC14 espera `confirma` no lugar de `nome`; `drv.cjs` mede o cartão `.auth-card`.
- `lib.cjs` e `t-senha`/`t-seg`/`t-texto`/`t-onb`: espera `.shell` OU `.auth .ob-steps`; `t-senha` `.pw-toggle`, `.auth-card`, título do passo 1, AC19 centralizado na coluna do formulário (painel à esquerda), AC11 aceita onboarding sem shell; `t-seg` AC-R4 mede `.auth-logo`, AC-R6 `.pw-toggle`, aviso "Você entrou como" usa conta pronta (com onboarding pendente o aviso é do cartão, coberto em `t-al`), **tetos subidos com decisão em `decisoes.md`** (entrada 15.420 -> 17.371 B; `t-verif` 89,1 -> 91,2 kB).
- `t-onb`: h1/subtítulo/botão do passo 1, `.auth-head .muted` no lugar de `.page-sub`, "Sair" do rodapé no lugar do avatar, passo 3 com resumo ABAIXO (antes duas colunas), "nível do cabeçalho" trocado por ausência de cabeçalho.
- `t-shell`: AC4b e AC5 reescritos (onboarding fora do shell, "Sair" no rodapé).
- `t-perfil`: `.auth-card` no lugar de `.sg-single`.

## Regra 14: reexecução em série (bancos únicos; evidências 1-3/1-4/1-5 revertidas com `git checkout`)
Passaram: t-ac 98, t-acoes-db 97, t-acoes-puro 104, t-acoes 1621, t-admin-aal 13, t-al 699, t-ciclo2-12-db 102, t-ciclo2-13-db 103, t-comp 62, t-corr 45, t-detalhe-db 13, t-detalhe-puro 120, t-detalhe 1235, t-docs-db 22, t-docs 530, t-envio-db 37, t-envio-no 16, t-envio 1002, t-inbox-db 63, t-inbox-puro 78, t-inbox 420, t-layout 99, t-onb-db 108, t-onb 502, t-p2-db 277, t-perfil-db 141, t-perfil 248, t-regr-pv 5, t-regressao 1, t-seg-db 118, t-seg 280, t-senha 278, t-shell 188, t-status 35, t-texto 837, t-verif-db 205, t-verif 325. `check.mjs` 0 erro; `smoke.mjs sign` sem problema (agora com 1280 e 2560). Observação: o Postgres local caiu no meio da bateria (reiniciado) e a bateria foi retomada; `t-seg` e `t-corr` etc. foram reexecutados depois dos ajustes de teste.
- **Delta:** JS +2.080 B gzip (entrada +1.951 B); CSS +368 B. Detalhe em `decisoes.md`.
- **AC-AL12 (capturas antes/depois, baseline = HEAD):** Documentos (96), Detalhe (520) e Conta (35, `t-regr-pv`) comparados pixel a pixel: 40/96, 114/520 e 22/35 idênticas. Amostrei as diferenças de Documentos/Detalhe: são elementos em transição CSS no instante da captura (botão e marca), sem mudança de layout; **não analisei todas as diferenças**. Perfil (intencional: "Dados pessoais", "Salvar dados", máscara) e Verificação (celular preenchido) mudam de propósito. Isto NÃO prova AC-AL12 por inteiro.

## Evidências
`docs/agente/sign/evidencias-al/` (90 JPEG página inteira: entrar, criar com erro, onboarding 1, 2 e 3; 320 a 2560; claro e escuro). Inspecionei 1280 claro/entrar, 320 criar com erro, 390 onboarding 1, 768 onboarding 2, 1440 escuro onboarding 3 e 2560 escuro entrar: sem corte, painel só acima de 900 px.

## NÃO testado
Leitor de tela real; Safari, Firefox, iOS e teclado virtual real (só altura reduzida); zoom 200% real (só largura de 160 px); `w_finish_signup` e `/finalizar` do Wealth (PD-AL-2); política de senha 10 x 8 no Auth real (PD-AL-1); cadastro sem `name` contra o `sign_me`/Auth de produção (só fake e Postgres local); contraste do painel medido por cálculo (pior ponto do gradiente), não por ferramenta externa; diferenças de captura do AC-AL12 não analisadas por inteiro; `.otp` fora (PD-AL-4).
