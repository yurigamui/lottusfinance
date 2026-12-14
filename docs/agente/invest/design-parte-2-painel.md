# Especificação de design: Lottus Invest, seções 2.3 (casca interna, etapa B) e 2.4 a 2.7
10/12/2026 · Designer · só leitura: nada foi escrito, renderizado ou capturado. Contrastes calculados à mão (script), não medidos no navegador.

Base lida: ficha da Parte 2 (2.3 a 2.7, decisões, Anexo), `arquitetura-parte-2.md`, `design-estilo-unificado.md`, `design-parte-1-acesso.md`, `apps/invest/styles.css`, `js/lib/{ui,router,estado,api,modal,icones,aviso,saida}.js`, `views/{conta,em-breve}.js`, `index.html`, e `apps/partners/{styles.css,js/app.js}` (sidenav, topbar, perfil, kpis, tabelas). O Wealth tem a mesma casca do Partners (mesmos valores, mais regras ≤760 px).

## 0. Resumo das decisões de design (o que o Maestro precisa saber)

1. A casca copia os valores do Partners (sidenav 84 px, `.frame`/`.surface`, topbar, `.kpis`/`.kpi`, `.page-head`, `.menu`) com os componentes de acessibilidade corrigidos que `design-estilo-unificado.md` já exige: alvos de 44 px, `--line-strong`, sem `aria-live`, sem `html,body{height:100%}`, sem `.content{overflow:auto}`, sem toast e sem troca de tema.
2. Diferenças deliberadas em relação ao Partners, com motivo:
 - Sidenav com ícone e rótulo visível de 12 px abaixo. O flyout do Partners só abre por hover, falha no toque e no WCAG 1.4.13. São só dois itens, então o rótulo cabe em 84 px.
 - Item ativo da sidenav usa `--action` com `--on-action` (15,4:1), não `--rosa` sobre `--rosa-tint`, que dá 4,25:1 no claro e 3,86:1 no escuro e reprova AA para texto. O mesmo vale para as iniciais do avatar: usar `--ink` sobre `--rosa-tint` (12,4:1 e 11,3:1).
 - O menu do avatar é um "disclosure" (botão com `aria-expanded`, sem `role=menu`): ordem de Tab normal, sem setas obrigatórias.
 - Seletor de fundo é `<select>` nativo (acessível, 44 px, 16 px de fonte).
 - O documento rola (sem rolagem interna no `.content`): `.shell{min-height:100dvh}`.
3. O Painel não tem ação principal: é leitura (v1). Só navegação, "Tentar de novo" em erro e um botão terciário "Mostrar mais". Registrar como decisão.
4. O servidor exige `invest_me` antes da casca: o roteador roda a guarda (me + `pending_legal`) enquanto mostra o spinner "Verificando sua sessão…" atual. A casca nunca aparece com dado não verificado.
5. Texto financeiro ou jurídico fica de fora da tela por padrão: módulo `js/lib/textos-painel.js` com as chaves não aprovadas valendo `null` (o componente que recebe `null` não renderiza o bloco). Lista e propostas neutras na seção 6.

## 1. Estrutura e classes (reaproveitando tokens existentes)

```
div#invest(main).iv-root
div.shell.iv-page                          (dentro do main atual: ver nota de landmarks)
  aside.sidenav
    a.sidenav-mark[href=#/painel][aria-label="Lottus Invest, ir ao Painel"] > picture(mark-rosa / mark-creme por prefers-color-scheme) img[alt=""]
    nav.sidenav-items[aria-label="Menu principal"]
      a.nav-btn[href=#/painel][aria-current=page quando ativo] > svg.ico + span.nav-txt "Painel"
      a.nav-btn[href=#/conta] > svg.ico + span.nav-txt "Conta"
  div.frame > div.surface
    header.topbar
      div.org > p.org-name (nome do investidor) + p.org-sub (fundo, só quando há 1 fundo)
      div.topbar-right
        div.fundo-sel (só com mais de um fundo e só em #/painel) > label[for=sel-fundo] "Fundo" + select#sel-fundo.input.input-sel
        div.profile > button.avatar#avatar[aria-expanded][aria-controls=menu-perfil][aria-label="Menu da conta"] > span[aria-hidden] iniciais | svg.ico(usuario)
                      div.menu#menu-perfil[hidden] > div.menu-head > p.menu-name
                                                    a.menu-item[href=#/conta] "Conta"
                                                    button.menu-item.danger[type=button] "Sair"
    div.content > div.page            (max-width 1320 px, centrada)
      div.page-head > h1.page-title[tabindex=-1] + p.page-sub
      ...conteúdo da rota
    footer.shell-foot > span "Lottus Invest" + a.iv-link[href=#/termos] "Termos e Privacidade"   (dentro de .iv-page: fica inerte no modal)
```

Notas:
- Landmarks. O `index.html` mantém `<main id="invest">` (os testes da Parte 1 dependem de `#invest`). Dentro dele, `header` e `footer` perdem os papéis banner e contentinfo; `nav[aria-label]` e o `h1` continuam corretos. Dívida registrada, não bloqueia. Alternativa maior (trocar `main#invest` por `div` e criar `<main>` por tela) fica para o Maestro decidir.
- Ordem do DOM = ordem de foco: link "Ir para o conteúdo" (já existe e foca o primeiro `h1`), sidenav, topbar, conteúdo, rodapé. Um `h1` por tela, com foco ao navegar (`focusH1`). Nada na sidenav ou na topbar é `h1` ou heading.
- Persistência da casca. Hoje `handle()` faz `mount(root, spinner())` antes de cada view, o que recria tudo. Especificação: um `lib/casca.js` com `montarCasca(ctx, ativo)`. Se o root já contém `.shell`, só troca `.content > .page`, atualiza `aria-current` e não toca a sidenav nem a topbar. O roteador não põe spinner de tela cheia ao ir de Painel para Conta (a view mostra seu esqueleto). `destruirCasca()` (remove listeners do documento e fecha o menu) roda em `sair()`, em 401 e ao ir para rota fora da casca.
- Rotas dentro da casca: `#/painel` (view nova `painel`) e `#/conta` (migra). `#/termos` e `#/privacidade` continuam no casco de autenticação (são acessíveis sem sessão).
- Ícones novos em `icones.js` (paths 24x24, traço 2, aria-hidden):
- `painel`: `M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z`
- `usuario`: `M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z`
- `calendario`: `M8 7V3m8 4V3M4 11h16M5 5h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z`
- `alerta`: `M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z`
- Reaproveitar `logout` no item Sair.
- Marca: só os PNGs oficiais já em `img/` (`mark-rosa.png`, `mark-creme.png`). Nunca o nome em texto. O alt da imagem fica vazio e o nome vem do `aria-label` do link.

### 1.1 Valores de CSS (copiados do Partners, com os ajustes)

Prefixar todo CSS novo sob `.shell` ou com o prefixo de componente. Não alterar regra existente.

```
.shell{display:flex;min-height:100vh;min-height:100dvh}
.sidenav{width:84px;flex:none;display:flex;flex-direction:column;align-items:center;gap:26px;padding:26px 0 22px;
       position:sticky;top:0;align-self:flex-start;height:100vh;height:100dvh;overflow-y:auto}
.sidenav-mark{width:40px;height:40px;display:block}            .sidenav-mark img{width:100%;height:100%;display:block}
.sidenav-items{display:flex;flex-direction:column;gap:10px;align-items:center}
.nav-btn{width:64px;min-height:60px;border-radius:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
       color:var(--muted);text-decoration:none;padding:6px 2px}
.nav-btn .ico{width:22px;height:22px}      .nav-txt{font-size:12px;font-weight:600;line-height:1.2}
.nav-btn:hover{background:var(--field);color:var(--ink)}
.nav-btn[aria-current='page']{background:var(--action);color:var(--on-action)}
.frame{flex:1;min-width:0;padding:24px 24px 24px 0;display:flex}
.surface{flex:1;min-width:0;background:var(--surface);border-radius:32px;box-shadow:var(--shadow);display:flex;flex-direction:column}
.topbar{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:18px 32px;border-bottom:1px solid var(--line)}
.org{min-width:0;flex:1 1 200px}  .org-name{font-weight:700;font-size:14px;line-height:1.25}  .org-sub{font-size:12.5px;color:var(--muted)}
.topbar-right{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.avatar{width:44px;height:44px;border-radius:50%;border:1px solid var(--line-strong);background:var(--rosa-tint);color:var(--ink);font-weight:700;cursor:pointer}
.menu{position:absolute;right:0;top:52px;width:min(260px,calc(100vw - 24px));background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:0 12px 32px rgba(43,35,33,.14);z-index:45}
.menu-item{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:10px 16px;background:transparent;border:0;font-weight:600;text-decoration:none;text-align:left;cursor:pointer}
.menu-item.danger{color:var(--danger)}   .menu-item:hover{background:var(--hover)}
.content{flex:1;padding:8px 40px 32px}  .page{max-width:1320px;margin-inline:auto}
.page-head{padding:24px 0}  .page-title{font-size:clamp(22px,6vw,28px);font-weight:800}  .page-sub{color:var(--muted);margin-top:6px;font-size:13.5px}
.shell-foot{display:flex;flex-wrap:wrap;gap:4px 16px;justify-content:center;align-items:center;padding:12px 24px 20px;font-size:12.5px;color:var(--muted)}
```
(`.profile{position:relative}`; `.menu[hidden]{display:none}`.) O avatar-menu não sobrepõe a borda: `max-width` com `calc(100vw - 24px)` evita corte em 160 px. Vale conferir a posição quando o avatar fica à esquerda por quebra de linha.

Foco forte, só dentro da casca (resolve I-039 aqui sem tocar no token compartilhado):
```
:root{--focus-forte:0 0 0 2px var(--surface),0 0 0 5px var(--ink)}
.shell :focus-visible{outline:2px solid transparent;box-shadow:var(--focus-forte)}
```
Razão: `--focus` rosa a 50% mede 2,3:1 no claro. Tinta sobre superfície dá 15:1 nos dois temas (mínimo exigido 3:1). `h1:focus` continua sem anel.

Responsivo (os mesmos pontos do Partners/Wealth, mais os do Invest):
- 1100 px ou mais: `.painel-grid{display:grid;grid-template-columns:minmax(0,2fr) minmax(280px,1fr);gap:24px;align-items:start}` com Posições à esquerda e Próximos à direita (ordem do DOM preservada). Abaixo disso, uma coluna.
- Até 760 px: `.shell{flex-direction:column}`; `.sidenav{width:100%;position:static;height:auto;flex-direction:row;padding:10px 14px;gap:14px;justify-content:flex-start}`; `.sidenav-items{flex-direction:row;gap:6px}`; `.nav-btn{flex-direction:row;width:auto;min-height:44px;padding:8px 14px;gap:8px}`; `.frame{padding:0 8px 8px}`; `.surface{border-radius:24px}`; `.topbar{padding:14px 16px}`; `.content{padding:4px 16px 32px}`; tabela vira cartões (seção 4).
- Até 560 px: `.fundo-sel{flex:1 1 100%}` com `select{width:100%}` (linha própria).
- Até 420 px: `.sidenav-mark{display:none}`.
- Até 240 px (160 px de largura, zoom 200%): `.nav-txt` vira `.sr-only` (ícone de 44×44 com nome acessível), `.content{padding:4px 10px 24px}`, `.kpi-valor{font-size:18px}`, `.avatar` mantém 44 px, `.topbar{padding:10px}`.
- 2560 px: `.page{max-width:1320px}` centrada; sem rolagem horizontal. O fundo `--bg` preenche o resto. Não limitar a `.surface`.
- Sem larguras fixas, `min-width:0` e `overflow-wrap:anywhere` herdados de `.iv-page *`.

## 2. Roteador e estados globais da casca (2.3)

| Situação | Comportamento | Texto/saída |
| --- | --- | --- |
| Sem sessão em `#/painel` ou `#/conta` (digitado, F5, Voltar) | `returnTo = rota` (lista branca existente), aviso `sessao` só se a sessão existia, vai a `#/entrar`. Depois do login e do vínculo, `vincular.js` já usa `takeReturn()` e volta à origem | "Sua sessão terminou. Entre de novo para continuar." (já existe) |
| `acesso() === 'mfa'` (aal1 de quem tem fator) | vai a `#/entrar`, que mostra o passo do código; ao verificar, volta à origem | existente |
| Guarda antes de pintar a casca | com `api.acesso()==='ok'`, se não houver perfil em memória, chama `me()` (hoje feito só em `conta.js`). Tratamento por tipo, igual ao `carregarConta` da 1.6: `sessao`, `forbidden`, `mfa_required`, `terms_pending`, `rede` | enquanto isso, o spinner "Verificando sua sessão…" atual |
| `me.pending` não vazio | `setTermos([], rotaPedida)`, `replace('#/termos')`. Nenhum dado nem casca aparecem. Rota digitada direta não pula o aceite | existente |
| `terms_pending` vindo de `invest_painel` (versão nova com a sessão aberta) | mesmo destino, `setTermos([], '#/painel')` | |
| `forbidden` | `setSemAcesso('padrao')`, `replace('#/sem-acesso')`. Se o `p_funder` enviado era um id guardado em memória, tentar uma vez com `null` antes (id velho de fundo que ficou inativo); se `forbidden` de novo, vai a `#/sem-acesso` | variante nova "fundo inativo" na seção 6 (I-045) |
| `mfa_required` em meio à sessão | `mostrarCodigo(ctx,{onOk: () => replace(rotaAtual)})` no lugar do conteúdo, como `conta.js` | existente |
| 401 em qualquer chamada do painel | `setAviso('sessao'); await ctx.sair({keepReturn:true})` | |
| `terms_unavailable` | hoje `rpcKind` não reconhece essa mensagem e a transforma em `rede`. Incluir em `MSGS` e `EXTRA` de `api.js` e tratar como estado próprio: dentro da casca, bloco de erro sem "Tentar de novo" em loop | "Não foi possível abrir o painel agora. Tente de novo mais tarde." + botão "Tentar de novo" (um clique, sem repetição automática) |
| Rede ou 5xx | bloco de erro no `.page` com "Tentar de novo"; a casca (sidenav, topbar, menu com Sair) continua utilizável | rede: "Não foi possível carregar agora. Verifique sua conexão." · 5xx: "O serviço está com problema agora. Tente de novo em instantes." · outro: "Não foi possível carregar agora. Tente de novo." (centralizar em `textos-painel.js`; resolve parte de I-036) |
| Logout em outra aba | `onStorage` existente destrói a casca, limpa estado e vai a `#/entrar` com aviso | |
| Voltar depois de Sair | `sair()` faz `replaceHash`, limpa estado e storages Invest. Voltar a `#/painel` cai no guarda sem sessão | |
| Rota desconhecida | `naoEncontrada` (casco de autenticação, como hoje) | |

Ajustes pedidos ao código (design, não construção):
- `estado.js` ganha `fundoSelecionado` (só o id, só memória) apagado por `limparEstado()`. O id nunca vai à URL, ao título ou ao storage. A resposta do painel não é guardada em lugar nenhum além do DOM (RN2.I).
- `ROUTES['#/painel'] = { view: 'painel', pub: false }`. `em-breve.js` continua só para `#/criar` sem token e outros.
- `voltarPara()` ("Voltar" da Conta) deixa de ser necessário: a sidenav leva ao Painel. Remover o botão "Voltar" da Conta e o `.iv-actions` final (uma ação principal por tela; Sair e as demais ficam como estão).

### 2.1 Sair (confirmação, ação destrutiva)

O item "Sair" do menu usa o mesmo modal da 1.6: título "Sair da conta?", texto "Você precisará entrar de novo para ver seus investimentos.", botões "Cancelar" (foco inicial) e "Sair" em `.btn.danger`. Ao confirmar: "Saindo…", `ctx.sair({limpar:true})`, vai a `#/entrar`. Extrair o trecho do `conta.js` para `lib/saida-ui.js` (`confirmarSaida(ctx, gatilho)`) e usar nos dois lugares. O gatilho para devolver o foco é o botão do avatar (o menu já fechou). O `abrirModal` com `host: ctx.root` torna inerte a casca inteira (sidenav, topbar, conteúdo, rodapé) pelos irmãos do host, como exige a RN2.3.11.

### 2.2 Menu do avatar (comportamento)

Abrir: clique, Enter ou Espaço (`aria-expanded=true`, `hidden` removido, foco no primeiro item "Conta"). Fechar: Esc (foco volta ao avatar), clique fora, Tab para fora do menu, troca de rota. Sem setas obrigatórias, sem `role=menu`. Itens com 44 px. Nome longo quebra linha dentro do `.menu-head` (sem `text-overflow` cortando). O e-mail não aparece: `invest_me` não o guarda (decisão existente).
Iniciais: primeira letra da primeira e da última palavra do nome (no máximo 2, por `Array.from` para suportar acento). Nome vazio: ícone `usuario`. As iniciais ficam `aria-hidden` e o nome acessível é só o `aria-label` (evita falhar em 2.5.3).

## 3. Resumo (2.4)

Marcação: `section.painel-sec[aria-labelledby=h-resumo] > h2#h-resumo.iv-h2 "Resumo" + dl.kpis > div.kpi > dt.kpi-label + dd.kpi-valor`. `dt` e `dd` lidos juntos, o que atende o critério 6 sem `aria-live`.

Estilo: reaproveitar `.kpis` (grid `repeat(auto-fit,minmax(200px,1fr))`, gap 16) e `.kpi` do Partners (padding 20, raio 24, fundo `--soft`, borda `--line`), `.kpi-label` 13.5 px/700 e `.kpi-valor{font-size:clamp(20px,5.5vw,28px);font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;margin:0}`. Sem `:hover` (cartão não é link). O espaço entre "R$" e o número é U+00A0.

Conteúdo na v1 (texto aprovável sem jurídico):
- Cartão 1 "Valor atual" (`value`) em destaque (`.kpi.main`: o primeiro ocupa a linha inteira abaixo de 560 px).
- Cartão 2 "Investido" (`invested`).
- Cartões "Rendimento" e "Juros pagos": fora da tela até o Yuri aprovar P2-03 (seção 6). O `gain` do servidor exclui os juros pagos; mostrar "Rendimento" sozinho pode parecer perda. Ficam os dois juntos ou nenhum.
- Linha informativa: no `.page-sub`, "Fundo: {nome} · Posição em {dd/mm/aaaa}". Com todos os fundos: "Todos os fundos · Posição em …". O nome do fundo quebra linha e mostra o nome completo (o `select` nativo pode truncar na versão fechada).
- Sem rentabilidade em %, sem projeção, sem índice, sem comparação, sem recomendação (RN2.4.5). Sem CPF/CNPJ.

Formato: R$ 1.234,56 via `Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})` apenas para exibir (o front não soma nem recalcula, RN2.C). Aceita número ou texto numérico do servidor; valor não finito vira "—". Negativo: "-R$ 1.234,56" mais classe `.neg` (cor `--danger`) e o sinal faz parte do texto (nunca só cor). Data: `YYYY-MM-DD` fatiado como texto para `dd/mm/aaaa`, sem `new Date()` (evita o deslocamento de fuso); `as_of` com hora usa só os 10 primeiros caracteres. Elemento `<time datetime>`.

Estados:
| Estado | Tela |
| --- | --- |
| Carregando | `h1` + `p.iv-lead[role=status]` "Carregando seus investimentos…" + 2 blocos `.kpi.skel` (min-height 96 px, `aria-hidden`), sem número antigo. Esqueleto com a mesma altura do conteúdo final (sem salto de layout) |
| Vazio (sem linha em `totals` para o fundo, ou `positions=0` e `value`, `invested` e `interest_paid` zerados) | uma `.iv-info`: "Você ainda não tem investimentos neste fundo." (sem a explicação, que depende de [preencher]). Sem zeros |
| Posição encerrada (`positions=0`, `value=0`, mas há `invested` ou `interest_paid`) | cartões com R$ 0,00 reais e sem texto explicativo (depende do Yuri) |
| Erro | ver seção 7 (bloco único do painel; erro de validação só desta parte: `.iv-alert` com "Não foi possível mostrar esta parte agora." + "Tentar de novo") |
| Sem permissão | roteador (seção 2) |
| Sucesso | cartões + `as_of` |

## 4. Posições (2.5)

`section.painel-sec[aria-labelledby=h-pos]`: `h2 "Posições"`. Com um só fundo, uma tabela. Com todos os fundos (`selected` nulo e mais de um fundo), um `h3` com o nome do fundo e uma tabela por fundo (não colunas de fundo, não linhas de agrupamento).

Dois DOM alternados por CSS, o que evita ler duas vezes: `display:none` tira do leitor de tela e do `innerText`.
- `div.pos-tabela.table-wrap` (visível a partir de 761 px): `table.tbl-pos[aria-labelledby=h-pos ou id do h3]`, colunas `th[scope=col]`: Série, Quantidade, P.U. atual, Valor atual, Vencimento. Primeira célula é `th[scope=row]` (nome da série). Números com `.num{text-align:right;font-variant-numeric:tabular-nums}`. `th` 13 px/700 `--muted` sobre `--soft` (5,75:1 claro, 6,83:1 escuro). Células 12 px de padding vertical, `overflow-wrap:anywhere` no nome. `.table-wrap{overflow-x:auto}` só como segurança até 761 px (sem `min-width` fixo; as 5 colunas cabem em 761 px). A tabela fica dentro de `.card.flush` (raio 24, borda, sombra existentes).
- `ul.pos-cards` (visível até 760 px): `li.pos-card` (card com borda `--line`, raio 16, padding 14–16, gap 10 entre cartões). Dentro: `p.pos-nome` (nome da série, 700, quebra livre) e `dl.pos-dl` com pares rótulo/valor em grade `minmax(88px,max-content) 1fr`: Valor atual (destaque, 16 px/700), Quantidade, P.U. atual, Vencimento. Em 160 px a grade vira 1 coluna.
- Ordem: a do servidor (fundo, valor decrescente, série). O front não reordena (sem controle de ordenação na v1; o servidor já desempata). Sem recalcular nada.
- Quantidade: pt-BR, até 2 casas (`maximumFractionDigits:2`; confirmar com o Arquiteto se pode ser fracionária). P.U.: R$ com no mínimo 2 e no máximo 8 casas, e sem zeros à direita além de 2.
- Vencimento: dd/mm/aaaa. Ausente: "—" visível e `.sr-only` "Sem vencimento". Vencimento passado: sem rótulo na v1 (data apenas; texto "Vencida" depende de jurídico, seção 6).
- `kind='fidc_quota'`: o servidor já exclui; se vier, não renderizar (filtrar `kind==='debenture'` no parser como defesa).
- Linha não clicável e sem `tabindex`; nenhuma rota de detalhe (RN2.5.9).
- Colunas Rendimento e Juros pagos: fora até P2-03 (junto com o resumo). Taxa e indexador: não existem na resposta e continuam fora (P2-05).
- Truncado: se `truncated.positions` for verdadeiro, abaixo da lista, `.iv-alert.info`: "Mostrando {limits.positions} posições. Os totais acima incluem todas as posições." Não há botão "Ver mais": o contrato não tem paginação (ficha RN2.5.8 supôs; precisa de parâmetro novo na RPC ou fica sem). Pedir ao Arquiteto, registrar pendência.

Estados:
| Estado | Tela |
| --- | --- |
| Carregando | `h2` + 3 linhas `.skel` (altura da linha final; cartões `.skel` até 760 px), `aria-hidden` |
| Vazio | `.iv-info`: "Nenhuma debênture em posição no momento." (texto do portal legado) |
| Erro (só esta chave inválida) | alerta local com "Tentar de novo" |
| Sem permissão | roteador |
| Sucesso | tabela ou cartões; truncado informa |
| Troca de fundo | volta ao carregando imediatamente (seção 8) |

## 5. Próximos pagamentos (2.6) e Avisos (2.7)

### 5.1 Próximos pagamentos
`section.painel-sec[aria-labelledby=h-prox]`: `h2 "Próximos pagamentos"` e `ol.prox-lista` (ordem cronológica do servidor). `li.prox-item` em grade de duas colunas (informação; valor à direita) e uma coluna até 420 px:
- Linha 1: `<time datetime>` dd/mm/aaaa (700), e `span.iv-tag` com o tipo: "Resgate" (`redemption`), "Pagamento de juros" (`interest`), "Vencimento da série" (`maturity`). Tipo é texto, nunca só cor ou ícone.
- Linha 2: série (e fundo apenas quando há mais de um fundo em tela).
- Valor: "Valor líquido" (rótulo pequeno 12.5 px `--muted`) e `net` em R$. `maturity` sem valor (não se promete valor): nada à direita.
- Item `overdue`: sem texto na v1 (ver D4, seção 6); distingue-se só por vir primeiro na ordem e pela data passada.
- `.iv-tag{display:inline-block;padding:2px 8px;border:1px solid var(--line-strong);border-radius:999px;font-size:12.5px;font-weight:600;color:var(--ink)}`.
- Mostrar os 10 primeiros; se houver mais (até 50), botão `.btn.secondary` "Mostrar mais ({n})" com `aria-expanded` e `aria-controls`, só no cliente, sem nova chamada; depois "Mostrar menos". Se `truncated.upcoming`: "Mostrando os primeiros {limits.upcoming} itens." Sem "Ver todos" (só quando existir o Extrato, Parte 4).
- Sem projeção, sem estimativa; sem item, vazio.

Estados:
| Estado | Tela |
| --- | --- |
| Carregando | `h2` + 3 `.skel` |
| Vazio | `.iv-info`: "Nenhum pagamento previsto." |
| Erro só desta chave (`upcoming` inválido) | alerta local + "Tentar de novo" (recarrega a RPC, não derruba o resto) |
| Sem permissão | roteador |
| Sucesso | lista |

### 5.2 Avisos
`section.painel-sec[aria-labelledby=h-avisos]` entre o `.page-head` e o Resumo (primeira coisa depois do h1). Só existe no DOM se houver aviso com texto aprovado (sem faixa vazia e sem salto de layout, porque o conteúdo chega junto com o resto). `h2 "Avisos"` mais `ul.avisos > li.iv-alert.info` (`subscription_pending`) ou `.iv-alert.warn` (`payment_overdue`). `.iv-alert` já tem contraste AA nos dois temas (aviso 4,6:1 claro; 6,6:1 escuro).
- Sem `role=status` nem `aria-live`: o aviso é conteúdo da página, lido na ordem (divergência consciente da RN2.7.7: `role=status` é região viva implícita e anunciaria tudo de uma vez depois do foco no h1).
- Texto de cada código fica `null` até aprovação (D3). Com `null` o aviso não aparece.
- Ação: `payment_overdue` tem a ação "Ver próximos pagamentos", que move o foco e a rolagem para o `h2` da seção (JS, `focusEl`; sem âncora de hash, pois o hash é o roteador). `subscription_pending` não tem destino existente hoje (Aportes é a Parte 4): fica só o texto. Divergência da RN2.7.4 para o Maestro aceitar.
- Máximo de 3 visíveis; mais que isso, "Mostrar todos ({n})" (botão secundário, `aria-expanded`). Contagem e `since` formatados: `{count}` inteiro, `since` em dd/mm/aaaa.
- O aviso de termos (c) não existe: a guarda leva a `#/termos` (RN2.7.3).
- Erro: some sem mensagem; se o painel inteiro falhar, vale o erro global. Carregando: nada.

## 6. Textos em PT-BR

### 6.1 Entram na tela (interface, sem juízo jurídico)
Rótulos: Painel · Conta · Sair · Menu principal (aria) · Menu da conta (aria) · Lottus Invest, ir ao Painel (aria) · Fundo · Todos os fundos · Resumo · Posições · Próximos pagamentos · Avisos · Valor atual · Investido · Série · Quantidade · P.U. atual · Vencimento · Valor líquido · Resgate · Pagamento de juros · Vencimento da série · Sem vencimento (sr-only) · Mostrar mais ({n}) · Mostrar menos · Tentar de novo · Termos e Privacidade · Lottus Invest (rodapé; já aprovado em P-VIS-02).
Subtítulo: "Fundo: {nome} · Posição em {dd/mm/aaaa}" e "Todos os fundos · Posição em {dd/mm/aaaa}".
Estados: "Carregando seus investimentos…" · "Você ainda não tem investimentos neste fundo." · "Nenhuma debênture em posição no momento." · "Nenhum pagamento previsto." · "Mostrando {n} posições. Os totais acima incluem todas as posições." · "Mostrando os primeiros {n} itens." · "Não foi possível mostrar esta parte agora."
Erros (centralizados): rede "Não foi possível carregar agora. Verifique sua conexão." · 5xx "O serviço está com problema agora. Tente de novo em instantes." · geral "Não foi possível carregar agora. Tente de novo." · `terms_unavailable` "Não foi possível abrir o painel agora. Tente de novo mais tarde."
Sair: mesmos textos da 1.6 (modal e "Saindo…").

### 6.2 Dependem do Yuri ou do jurídico: ficam `null` e fora da tela, com versão neutra provisória para aprovar
| ID | Texto/decisão | Proposta neutra provisória (a aprovar) |
| --- | --- | --- |
| D1 | Cartões "Rendimento" e "Juros pagos", coluna de rendimento (P2-03) | "Diferença sobre o investido" (valor atual menos investido, sem a palavra "rentabilidade") e "Juros já pagos" (`interest_paid`). Sem % |
| D2 | Nota do painel | "Valores informados pelo fundo na data indicada." (sem "atualizados" nem promessa; a frase do portal legado "Valores informativos, atualizados pelo fundo" fica para o jurídico) |
| D3a | Aviso `subscription_pending` | "Você tem {n} aporte(s) aguardando confirmação de pagamento no fundo {fundo}, desde {dd/mm/aaaa}." |
| D3b | Aviso `payment_overdue` | "{n} pagamento(s) do fundo {fundo} estão com a data prevista vencida e ainda não foram confirmados." + ação "Ver próximos pagamentos" |
| D4 | Marca de item `overdue` | "Data prevista já passou" (não afirma inadimplência) |
| D5 | Marca de série com vencimento passado | "Data de vencimento já passou" |
| D6 | Texto do vazio com explicação, texto de posição encerrada com rendimento realizado | [preencher] (nada na tela) |
| D7 | Rótulo "Cotas" (P2-02) e taxa/indexador (P2-05) | Fora; sem proposta |
| D8 | Variante "fundo inativo" em `#/sem-acesso` (I-045) | "Seu acesso a este fundo não está disponível no momento." + contato do fundo [preencher] (sem contato, o texto neutro da 1.7 B3) |
| D9 | Aviso `maturity_overdue` (I-044), série vencida com posição aberta | [preencher] |
`[preencher]` nunca aparece na tela (RN2.E, AC9 da parte). No código, `textos-painel.js` exporta cada chave dependente como `null`.

## 7. Estados do Painel (uma RPC, regras de apresentação)

A página tem um único estado de rede: `idle | carregando | erro | ok`. Cada seção valida a própria chave da resposta e, se inválida, mostra erro local.
| Estado | O que aparece |
| --- | --- |
| Carregando (primeira entrada e troca de fundo) | `.page-head` completo com `h1` (foco), `p[role=status]` "Carregando seus investimentos…", esqueletos das seções (`aria-hidden`). `section.painel[aria-busy=true]`. Nenhum dado do fundo anterior |
| Erro global (rede, 5xx, parse) | `.card` com `.iv-alert` (role=alert existente nos alertas) e `button.btn.secondary "Tentar de novo"` no lugar de Resumo/Posições/Próximos/Avisos. Na troca de fundo o painel anterior não volta. O `select` mantém o fundo escolhido |
| Sem permissão | roteador |
| Vazio total | Resumo e Posições com seus textos de vazio; Próximos com o seu; Avisos ausente |
| Sucesso | todas as seções com dado |

## 8. Troca de fundo sem mostrar dado antigo

1. `change` no `select`: `estado.fundoSelecionado = id`; incrementar `seq`; substituir imediatamente `.painel` por esqueleto (os nós antigos são removidos antes do `await`); atualizar o `.page-sub` com o nome do novo fundo e deixar a data em esqueleto; `aria-busy=true`.
2. Chamar `invest_painel(p_funder=id)`. A resposta só vale se `seq` não mudou e `selected === id`; caso contrário é descartada (troca rápida: vence a última).
3. O foco permanece no `select` (nunca no h1: seria tirado do controle a cada troca). Sem `aria-live`, o anúncio da conclusão depende de o usuário voltar ao conteúdo (risco aceito, a testar com leitor).
4. Erro: sem dado do fundo anterior; aparece o erro global com "Tentar de novo" que repete o fundo escolhido.
5. Sair ou 401: limpar o DOM do painel e `fundoSelecionado`.
6. O seletor só existe em `#/painel` e só com `funds.length > 1`. Em `#/conta` a topbar mostra só nome e avatar (os ids de fundo vêm de `invest_painel`, não de `invest_me`).
7. Pendência ao Arquiteto: o contrato diz `selected`, e a ficha (P2-06) prevê "Todos". Se `selected` vier nulo com vários fundos, o front agrupa por fundo (um `h3` e uma tabela por fundo; totais por fundo) sem somar entre fundos. Se for sempre um fundo, "Todos" não existe e o `select` lista só os fundos. Confirmar o comportamento de `p_funder = null`.

## 9. Conta dentro da casca (migração da 1.6)

O conteúdo da Conta (`conta.js`) deixa de usar `pagina(cartaoX(...))`. Usa `montarCasca(ctx,'conta')`, `h1 "Minha conta"` e os mesmos quatro blocos (`.iv-sec`, `.iv-h2`, `.iv-h3`), agora em `.card` (raio 24, padding 22–24) com `max-width:720px`. A página não ocupa a casca inteira (leitura confortável) e não tem botão "Voltar". Todos os textos e ids da Conta ficam. Os testes AC10 e AC11 mudam por desenho (casca em vez de casco; sem "Voltar"). Registrar como decisão.

## 10. Acessibilidade

- Foco: ordem pular conteúdo, sidenav, topbar, conteúdo, rodapé; anel `--focus-forte` no `.shell`. O foco programático no `h1` a cada rota (sem anel, como hoje) e `document.title` por rota ("Painel · Lottus Invest", "Minha conta · Lottus Invest").
- Um `h1` por tela; `h2` por seção; `h3` só por fundo (modo "todos") ou nos blocos da Conta.
- Zero `[aria-live]` no `#invest`. `role=status` apenas no indicador de carregando e no spinner já existentes; `role=alert` apenas nos alertas de erro, como na Parte 1.
- Tabela com `th scope` e rótulo por `aria-labelledby`; `dl` para os cartões de resumo e de posição; `ol` para a lista de pagamentos; `ul` para avisos.
- Alvos de 44 px: `.nav-btn`, `.avatar`, `.menu-item`, `select`, botões e links do rodapé (`.iv-link` já tem 44).
- Contraste AA (calculado à mão nos tokens existentes; texto 4,5:1, não-texto 3:1):
| Par | Claro | Escuro |
| --- | --- | --- |
| `--ink` sobre `--surface` | 15,4 | 15,2 |
| `--muted` sobre `--surface` / `--soft` / `--bg` | 6,1 / 5,8 / 5,5 | 7,5 / 6,8 / 8,2 |
| `--on-action` sobre `--action` (item ativo) | 15,4 | 13,8 |
| `--ink` sobre `--rosa-tint` (avatar) | 12,4 | 11,3 |
| `--warning` sobre `--warning-tint` (aviso) | 4,6 | 6,6 |
| `--danger` sobre `--danger-tint` / `--surface` | 5,2 / 6,5 | 5,5 / 7,0 |
| `--rosa` sobre `--rosa-tint` | 4,25 (reprova texto) | 3,86 (reprova texto) |
A última linha é o motivo de não usar `--rosa` sobre `--rosa-tint` como texto na casca (o Partners usa em `.fly-item.active`, que não deve ser copiado). Só serve para o ícone do selo (≥3:1). Borda de campo e do avatar em `--line-strong` (3,9:1 claro e 4,35:1 escuro sobre `--surface`).
- `prefers-reduced-motion`: sem transição no menu e esqueleto estático (a regra global existente já zera animações).
- Esqueleto `.skel{background:var(--field);border-radius:12px}` com animação opcional desligada em reduced motion; é decorativo (`aria-hidden`).
- Tema: segue `prefers-color-scheme` (diferença deliberada em relação às outras plataformas, mantida); a marca da sidenav alterna por `picture` como `brandLogo()`.

## 11. Arquivos a criar ou alterar (para o Desenvolvedor)

Novos: `js/lib/casca.js`, `js/lib/textos-painel.js` (textos e `null` dos dependentes), `js/lib/saida-ui.js`, `js/lib/painel-fmt.js` (moeda, data, quantidade, P.U.; ou dentro de `fmt.js`), `js/views/painel.js`, `js/views/painel-partes.js` (resumo, posições, próximos, avisos, esqueletos).
Alterados: `styles.css` (bloco "Casca interna", só acréscimos), `js/lib/icones.js` (4 ícones novos), `js/lib/router.js` (rota `#/painel`, guarda com `me()`, casca persistente, `destruirCasca`), `js/lib/api.js` (`painel(funderId)`, `terms_unavailable` em `MSGS`/`EXTRA`), `js/lib/estado.js` (`fundoSelecionado`), `js/views/conta.js`, `js/views/em-breve.js`, `js/views/sem-acesso.js` (variante "fundo inativo", D8), `js/app.js`, `index.html` (modulepreload e `?v=` novos), `README.md`. Todo import com `?v=`; sem `innerHTML`, sem estilo inline, sem script inline (CSP); texto do banco só por `textContent`.
Orçamento: JS adicional na casca e nas 4 seções `[preencher]`, hipótese até 30 KB sem gzip, a medir (limite da Parte: 200 KB gzip; hoje 80,6 KB).

## 12. Critérios de aceite mensuráveis (para o Verificador)

Matriz de largura: 160, 240, 320, 360, 390, 430, 768, 1024, 1100, 1280, 1440, 1920, 2560 px, claro e escuro, com fixtures de 0, 1, 3 e 50 posições, 1 e 2 fundos, nomes de 60+ caracteres, R$ 999.999.999,99 e R$ -1.234,56.
1. `document.documentElement.scrollWidth <= innerWidth` em todas as larguras e telas (casca, Painel nos 5 estados, Conta). Nenhum elemento com `getBoundingClientRect().right > innerWidth`.
2. Nenhum texto cortado: nenhum `text-overflow:ellipsis` ativo nas telas novas; `scrollWidth <= clientWidth` nos `.kpi-valor`, `.org-name`, `.pos-nome`, `.prox-item`.
3. Sidenav vertical de 84 px em 761 px ou mais; horizontal em 760 px ou menos; marca oculta em 420 px ou menos; em 240 px ou menos, `.nav-txt` sr-only e os itens com 44×44.
4. Alvos: `offsetWidth` e `offsetHeight` ≥ 44 em `.nav-btn`, `.avatar`, `.menu-item`, `#sel-fundo`, `.btn`, `.iv-link`. Avatar = 44 px exatos.
5. Contraste: todos os pares de texto da seção 10 ≥ 4,5:1 e foco/borda ≥ 3:1, medidos no navegador em claro e escuro (incluindo `.iv-tag`, `.org-sub`, `.nav-txt`, `th`, `.kpi-label`).
6. `document.querySelectorAll('#invest [aria-live]').length === 0` e `#invest h1` com exatamente 1 elemento, que recebe o foco em toda troca de rota.
7. Tab percorre: pular conteúdo, Painel, Conta, seletor (se houver), avatar, conteúdo, Termos e Privacidade, sem armadilha. Esc fecha o menu e devolve o foco ao avatar. Com o modal aberto, `.shell` e o rodapé estão `inert` e o foco está preso no modal.
8. Moeda e data: todo valor casa `/^-?R\$\u00a0\d{1,3}(\.\d{3})*,\d{2}$/` (P.U. com 2 a 8 casas); toda data casa `dd/mm/aaaa`; nenhuma hora. Os três números do resumo batem ao centavo com `totals` da fixture; as linhas batem com `positions` na ordem do servidor.
9. Dois fundos: o `select` existe e tem 2 opções, e com um fundo não existe. Troca de fundo: logo após o `change` e antes da resposta, o DOM do painel não contém nenhum valor do fundo anterior; resposta atrasada de um fundo antigo (simular) não aparece; foco permanece no `select`.
10. Rota `#/painel` com termos pendentes: vai a `#/termos` e o DOM nunca contém `.shell`, nem valor. Sem sessão: vai a `#/entrar` e, após login, volta a `#/painel`. `mfa_required`: mostra o passo do código e depois o painel. `forbidden`: `#/sem-acesso`. `terms_unavailable`: erro com um único "Tentar de novo".
11. 401 durante a leitura: vai a `#/entrar` com o aviso de sessão e `returnTo` preservado. Sair: Voltar do navegador não reabre o painel; `sessionStorage` e `localStorage` sem chaves `lottus.invest.*` (menos os contadores de reenvio).
12. Posições: 320 px mostra `ul.pos-cards` visível e `table` oculta (ou o inverso a partir de 761 px); `innerText` do painel nunca tem a mesma série duas vezes. Tabela tem `caption` ou `aria-labelledby` e todos os `th` têm `scope`. Nenhuma linha leva a rota inexistente (Enter/click sem efeito).
13. Estados: cada uma das 4 seções tem os cinco estados cobertos por captura em 320, 768 e 1280 px (carregando, vazio, erro, sem permissão por roteador, sucesso). Nenhuma tela em branco.
14. Textos: nenhuma ocorrência de `[preencher]`, de "oferta", "aplicar", "resgatar" (como convite), "rentabilidade", "taxa", "rendimento" ou "projeção" no `innerText` do painel na v1 (enquanto D1 a D9 não forem aprovados). Nenhum texto cru de servidor.
15. Desempenho (medido, não estimado): cartões visíveis em até 2 s em 4G com CPU 4x (hipótese a validar); CLS = 0 entre o esqueleto e o conteúdo; JS total dentro do orçamento (200 KB gzip); 50 linhas renderizadas sem tarefa longa acima de 100 ms.
16. Regressão: suítes da Parte 1 (termos, sem-acesso, conta, recuperar, entrar, criar, vincular, convite) verdes, exceto AC10 e AC11 da Conta, que mudam por desenho e ficam registrados. `node scripts/check.mjs` sem erro.

## 13. Não verificado e ressalvas

- Nada foi renderizado: contrastes calculados à mão sobre os tokens atuais; larguras, quebras de linha e comportamento do `select` nativo em 160 px (truncamento da versão fechada) não foram vistos; leitura por leitor de tela real não foi feita.
- `node scripts/smoke.mjs invest --shots <pasta>` bloqueia requisições externas e usa `WIDTHS=[320,360,390,768,1024,1440,1920]`: não cobre 160 e 2560 e não chega às telas privadas (sem sessão). Para capturar a casca é preciso um roteiro do Verificador que injete sessão e responda `invest_me` e `invest_painel` com as fixtures acima (interceptação de rede no Playwright). Não criei nada disso.
- Suposições sobre o contrato a confirmar com o Arquiteto: formato de `truncated` (`truncated.positions`/`truncated.upcoming` booleanos), `limits` (200 e 50), tipo de `as_of` e `since` (data ISO), valores numéricos como número ou texto, `selected` nulo com vários fundos (seção 8, item 7), ausência de paginação para "Ver mais".
- Divergências da ficha que o Maestro deve aceitar: sem `role=status` nos avisos; aviso de aporte pendente sem ação (sem destino existente); sem "Ver mais" nas posições (contrato sem paginação); rótulo visível na sidenav; sem botão "Voltar" na Conta; seletor só em `#/painel`.
- Pendências para registrar: I-045 e D8 (variante "fundo inativo" em `#/sem-acesso`); `terms_unavailable` em `api.js`; D1 a D9 (Yuri/jurídico); `--focus-forte` como candidato a token compartilhado (I-039 nos outros apps); landmarks `main`; `rpcKind` e `MSGS` de `api.js` não conhecem `terms_unavailable`.
- Arquivos lidos principais (todos sob `/home/user/lottusfinance`): `docs/agente/invest/ficha-parte-2-painel.md`, `docs/agente/invest/design-estilo-unificado.md`, `docs/agente/invest/design-parte-1-acesso.md`, `docs/agente/invest/arquitetura-parte-2.md`, `apps/invest/styles.css`, `apps/invest/js/lib/{ui,router,estado,api,modal,icones,aviso,saida}.js`, `apps/invest/js/views/{conta,em-breve}.js`, `apps/partners/styles.css`, `apps/partners/js/app.js`, `scripts/smoke.mjs`.