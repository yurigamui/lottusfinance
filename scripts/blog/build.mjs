#!/usr/bin/env node
// Gera o blog estático (apps/blog) a partir de scripts/blog/materias/*.html. Sem dependências.
// Uso: node scripts/blog/build.mjs           gera páginas, feed.xml, sitemap.xml e robots.txt
//      node scripts/blog/build.mjs --capas   também gera as imagens de compartilhamento (precisa do Playwright)
// Cada matéria começa com um comentário JSON (título, categoria, data, capa, resumo, fontes) seguido do corpo em HTML.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, cpSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';

const AQUI = dirname(new URL(import.meta.url).pathname);
const FONTE = join(AQUI, 'materias');
const SAIDA = resolve(AQUI, '../../apps/blog');
// O projeto lottus-blog da Cloudflare ainda publica este caminho antigo. Quando a pasta raiz dele passar a ser apps/blog, apague o espelho e esta linha (pendência B-001).
const ESPELHO = resolve(AQUI, '../../01 - Site/lottus-blog');
const BLOG = 'https://blog.lottusfinance.com.br';
const SITE = 'https://lottusfinance.com.br';
const LINKS = { antecipar: `${SITE}/#baixar`, como: `${SITE}/#como-funciona`, duvidas: `${SITE}/#duvidas` };
const NOME = 'Lottus News';
const DESCRICAO = 'Notícias, dicas e curiosidades sobre caixa, crédito e gestão, explicadas sem complicação.';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const CATEGORIAS = { 'Notícia': 'Notícias', 'Dica': 'Dicas', 'Curiosidade': 'Curiosidades' };
// Ordem de exibição quando as datas empatam: a primeira é o destaque principal
const ORDEM = ['duplicata-escritural-quando-vale', 'cheque-pre-datado-depositado-antes', 'quanto-o-prazo-prende-no-caixa', 'como-saber-se-boleto-e-falso', 'cbs-adiada-marco-2027'];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonLd = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const versao = (f) => createHash('sha256').update(readFileSync(join(SAIDA, f))).digest('hex').slice(0, 8);
const curta = (d) => d.split('-').reverse().join('/');
const longa = (d) => { const [a, m, x] = d.split('-').map(Number); return `${x === 1 ? '1º' : x} de ${MESES[m - 1]} de ${a}`; };

const materias = readdirSync(FONTE).filter((f) => f.endsWith('.html')).map((f) => {
  const txt = readFileSync(join(FONTE, f), 'utf8');
  const m = txt.match(/^<!--([\s\S]*?)-->\s*([\s\S]*)$/);
  if (!m) throw new Error(`${f}: falta o cabeçalho JSON`);
  const meta = JSON.parse(m[1]);
  for (const k of ['titulo', 'categoria', 'data', 'descricao', 'capa', 'resumo']) if (!meta[k]) throw new Error(`${f}: falta "${k}"`);
  if (!CATEGORIAS[meta.categoria]) throw new Error(`${f}: categoria desconhecida`);
  const palavras = (meta.resumo + ' ' + m[2]).replace(/<[^>]+>/g, ' ').split(/\s+/).length;
  return { ...meta, slug: f.replace(/\.html$/, ''), corpo: m[2].trim().replace(/<table>/g, '<div class="tabela" tabindex="0" role="region" aria-label="Tabela"><table>').replace(/<\/table>/g, '</table></div>').replace(/<tr><th>(.*?)<\/th><th>(.*?)<\/th><\/tr>/g, '<tr><th scope="col">$1</th><th scope="col">$2</th></tr>'), minutos: Math.max(1, Math.round(palavras / 200)) };
}).sort((a, b) => b.data.localeCompare(a.data) || (ORDEM.indexOf(a.slug) + 99) % 99 - (ORDEM.indexOf(b.slug) + 99) % 99);

const seta = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6l6 6-6 6"/></svg>';
const capa = (m, extra = '') => `<div class="cover ${m.capa.estilo}${extra}" aria-hidden="true"><b>${esc(m.capa.destaque)}</b><i>${esc(m.capa.legenda)}</i></div>`;
const card = (m, h = 'h2') => `<a class="card" data-cat="${m.categoria}" href="/${m.slug}">${capa(m)}<div class="body"><span class="tag">${m.categoria}</span><${h}>${esc(m.titulo)}</${h}><time datetime="${m.data}">${curta(m.data)}</time><p>${esc(m.descricao)}</p><span class="go">Leia mais ${seta}</span></div></a>`;

const app = (titulo) => `<aside class="app" aria-label="Antecipação de recebíveis"><div><h2>${titulo}</h2><p>Com a Lottus, sua empresa antecipa as notas fiscais pelo celular e vê a proposta antes de confirmar. Sujeito à análise de crédito.</p><div class="acoes"><a class="btn btn-rosa" href="${LINKS.antecipar}">Antecipar agora</a><a class="btn btn-claro" href="${LINKS.como}">Como funciona</a></div></div></aside>`;

function pagina({ titulo, descricao, url, tipo = 'website', imagem = `${BLOG}/img/og.png`, ld, corpo, indexar = true }) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
<meta name="robots" content="${indexar ? 'index, follow, max-snippet:-1, max-image-preview:large' : 'noindex'}">
${indexar ? `<link rel="canonical" href="${url}">\n` : ''}<meta name="theme-color" content="#2b2321">
<meta name="color-scheme" content="light">
<meta property="og:type" content="${tipo}">
<meta property="og:site_name" content="${NOME}">
<meta property="og:locale" content="pt_BR">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${imagem}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="alternate" type="application/rss+xml" title="${NOME}" href="/feed.xml">
<link rel="icon" type="image/png" href="/img/mark-rosa.png">
<link rel="apple-touch-icon" href="/img/mark-rosa.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap">
<script src="/js.js"></script>
<link rel="stylesheet" href="/blog.css?v=${versao('blog.css')}">
${ld ? jsonLd(ld) + '\n' : ''}</head>
<body>
<a class="skip" href="#conteudo">Pular para o conteúdo</a>
<header class="topo" id="inicio">
  <div class="nav">
    <a class="logo" href="${SITE}/" aria-label="Lottus, ir para o site"><img src="/img/logo-creme.png" alt="Lottus" width="112" height="35"></a>
    <button type="button" class="nav-toggle" aria-label="Abrir menu" aria-expanded="false" aria-controls="menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 8h16M4 16h16"/></svg></button>
    <nav class="menu" id="menu" aria-label="Principal"><ul><li><a href="/"${url === BLOG + '/' ? ' aria-current="page"' : ''}>Blog</a></li><li><a href="${LINKS.como}">Como funciona</a></li><li><a href="${LINKS.duvidas}">Dúvidas</a></li><li><a href="#contato">Contato</a></li><li class="so-celular"><a class="btn btn-rosa" href="${LINKS.antecipar}">Antecipar agora</a></li></ul></nav>
    <a class="btn btn-rosa nav-cta" href="${LINKS.antecipar}">Antecipar agora</a>
  </div>
</header>
${corpo}
<footer class="rodape" id="contato">
  <div class="chamada"><h2>Vendeu a prazo? <span>Receba agora.</span></h2><div class="acoes"><a class="btn btn-rosa" href="${LINKS.antecipar}">Antecipar agora</a><a class="btn btn-claro" href="${LINKS.como}">Como funciona</a></div></div>
  <div class="base">
    <div class="linha"><a class="email" href="mailto:contato@lottusfinance.com.br"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7l8 6 8-6"/></svg>contato@lottusfinance.com.br</a>
      <div class="redes"><a href="https://www.instagram.com/lottusfinance" target="_blank" rel="noopener" aria-label="Instagram da Lottus"><img src="/img/icon-instagram.png" alt="" width="20" height="20"></a><a href="https://www.linkedin.com/company/lottusfinance" target="_blank" rel="noopener" aria-label="LinkedIn da Lottus"><img src="/img/icon-linkedin.png" alt="" width="20" height="20"></a></div></div>
    <p class="legal">A Lottus Finance é uma marca da <b>Lottus Tecnologia LTDA</b>. A Lottus não é instituição financeira e não concede empréstimos: é uma plataforma de tecnologia que conecta empresas a fundos e securitizadoras, que compram os recebíveis. Toda antecipação depende de análise de crédito e é feita por cessão de direitos creditórios com coobrigação. O conteúdo do blog é informativo e não substitui orientação contábil ou jurídica.</p>
    <div class="links"><a href="${SITE}/termos.html">Termos de Uso</a><a href="${SITE}/privacidade.html">Política de Privacidade</a><a href="/feed.xml">RSS</a><span>© ${materias[0].data.slice(0, 4)} Lottus Finance</span></div>
  </div>
</footer>
<script src="/blog.js?v=${versao('blog.js')}" defer></script>
</body>
</html>
`;
}

const editora = { '@type': 'Organization', name: 'Lottus', url: `${SITE}/`, logo: { '@type': 'ImageObject', url: `${BLOG}/img/mark-rosa.png` } };
const destaques = materias.slice(0, 3);
const lista = Object.keys(CATEGORIAS).filter((c) => materias.some((m) => m.categoria === c));

const home = pagina({
  titulo: `${NOME}: finanças para quem toca uma empresa`, descricao: DESCRICAO, url: `${BLOG}/`,
  ld: { '@context': 'https://schema.org', '@type': 'Blog', name: NOME, url: `${BLOG}/`, description: DESCRICAO, inLanguage: 'pt-BR', publisher: editora, blogPost: materias.map((m) => ({ '@type': 'BlogPosting', headline: m.titulo, url: `${BLOG}/${m.slug}`, datePublished: m.data })) },
  corpo: `<form class="busca" role="search" action="/" method="get"><label class="sr" for="q">Buscar matérias</label><input id="q" name="q" type="search" placeholder="Busque uma matéria" autocomplete="off" maxlength="80"></form>
<main class="home" id="conteudo" tabindex="-1">
<h1>Lottus <span>News</span></h1>
<p class="sub">${DESCRICAO}</p>
<section class="destaques" aria-label="Destaques">
<div class="palco">${destaques.map((m, i) => `<a class="slide${i ? '' : ' on'}" href="/${m.slug}" tabindex="-1" aria-hidden="true">${capa(m)}</a>`).join('')}</div>
<div><ul class="chamadas">${destaques.map((m, i) => `<li${i ? '' : ' class="on"'}><a href="/${m.slug}"><span class="tag">${m.categoria}</span><h2>${esc(m.titulo)}</h2><span class="go">Leia mais ${seta}</span></a></li>`).join('')}</ul></div>
</section>
<form class="assine" id="assine" novalidate><h2>Assine e receba a Lottus News.</h2>
<label>Nome<input name="nome" autocomplete="name" maxlength="120" required placeholder="Digite seu nome"><span class="falha" id="f-nome"></span></label>
<label>E-mail<input name="email" type="email" inputmode="email" autocomplete="email" maxlength="160" required placeholder="Informe seu e-mail"><span class="falha" id="f-email"></span></label>
<button class="btn btn-rosa">Assinar</button>
<label class="aceite"><input type="checkbox" name="aceite" required><span>Quero receber conteúdos da Lottus por e-mail e concordo com a <a href="${SITE}/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>.<span class="falha" id="f-aceite"></span></span></label>
<p class="aviso" id="assine-msg" role="status"></p></form>
<section aria-label="Matérias" id="materias"><div class="abas" role="group" aria-label="Filtrar por categoria"><button type="button" data-f="" aria-pressed="true">Todos</button>${lista.map((c) => `<button type="button" data-f="${c}" aria-pressed="false">${CATEGORIAS[c]}</button>`).join('')}</div>
<p class="total sr" id="total" role="status"></p>
<div class="grade" id="lista">${materias.map((m) => card(m)).join('\n')}</div>
<div class="nada" id="nada" hidden><p>Nenhuma matéria encontrada.</p><button type="button" class="btn btn-linha" id="limpar">Ver todas as matérias</button></div></section>
${app('Seu cliente paga em 30, 60 ou 90 dias. Sua empresa não precisa esperar.')}
</main>`,
});
writeFileSync(join(SAIDA, 'index.html'), home);

materias.forEach((m, i) => {
  const outras = [1, 2, 3].map((k) => materias[(i + k) % materias.length]).filter((x, k, a) => x !== m && a.indexOf(x) === k);
  const url = `${BLOG}/${m.slug}`;
  const fontes = m.fontes?.length ? `<h2>Fontes</h2><ul>${m.fontes.map((f) => `<li><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.texto)}</a></li>`).join('')}</ul>` : m.notaFontes ? `<h2>Como calculamos</h2><p>${esc(m.notaFontes)}</p>` : '';
  writeFileSync(join(SAIDA, `${m.slug}.html`), pagina({
    titulo: `${m.titulo} | ${NOME}`, descricao: m.descricao, url, tipo: 'article', imagem: `${BLOG}/img/og/${m.slug}.png`,
    ld: { '@context': 'https://schema.org', '@type': m.categoria === 'Notícia' ? 'NewsArticle' : 'BlogPosting', headline: m.titulo, description: m.descricao, image: `${BLOG}/img/og/${m.slug}.png`, datePublished: m.data, dateModified: m.atualizada || m.data, inLanguage: 'pt-BR', mainEntityOfPage: url, author: { '@type': 'Organization', name: 'Redação Lottus', url: `${BLOG}/` }, publisher: editora },
    corpo: `<main id="conteudo" tabindex="-1"><article class="materia"><a class="volta" href="/">← Todas as matérias</a><span class="tag">${m.categoria}</span><h1>${esc(m.titulo)}</h1><p class="por">Por <strong>Redação Lottus</strong> · <time datetime="${m.data}">${longa(m.data)}</time> · ${m.minutos} min de leitura</p>
${capa(m, ' larga')}
<div class="resumo"><strong>Em resumo</strong><p>${esc(m.resumo)}</p></div>
${m.corpo}
<section class="fontes">${fontes}</section>
</article>
<div class="mais">${app('Vendeu a prazo? Antecipe e receba agora.')}<h2>Leia também</h2><div class="grade">${outras.map((x) => card(x, 'h3')).join('\n')}</div></div></main>`,
  }));
});

writeFileSync(join(SAIDA, '404.html'), pagina({
  titulo: `Página não encontrada | ${NOME}`, descricao: DESCRICAO, url: `${BLOG}/404`, indexar: false,
  corpo: '<main class="perdida" id="conteudo" tabindex="-1"><h1>Esta página não existe.</h1><p>O endereço pode ter mudado. As matérias continuam no blog.</p><a class="btn btn-rosa" href="/">Ver todas as matérias</a></main>',
}));

writeFileSync(join(SAIDA, 'feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${NOME}</title><link>${BLOG}/</link><description>${esc(DESCRICAO)}</description><language>pt-br</language><atom:link href="${BLOG}/feed.xml" rel="self" type="application/rss+xml"/>
${materias.map((m) => `<item><title>${esc(m.titulo)}</title><link>${BLOG}/${m.slug}</link><guid>${BLOG}/${m.slug}</guid><category>${m.categoria}</category><pubDate>${new Date(m.data + 'T12:00:00Z').toUTCString()}</pubDate><description>${esc(m.descricao)}</description></item>`).join('\n')}
</channel></rss>
`);
writeFileSync(join(SAIDA, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${BLOG}/</loc><lastmod>${materias[0].data}</lastmod></url>
${materias.map((m) => `  <url><loc>${BLOG}/${m.slug}</loc><lastmod>${m.atualizada || m.data}</lastmod></url>`).join('\n')}
</urlset>
`);
writeFileSync(join(SAIDA, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${BLOG}/sitemap.xml\n`);

if (process.argv.includes('--capas')) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const css = readFileSync(join(SAIDA, 'blog.css'), 'utf8');
  const logo = `data:image/png;base64,${readFileSync(join(SAIDA, 'img/logo-creme.png')).toString('base64')}`;
  mkdirSync(join(SAIDA, 'img/og'), { recursive: true });
  const nav = await chromium.launch();
  const p = await nav.newPage({ viewport: { width: 1200, height: 630 } });
  const gerar = async (arq, m) => {
    await p.setContent(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700;800&display=swap"><style>${css}
body{margin:0;background:#2b2321}.q{width:1200px;height:630px;padding:36px;display:flex;flex-direction:column;gap:28px;box-sizing:border-box}.q .cover{flex:1;border-radius:40px}.q .cover b{font-size:${m.capa.destaque.length > 10 ? 130 : 170}px}.q .cover i{font-size:40px;margin-top:22px}.q footer{display:flex;justify-content:space-between;align-items:center;color:#f5f0e8;font:700 28px Inter}.q img{height:58px}</style><div class="q">${capa(m)}<footer><img src="${logo}"><span>blog.lottusfinance.com.br</span></footer></div>`, { waitUntil: 'networkidle' });
    await p.screenshot({ path: join(SAIDA, arq) });
  };
  await gerar('img/og.png', { capa: { estilo: 'rose', destaque: NOME, legenda: 'finanças para quem toca uma empresa' } });
  for (const m of materias) await gerar(`img/og/${m.slug}.png`, m);
  await nav.close();
}
cpSync(SAIDA, ESPELHO, { recursive: true });
console.info(`${materias.length} matérias geradas em apps/blog`);
