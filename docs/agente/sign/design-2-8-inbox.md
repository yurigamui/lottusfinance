# Design 2.8 Inbox (Sign)

Origem: `designer` (texto, sem código). Estado: **não verificado**. Decisões do Maestro no fim.

## 1. Decisões
- **P2.8-04:** sem link no page-head de Documentos na v1; entrada só pelo item "Para assinar" do menu. Adiada para depois da 3.1 (não descartada), para não reabrir documentos.js/t-docs.
- **P2.8-05:** sem selo de contagem no menu na v1. O número aparece no h2 de cada faixa e no `.page-sub`.
- **P2.8-06:** frase neutra "Você receberá o convite quando for a sua vez." (não promete e-mail).
- **P2.8-10:** uma lista por faixa, com rótulo de origem em cada item ("Enviado por {from}" ou "Fundo {fund}").
- Sem modal ao clicar "Assinar" (ação refazível); o aviso de que abrir gira o token fica sempre visível.
- Faixa "Aguardando a sua vez" também recebe situação desconhecida: selo "Situação desconhecida", sem botão. Sem faixa "Outros".
- Ícone do menu: `ICON.check` (conflito com "Verificar" built:false: um muda quando Verificar for construído).
- Marcação única (um `ul` por faixa, grid por CSS), sem par hide-sm/show-sm.
- Botão "Assinar" só em item da faixa "agora" com id UUID válido; único `.btn.brand` da tela. Atualizar, Tentar de novo, Mostrar mais e Dispensar são secundários.

## 2. Estrutura DOM
Tudo por `h()`/`setKids`/`textContent`, sem innerHTML. Textos de terceiros com `dir="auto"`.

```
div.ins
  div.page-head   pageHead('Documentos para assinar', sub, [button.btn.secondary#ins-atualizar "Atualizar"])
    (h1 tabindex=-1 recebe o foco ao entrar; p.page-sub)
  p.ins-status[role=status][aria-live=polite]  .sr-only; "Atualizado às HH:mm" / "Mostrando X de Y"
  div.ins-avisos   0 a 2 de: div.banner.warn[role=status] > icon + div.grow(texto) + button.btn.sm "Tentar de novo"
  div.ins-res#ins-res  div.banner.danger[role=alert][tabindex=-1] > icon + div.grow(msg MSG_INBOX) + [a.btn.sm "Ir para Conta"] + button.btn.sm.secondary "Dispensar"
  div.ins-corpo   um estado por vez: carregando | vazio | semperm | erro | faixas
    section.ins-faixa[aria-labelledby=ins-h-<faixa>]   ("Já assinados" com .feito)
      h2.ins-h#ins-h-<faixa>  "Para assinar agora (N)" | "Aguardando a sua vez (N)" | "Já assinados (N)"
      [faixa "agora": p.help#ins-ajuda "Ao abrir, o link enviado por e-mail deixa de valer. Use sempre este botão."]
      ul.ins-lista.card.flush
        li.ins-item
          div.ins-main: strong.ins-nome[dir=auto] (nome ou "Documento sem nome"); span.ins-origem; span.ins-cod "Código do documento (início): {code}"
          div.ins-sit: span.tag.(brand|muted|success) icon+texto; p.ins-expl (só aguardando)
          div.ins-data: "Enviado em " <time> | "Você assinou em " <time>
          div.ins-acao (só "agora"): button.btn.brand[aria-label="Assinar {nome}"][aria-describedby=ins-ajuda] "Assinar"
      div.ins-mais > button.btn.secondary "Mostrar mais N" (faixa com mais de 50)
```
Aviso do token: uma vez por faixa "agora" (recomendado) com `aria-describedby` nos botões; a spec literal pede por item. **Decisão do Maestro: uma vez por faixa, visível; registrar no relatório.** Erro indeterminado (rede, timeout, 5xx): "Não foi possível abrir agora. Tente de novo." sem afirmar se o link do e-mail ainda vale.

### Estados em `.ins-corpo`
- **Carregando:** `loading('Carregando documentos para assinar')`, "Atualizar" desativado.
- **Vazio:** emptyState "Nenhum documento para assinar" + "Aqui aparecem os documentos enviados para o e-mail da sua conta. Documentos cancelados ou com o prazo vencido não aparecem." + a.btn `#/documentos` "Ir para Documentos".
- **Sem permissão (e-mail):** "Confirme seu e-mail para ver seus documentos para assinar." + a.btn `#/conta/perfil` "Ir para Conta".
- **Sem permissão (403/42501):** "Você não tem acesso a esta lista." + a.btn `#/documentos`.
- **Erro total:** banner danger role=alert tabindex=-1 por tipo (rede, geral, 429, módulo) + "Tentar de novo".
- **MFA:** nada desenhado; o roteador assume a etapa do código e volta.
- **Abrindo:** botão clicado `aria-busy`, `aria-disabled`, "Abrindo…" (aria-label "Abrindo {nome}"); demais "Assinar" e "Atualizar" `aria-disabled` (não `disabled`).
- **Erro ao abrir:** banner em #ins-res (MSG_INBOX) + "Dispensar"; "Ir para Conta" só em email_not_confirmed; a lista é relida.

## 3. Classes novas (bloco "2.8 inbox" no fim de styles.css, só `.ins-*`)
`.ins` min-width 0 · `.ins-status` = sr-only · `.ins-avisos`/`.ins-res` gap 8px, none se vazios · `.ins-faixa` margin-top 28px (primeira 0) · `.ins-h` 15px/700, margin 0 0 10px · `.ins-lista` sem marcador · `.ins-item` grid 1 col, gap 10px, padding 14px 16px, border-top var(--line) (primeiro sem) · `.ins-main` grid gap 4px, min-width 0 · `.ins-nome/.ins-origem/.ins-cod` overflow-wrap anywhere, sem line-clamp (nome 700; origem 13px muted; código 12.5px muted) · `.ins-sit` grid gap 4px · `.ins-expl` 12.5px muted · `.ins-data` 13px muted · `.ins-acao` grid gap 6px; `.btn` min-height 44px, width 100% · `.ins-mais` flex centrado, margin-top 14px, botão 44px · `.ins-item .tag.muted` reforço de contraste no escuro só se < 4,5:1 (medir).

### Layout
- **320–640:** 1 coluna: nome, origem, código, selo, frase, data, botão 44px largura total; "Atualizar" largura total. Abaixo de 240px os `.tag` quebram linha.
- **641–1023:** grid 2 colunas `minmax(0,1fr) minmax(180px,240px)`.
- **≥1024:** 4 colunas `minmax(0,1fr) 210px 140px 180px`, gap 16px, padding 14px 20px; sem cabeçalho de coluna.
- **1920/2560:** teto ~1200px já em `.content`. Zoom 200% = layout de celular. Claro/escuro por tokens.

## 4. Textos (PT-BR)
- `.page-sub`: "1 documento aguardando a sua assinatura" · "N documentos aguardando a sua assinatura" (fmtMilhar) · "Nenhum documento aguardando a sua assinatura agora."
- "Aguardando a sua vez": "Você receberá o convite quando for a sua vez." Fundos draft: só o selo.
- Situação desconhecida: selo + "Atualize a lista mais tarde." (**aceito**).
- Selos: Aguardando a sua assinatura (brand, ICON.enviar) · Ainda não é a sua vez (muted, ICON.relogio) · Ainda não liberado para assinatura (muted, ICON.relogio) · Você assinou (success, ICON.check) · Situação desconhecida (muted, ICON.interrogacao).
- Anúncios: "Atualizado às HH:mm", "Mostrando X de Y". Paginação: "Mostrar mais N" (N=min(50, restante)).
- Avisos parciais: "Não foi possível carregar seus documentos do Lottus Sign agora." · "Não foi possível carregar seus documentos de fundos agora."
- Demais textos como na spec 2.8. Zero `[preencher]` visível. Datas dd/mm/aaaa.

## 5. Acessibilidade e foco
- Tab: pular conteúdo, menu ("Para assinar" aria-current), Atualizar, Tentar de novo, Ir para Conta, Dispensar, cada "Assinar", "Mostrar mais".
- Foco por código: entrar → h1; "Tentar de novo" ok → h1, falha → banner alert; "Atualizar" mantém foco e anuncia; "Assinar" com falha → banner #ins-res; "Dispensar" → "Assinar" de origem (ou h1); "Mostrar mais" → primeiro "Assinar" novo (ou li com tabindex=-1 temporário).
- Cada faixa é `section` com aria-labelledby; ícones aria-hidden; selo sempre com texto; `<time datetime>`; role=status em carregando/avisos/anúncios, role=alert só em erro total e erro de "Assinar"; alvos 44px em celular/tablet; `:focus-visible` global.

## 6. Não feito / a medir
Capturas AC15 (320–2560, claro/escuro), teclado e leitor de tela reais (AC16), contraste AA do `.tag.muted` no escuro, altura 44px no desktop, nome da classe `.skel` (conferir), conflito do ícone check com "Verificar". CSS novo dispara reverificação de capturas (regra 14) de 1.0, 1.1, 1.3–1.6, 2.1, 2.3–2.6 em 320, 768 e 1280.
