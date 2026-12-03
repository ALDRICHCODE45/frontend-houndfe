/* Board tools: theme toggle. Click-to-select on rate rows, chips, segments and radio cards (demo only). */
const tools = document.createElement('div');
tools.className = 'tools';
tools.innerHTML = '<button type="button" data-theme-toggle aria-pressed="false"><svg class="icon sm" aria-hidden="true"><use href="#i-sun"/></svg>Tema oscuro</button>';
document.body.prepend(tools);
tools.querySelector('[data-theme-toggle]').addEventListener('click', (e) => {
  const on = document.documentElement.classList.toggle('dark');
  e.currentTarget.setAttribute('aria-pressed', String(on));
});
document.addEventListener('click', (e) => {
  const row = e.target.closest('tr.opt-row');
  if (row) {
    row.closest('tbody').querySelectorAll('tr.opt-row').forEach((r) => {
      r.classList.toggle('sel', r === row);
      r.setAttribute('aria-selected', String(r === row));
      const m = r.querySelector('.mark'); if (m) m.classList.toggle('on', r === row);
    });
  }
  const seg = e.target.closest('.seg button, [data-single] > .chip');
  if (seg) seg.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === seg)));
  const chip = e.target.closest('.chips:not([data-single]) > .chip');
  if (chip) chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'));
  const card = e.target.closest('.rcards > .rcard:not(.off)');
  if (card) card.parentElement.querySelectorAll('.rcard').forEach((c) => {
    c.classList.toggle('on', c === card);
    c.setAttribute('aria-checked', String(c === card));
    const m = c.querySelector('.mark'); if (m) m.classList.toggle('on', c === card);
  });
});
