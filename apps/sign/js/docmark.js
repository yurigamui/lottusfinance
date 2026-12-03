/* Lottus — formatação leve de documentos (v1). Módulo puro: o parser não usa DOM; só render() monta nós.
   Um texto com formatação começa com a linha exata %%fmt1%%. Sem ela, o texto é "puro" e é exibido como sempre foi.
   Inline: **negrito**  *itálico*  __sublinhado__ (aninham; marca sem fechamento vira texto) · escape com \ (\* mostra *)
   Linha: "# " título (centralizado) · "## " subtítulo · "- " lista · "1. " lista numerada · ---  quebra de página · [[assinaturas]]
   Alinhamento por prefixo: ::centro:: ::direita:: ::justificado:: ::esquerda::  (pode vir antes de # , - etc.) */
(function () {
  'use strict';
  const MARK = '%%fmt1%%';
  const ALIGN = { centro: 'center', direita: 'right', justificado: 'justify', esquerda: 'left' };
  const ALIGN_RE = /^::(centro|direita|justificado|esquerda)::[ \t]?/;
  const CLS = { center: 'dm-c', right: 'dm-r', justify: 'dm-j', left: 'dm-l' };

  const firstLine = (text) => { const s = String(text == null ? '' : text); const i = s.indexOf('\n'); return (i < 0 ? s : s.slice(0, i)).replace(/\r$/, ''); };
  const isFmt = (text) => firstLine(text) === MARK;

  /* Inline: devolve runs [{t,b,i,u}]. Uma marca só vale se tiver par e se abrir antes de texto e fechar depois de texto (não de espaço). */
  function inline(s) {
    const toks = []; let buf = '';
    const flush = () => { if (buf) { toks.push({ s: buf }); buf = ''; } };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '\\' && i + 1 < s.length && /[^A-Za-z0-9\s]/.test(s[i + 1])) { buf += s[i + 1]; i++; continue; }
      if (c === '*' || c === '_') {
        let m = null;
        if (c === '*') m = s[i + 1] === '*' ? '**' : '*';
        else if (s[i + 1] === '_') { let j = i; while (s[j] === '_') j++; if (j - i >= 3) { buf += s.slice(i, j); i = j - 1; continue; } m = '__'; } /* linha de assinatura ____ é texto */
        if (m) {
          flush();
          const prev = i > 0 ? s[i - 1] : '', next = s[i + m.length] || '';
          toks.push({ m, open: !!next && !/\s/.test(next), close: !!prev && !/\s/.test(prev), lit: m });
          i += m.length - 1; continue;
        }
      }
      buf += c;
    }
    flush();
    const open = { '**': -1, '*': -1, '__': -1 };
    toks.forEach((tk, idx) => {
      if (!tk.m) return;
      if (open[tk.m] >= 0 && tk.close) { toks[open[tk.m]].pair = true; tk.pair = true; open[tk.m] = -1; }
      else if (open[tk.m] < 0 && tk.open) open[tk.m] = idx;
    });
    const runs = []; let b = false, it = false, u = false;
    const push = (t) => {
      if (!t) return;
      const last = runs[runs.length - 1];
      if (last && last.b === b && last.i === it && last.u === u) last.t += t; else runs.push({ t, b, i: it, u });
    };
    toks.forEach((tk) => {
      if (!tk.m) push(tk.s);
      else if (!tk.pair) push(tk.lit);
      else if (tk.m === '**') b = !b; else if (tk.m === '*') it = !it; else u = !u;
    });
    return runs;
  }

  /* Prefixos de uma linha: alinhamento + tipo. Devolve { align, type, n, rest }. */
  function prefix(line) {
    let align = '', rest = line, m;
    if ((m = ALIGN_RE.exec(rest))) { align = ALIGN[m[1]]; rest = rest.slice(m[0].length); }
    let type = 'p', n = 0;
    if ((m = /^## (.*)$/.exec(rest))) { type = 'h2'; rest = m[1]; }
    else if ((m = /^# (.*)$/.exec(rest))) { type = 'h1'; rest = m[1]; }
    else if ((m = /^- (.*)$/.exec(rest))) { type = 'li'; rest = m[1]; }
    else if ((m = /^(\d{1,4})\. (.*)$/.exec(rest))) { type = 'ol'; n = +m[1]; rest = m[2]; }
    return { align, type, n, rest };
  }

  function parse(text) {
    const s = String(text == null ? '' : text);
    if (!isFmt(s)) return [{ type: 'p', n: 0, align: '', runs: s ? [{ t: s, b: false, i: false, u: false }] : [] }];
    const lines = s.split('\n'); lines.shift();
    return lines.map((raw) => {
      const ln = raw.replace(/\r$/, '');
      if (!ln.trim()) return { type: 'p', n: 0, align: '', runs: [] };
      if (ln.trim() === '---') return { type: 'pb', n: 0, align: '', runs: [] };
      if (ln.trim() === '[[assinaturas]]') return { type: 'sig', n: 0, align: '', runs: [] };
      const p = prefix(ln);
      return { type: p.type, n: p.n, align: p.align || (p.type === 'h1' ? 'center' : ''), runs: inline(p.rest) };
    });
  }

  /* Texto sem marcas (para busca, resumo, e-mail). Texto puro volta idêntico. */
  function strip(text) {
    const s = String(text == null ? '' : text);
    if (!isFmt(s)) return s;
    return parse(s).map((b) => {
      if (b.type === 'pb') return '---';
      if (b.type === 'sig') return '[[assinaturas]]';
      const t = b.runs.map((r) => r.t).join('');
      return b.type === 'li' ? '• ' + t : b.type === 'ol' ? b.n + '. ' + t : t;
    }).join('\n');
  }

  /* Monta o DOM de um texto. Texto puro: só textContent (o CSS do contêiner, como pre-wrap, segue valendo). */
  function render(el, text) {
    if (!isFmt(text)) { el.textContent = text == null ? '' : String(text); return; }
    const doc = el.ownerDocument, frag = doc.createDocumentFragment();
    parse(text).forEach((b) => {
      if (b.type === 'sig') return;
      if (b.type === 'pb') { const hr = doc.createElement('hr'); hr.className = 'dm-pb'; frag.appendChild(hr); return; }
      const d = doc.createElement('div');
      d.className = 'dm-p' + (b.type === 'h1' ? ' dm-h1' : b.type === 'h2' ? ' dm-h2' : b.type === 'li' || b.type === 'ol' ? ' dm-li' : '') + (b.align ? ' ' + CLS[b.align] : '');
      if (b.type === 'h1' || b.type === 'h2') { d.setAttribute('role', 'heading'); d.setAttribute('aria-level', b.type === 'h1' ? '2' : '3'); }
      if (b.type === 'li' || b.type === 'ol') {
        const mk = doc.createElement('span'); mk.className = 'dm-mk'; mk.textContent = b.type === 'li' ? '•' : b.n + '.';
        if (b.type === 'li') mk.setAttribute('aria-hidden', 'true');
        d.appendChild(mk);
      }
      b.runs.forEach((r) => {
        if (!r.b && !r.i && !r.u) { d.appendChild(doc.createTextNode(r.t)); return; }
        const sp = doc.createElement('span');
        sp.className = [r.b ? 'dm-b' : '', r.i ? 'dm-i' : '', r.u ? 'dm-u' : ''].filter(Boolean).join(' ');
        sp.textContent = r.t; d.appendChild(sp);
      });
      frag.appendChild(d);
    });
    el.textContent = ''; el.appendChild(frag);
  }

  /* ---------- Edição na textarea (funções puras: recebem texto e seleção, devolvem texto e seleção) ---------- */
  const ensure = (value) => (isFmt(value) ? value : MARK + '\n' + value);
  const lead = (str, c) => { let n = 0; while (n < str.length && str[n] === c) n++; return n; };
  const trail = (str, c) => { let n = 0; while (n < str.length && str[str.length - 1 - n] === c) n++; return n; };

  /* mark: '**', '*' ou '__'. Sem seleção, insere o par e deixa o cursor no meio. */
  function toggleInline(value, s, e, mark) {
    if (s === e) return { value: value.slice(0, s) + mark + mark + value.slice(e), s: s + mark.length, e: s + mark.length };
    let a = s, z = e;
    const ls = value.lastIndexOf('\n', s - 1) + 1, pm = /^(::(?:centro|direita|justificado|esquerda):: ?)?(## |# |- |\d{1,4}\. )?/.exec(value.slice(ls, ls + 80));
    if (a < ls + pm[0].length) a = Math.min(ls + pm[0].length, z); /* o prefixo da linha (alinhamento, #, -, n.) nunca entra na marca */
    while (a < z && /\s/.test(value[a])) a++;
    while (z > a && /\s/.test(value[z - 1])) z--;
    if (a === z) return { value, s, e };
    const c = mark[0], sel = value.slice(a, z);
    let n = Math.min(lead(sel, c), trail(sel, c)), inside = n > 0;
    if (!inside) n = Math.min(trail(value.slice(0, a), c), lead(value.slice(z), c));
    const has = mark === '*' ? n % 2 === 1 : n >= 2;
    const k = mark.length;
    if (!has) return { value: value.slice(0, a) + mark + sel + mark + value.slice(z), s: a + k, e: z + k };
    if (inside) return { value: value.slice(0, a) + sel.slice(k, sel.length - k) + value.slice(z), s: a, e: z - 2 * k };
    return { value: value.slice(0, a - k) + sel + value.slice(z + k), s: a - k, e: z - k };
  }

  /* kind: h1 h2 ul ol (tipo da linha, alterna) · c r j l (alinhamento, alterna). Atua em todas as linhas tocadas pela seleção. */
  function setLine(value, s, e, kind) {
    const start = value.lastIndexOf('\n', s - 1) + 1;
    let end = value.indexOf('\n', e > s && value[e - 1] === '\n' ? e - 1 : e); if (end < 0) end = value.length;
    const lines = value.slice(start, end).split('\n');
    const typeOf = { h1: 'h1', h2: 'h2', ul: 'li', ol: 'ol' }, alignOf = { c: 'center', r: 'right', j: 'justify', l: 'left' };
    const aname = { center: 'centro', right: 'direita', justify: 'justificado', left: 'esquerda' };
    const body = lines.filter((l) => l.replace(/\r$/, '') !== MARK && l.trim());
    const allHave = body.length > 0 && body.every((l) => { const p = prefix(l); return typeOf[kind] ? p.type === typeOf[kind] : p.align === alignOf[kind]; });
    let num = 0;
    const out = lines.map((l) => {
      if (l.replace(/\r$/, '') === MARK || !l.trim()) return l;
      const p = prefix(l);
      let align = p.align, type = p.type;
      if (typeOf[kind]) type = allHave ? 'p' : typeOf[kind]; else align = allHave ? '' : alignOf[kind];
      const pre = type === 'h1' ? '# ' : type === 'h2' ? '## ' : type === 'li' ? '- ' : type === 'ol' ? (++num) + '. ' : '';
      return (align ? '::' + aname[align] + ':: ' : '') + pre + p.rest;
    });
    const joined = out.join('\n');
    return { value: value.slice(0, start) + joined + value.slice(end), s: start, e: start + joined.length };
  }

  const api = { MARK, isFmt, parse, strip, render, ensure, toggleInline, setLine };
  if (typeof window !== 'undefined') window.DocMark = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
