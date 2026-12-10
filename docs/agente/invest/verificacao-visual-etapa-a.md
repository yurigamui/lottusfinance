# Verificação visual do Invest, etapa A (casco de autenticação)
Commit verificado: 0d6ef5e. Verificador com contexto limpo. **Veredito: APROVADA COM RESSALVAS** (sem bloqueante nem alto).

## Evidências
- 8 suítes: convite 174, criar 346, entrar 319, vincular 176, recuperar 427, conta 363, semacesso 244, termos 389 (todas passaram). `check.mjs` 693 arquivos, 0 erro; `smoke.mjs invest` sem problema.
- Testes não enfraquecidos (diff: versão `?v=`, filtro `.sr-only` em MEDIR, helper `d.btn` em termos).
- Medição própria: 13 telas x 15 larguras (160 a 2560) x claro/escuro, mais estados (MFA, erro, modal, conta). Sem rolagem horizontal nem corte; contraste AA ok (painel 12,5 a 12,9:1 título, 7,7 a 8:1 subtítulo); CSP sem violação; 1 h1 por tela; `[aria-live]`=0; foco e teclado ok; comparação lado a lado com Partners: mesmo casco.

## Achados
- M1 (médio): checkbox "Li e aceito…" com 24x24 px (Criar conta, Termos); o rótulo de 44 px clica nele, mas a regra pede 44 px no controle. Já existia antes.
- B1: anel de foco `--focus` ~2,3:1 sobre o fundo claro em botões/links (mesmo token dos outros apps).
- B2: "?" órfão no título do modal em 160 px.
- B3: blob do painel visível (igual ao Partners).
- B4: subtítulo do painel e rodapé "Lottus Invest" dependem de OK do Yuri.

## Não testado
Desempenho (LCP/peso), Safari/Firefox/dispositivos reais, leitor de tela, zoom 200%, paisagem baixa, teclado virtual, logos em PNG, servidor/banco (tudo simulado).
