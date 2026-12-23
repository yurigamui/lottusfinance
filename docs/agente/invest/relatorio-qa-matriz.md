# Relatório de QA do Invest: matriz, acessibilidade e desempenho

Gerado em 2026-12-23 por scripts/invest-local (matriz.test.cjs, a11y.test.cjs, desempenho.test.cjs). Só reporta; nenhuma tela foi alterada.

Ambiente: Chromium (Playwright) contra apps/invest servido com os cabeçalhos reais de `_headers` (CSP) e Supabase simulado; nada tocou produção. Dados simulados são comuns (2 fundos, 3 posições, 12 meses); não cobrem texto extremo, listas longas, erros de rede nem vazio.

## Resumo

| Severidade | Achados (agrupados) |
|---|---|
| Crítica | 0 |
| Alta | 12 |
| Média | 43 |
| Baixa | 9 |
| Informativa | 0 |

- Matriz: 16 rotas (#/convite, #/entrar, #/criar, #/vincular, #/painel, #/debenture, #/evolucao, #/movimentacoes, #/informe, #/recuperar, #/nova-senha, #/termos, #/privacidade, #/sem-acesso, #/conta, #/nao-existe-qa) x 10 larguras (160/240/320/360/390/768/1024/1280/1920/2560) x claro/escuro = 320 combinações.
- Acessibilidade: 56 pares de contraste de token calculados (0 abaixo do mínimo); Tab percorrido em 16 rotas (111 controles alcançados de 111).
- Desempenho: JS total 409.3 KB bruto / 137.6 KB gzip (app 109.0, vendor 28.6); CSS 9.2 KB gzip; orçamento 200 KB gzip; 2 execuções por rota (mediana).

## Leitura dos achados (observações do QA, sem correção)

- **Casca em 160 e 240 px (Alta em 240, Média em 160)**: nas rotas com casca (`#/painel`, `#/evolucao`, `#/movimentacoes`, `#/informe`, `#/conta`) a barra de navegação (`a.nav-btn`) mede 244 px de largura; abaixo disso a página rola na horizontal e o botão "Conta" fica fora da tela. Em 320 px ou mais não há problema. Causa provável: os botões têm largura mínima somada maior que 240 px; não investigado no código.
- **CLS em `#/painel` e `#/evolucao` a 390 px (0,35 e 0,36)**: o teto "bom" é 0,1. Há deslocamento de layout quando os dados chegam (esqueleto com altura diferente do conteúdo). Em 1280 px passa. `#/conta` a 390 px ficou em 0,19 (Média). Mesmo medido sob CPU 4x e dados simulados, vale reservar altura.
- **LCP**: toda rota ficou entre 2,5 e 3,3 s (execução final; uma execução anterior chegou a 4,1 s em `#/evolucao` a 1280 px, o que mostra a variância da máquina compartilhada) sob 4G + CPU 4x, inclusive telas triviais (`#/nao-existe-qa`), logo o custo é da inicialização e não da tela. O `index.html` pré-carrega ~40 módulos ES separados (51 arquivos JS, ~55 requisições por rota); com RTT de 150 ms isso é a hipótese principal (não confirmada por experimento de empacotamento, que fica fora do escopo do QA).
- **Orçamento de JS: dentro**. 137,6 KB gzip no total (app 109,0 + vendor Supabase 28,6) contra 200 KB; todas as rotas carregam o mesmo conjunto por causa dos `modulepreload`. Margem de 62 KB.
- **CSP**: zero violações e zero `[style]` inline em todas as combinações; nenhuma requisição externa.
- **Teclado**: nenhuma armadilha; todos os 111 controles focáveis foram alcançados por Tab nas 16 rotas, com indicador de foco visível. Campos de data (`#mov-de`, `#mov-ate`) recebem vários Tab (subcampos dia/mês/ano) e o teste já considera isso.
- **Contraste**: 56 pares de tokens (claro e escuro) calculados, nenhum abaixo do mínimo; `rosa` sobre `rosa-tint` só passa como componente gráfico (3:1: 4,25 claro, 3,86 escuro), não como texto, e o CSS já registra isso. O contraste do texto renderizado também não achou violação.
- **Baixa, aria-live**: `#/convite`, `#/criar`, `#/vincular`, `#/painel`, `#/debenture`, `#/evolucao`, `#/informe`, `#/nova-senha` e a rota inexistente não têm região `aria-live`/`role=status` no estado inicial. Pode ser aceitável se os avisos de erro forem inseridos com `role=alert` depois; as suítes por seção cobrem isso.
- `#/debenture` abre sem id e mostra o estado de entrada padrão (id real não simulado).

## Achados por severidade

### Crítica (0)

Nenhum.

### Alta (12)

| Suíte | Rota | Largura | Tema | Achado | Detalhe |
|---|---|---|---|---|---|
| matriz | `#/painel` | 240 px | light, dark | rolagem horizontal da página | 4px além da viewport (scrollWidth 244 / 240) |
| matriz | `#/painel` | 240 px | light, dark | elemento fora da viewport (cortado) | 1: a.nav-btn "Conta" [200..244] |
| matriz | `#/evolucao` | 240 px | light, dark | rolagem horizontal da página | 4px além da viewport (scrollWidth 244 / 240) |
| matriz | `#/evolucao` | 240 px | light, dark | elemento fora da viewport (cortado) | 1: a.nav-btn "Conta" [200..244] |
| matriz | `#/movimentacoes` | 240 px | light, dark | rolagem horizontal da página | 4px além da viewport (scrollWidth 244 / 240) |
| matriz | `#/movimentacoes` | 240 px | light, dark | elemento fora da viewport (cortado) | 1: a.nav-btn "Conta" [200..244] |
| matriz | `#/informe` | 240 px | light, dark | rolagem horizontal da página | 4px além da viewport (scrollWidth 244 / 240) |
| matriz | `#/informe` | 240 px | light, dark | elemento fora da viewport (cortado) | 1: a.nav-btn "Conta" [200..244] |
| matriz | `#/conta` | 240 px | light, dark | rolagem horizontal da página | 4px além da viewport (scrollWidth 244 / 240) |
| matriz | `#/conta` | 240 px | light, dark | elemento fora da viewport (cortado) | 1: a.nav-btn "Conta" [200..244] |
| desempenho | `#/painel` | 390 px | claro | CLS acima de 0,1 | 0.349 |
| desempenho | `#/evolucao` | 390 px | claro | CLS acima de 0,1 | 0.36 |

### Média (43)

| Suíte | Rota | Largura | Tema | Achado | Detalhe |
|---|---|---|---|---|---|
| matriz | `#/painel` | 160 px | light, dark | rolagem horizontal da página | 84px além da viewport (scrollWidth 244 / 160) |
| matriz | `#/painel` | 160 px | light, dark | elemento fora da viewport (cortado) | 6: a.nav-btn "Informe" [152..196] / svg [163..185] / span.nav-txt "Informe" [174..175] / a.nav-btn "Conta" [200..244] / svg [211..233] / span.nav-txt "Conta" [222..223] |
| matriz | `#/evolucao` | 160 px | light, dark | rolagem horizontal da página | 84px além da viewport (scrollWidth 244 / 160) |
| matriz | `#/evolucao` | 160 px | light, dark | elemento fora da viewport (cortado) | 6: a.nav-btn "Informe" [152..196] / svg [163..185] / span.nav-txt "Informe" [174..175] / a.nav-btn "Conta" [200..244] / svg [211..233] / span.nav-txt "Conta" [222..223] |
| matriz | `#/movimentacoes` | 160 px | light, dark | rolagem horizontal da página | 84px além da viewport (scrollWidth 244 / 160) |
| matriz | `#/movimentacoes` | 160 px | light, dark | elemento fora da viewport (cortado) | 6: a.nav-btn "Informe" [152..196] / svg [163..185] / span.nav-txt "Informe" [174..175] / a.nav-btn "Conta" [200..244] / svg [211..233] / span.nav-txt "Conta" [222..223] |
| matriz | `#/informe` | 160 px | light, dark | rolagem horizontal da página | 84px além da viewport (scrollWidth 244 / 160) |
| matriz | `#/informe` | 160 px | light, dark | elemento fora da viewport (cortado) | 6: a.nav-btn "Informe" [152..196] / svg [163..185] / span.nav-txt "Informe" [174..175] / a.nav-btn "Conta" [200..244] / svg [211..233] / span.nav-txt "Conta" [222..223] |
| matriz | `#/conta` | 160 px | light, dark | rolagem horizontal da página | 84px além da viewport (scrollWidth 244 / 160) |
| matriz | `#/conta` | 160 px | light, dark | elemento fora da viewport (cortado) | 6: a.nav-btn "Informe" [152..196] / svg [163..185] / span.nav-txt "Informe" [174..175] / a.nav-btn "Conta" [200..244] / svg [211..233] / span.nav-txt "Conta" [222..223] |
| desempenho | `#/convite` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2636 ms |
| desempenho | `#/convite` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2996 ms |
| desempenho | `#/entrar` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3316 ms |
| desempenho | `#/entrar` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3108 ms |
| desempenho | `#/criar` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2760 ms |
| desempenho | `#/criar` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2928 ms |
| desempenho | `#/vincular` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3000 ms |
| desempenho | `#/vincular` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3260 ms |
| desempenho | `#/painel` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3084 ms |
| desempenho | `#/painel` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3124 ms |
| desempenho | `#/debenture` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2768 ms |
| desempenho | `#/debenture` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3108 ms |
| desempenho | `#/evolucao` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3124 ms |
| desempenho | `#/evolucao` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3208 ms |
| desempenho | `#/movimentacoes` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2916 ms |
| desempenho | `#/movimentacoes` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3220 ms |
| desempenho | `#/informe` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2916 ms |
| desempenho | `#/informe` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 3196 ms |
| desempenho | `#/recuperar` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2608 ms |
| desempenho | `#/recuperar` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2876 ms |
| desempenho | `#/nova-senha` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2548 ms |
| desempenho | `#/nova-senha` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2880 ms |
| desempenho | `#/termos` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2608 ms |
| desempenho | `#/termos` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2956 ms |
| desempenho | `#/privacidade` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2504 ms |
| desempenho | `#/privacidade` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2844 ms |
| desempenho | `#/sem-acesso` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2548 ms |
| desempenho | `#/sem-acesso` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2844 ms |
| desempenho | `#/conta` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2696 ms |
| desempenho | `#/conta` | 390 px | claro | CLS acima de 0,1 | 0.186 |
| desempenho | `#/conta` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2744 ms |
| desempenho | `#/nao-existe-qa` | 390 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2636 ms |
| desempenho | `#/nao-existe-qa` | 1280 px | claro | LCP aproximado acima de 2,5 s (4G + CPU 4x) | 2936 ms |

### Baixa (9)

| Suíte | Rota | Largura | Tema | Achado | Detalhe |
|---|---|---|---|---|---|
| matriz | `#/convite` | 390 px | light, dark | sem região aria-live/status na tela | nenhum [aria-live], role=status ou role=alert |
| matriz | `#/criar` | 390 px | light, dark | sem região aria-live/status na tela | nenhum [aria-live], role=status ou role=alert |
| matriz | `#/vincular` | 390 px | light, dark | sem região aria-live/status na tela | nenhum [aria-live], role=status ou role=alert |
| matriz | `#/painel` | 390 px | light, dark | sem região aria-live/status na tela | nenhum [aria-live], role=status ou role=alert |
| matriz | `#/debenture` | 390 px | light, dark | sem região aria-live/status na tela | nenhum [aria-live], role=status ou role=alert |
| matriz | `#/evolucao` | 390 px | light, dark | sem região aria-live/status na tela | nenhum [aria-live], role=status ou role=alert |
| matriz | `#/informe` | 390 px | light, dark | sem região aria-live/status na tela | nenhum [aria-live], role=status ou role=alert |
| matriz | `#/nova-senha` | 390 px | light, dark | sem região aria-live/status na tela | nenhum [aria-live], role=status ou role=alert |
| matriz | `#/nao-existe-qa` | 390 px | light, dark | sem região aria-live/status na tela | nenhum [aria-live], role=status ou role=alert |

### Informativa (0)

Nenhum.

## Desempenho por rota (4G + CPU 4x, mediana)

| Rota | Largura | LCP (ms) | CLS | JS bruto | JS gzip | Arquivos JS | Requisições |
|---|---|---|---|---|---|---|---|
| `#/convite` | 390 px | 2636 | 0.03 | 409.1 KB | 137.4 KB | 51 | 55 |
| `#/convite` | 1280 px | 2996 | 0.019 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/entrar` | 390 px | 3316 | 0.03 | 409.1 KB | 137.4 KB | 51 | 55 |
| `#/entrar` | 1280 px | 3108 | 0.019 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/criar` | 390 px | 2760 | 0.03 | 409.1 KB | 137.4 KB | 51 | 55 |
| `#/criar` | 1280 px | 2928 | 0.019 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/vincular` | 390 px | 3000 | 0.03 | 409.1 KB | 137.4 KB | 51 | 57 |
| `#/vincular` | 1280 px | 3260 | 0.019 | 409.1 KB | 137.4 KB | 51 | 58 |
| `#/painel` | 390 px | 3084 | 0.349 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/painel` | 1280 px | 3124 | 0.022 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/debenture` | 390 px | 2768 | 0.03 | 409.1 KB | 137.4 KB | 51 | 55 |
| `#/debenture` | 1280 px | 3108 | 0.019 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/evolucao` | 390 px | 3124 | 0.36 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/evolucao` | 1280 px | 3208 | 0.022 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/movimentacoes` | 390 px | 2916 | 0.03 | 409.1 KB | 137.4 KB | 51 | 58 |
| `#/movimentacoes` | 1280 px | 3220 | 0.019 | 409.1 KB | 137.4 KB | 51 | 59 |
| `#/informe` | 390 px | 2916 | 0.03 | 409.1 KB | 137.4 KB | 51 | 58 |
| `#/informe` | 1280 px | 3196 | 0.019 | 409.1 KB | 137.4 KB | 51 | 59 |
| `#/recuperar` | 390 px | 2608 | 0.03 | 409.1 KB | 137.4 KB | 51 | 55 |
| `#/recuperar` | 1280 px | 2876 | 0.019 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/nova-senha` | 390 px | 2548 | 0.03 | 409.1 KB | 137.4 KB | 51 | 55 |
| `#/nova-senha` | 1280 px | 2880 | 0.019 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/termos` | 390 px | 2608 | 0.03 | 409.1 KB | 137.4 KB | 51 | 55 |
| `#/termos` | 1280 px | 2956 | 0.019 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/privacidade` | 390 px | 2504 | 0.03 | 409.1 KB | 137.4 KB | 51 | 55 |
| `#/privacidade` | 1280 px | 2844 | 0.019 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/sem-acesso` | 390 px | 2548 | 0.03 | 409.1 KB | 137.4 KB | 51 | 55 |
| `#/sem-acesso` | 1280 px | 2844 | 0.019 | 409.1 KB | 137.4 KB | 51 | 56 |
| `#/conta` | 390 px | 2696 | 0.186 | 409.1 KB | 137.4 KB | 51 | 57 |
| `#/conta` | 1280 px | 2744 | 0.047 | 409.1 KB | 137.4 KB | 51 | 57 |
| `#/nao-existe-qa` | 390 px | 2636 | 0.03 | 409.1 KB | 137.4 KB | 51 | 55 |
| `#/nao-existe-qa` | 1280 px | 2936 | 0.019 | 409.1 KB | 137.4 KB | 51 | 56 |

Maiores arquivos JS (gzip):

- `js/vendor/supabase.js`: 108.2 KB bruto, 28.4 KB gzip
- `js/lib/api.js`: 41.9 KB bruto, 10.8 KB gzip
- `js/lib/grafico-svg.js`: 15.4 KB bruto, 5.7 KB gzip
- `js/views/conta.js`: 19.4 KB bruto, 5.5 KB gzip
- `js/lib/router.js`: 13.0 KB bruto, 4.7 KB gzip
- `js/views/termos.js`: 14.0 KB bruto, 4.7 KB gzip
- `js/views/movimentacoes.js`: 11.9 KB bruto, 3.9 KB gzip
- `js/views/evolucao-partes.js`: 10.8 KB bruto, 3.8 KB gzip

## Contraste calculado nos tokens (abaixo do mínimo ou margem menor que 0,3)

| Tema | Texto | Fundo | Razão | Mínimo |
|---|---|---|---|---|
| light | rosa | bg | 4.72 | 4.5 |
| light | warning | warning-tint | 4.6 | 4.5 |
| dark | rosa | card | 4.72 | 4.5 |

## O que NÃO foi testado

- Fluxos com erro de rede, 401/5xx, listas longas, nomes extremos e estado vazio nas telas de dados (as suítes por seção cobrem parte; esta matriz usa dados comuns).
- Leitor de tela real (NVDA, VoiceOver, TalkBack); a checagem de nome acessível é uma aproximação do cálculo do navegador.
- Contraste de texto sobre imagem/gradiente (ignorado) e de estados hover/disabled; contraste renderizado é checado só no estado inicial de cada rota.
- LCP/CLS reais de campo; os valores são de laboratório com 4G + CPU 4x emulados, sem navegador móvel, e variam com a carga da máquina.
- Navegadores além do Chromium (Safari/Firefox), zoom de 200 a 400 %, modo de alto contraste do sistema, `prefers-reduced-motion`.
- Rotas que dependem de dado específico da URL (ex.: `#/debenture` com id real) são abertas sem parâmetro, mostrando o estado de entrada padrão.
