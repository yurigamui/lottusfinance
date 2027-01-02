# Site institucional Lottus

O site tem um único produto: o app de antecipação de recebíveis. Página única (index.html): topo, Como funciona, O app, Vantagens, Dúvidas, Baixar o app (formulário) e rodapé (Contato). Os endereços dos produtos internos voltam para a home (`_redirects`). Regras em `docs/agente/site/especificacao-produto-unico.md`.
**Atenção:** `build.py` e `legal.py` estão desatualizados (não geram o SEO, o bloco do Sign nem os scripts externos). **Não rode.** Edite `index.html` e as demais páginas direto (pendências S-003 e S-009).

SEO: `robots.txt`, `sitemap.xml` (atualize ao criar ou remover página pública), JSON-LD no `<head>` do `index.html` (o FAQPage deve refletir exatamente as perguntas da seção Dúvidas) e `img/og.jpg` (1200×630). Domínio canônico: `https://lottusfinance.com.br`.

No topo de build.py:
- APP_STORE_URL / PLAY_STORE_URL: links do app nas lojas.
- REVIEWS: avaliações reais de clientes. A seção "avaliações" só aparece quando houver pelo menos uma.
- Fotos de pessoas: coloque em img/ com estes nomes (JPG ~1600 px):
  - pessoa-hero.webp (topo, à direita), pessoa-app.webp (faixa "Veja como é simples").
  Sem o arquivo, o espaço fica com o fundo da marca.

As telas do app são prints com dados fictícios em img/app-tela-*.webp. Nunca use prints com nome de empresa ou cliente real.
Em main.js (CONFIG): taxaExemplo do simulador, formEndpoint do formulário e e-mail de contato.

Selos e ícones oficiais (baixe nos kits de marca e salve em img/ com estes nomes; o site usa automaticamente):
- img/badge-app-store.svg  — "Download on the App Store" em português (Apple Marketing Resources)
- img/badge-google-play.svg — "Disponível no Google Play" (Google Play badges)
- img/icon-instagram.svg e img/icon-linkedin.svg — ícones dos kits de marca do Instagram e do LinkedIn
Links: APP_STORE_URL, PLAY_STORE_URL, INSTAGRAM_URL e LINKEDIN_URL no topo de build.py.

Onde baixar os arquivos oficiais:
- App Store (selo em português): https://developer.apple.com/app-store/marketing/guidelines/ → "Download on the App Store" badges, versão pt-BR, preto. Salve como img/badge-app-store.svg
- Google Play (selo em português): https://play.google.com/intl/pt-BR/badges/ → baixe o PNG/SVG. Salve como img/badge-google-play.svg (ou .png e troque a extensão em build.py)
- Instagram: https://about.meta.com/brand/resources/instagram/instagram-brand/ → glifo. Salve como img/icon-instagram.svg
- LinkedIn: https://brand.linkedin.com/downloads → "In" logo. Salve como img/icon-linkedin.svg
