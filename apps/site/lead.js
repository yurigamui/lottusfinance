/* Formulário "Fale com a Lottus": vira lead no Admin (Comercial › Funil) com a origem da campanha (utm) */
(function () {
  var f = document.getElementById('lead-form');
  if (!f) return;
  var KEY = 'lottus.utm';
  var q = new URLSearchParams(location.search), utm = {};
  ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) { if (q.get(k)) utm[k] = q.get(k).slice(0, 80); });
  try { if (Object.keys(utm).length) sessionStorage.setItem(KEY, JSON.stringify(utm)); else utm = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch (e) { /* ok */ }
  var msg = document.getElementById('lead-msg');
  var busy = false;
  // Mostra o erro, marca o campo e leva o foco até ele
  function bad(el, text) { msg.textContent = text; msg.className = 'lf-msg err'; el.setAttribute('aria-invalid', 'true'); el.focus(); }
  f.addEventListener('input', function (e) { e.target.removeAttribute('aria-invalid'); });
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var d = Object.fromEntries(new FormData(f).entries());
    if (!d.name || d.name.trim().length < 2) return bad(f.elements.name, 'Preencha o seu nome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((d.email || '').trim())) return bad(f.elements.email, 'Confira o e-mail: ele precisa estar completo, como nome@empresa.com.br.');
    if (!f.consent.checked) return bad(f.consent, 'Marque a autorização de contato para enviar.');
    if (busy) return;
    var b = f.querySelector('button'); busy = true; b.setAttribute('aria-disabled', 'true'); msg.textContent = 'Enviando…'; msg.className = 'lf-msg';
    // A função do banco ainda não tem um valor próprio para o app (guarda como "ambos"), então o interesse vai escrito na mensagem
    var note = '[App de antecipação · ' + (d.device || 'celular não informado') + '] ' + (d.message || '');
    var p = Object.assign({ name: d.name, company: d.company, email: d.email, phone: d.phone, product: 'business', message: note.trim(), consent: true }, utm);
    var url = 'https://rowhslnnlzfbhmzbylbz.supabase.co/rest/v1/rpc/site_lead', KEYP = 'sb_publishable_G_2ClQ5DpzaAn_02yahsfQ_FwSFR5eQ';
    // Sem resposta em 20 s: para de esperar e mostra o erro
    var ctl = window.AbortController ? new AbortController() : null, timer = setTimeout(function () { if (ctl) ctl.abort(); }, 20000);
    function send(pl) { return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEYP }, body: JSON.stringify({ p: pl }), signal: ctl ? ctl.signal : undefined }).then(function (r) { if (!r.ok) { var er = new Error(); er.status = r.status; throw er; } }); }
    send(p).then(function () { f.reset(); msg.textContent = d.device === 'iPhone' ? 'Recebemos seus dados. Avisamos assim que o app estiver disponível para iPhone.' : 'Recebemos seus dados. Enviamos o link do app em até um dia útil.'; msg.className = 'lf-msg ok'; })
      .catch(function () { msg.textContent = 'Não deu certo agora. Tente de novo ou escreva para contato@lottusfinance.com.br.'; msg.className = 'lf-msg err'; })
      .finally(function () { clearTimeout(timer); busy = false; b.removeAttribute('aria-disabled'); });
  });
})();
