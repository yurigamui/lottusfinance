# STATUS: Site · atualizado em 02/01/2027
Modo: Beta · Fase: 3/4 (construção e verificação por seção) · Branch: `claude/funny-carson-f0lr9l`

## Painel
| Parte | Seção | Construída | Verificada | Veredito | Ciclos |
| --- | --- | --- | --- | --- | --- |
| Home | Soluções (Sign no molde do Partners) + SEO técnico | sim | sim | Aprovada com ressalvas | 1 |
| Páginas | `/partners/` e `/sign/` | sim | sim | Aprovada com ressalvas | 2 (contraste e alvos de 44 px corrigidos) |
| Páginas | `/wealth/` e `/invest/` (24/11) | sim | sim | Aprovada com ressalvas. Depois, Invest saiu do site (24/11) e Wealth saiu do ar em 08/12 (arquivo mantido, `noindex`, sem links; ver S-036) | 2 |
| Revisão | 11 pontos (menu Soluções, prints, planos, páginas ampliadas, Invest fora) | sim | sim | Aprovada com ressalvas | 2 |
| Revisão | Relato do Yuri (header, formatação, cache) | sim | sim | Aprovada com ressalvas | 1 |
| Compartilhado | CSS de menu, rodapé e redes (44 px) | sim | sim (regressão em 7 páginas) | Aprovada com ressalvas | 1 |
| Site | Duas frentes (06/12): `/business/`, `/fundos/`, home com portas, formulário com Business | sim | sim | Aprovada com ressalvas | 1 |
| Site | Rodada 08/12: menus Empresas/Fundos, hero com duas portas, Wealth fora, estilo único | sim | sim | Aprovada com ressalvas (correções de 09/12) | 1 |
| Site | Rodada 07/12: cabeçalho único nas páginas legais e de API, alvos de 44 px, menu por teclado sem JS, metas sociais, rolagem de tabelas e código, contraste medido | sim (07/12) | não | aprovada com ressalvas (1ª reprovação por alvos do rodapé legal, corrigida e reverificada em 07/12) | 1 |
| Site | Produto único (02/01/2027): home do app de antecipação, produtos internos fora do site | sim | sim | Aprovada com ressalvas; as de front foram corrigidas | 1 |

## Próximo passo exato
0. (02/01/2027) Publicar o site de produto único com o OK do Yuri (merge em `main`) e fazer o teste de fumaça em produção: home, redirecionamentos e um envio do formulário. As "duas frentes" abaixo estão superadas. Regras em `especificacao-produto-unico.md`.
1. (07/12) Rodada verificada (aprovada com ressalvas). Resta: Yuri fornecer links das lojas (S-027), jurídico (S-028, S-001), confirmar `site_lead` (S-029) e prints (S-030); depois trocar os botões de loja e o Yuri faz o merge. Abertos de baixo risco: contraste do botão fantasma por ferramenta externa, Tab imediato com JS (replicar `transition-delay:0s` em `.has-sub.open .sub`), breadcrumb "Início" de `/business/` com 35 px.
2. Yuri: fornecer links das lojas (S-027), jurídico revisar (S-028, S-014) e preencher CNPJ, endereço, encarregado e comarca (S-001); confirmar `site_lead` (S-029).
3. Merge e publicação são do Yuri, depois de S-001 e S-014. Não rodar `build.py`, `legal.py` nem `dev.py` (S-009, S-039).
4. No lançamento: S-008 (Search Console, sitemap, Teste de Resultados Ricos, LCP/INP/CLS).

## Bloqueios que dependem do Yuri
S-001, S-002 (links de lojas e redes), S-004 (destino do formulário), S-007, S-010.

## Últimas decisões
Ver `decisoes.md` (07/12: S-031 confirmado; 07/12: cabeçalho único, menu sem JS por `html:not(.js)`).
