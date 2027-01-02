# Blog da Lottus (Lottus News)

Blog público em **blog.lottusfinance.com.br**, com um único produto em destaque: a antecipação de recebíveis pelo app.

As páginas desta pasta são **geradas**. Não edite os `.html`, `feed.xml` e `sitemap.xml` à mão.

## Publicar uma matéria nova

1. Crie `scripts/blog/materias/<endereco-da-materia>.html`, copiando o formato de uma existente: um comentário JSON (título, categoria, data, capa, resumo e fontes) e o corpo em HTML.
2. Rode `node scripts/blog/build.mjs --capas` (sem `--capas` as imagens de compartilhamento não são refeitas).
3. Rode `node scripts/check.mjs` e `node scripts/smoke.mjs blog`, abra o pull request e faça o merge: a hospedagem publica a `main`.

Categorias: `Notícia`, `Dica` e `Curiosidade`. Toda afirmação de fato precisa de fonte.

## Assinatura

O formulário chama a função pública `site_lead` (a mesma do site), com `utm_source=blog` e `utm_medium=newsletter`. O contato aparece no Admin, no funil e nos contatos de marketing. O envio da newsletter em si não faz parte desta pasta.

## Hospedagem

Cloudflare Pages, projeto `lottus-blog`, sem comando de build, domínio `blog.lottusfinance.com.br`. O projeto ainda publica o caminho antigo `01 - Site/lottus-blog`, por isso o gerador copia esta pasta para lá a cada execução. Nunca edite a cópia. Para aposentá-la: no projeto, *Settings → Build → Root directory* = `apps/blog`; depois, apague `01 - Site/` e a constante `ESPELHO` do gerador (pendência B-001).

O `_headers` define a CSP; o `404.html` responde a endereços inexistentes.
