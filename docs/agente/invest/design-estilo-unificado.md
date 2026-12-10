# Design · Invest no estilo Partners/Wealth/Admin · Designer · 10/12/2026

Pedido do Yuri: "deixar tudo no mesmo estilo do resto das plataformas". Comparação visual: Partners, Wealth e Admin compartilham o casco de entrada (painel escuro com gradiente vinho + marca creme + título/subtítulo; formulário SEM cartão; campos com ícone; olho de senha; botão escuro com seta; links sublinhados centralizados; rodapé curto). Sign e Invest usavam outro desenho (painel rosa + cartão branco). Tokens (cores, sombras) já são iguais nas cinco.

## Achados que mudam a decisão
1. Partners é só desktop (<768 px mostra "Acesse pelo computador"). O Invest precisa funcionar de 320 px (e 160 px): copiar o casco do Partners, com o comportamento mobile do Wealth/Admin (painel some em ≤900 px, logo pequeno no topo). Não copiar `.desktop-only`.
2. CSP do Invest é mais estrita (`style-src 'self'`, `font-src 'self'`, sem Google Fonts, sem `style=""`, sem `innerHTML`). Ícones = SVG criado por DOM (`js/lib/icones.js`, `createElementNS`), paths copiados do Partners (mail, lock, eye, arrow, logout, controle, auditoria, documentos). Sem arquivo novo de ícone.
3. Tema: Partners/Wealth/Admin forçam claro; o Invest segue `prefers-color-scheme` (testes rodam em escuro). Manter.
4. NÃO copiar o que falha AA/44 px: borda do `.input` em `--line` (usar `--line-strong`), `.pw-toggle` de 38 px (44), `.avatar`/`.fly-item` de 40 px (44), `.tabs button` ~32 px, `.btn:disabled` opacidade 0,4 (Invest: 0,75), `.btn{white-space:nowrap}` (quebra a 160 px), `--faint` como texto, `.input{font-size:14px}` (manter 16), `<div class="auth-title">` (manter `<h1>`), `aria-live` no app (testes exigem zero), foco só por box-shadow (manter outline transparente).

## Casco de autenticação (substitui `pagina()`; sem opção `single`)
```
div.auth.iv-page
  aside.auth-side[aria-hidden=true]  (logo creme; h2 "Lottus Invest"; p subtítulo)
  div.auth-main
    div.auth-logo-sm > brandLogo()   (só ≤900 px)
    section.auth-card.iv-card        (SEM classe .card; sem fundo/borda/sombra)
      [div.auth-badge > svg.ico]  h1.auth-title[tabindex=-1]  p.iv-lead  div.iv-msg  form.iv-form  div.iv-links
    footer.auth-foot                 (dentro do .iv-page, para ficar inerte no modal)
```
Valores (copiar do Partners): `.auth` grid `minmax(380px,.9fr) minmax(0,1.1fr)`, padding/gap 14, min-height 100vh+100dvh; `.auth-side` raio 32, padding 44, fundo #2b2321 com dois radial-gradient vinho, cor #f5f2eb, overflow hidden; h2 `clamp(36px,4vw,52px)` peso 800; p #cdbfb6 16px max 30ch; `.auth-main` centralizado, gap 22, padding 32/16 (+safe-area); `.auth-card` max 420 (`.wide` 560), gap 18; `.auth-title` `clamp(26px,8vw,32px)` peso 800; `.auth-badge` 48×48 raio 16 `--rosa-tint`/`--rosa`; `.auth-foot` 12,5px `--muted`; `.input-ico` ícone 18px à esquerda, padding-left 42, min-height 50; `.btn.lg` min-height 52, ícone 18. Blob decorativo por `.auth-side::after` (fundo posicionado, não elemento) para não gerar overflow nos testes. Subtítulo proposto: "Consulte os seus investimentos." (sem oferta, taxa, valor ou rentabilidade; depende de OK). Sem placeholder de e-mail de exemplo.

## Componentes
- Campo com ícone (`textField`/`pwField` com `icone`): `div.field > label[for] + div.input-ico > svg.ico + input.input (+ botão olho)`; depois `.help`, `.ferr`, `.iv-emailfull`.
- Olho: `button.iv-toggle.pw-toggle[type=button][aria-controls][aria-pressed]` com svg + `span.sr-only` "Mostrar"/"Ocultar"; 44×44, `right:3px`. Sem aria-label.
- Botão principal: `button.btn.lg.block > span.btn-t + svg.ico(arrow)` só na ação principal; `busy()`/`travar()` escrevem em `.btn-t` (textContent exato dos testes: "Entrando…", "Tente em N s"…). Secundário `.btn.secondary`; perigo novo `.btn.danger` ("Sair de todos os dispositivos").
- Links: `.iv-link` em coluna centralizada, sublinhado, peso 600, 14px, `--muted` (hover `--ink`), min 44×44; `.iv-links` fica DENTRO do `.iv-card`.
- Avisos: manter `.iv-alert` (`warn/ok/info`) dentro de `.iv-msg` com os roles atuais. Bloco de dados do convite: `.iv-info` (borda `--line`, raio 14, `--soft`).
- Modal: fundo `rgba(23,18,16,.45)` + blur 3px, raio 24, sombra, animação `modal-in` (desligada em reduced-motion), parâmetro `perigo`.

## Tela a tela
Entrar (ícones mail/lock, olho, seta; frase do convite sem token vai ao `.auth-foot`) · Código MFA (badge controle; UM campo `#codigo` centralizado, 22px, tracking .3em; sem 6 quadrados) · Convite ok (badge mail, `.iv-info`, "Criar conta" com seta; "Já tenho conta" link) · Convite indisponível/erro (badge lock) · Criar conta (mail readonly + lock com olho; `.iv-check` mantido; seta) · Verifique/Confirme seu e-mail (badge mail) · Recuperar (mail, "Enviar link" com seta) · Nova senha (dois lock com olho) · Vincular (badge lock/auditoria, spinner) · Sem acesso (badge lock; "Sair" principal) · Termos/Privacidade (badge documentos; `.iv-docs`) · Painel em breve · Conta (`.auth-card.wide`) · Não encontrada (lock). Todos os textos atuais ficam.

## Responsivo
≤900 px: 1 coluna, `.auth-side{display:none}`, `.auth-logo-sm` visível, `.auth-main{min-height:100dvh; justify-content:flex-start; padding-top:48px}`. ≤240 px (160 px/zoom): padding 24/8, título 22px, badge 40, ícone a left:10 e padding-left 38, checkbox e modal em coluna, botão com quebra de linha. 2560 px: como Partners (sem limite extra). Sem `height:100vh` com `overflow:hidden`.

## Casca do app interno (etapa B, com a Parte 2)
Referência Partners (+ mobile do Wealth): `div.shell.iv-page > aside.sidenav (84px, ícones 46×46, flyout) + div.frame > div.surface > header.topbar (org, avatar 44px, menu Conta/Sair) + div.content (page-head, cards 24px, kv) + footer`. ≤760 px sidenav horizontal; ≤420 oculta marca. Itens do menu vêm de cada parte (não inventar agora). Conta e Painel migram para dentro na etapa B (testes conta AC10/AC11 mudam de propósito). Não copiar toasts `aria-live`, `html,body{height:100%}`, troca de tema.

## O que NÃO pode mudar
Textos de erro/aviso/rótulo; mensagens idênticas para e-mail existente/inexistente; ordem de foco por tela; um h1 por tela com foco; zero `[aria-live]` no `#invest`; alvos 44 px; contraste AA claro/escuro (`.auth-side` com `background-color:#2b2321` explícito); `prefers-reduced-motion`; CSP (sem script/style inline, sem CDN); `?v=` em todos os imports.

## Seletores de teste a preservar
`.iv-toggle`; `button[type=submit]` (textContent exato, aria-busy; seta fora do texto); `#invest .iv-card` (filhos: `.iv-msg` antes do `FORM`; links dentro dele); `.iv-page` (inert) com `footer` descendente; cartão do casco sem classe `.card` (`closest('.card')` cai para `body`); um `#invest h1`; `[aria-live]`=0; `.iv-actions`, `.iv-msg`, `.iv-alert.*`, `.iv-links a`, `.iv-emailfull`, `.iv-count`, `.iv-docs li`, `.iv-sec`, `img.iv-qr`, `.iv-modal*`, `.iv-check`, `.spinner[role=status]`, ids `#email #senha #codigo #aceite #confirmacao #mfa-cod #mfa-chave` e `*-err`; MEDIR sem overflow em 160–2560 px (risco: blob); CONTRASTE 4,5:1 (inclui `p` do painel e `.btn-t`).

## Arquivos a alterar
`styles.css`; `js/lib/ui.js` (pagina/cartao; remover `single`); `js/lib/icones.js` (novo); `js/lib/campos.js`; `js/lib/modal.js`; views entrar, codigo, convite, criar, recuperar, nova-senha, vincular, sem-acesso, termos, em-breve, conta; `index.html` (modulepreload e `?v=`); `README.md`. Sugestão fora do escopo: verificador em `scripts/check.mjs` que compare os valores do bloco de login copiados entre apps (hoje 4 cópias).

## Não verificado pelo Designer
Nada foi renderizado nem testado (só leitura de código e das capturas partners/wealth/admin/invest em 390 e 1280); contrastes calculados à mão; `innerText` do `.sr-only` dentro de botão com ícone; blob por `::after`; copy do painel e do rodapé dependem de OK.
