/* Lottus — formatação leve de documentos (v1). Módulo puro: o parser não usa DOM; só render() monta nós.
   Um texto com formatação começa com a linha exata %%fmt1%%. Sem ela, o texto é "puro" e é exibido como sempre foi.
   Inline: **negrito**  *itálico*  __sublinhado__ (aninham; marca sem fechamento vira texto) · escape com \ (\* mostra *)
   Linha: "# " título (centralizado) · "## " subtítulo · "- " lista · "1. " lista numerada · ---  quebra de página · [[assinaturas]]
   Variáveis {{nome}} (chave só com [a-z_]) são blocos atômicos: nada dentro delas vira marca e a edição nunca as escapa nem as divide.
   O valor vazio chega do servidor como U+200B (espaço de largura zero): o parser o descarta, então marcas ao redor não ficam soltas.
   Alinhamento por prefixo: ::centro:: ::direita:: ::justificado:: ::esquerda::  (pode vir antes de # , - etc.) */
(function () {
  'use strict';
  const MARK = '%%fmt1%%';
  const ALIGN = { centro: 'center', direita: 'right', justificado: 'justify', esquerda: 'left' };
  const ALIGN_RE = /^::(centro|direita|justificado|esquerda)::[ \t]?/;
  const CLS = { center: 'dm-c', right: 'dm-r', justify: 'dm-j', left: 'dm-l' };

  const VAR = /\{\{[a-z_]+\}\}/y, ZW = /\u200b/g;
  const firstLine = (text) => { const s = String(text == null ? '' : text); const i = s.indexOf('\n'); return (i < 0 ? s : s.slice(0, i)).replace(/\r$/, ''); };
  const isFmt = (text) => firstLine(text) === MARK;

  /* Inline: separa o texto em pedaços de texto e marcas. Uma marca só vale se tiver par e se abrir antes de texto e fechar
     depois de texto (não de espaço). pos=true também guarda, para cada caractere, a posição de origem (usado na edição). */
  function scan(s, pos) {
    const toks = []; let buf = '', bp = pos ? [] : null, bg = pos ? [] : null, gid = 0;
    const flush = () => { if (buf) { toks.push({ s: buf, p: bp, g: bg }); buf = ''; bp = pos ? [] : null; bg = pos ? [] : null; } };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '{' && s[i + 1] === '{') { // variável: bloco atômico, entra como texto sem interpretar nada
        VAR.lastIndex = i; const vm = VAR.exec(s);
        if (vm) { gid++; for (let k = 0; k < vm[0].length; k++) { buf += vm[0][k]; if (bp) { bp.push(i + k); bg.push(gid); } } i += vm[0].length - 1; continue; }
      }
      if (c === '\\' && i + 1 < s.length && /[^A-Za-z0-9\s]/.test(s[i + 1])) { buf += s[i + 1]; if (bp) { bp.push(i); bg.push(0); } i++; continue; }
      if (c === '*' || c === '_') {
        let m = null;
        if (c === '*') m = s[i + 1] === '*' ? '**' : '*';
        else if (s[i + 1] === '_') { let j = i; while (s[j] === '_') j++; if (j - i >= 3) { for (let k = i; k < j; k++) { buf += '_'; if (bp) { bp.push(k); bg.push(0); } } i = j - 1; continue; } m = '__'; } /* linha de assinatura ____ é texto */
        if (m) {
          flush();
          const prev = i > 0 ? s[i - 1] : '', next = s[i + m.length] || '';
          toks.push({ m, open: !!next && !/\s/.test(next), close: !!prev && !/\s/.test(prev), lit: m });
          i += m.length - 1; continue;
        }
      }
      buf += c; if (bp) { bp.push(i); bg.push(0); }
    }
    flush();
    const open = { '**': -1, '*': -1, '__': -1 };
    toks.forEach((tk, idx) => {
      if (!tk.m) return;
      if (open[tk.m] >= 0 && tk.close) { toks[open[tk.m]].pair = true; tk.pair = true; open[tk.m] = -1; }
      else if (open[tk.m] < 0 && tk.open) open[tk.m] = idx;
    });
    return toks;
  }

  function inline(s) {
    const runs = []; let b = false, it = false, u = false;
    const push = (t) => {
      if (!t) return;
      const last = runs[runs.length - 1];
      if (last && last.b === b && last.i === it && last.u === u) last.t += t; else runs.push({ t, b, i: it, u });
    };
    scan(s, false).forEach((tk) => {
      if (!tk.m) push(tk.s.replace(ZW, ''));
      else if (!tk.pair) push(tk.lit);
      else if (tk.m === '**') b = !b; else if (tk.m === '*') it = !it; else u = !u;
    });
    return runs;
  }

  /* Um objeto por caractere visível: { c, b, i, u, p } (p = posição na origem). Base da edição de negrito/itálico/sublinhado. */
  function chars(s) {
    const out = []; let b = false, it = false, u = false;
    scan(s, true).forEach((tk) => {
      if (!tk.m) { for (let k = 0; k < tk.s.length; k++) out.push({ c: tk.s[k], b, i: it, u, p: tk.p[k], v: tk.g[k] }); }
      else if (!tk.pair) { for (let k = 0; k < tk.lit.length; k++) out.push({ c: tk.lit[k], b, i: it, u, p: -1 }); }
      else if (tk.m === '**') b = !b; else if (tk.m === '*') it = !it; else u = !u;
    });
    return out;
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
  const WS = /\s/;
  const PRE_RE = /^(::(?:centro|direita|justificado|esquerda):: ?)?(## |# |- |\d{1,4}\. )?/;
  const MK = { b: '**', i: '*', u: '__' };

  /* Reescreve uma linha a partir dos caracteres e das marcas de cada um. Marcas nunca abrem antes de espaço nem fecham depois dele. */
  function emit(ch, hasType, hasPre) {
    ['b', 'i', 'u'].forEach((f) => { // espaços nas pontas de um trecho marcado ficam fora da marca
      let k = 0;
      while (k < ch.length) {
        if (!ch[k][f]) { k++; continue; }
        let y = k; while (y < ch.length && ch[y][f]) y++;
        let x = k; while (x < y && WS.test(ch[x].c)) { ch[x][f] = false; x++; }
        let z = y; while (z > x && WS.test(ch[z - 1].c)) { ch[z - 1][f] = false; z--; }
        k = y;
      }
    });
    let out = ''; const on = { b: false, i: false, u: false }, st = [], en = [];
    ch.forEach((x, k) => {
      ['u', 'i', 'b'].forEach((f) => { if (on[f] && !x[f]) { out += MK[f]; on[f] = false; } });
      ['b', 'i', 'u'].forEach((f) => { if (!on[f] && x[f]) { out += MK[f]; on[f] = true; } });
      st[k] = out.length; out += !x.v && (x.c === '*' || x.c === '_' || x.c === '\\') ? '\\' + x.c : x.c; en[k] = out.length;
    });
    ['u', 'i', 'b'].forEach((f) => { if (on[f]) out += MK[f]; });
    // texto que, solto no começo da linha, viraria título, lista, alinhamento ou quebra de página: protege com barra
    let g = -1;
    if (!hasType && /^(## |# |- |---\s*$|\[\[)/.test(out)) g = 0;
    else if (!hasType && /^\d{1,4}\. /.test(out)) g = out.indexOf('.');
    else if (!hasPre && ALIGN_RE.test(out)) g = 0;
    if (g >= 0) { out = out.slice(0, g) + '\\' + out.slice(g); for (let k = 0; k < ch.length; k++) { if (st[k] >= g) st[k]++; if (en[k] >= g) en[k]++; } }
    return { out, st, en };
  }

  /* mark: '**', '*' ou '__'. Atua linha a partir da seleção (o parser é por linha), ignorando o prefixo de cada linha, linhas vazias,
     a linha do marcador, '---' e '[[assinaturas]]. Se todo o texto selecionado já tem a marca, remove; senão aplica em tudo.
     Sem seleção, atua na palavra sob o cursor (se não houver palavra, nada muda): nunca deixa um par vazio. */
  function toggleInline(value, s, e, mark) {
    const flag = mark === '**' ? 'b' : mark === '*' ? 'i' : 'u', lim = Math.max(s, e), plans = [];
    let pos = value.lastIndexOf('\n', s - 1) + 1;
    for (;;) {
      const nl = value.indexOf('\n', pos), end = nl < 0 ? value.length : nl;
      const raw = value.slice(pos, end), cr = raw.endsWith('\r') ? '\r' : '', text = cr ? raw.slice(0, -1) : raw;
      if (text !== MARK && text.trim() !== '---' && text.trim() !== '[[assinaturas]]' && text.trim()) {
        const pre = PRE_RE.exec(text.slice(0, 80))[0], rest = text.slice(pre.length), base = pos + pre.length;
        let a = Math.max(s, base) - base, z = Math.min(Math.max(e, s), pos + text.length) - base;
        if (s === e) { a = Math.min(Math.max(s - base, 0), rest.length); z = a; while (a > 0 && !WS.test(rest[a - 1])) a--; while (z < rest.length && !WS.test(rest[z])) z++; }
        if (a < z) {
          const ch = chars(rest); let sel = ch.filter((x) => x.p >= a && x.p < z);
          const gs = new Set(sel.filter((x) => x.v).map((x) => x.v)); // seleção que toca uma variável a inclui inteira (bloco indivisível)
          if (gs.size) sel = ch.filter((x) => (x.p >= a && x.p < z) || gs.has(x.v));
          if (sel.some((x) => !WS.test(x.c))) plans.push({ pos, end, cr, pre, ch, sel });
        }
      }
      if (nl < 0 || nl >= lim) break;
      pos = nl + 1;
    }
    if (!plans.length) return { value, s, e };
    const allHave = plans.every((p) => p.sel.filter((x) => !WS.test(x.c)).every((x) => x[flag]));
    let outV = '', last = 0, ns = -1, ne = -1;
    plans.forEach((p, n) => {
      p.sel.forEach((x) => { x[flag] = !allHave; });
      const r = emit(p.ch, /(## |# |- |\d{1,4}\. )$/.test(p.pre), p.pre !== '');
      outV += value.slice(last, p.pos) + p.pre; const at = outV.length;
      const idx = (x) => p.ch.indexOf(x), vis = p.sel.filter((x) => !WS.test(x.c));
      if (n === 0) ns = at + r.st[idx(vis[0])];
      if (n === plans.length - 1) ne = at + r.en[idx(vis[vis.length - 1])];
      outV += r.out + p.cr; last = p.end;
    });
    return { value: outV + value.slice(last), s: ns, e: ne };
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

  /* block: '---' (quebra de página) ou '[[assinaturas]]'. Põe o bloco sozinho numa linha, sem apagar texto:
     linha vazia sob o cursor é trocada pelo bloco; cursor no começo de uma linha com texto insere antes dela; em qualquer outro ponto, depois da linha.
     Se o texto ainda não usa formatação, acrescenta o marcador. O cursor termina no começo da linha seguinte. Bloco desconhecido: nada muda. */
  const BLOCKS = ['---', '[[assinaturas]]'];
  function insertBlock(value, s, e, block) {
    const v0 = String(value == null ? '' : value);
    if (BLOCKS.indexOf(block) < 0) return { value: v0, s, e };
    let v = v0, pos = Math.min(Math.max(s, e, 0), v0.length);
    if (!isFmt(v)) { v = MARK + '\n' + v; pos += MARK.length + 1; }
    const ls = pos > 0 ? v.lastIndexOf('\n', pos - 1) + 1 : 0;
    let le = v.indexOf('\n', pos); if (le < 0) le = v.length;
    const raw = v.slice(ls, le), cr = raw.endsWith('\r') ? '\r' : '', line = cr ? raw.slice(0, -1) : raw;
    const markLine = ls === 0 && line === MARK, last = le === v.length;
    let out, at;
    if (!markLine && !line.trim()) { out = v.slice(0, ls) + block + cr + (last ? '\n' : v.slice(le)); at = ls + block.length + cr.length + 1; }
    else if (!markLine && pos === ls) { out = v.slice(0, ls) + block + '\n' + v.slice(ls); at = ls + block.length + 1; }
    else { out = v.slice(0, le) + '\n' + block + (last ? '\n' : v.slice(le)); at = le + 1 + block.length + 1; }
    return { value: out, s: at, e: at };
  }

  /* Tira alinhamento, título, lista e negrito/itálico/sublinhado das linhas tocadas pela seleção (ou da linha do cursor), mantendo o texto
     e as variáveis. Ignora o marcador, linhas vazias, '---' e '[[assinaturas]]'. Linha que já está sem formatação fica exatamente como estava. */
  function clearFormat(value, s, e) {
    const v = String(value == null ? '' : value);
    if (!isFmt(v)) return { value: v, s, e };
    const a = Math.min(s, e), z = Math.max(s, e);
    const start = a > 0 ? v.lastIndexOf('\n', a - 1) + 1 : 0;
    let end = v.indexOf('\n', z > a && v[z - 1] === '\n' ? z - 1 : z); if (end < 0) end = v.length;
    const out = v.slice(start, end).split('\n').map((raw, k) => {
      const cr = raw.endsWith('\r') ? '\r' : '', l = cr ? raw.slice(0, -1) : raw;
      if ((start === 0 && k === 0 && l === MARK) || !l.trim() || l.trim() === '---' || l.trim() === '[[assinaturas]]') return raw;
      const p = prefix(l), ch = chars(p.rest);
      if (!p.align && p.type === 'p' && !ch.some((x) => x.b || x.i || x.u)) return raw;
      ch.forEach((x) => { x.b = false; x.i = false; x.u = false; });
      return emit(ch, false, false).out + cr;
    });
    const joined = out.join('\n');
    return { value: v.slice(0, start) + joined + v.slice(end), s: start, e: start + joined.length };
  }

  const api = { MARK, isFmt, parse, strip, render, ensure, toggleInline, setLine, insertBlock, clearFormat };
  if (typeof window !== 'undefined') window.DocMark = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
