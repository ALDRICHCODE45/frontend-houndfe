/* Board tools: theme toggle + demo interactions (static mock, no data). */
const tools = document.createElement('div');
tools.className = 'tools';
tools.innerHTML = '<button type="button" data-theme-toggle aria-pressed="false"><svg class="icon sm" aria-hidden="true"><use href="#i-sun"/></svg>Tema oscuro</button>';
document.body.prepend(tools);
tools.querySelector('[data-theme-toggle]').addEventListener('click', (e) => {
  const on = document.documentElement.classList.toggle('dark');
  e.currentTarget.setAttribute('aria-pressed', String(on));
});
const fmt = (n) => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
document.addEventListener('click', (e) => {
  const seg = e.target.closest('.seg button, [data-single] > .chip');
  if (seg) seg.parentElement.querySelectorAll(':scope > button').forEach((b) => b.setAttribute('aria-pressed', String(b === seg)));
  const chip = e.target.closest('.chips-multi > .chip');
  if (chip) chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'));
  const srow = e.target.closest('.srows > .srow:not([aria-disabled="true"])');
  if (srow) srow.parentElement.querySelectorAll('.srow').forEach((r) => {
    const on = r === srow; r.setAttribute('aria-selected', String(on));
    const ck = r.querySelector('.ck'); if (ck) ck.style.visibility = on ? 'visible' : 'hidden';
  });
  const rate = e.target.closest('.rates > .rate');
  if (rate) rate.parentElement.querySelectorAll('.rate').forEach((r) => {
    const on = r === rate; r.setAttribute('aria-selected', String(on));
    const ck = r.querySelector('.ck'); if (ck) ck.style.visibility = on ? 'visible' : 'hidden';
  });
  const card = e.target.closest('.ccards > .ccard:not(.off)');
  if (card) {
    card.parentElement.querySelectorAll('.ccard').forEach((c) => {
      const on = c === card; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on));
      const m = c.querySelector('.mark'); if (m) m.classList.toggle('on', on);
    });
    const dlg = card.closest('[data-adjust]');
    if (dlg) updateAdjust(dlg, card);
  }
  const disc = e.target.closest('[data-disclose]');
  if (disc) {
    const t = document.getElementById(disc.getAttribute('aria-controls'));
    const open = disc.getAttribute('aria-expanded') !== 'true';
    disc.setAttribute('aria-expanded', String(open));
    if (t) t.hidden = !open;
  }
});
/* «Ajustar cobro de envío»: before → after preview and the unchanged guard */
function updateAdjust(dlg, card) {
  const before = Number(dlg.dataset.before);
  const cost = Number(dlg.dataset.cost);
  const products = Number(dlg.dataset.products);
  const after = Number(card.dataset.charge);
  dlg.querySelector('[data-after-charge]').textContent = fmt(after);
  dlg.querySelector('[data-after-support]').textContent = fmt(cost - after);
  dlg.querySelector('[data-after-total]').textContent = fmt(products + after);
  const same = after === before;
  const save = dlg.querySelector('[data-save]');
  save.disabled = same;
  dlg.querySelector('[data-same]').hidden = !same;
}
/* «Cambiar precio · Manual»: live difference */
document.querySelectorAll('[data-live-price]').forEach((inp) => {
  const box = inp.closest('[data-price-box]');
  const base = Number(box.dataset.base);
  const qty = Number(box.dataset.qty);
  inp.addEventListener('input', () => {
    const v = Number(String(inp.value).replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(v) || !v) return;
    const d = v - base;
    box.querySelector('[data-diff]').textContent = fmt(d) + ' · ' + (d / base * 100).toFixed(1).replace('-', '−') + ' %';
    box.querySelector('[data-after]').textContent = fmt(v * qty);
  });
});
