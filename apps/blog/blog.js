/* Lottus News: menu, destaques, busca com categorias e assinatura */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };

  var topo = $('.topo'), tg = $('.nav-toggle');
  function menu(abrir) { topo.classList.toggle('aberto', abrir); tg.setAttribute('aria-expanded', String(abrir)); tg.setAttribute('aria-label', abrir ? 'Fechar menu' : 'Abrir menu'); }
  tg.addEventListener('click', function () { menu(!topo.classList.contains('aberto')); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && topo.classList.contains('aberto')) { menu(false); tg.focus(); } });
  document.addEventListener('click', function (e) {
    if (!topo.classList.contains('aberto')) return;
    if (!topo.contains(e.target)) { e.preventDefault(); e.stopPropagation(); menu(false); } /* o toque fora só fecha o menu */
    else if (e.target.closest('.menu a')) menu(false);
  }, true);

  var q = $('#q');
  if (!q) return;

  var slides = $$('.slide'), itens = $$('.chamadas li');
  itens.forEach(function (li, i) {
    function mostrar() { slides.forEach(function (s, j) { s.classList.toggle('on', i === j); }); itens.forEach(function (x, j) { x.classList.toggle('on', i === j); }); }
    li.addEventListener('mouseenter', mostrar);
    li.addEventListener('focusin', mostrar);
  });

  var cat = '', abas = $$('.abas button'), cards = $$('#lista .card'), nada = $('#nada'), total = $('#total');
  function norm(t) { return t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  var textos = cards.map(function (c) { return norm($$('.tag, h2, .body > p', c).map(function (x) { return x.textContent; }).join(' ')); });
  function filtrar(primeira) {
    var termos = norm(q.value).split(/\s+/).filter(Boolean), n = 0;
    cards.forEach(function (c, i) {
      var ok = (!cat || c.dataset.cat === cat) && termos.every(function (t) { return textos[i].indexOf(t) > -1; });
      c.hidden = !ok; if (ok) n++;
    });
    nada.hidden = n > 0;
    document.body.classList.toggle('buscando', termos.length > 0);
    abas.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.f === cat)); });
    if (primeira === true) return;
    total.textContent = n === 1 ? '1 matéria encontrada' : n + ' matérias encontradas';
    var p = new URLSearchParams();
    if (q.value.trim()) p.set('q', q.value.trim());
    if (cat) p.set('categoria', cat);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }
  var ini = new URLSearchParams(location.search);
  q.value = (ini.get('q') || '').slice(0, 80);
  if (abas.some(function (b) { return b.dataset.f === ini.get('categoria'); })) cat = ini.get('categoria');
  filtrar(true);
  q.addEventListener('input', filtrar);
  q.form.addEventListener('submit', function (e) { e.preventDefault(); filtrar(); q.blur(); });
  abas.forEach(function (b) { b.addEventListener('click', function () { cat = b.dataset.f; filtrar(); }); });
  $('#limpar').addEventListener('click', function () { q.value = ''; cat = ''; filtrar(); q.focus(); });

  /* Assinatura: usa a mesma função pública do formulário do site (site_lead), com a origem "blog" */
  var f = $('#assine'), msg = $('#assine-msg'), bt = $('button', f), enviando = false;
  function aviso(t, c) { msg.textContent = t; msg.className = 'aviso ' + (c || ''); }
  function invalido(campo, texto) { campo.setAttribute('aria-invalid', 'true'); campo.setAttribute('aria-describedby', 'f-' + campo.name); $('#f-' + campo.name).textContent = texto; campo.focus(); }
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    if (enviando) return;
    var nome = f.elements.nome, email = f.elements.email, aceite = f.elements.aceite;
    [nome, email, aceite].forEach(function (c) { c.removeAttribute('aria-invalid'); c.removeAttribute('aria-describedby'); $('#f-' + c.name).textContent = ''; }); aviso('');
    if (nome.value.trim().length < 2) return invalido(nome, 'Digite seu nome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) return invalido(email, 'Confira o e-mail: o formato é nome@empresa.com.br.');
    if (!aceite.checked) return invalido(aceite, 'Marque a autorização para receber os conteúdos.');
    enviando = true; bt.disabled = true; aviso('Enviando…');
    var ctl = new AbortController(), tempo = setTimeout(function () { ctl.abort(); }, 15000);
    fetch('https://rowhslnnlzfbhmzbylbz.supabase.co/rest/v1/rpc/site_lead', {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', apikey: 'sb_publishable_G_2ClQ5DpzaAn_02yahsfQ_FwSFR5eQ' },
      body: JSON.stringify({ p: { name: nome.value.trim(), email: email.value.trim(), consent: true, message: 'Assinatura da Lottus News (blog)', utm_source: 'blog', utm_medium: 'newsletter' } })
    }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      f.reset(); aviso('Pronto! Seu e-mail está na lista da Lottus News.', 'ok');
    }).catch(function () {
      aviso('Não deu certo agora. Tente de novo ou escreva para contato@lottusfinance.com.br.', 'erro');
    }).finally(function () { clearTimeout(tempo); enviando = false; bt.disabled = false; });
  });
})();
