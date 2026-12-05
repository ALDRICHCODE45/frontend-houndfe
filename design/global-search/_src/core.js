/* Board tools: theme toggle for the board chrome (frames keep their labelled theme) + demo interactions (static mock, no data). */
const tools = document.createElement('div');
tools.className = 'tools';
tools.innerHTML = '<button type="button" data-theme-toggle aria-pressed="false"><svg class="icon sm" aria-hidden="true"><use href="#i-moon"/></svg>Tablero oscuro</button>';
document.body.prepend(tools);
tools.querySelector('[data-theme-toggle]').addEventListener('click', (e) => {
  const on = document.documentElement.classList.toggle('dark');
  e.currentTarget.setAttribute('aria-pressed', String(on));
});
document.addEventListener('click', (e) => {
  const chip = e.target.closest('.gs-scope > .chip, .ph-chips > .chip, .seg > button');
  if (chip) chip.parentElement.querySelectorAll(':scope > button').forEach((b) => b.setAttribute('aria-pressed', String(b === chip)));
  const tab = e.target.closest('.gs-tabs > .gs-tab');
  if (tab) tab.parentElement.querySelectorAll('.gs-tab').forEach((b) => b.setAttribute('aria-selected', String(b === tab)));
  const opt = e.target.closest('.gs-r[role="option"], .gs-trow[role="option"]');
  if (opt && !e.target.closest('button')) {
    const list = opt.closest('[role="listbox"]');
    if (list) list.querySelectorAll('[role="option"]').forEach((r) => { const on = r === opt; r.classList.toggle('on', on); r.setAttribute('aria-selected', String(on)); });
    const box = opt.closest('.gs')?.querySelector('[role="combobox"]');
    if (box && opt.id) box.setAttribute('aria-activedescendant', opt.id);
  }
});
