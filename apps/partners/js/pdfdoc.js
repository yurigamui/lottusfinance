/* Lottus — gerador de PDF dos documentos (boletim, termo de emissão, contratos) com campos e selos de assinatura.
   Texto com marcação simples:  # título · ## cláusula · @@ faixa de seção · || rótulos | de tabela · | valores | da tabela
   >> linha centralizada · >>> centralizada em negrito · --- quebra de página · [[assinaturas]] posição da página de assinaturas */
(function () {
  'use strict';
  const { PDFDocument, StandardFonts, rgb, PageSizes } = window.PDFLib || {};
  const C = { ink: rgb(0.169, 0.137, 0.129), muted: rgb(0.42, 0.376, 0.353), faint: rgb(0.604, 0.561, 0.533), line: rgb(0.851, 0.827, 0.796), field: rgb(0.918, 0.902, 0.875),
    soft: rgb(0.98, 0.973, 0.957), rosa: rgb(0.78, 0.188, 0.325), rosaTint: rgb(0.973, 0.882, 0.902), ok: rgb(0.18, 0.478, 0.341), okTint: rgb(0.89, 0.945, 0.918), white: rgb(1, 1, 1) };
  const W1252 = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  const MAP = { '●': '•', '○': 'o', '☒': 'X', '☑': 'X', '☐': ' ', '≥': '>=', '≤': '<=', '→': '->', '←': '<-', '✓': 'v', ' ': ' ', '\t': '    ', '​': '', ' ': ' ', ' ': ' ' };
  const clean = (s) => String(s == null ? '' : s).replace(/[^\x20-\x7E\xA0-\xFF]/g, (c) => (MAP[c] !== undefined ? MAP[c] : W1252.includes(c) ? c : c === '\n' ? ' ' : '?'));

  function fmtDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso); if (isNaN(d)) return '';
    const p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
    return p.replace(',', ' às');
  }

  const LOGO_B64 = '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';
  const logoBytes = () => Uint8Array.from(atob(LOGO_B64), (c) => c.charCodeAt(0));

  async function build(o) {
    const pdf = await PDFDocument.create();
    let LG = null; try { LG = await pdf.embedPng(o.logo || logoBytes()); } catch (_) { LG = null; }
    pdf.setTitle(o.title || 'Documento'); pdf.setCreator('Lottus Partners'); pdf.setProducer('Lottus Partners');
    const F = await pdf.embedFont(StandardFonts.Helvetica), FB = await pdf.embedFont(StandardFonts.HelveticaBold), FI = await pdf.embedFont(StandardFonts.HelveticaOblique);
    const DM = (typeof window !== 'undefined' && window.DocMark) || null;
    const bodyText = String(o.text || '').replace(/,\s*CEP\s*[\d.\-]+(?=,)/gi, '');
    const useFmt = !!(DM && DM.isFmt(bodyText));
    const FBI = useFmt ? await pdf.embedFont(StandardFonts.HelveticaBoldOblique) : null;
    const [PW, PH] = PageSizes.A4, ML = 62, MR = 62, MT = 84, MB = 64, CW = PW - ML - MR;
    const pages = []; let page, y;
    const newPage = () => { page = pdf.addPage([PW, PH]); pages.push(page); y = PH - MT; };
    const ensure = (h) => { if (y - h < MB) newPage(); };
    const wid = (t, f, s) => f.widthOfTextAtSize(t, s);
    const wrap = (text, f, s, w) => {
      const out = []; let cur = '';
      clean(text).split(/ +/).forEach((word) => {
        if (!word) return;
        const t = cur ? cur + ' ' + word : word;
        if (wid(t, f, s) <= w) { cur = t; return; }
        if (cur) out.push(cur);
        if (wid(word, f, s) > w) { let part = ''; for (const ch of word) { if (wid(part + ch, f, s) > w) { out.push(part); part = ch; } else part += ch; } cur = part; } else cur = word;
      });
      if (cur) out.push(cur);
      return out.length ? out : [''];
    };
    const txt = (t, x, yy, f, s, color) => { const c = clean(t); if (c) page.drawText(c, { x, y: yy, font: f, size: s, color: color || C.ink }); };
    const justified = (line, x, yy, f, s, w) => {
      const words = line.split(' '); if (words.length < 2) { txt(line, x, yy, f, s); return; }
      const total = words.reduce((a, t) => a + wid(t, f, s), 0), gap = (w - total) / (words.length - 1);
      if (gap > s * 1.6) { txt(line, x, yy, f, s); return; }
      let cx = x; words.forEach((t) => { txt(t, cx, yy, f, s); cx += wid(t, f, s) + gap; });
    };

    function para(text, { size = 10, font = F, indent = 0, color = C.ink, align = 'left', gapAfter = 5, lh = 1.42 } = {}) {
      const w = CW - indent, lines = wrap(text, font, size, w), step = size * lh;
      lines.forEach((ln, i) => {
        ensure(step);
        y -= step;
        const last = i === lines.length - 1;
        if (align === 'center') txt(ln, ML + (CW - wid(clean(ln), font, size)) / 2, y, font, size, color);
        else if (align === 'justify' && !last && font === F) justified(clean(ln), ML + indent, y, font, size, w);
        else txt(ln, ML + indent, y, font, size, color);
      });
      y -= gapAfter;
    }

    function bar(text) {
      ensure(40); y -= 6;
      page.drawRectangle({ x: ML, y: y - 18, width: CW, height: 18, color: C.ink });
      txt(String(text).toUpperCase(), ML + 8, y - 12.5, FB, 8, C.white); y -= 18;
    }
    function row(cells, label) {
      const tot = cells.reduce((a, c) => a + c.w, 0), pad = 6, size = label ? 7 : 9.5, f = label ? FB : F;
      const cw = cells.map((c) => (c.w / tot) * CW);
      const lines = cells.map((c, i) => wrap(label ? String(c.t).toUpperCase() : c.t || ' ', f, size, cw[i] - pad * 2));
      const lh = size * 1.35, h = Math.max(...lines.map((l) => l.length)) * lh + (label ? 6 : 10);
      ensure(h + 1);
      let x = ML;
      cells.forEach((c, i) => {
        page.drawRectangle({ x, y: y - h, width: cw[i], height: h, color: label ? C.field : C.white, borderColor: C.line, borderWidth: 0.6 });
        lines[i].forEach((ln, k) => txt(ln, x + pad, y - (label ? 9.5 : 13) - k * lh, f, size, label ? C.muted : C.ink));
        x += cw[i];
      });
      y -= h;
    }
    const parseCells = (s) => s.replace(/^\|+\s*/, '').replace(/\s*\|\s*$/, '').split('|').map((c) => { const m = /\s*\*(\d+(?:\.\d+)?)\s*$/.exec(c); return { t: c.replace(/\s*\*\d+(?:\.\d+)?\s*$/, '').trim(), w: m ? parseFloat(m[1]) : 1 }; });

    /* ---------- campos de assinatura ---------- */
    function sigBox(x, top, w, h, s) {
      const signed = s.status === 'signed', acc = signed ? C.ok : s.highlight ? C.rosa : C.line;
      page.drawRectangle({ x, y: top - h, width: w, height: h, color: signed ? C.white : C.soft, borderColor: C.line, borderWidth: 0.8 });
      page.drawRectangle({ x, y: top - h, width: 4, height: h, color: acc });
      txt(String(s.role || 'Signatário').toUpperCase(), x + 16, top - 15, FB, 6.8, signed ? C.ok : C.muted);
      if (signed) {
        const tw = w - 16 - 74, nm = clean(s.name); let sz = 17; while (sz > 8 && wid(nm, FI, sz) > tw) sz -= 1;
        txt(nm, x + 16, top - 38, FI, sz, C.ink);
        page.drawLine({ start: { x: x + 16, y: top - 46 }, end: { x: x + 16 + tw, y: top - 46 }, thickness: 0.5, color: C.line });
        txt(clean(s.doc || ''), x + 16, top - 59, F, 7.5, C.ink);
        txt('Assinado em ' + fmtDateTime(s.signed_at), x + 16, top - 69, F, 7.5, C.muted);
        if (s.hash) txt('Autenticação ' + String(s.hash).slice(0, 16), x + 16, top - 79, F, 6.5, C.faint);
        const cx = x + w - 38, cy = top - 46;
        page.drawCircle({ x: cx, y: cy, size: 25, borderColor: C.ok, borderWidth: 1.4 });
        page.drawCircle({ x: cx, y: cy, size: 21, borderColor: C.ok, borderWidth: 0.4 });
        page.drawLine({ start: { x: cx - 10, y: cy + 1 }, end: { x: cx - 3, y: cy - 7 }, thickness: 2.6, color: C.ok });
        page.drawLine({ start: { x: cx - 3, y: cy - 7 }, end: { x: cx + 11, y: cy + 9 }, thickness: 2.6, color: C.ok });
      } else {
        const tag = s.highlight ? 'ASSINE AQUI' : 'AGUARDANDO';
        const tw = wid(tag, FB, 7) + 14;
        page.drawRectangle({ x: x + 16, y: top - 42, width: tw, height: 16, color: s.highlight ? C.rosa : C.field });
        txt(tag, x + 23, top - 37, FB, 7, s.highlight ? C.white : C.muted);
        page.drawLine({ start: { x: x + 16, y: top - 52 }, end: { x: x + w - 12, y: top - 52 }, thickness: 0.5, color: C.line });
        txt(clean(s.name).slice(0, 48), x + 16, top - 65, FB, 8.5, C.ink);
        txt(clean(s.doc || s.email || ''), x + 16, top - 76, F, 7.5, C.muted);
      }
    }
    function sigPage(inline) {
      const list = o.signers || []; if (!list.length) return;
      if (inline) { ensure(150); y -= 8; } else newPage();
      para(inline ? 'Assinaturas' : 'Página de assinaturas', { size: inline ? 11 : 13, font: FB, gapAfter: 4 });
      if (!inline) para(String(o.title || ''), { size: 8.5, color: C.muted, gapAfter: 14 }); else y -= 6;
      const bw = (CW - 14) / 2, bh = 92; let col = 0;
      list.forEach((s) => {
        if (col === 0) ensure(bh + 12);
        sigBox(ML + col * (bw + 14), y, bw, bh, s);
        if (col === 1) { y -= bh + 12; col = 0; } else col = 1;
      });
      if (col === 1) y -= bh + 12;
      y -= 6;
      para('Documento assinado eletronicamente nos termos do art. 10, § 2º, da MP nº 2.200-2/2001. Cada assinatura registra o CPF, a data e hora, o IP e o aparelho de quem assinou, e vale como prova da sua anuência a este documento.', { size: 7.5, color: C.muted });
    }

    /* ---------- corpo ---------- */
    newPage();
    let sigDone = false, lastCells = null;
    /* Texto com formatação (começa com %%fmt1%%): runs em Helvetica regular/negrito/itálico, sublinhado, alinhamento, títulos e listas */
    function fmtBody(blocks) {
      const pick = (r, force) => { const b = force || r.b; return b && r.i ? FBI : b ? FB : r.i ? FI : F; };
      const words = (runs, size, force) => {
        const out = []; let cur = null;
        const endWord = (sp) => { if (cur) { cur.sp = sp; out.push(cur); cur = null; } else if (out.length) out[out.length - 1].sp += sp; };
        runs.forEach((r) => {
          const f = pick(r, force), t = clean(r.t);
          let buf = '';
          const flush = () => { if (!buf) return; if (!cur) cur = { pieces: [], w: 0, sp: 0 }; const w = wid(buf, f, size); cur.pieces.push({ t: buf, f, u: r.u, w }); cur.w += w; buf = ''; };
          for (const ch of t) { if (ch === ' ') { flush(); endWord(wid(' ', f, size)); } else buf += ch; }
          flush();
        });
        if (cur) { cur.sp = 0; out.push(cur); }
        return out;
      };
      const splitWord = (wd, size, avail) => {
        if (wd.w <= avail) return [wd];
        const parts = []; let cur = { pieces: [], w: 0, sp: 0 };
        wd.pieces.forEach((pc) => {
          let buf = '';
          const flush = () => { if (!buf) return; const w = wid(buf, pc.f, size); cur.pieces.push({ t: buf, f: pc.f, u: pc.u, w }); cur.w += w; buf = ''; };
          for (const ch of pc.t) {
            if (cur.w + wid(buf + ch, pc.f, size) > avail && (buf || cur.pieces.length)) { flush(); parts.push(cur); cur = { pieces: [], w: 0, sp: 0 }; }
            buf += ch;
          }
          flush();
        });
        if (cur.pieces.length) { cur.sp = wd.sp; parts.push(cur); }
        return parts;
      };
      function fpara(runs, { size = 10, force = false, indent = 0, align = 'left', gapAfter = 5, lh = 1.42, marker = '' } = {}) {
        const avail = CW - indent, step = size * lh, lines = []; let line = [], lw = 0;
        words(runs, size, force).flatMap((wd) => splitWord(wd, size, avail)).forEach((wd) => {
          const add = line.length ? line[line.length - 1].sp + wd.w : wd.w;
          if (line.length && lw + add > avail) { lines.push(line); line = [wd]; lw = wd.w; } else { line.push(wd); lw += add; }
        });
        if (line.length) lines.push(line);
        if (!lines.length) lines.push([]);
        lines.forEach((ln, li) => {
          ensure(step); y -= step;
          if (li === 0 && marker) txt(marker, ML + indent - (marker === '•' ? 14 : 20), y, F, size);
          const nat = ln.reduce((a, wd, k) => a + wd.w + (k < ln.length - 1 ? wd.sp : 0), 0);
          let x = ML + indent, extra = 0;
          if (align === 'center') x += (avail - nat) / 2;
          else if (align === 'right') x += avail - nat;
          else if (align === 'justify' && li < lines.length - 1 && ln.length > 1) { const g = (avail - nat) / (ln.length - 1); if (g <= size) extra = g; }
          ln.forEach((wd, k) => {
            wd.pieces.forEach((pc) => {
              txt(pc.t, x, y, pc.f, size);
              if (pc.u) page.drawLine({ start: { x, y: y - size * 0.14 }, end: { x: x + pc.w, y: y - size * 0.14 }, thickness: Math.max(0.4, size * 0.05), color: C.ink });
              x += pc.w;
            });
            if (k < ln.length - 1) {
              const gap = wd.sp + extra, nx = ln[k + 1], lastP = wd.pieces[wd.pieces.length - 1], firstP = nx.pieces[0];
              if (lastP.u && firstP.u) page.drawLine({ start: { x, y: y - size * 0.14 }, end: { x: x + gap, y: y - size * 0.14 }, thickness: Math.max(0.4, size * 0.05), color: C.ink });
              x += gap;
            }
          });
        });
        y -= gapAfter;
      }
      blocks.forEach((b) => {
        if (b.type === 'pb') { newPage(); return; }
        if (b.type === 'sig') { sigPage(o.inlineSign !== false && pages.length > 0 && y < PH - MT - 40); sigDone = true; return; }
        if (!b.runs.length) { y -= 5; return; }
        const al = b.align || 'left';
        if (b.type === 'h1') fpara(b.runs, { size: 13, force: true, align: al, gapAfter: 8, lh: 1.3 });
        else if (b.type === 'h2') { y -= 5; fpara(b.runs, { size: 10.5, force: true, align: al, gapAfter: 4 }); }
        else if (b.type === 'li') fpara(b.runs, { indent: 22, align: al, gapAfter: 3, marker: '•' });
        else if (b.type === 'ol') fpara(b.runs, { indent: 22, align: al, gapAfter: 3, marker: b.n + '.' });
        else fpara(b.runs, { align: al });
      });
    }
    if (useFmt) fmtBody(DM.parse(bodyText)); else
    bodyText.split('\n').forEach((raw) => {
      const ln = raw.replace(/\s+$/, '');
      if (!ln.trim()) { y -= 5; return; }
      if (ln.trim() === '---') { newPage(); return; }
      if (ln.trim() === '[[assinaturas]]') { sigPage(o.inlineSign !== false && pages.length > 0 && y < PH - MT - 40); sigDone = true; return; }
      let m;
      if ((m = /^# (.+)$/.exec(ln))) { para(m[1], { size: 13, font: FB, align: 'center', gapAfter: 8, lh: 1.3 }); return; }
      if ((m = /^## (.+)$/.exec(ln))) { y -= 5; para(m[1], { size: 10.5, font: FB, gapAfter: 4 }); return; }
      if ((m = /^@@ (.+)$/.exec(ln))) { bar(m[1]); return; }
      if (/^\|\|/.test(ln)) { lastCells = parseCells(ln); row(lastCells, true); return; }
      if (/^\|/.test(ln)) { const cs = parseCells(ln); if (lastCells && lastCells.length === cs.length && cs.every((c) => c.w === 1)) cs.forEach((c, i) => { c.w = lastCells[i].w; }); row(cs, false); return; }
      if ((m = /^>>> (.+)$/.exec(ln))) { para(m[1], { size: 10.5, font: FB, align: 'center', gapAfter: 6 }); return; }
      if ((m = /^>> (.*)$/.exec(ln))) { para(m[1], { size: 10, align: 'center', gapAfter: 6 }); return; }
      if ((m = /^\s*[-•●] (.+)$/.exec(ln))) { ensure(14); const yy = y - 13; txt('•', ML + 8, yy, F, 10); const cur = y; y = cur; para(m[1], { indent: 22, align: 'justify', gapAfter: 3 }); return; }
      const ind = /^\s{3,}/.test(raw) ? 16 : 0;
      para(ln.trim(), { align: 'justify', indent: ind });
    });
    if (!sigDone) sigPage();

    /* ---------- cabeçalho e rodapé ---------- */
    const sg = (typeof window !== 'undefined' && window.LOTTUS_CONFIG && window.LOTTUS_CONFIG.signUrl) || '';
    const vurl = o.verifyUrl || (sg ? sg.replace(/^https?:\/\//, '').replace(/\/$/, '') + '/verificar.html' : (typeof location !== 'undefined' && location.origin && /^https?:/.test(location.origin) ? location.origin.replace(/^https?:\/\//, '') + '/verificar.html' : ''));
    const n = pages.length, short = clean(o.shortTitle || o.title || '').slice(0, 86);
    pages.forEach((p, i) => {
      if (LG) { const lh = 17, lw = lh * LG.width / LG.height; p.drawImage(LG, { x: ML, y: PH - 46, width: lw, height: lh }); }
      else { p.drawText('lottus', { x: ML, y: PH - 40, font: FB, size: 13, color: C.ink }); p.drawCircle({ x: ML + wid('lottus', FB, 13) + 3.5, y: PH - 38.5, size: 1.9, color: C.rosa }); }
      const sw = wid(short, F, 7.5); p.drawText(short, { x: PW - MR - sw, y: PH - 39.5, font: F, size: 7.5, color: C.muted });
      p.drawLine({ start: { x: ML, y: PH - 52 }, end: { x: PW - MR, y: PH - 52 }, thickness: 0.6, color: C.line });
      p.drawLine({ start: { x: ML, y: 46 }, end: { x: PW - MR, y: 46 }, thickness: 0.6, color: C.line });
      if (o.code) p.drawText(clean('Código do documento: ' + o.code + (vurl ? '  ·  Verifique em ' + vurl : '')), { x: ML, y: 32, font: F, size: 6.5, color: C.faint });
      const pg = `Página ${i + 1} de ${n}`; p.drawText(pg, { x: PW - MR - wid(pg, F, 7.5), y: 32, font: F, size: 7.5, color: C.muted });
    });
    return pdf.save();
  }

  const toB64 = (bytes) => { let s = ''; const ch = 0x8000; for (let i = 0; i < bytes.length; i += ch) s += String.fromCharCode.apply(null, bytes.subarray(i, i + ch)); return btoa(s); };
  const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const maskCpf = (c) => { const d = String(c || '').replace(/\D/g, ''); return d.length === 11 ? `CPF ***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : d ? `Doc. ${d.slice(0, 2)}…` : ''; };
  window.LottusPdf = { build, toB64, fromB64, maskCpf, fmtDateTime };
})();
