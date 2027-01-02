# Blog (Lottus News): micro-especificação

**Objetivo.** Levar donos de empresa a ler sobre caixa, crédito e gestão e a antecipar recebíveis pelo app. Domínio: `blog.lottusfinance.com.br`.

**Regras**
- RN1. O único produto citado é a antecipação de recebíveis. Nada de Partners, Sign, Wealth, Invest, fundos, API ou preços.
- RN2. A ação principal de toda página é "Antecipar agora" (`https://lottusfinance.com.br/#baixar`). "Como funciona" e "Dúvidas" vão para as âncoras do site. As âncoras passam a existir com o novo site (outra frente); até lá abrem a home. Não há link de loja, porque o app ainda não está nas lojas.
- RN3. Sem promessa de aprovação: "sujeito à análise de crédito". Não chamar a Lottus de banco, correspondente ou instituição autorizada pelo Banco Central.
- RN4. Matéria tem categoria, data real de publicação (nunca futura), resumo e fontes; quando é conta própria, "Como calculamos".
- RN5. Busca ignora acentos e maiúsculas e exige todos os termos; soma com a categoria; o endereço guarda `?q=` e `?categoria=`.
- RN6. Assinatura exige nome (2 ou mais letras), e-mail válido e aceite. Envia uma vez por clique para `site_lead`, com `utm_source=blog`. Erro preserva o que foi digitado.

**Critérios de aceite**
- CA1. Home: destaques, assinatura, filtro, lista, chamada do app e rodapé, sem rolagem horizontal de 320 a 2560 px.
- CA2. Busca sem resultado mostra aviso e botão que volta à lista completa. F5 mantém a busca.
- CA3. Menu do celular abre, fecha com Esc e com toque fora.
- CA4. Assinatura: cada erro de campo tem texto próprio; sucesso e falha de rede têm mensagem; clique duplo gera um envio.
- CA5. Endereço inexistente mostra a 404 com volta ao blog. Cada matéria volta à lista e oferece outras três.
- CA6. CSP sem script inline; canonical, OG, JSON-LD, RSS, sitemap e robots com o domínio do blog.
- CA7. Contraste AA, foco visível, alvos de 44 px, uso por teclado.
