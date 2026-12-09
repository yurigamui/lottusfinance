# Verificação: Invest / 1.1 Convite · ciclo 1 · 09/12/2026
[VERIFICADOR] · Ambiente: local (servidor estático, Chromium/Playwright, Supabase simulado por rota; produção não usada) · Versão: 8f053b5

## Veredito: Aprovada com ressalvas
Nenhum achado bloqueante ou alto. AC1 a AC12 passaram em verificação independente (scripts próprios, além do teste do desenvolvedor: 163 de 163). `check.mjs` limpo, `smoke.mjs invest` sem problema.

## Resultado por bloco
| # | Bloco | Resultado |
| --- | --- | --- |
| 1 | Funcional | Passou. Convite válido, null, erro 500, falha de rede, timeout, malformado (13 variações, 0 chamadas à RPC), sem token, F5, Voltar/Avançar, duas abas, armazenamento bloqueado, hash do Auth |
| 2 | Vínculos | Passou (mapa abaixo) |
| 3 | Estados e bordas | Passou (B1) |
| 4 | Dados | Não aplicável (seção só lê) |
| 5 | Segurança | Passou no front: CSP estrita sem violação, sem innerHTML/eval/inline, token só em sessionStorage e memória, sem Referer. Banco: não aplicável |
| 6 | Design e UX | Passou |
| 7 | Responsivo | Passou: 160 (zoom 200%), 320 a 2560 px, celular deitado, fonte 200% por CSS; sem rolagem horizontal nem elemento fora da borda |
| 8 | Acessibilidade | Passou: contraste calculado ≥ 4,5 em texto nos dois temas; foco, h1 com foco, skip link |
| 9 | Desempenho | Parcial: JS inicial 35,7 KB gzip, CLS 0,030; LCP e p95 da RPC não medidos |
| 10 | Conteúdo | Passou; `termsUrl`, `privacyUrl`, `supportEmail` e versões `[preencher]` em config (bloqueia lançamento, não a seção) |
| 11 | Regressão | Passou: diff vazio em sign, partners, admin, site, news, wealth |

## Achados
| ID | Sev. | O que | Situação |
| --- | --- | --- | --- |
| M1 | Médio | Sem JS ou com `app.js`/`supabase.js` falhando, a página fica só com o spinner | **Corrigido** em 09/12: `<noscript>` e saída "Tentar de novo" após 8 s; verificado pelo Maestro em Chromium nos 3 cenários (não reverificado por subagente) |
| B1 | Baixo | Campos vazios geravam "Convite para , e-mail …" | **Corrigido**: trechos vazios omitidos; teste 163/163 |
| B2 | Baixo | Sem CSS, logo de 640 px estoura 390 px | Pendência (fora do uso normal) |
| B3 | Baixo | Fontes em px | Pendência (usar rem onde viável) |
| B4 | Baixo | "Entrar" leva a "em breve" e o botão volta ao convite (circular) | Resolve ao construir 1.2, 1.3 e 1.7 |
| B5 | Baixo | Hash do Auth é apagado e `detectSessionInUrl:false` | **Obrigatório tratar na 1.2/1.3** (confirmação de e-mail e recuperação de senha) |
| B6 | Baixo | Título da aba traz "Lottus Invest" em texto | Decisão do Yuri/designer |

## Não testado
Supabase real e `invest_invite_get` em produção, cabeçalhos servidos no Cloudflare, e-mail, Auth e Redirect URLs, domínio, LCP em 4G com throttling, p95 da RPC, leitor de tela, Firefox/Safari, aparelhos reais, fonte do sistema ampliada em aparelho.
