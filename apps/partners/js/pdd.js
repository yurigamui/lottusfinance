/* Lottus Partners — Configurações › PDD: percentual de provisão por faixa de dias de atraso (a PDD é lançada pelo evento da regra "PDD" em Contabilidade › Regras) */
(function () {
  'use strict';
  const B = window.BO;
  const { rpc, esc, brl, run, toast } = B;
  const pctIn = (v) => (v == null ? '' : String(Number(v)).replace('.', ','));
  const pctOut = (s) => { const t = String(s ?? '').trim().replace(',', '.'); return t === '' ? null : Number(t); };

  async function pane(host, adm) {
    const d = await rpc('partner_pdd_get');
    let bands = d.bands.map((b) => ({ to: b.to_days == null ? null : Number(b.to_days), pct: Number(b.pct) }));
    const exp = d.exposure || [];
    const draw = () => {
      let from = 1;
      const rows = bands.map((b, i) => {
        const last = i === bands.length - 1, f = from; from = (b.to == null ? f : b.to) + 1;
        const x = d.custom && exp[i] && exp[i].from_days === f ? exp[i] : null;
        return `<tr data-i="${i}"><td class="nowrap">${f}</td>
          <td>${last ? '<span class="muted">em diante</span>' : `<input class="input sm xs" name="to" inputmode="numeric" value="${b.to ?? ''}" aria-label="Até quantos dias de atraso" ${adm ? '' : 'disabled'}>`}</td>
          <td>${B.affix(`<input class="input sm xs" name="pct" inputmode="decimal" value="${pctIn(b.pct)}" aria-label="Percentual de PDD" ${adm ? '' : 'disabled'}>`, { suf: '%' })}</td>
          <td class="num">${x ? esc(brl(x.amount)) + `<span class="small muted"> · ${x.count} ${x.count === 1 ? 'parcela' : 'parcelas'}</span>` : '<span class="muted">—</span>'}</td>
          <td class="num">${x ? esc(brl(x.provision)) : '<span class="muted">—</span>'}</td>
          <td class="num">${adm && bands.length > 1 ? `<button class="btn ghost sm" type="button" data-rm="${i}" aria-label="Remover faixa">Remover</button>` : ''}</td></tr>`;
      }).join('');
      const tot = d.custom ? exp.reduce((a, x) => ({ amount: a.amount + Number(x.amount), provision: a.provision + Number(x.provision) }), { amount: 0, provision: 0 }) : null;
      host.innerHTML = `<form class="card stack" id="pdd" novalidate>
        <div><h2>PDD — provisão para devedores duvidosos</h2>
        <p class="u-m4t small muted">Defina o percentual de provisão para cada faixa de dias de atraso depois do vencimento. Todo fim de mês o sistema aplica o percentual sobre as parcelas vencidas e em aberto e lança a variação da provisão.</p></div>
        ${d.custom ? '' : '<div class="note-box small">Os percentuais ainda não foram definidos: todas as faixas estão em 0% e nada é provisionado. Ajuste e salve.</div>'}
        <div class="table-wrap"><table class="pol"><thead><tr><th>De (dias)</th><th>Até (dias)</th><th>% de PDD</th><th class="num">Em aberto hoje</th><th class="num">PDD hoje</th><th></th></tr></thead>
          <tbody>${rows}</tbody>${tot ? `<tfoot><tr><td colspan="3"><b>Total</b></td><td class="num"><b>${esc(brl(tot.amount))}</b></td><td class="num"><b>${esc(brl(tot.provision))}</b></td><td></td></tr></tfoot>` : ''}</table></div>
        <div class="error-box" id="pdd-err" hidden role="alert"></div>
        <p class="small muted u-m0">Para lançar na contabilidade, escolha o evento da PDD em <a href="#/config/contabilidade">Contabilidade › Regras</a>, na seção de cada tipo de operação. Sem o evento, a PDD é só calculada, não lançada.</p>
        ${adm ? '<div class="save-bar" style="gap:12px"><button class="btn secondary" type="button" id="add">+ Adicionar faixa</button><button class="btn" type="submit">Salvar PDD</button></div>' : ''}
      </form>`;
      const f = host.querySelector('#pdd'), err = f.querySelector('#pdd-err');
      const showErr = (m) => { err.hidden = !m; err.textContent = m || ''; };
      const read = () => { f.querySelectorAll('tbody tr').forEach((tr) => { const i = Number(tr.dataset.i), t = tr.querySelector('[name=to]'); if (t) bands[i].to = t.value.trim() === '' ? null : Number(t.value.replace(/\D/g, '')); bands[i].pct = pctOut(tr.querySelector('[name=pct]').value); }); };
      f.querySelectorAll('[name=to]').forEach((i) => i.addEventListener('change', () => { read(); let fr = 1; f.querySelectorAll('tbody tr').forEach((tr, k) => { tr.firstElementChild.textContent = fr; fr = (bands[k].to == null ? fr : bands[k].to) + 1; }); }));
      f.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { read(); const i = Number(b.dataset.rm); const wasLast = i === bands.length - 1; bands.splice(i, 1); if (wasLast) bands[bands.length - 1].to = null; draw(); }));
      const add = f.querySelector('#add');
      if (add) add.onclick = () => {
        read(); if (bands.length >= 20) return showErr('No máximo 20 faixas.');
        let from = 1; bands.slice(0, -1).forEach((b) => { from = (b.to || from) + 1; });
        const last = bands[bands.length - 1]; last.to = from + 29; bands.push({ to: null, pct: last.pct }); draw();
      };
      f.onsubmit = async (e) => {
        e.preventDefault(); read(); showErr('');
        let from = 1;
        for (let i = 0; i < bands.length; i++) {
          const b = bands[i], last = i === bands.length - 1;
          if (b.pct == null || !(b.pct >= 0 && b.pct <= 100)) return showErr(`Faixa a partir de ${from} dias: o percentual precisa estar entre 0 e 100.`);
          if (!last) { if (b.to == null || b.to < from) return showErr(`Faixa a partir de ${from} dias: "Até" precisa ser ${from} ou mais.`); from = b.to + 1; }
        }
        try {
          const out = []; let s0 = 1; bands.forEach((b) => { out.push({ from_days: s0, to_days: b.to, pct: b.pct }); s0 = (b.to == null ? s0 : b.to) + 1; });
          await run(f.querySelector('[type=submit]'), () => rpc('partner_pdd_save', { p: { bands: out } }), 'PDD salva');
          pane(host, adm);
        } catch (er) { showErr(B.message(er)); }
      };
    };
    draw();
  }
  B.pdd = { pane };
})();
