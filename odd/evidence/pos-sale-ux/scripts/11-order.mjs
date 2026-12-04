// B: «Pasar a pedido» with a customer with address. Delivery methods, Paquetería quotes, support breakdown,
// adjust modal (open/preview/cancel), package change, back to sale. NEVER «Cobrar pedido».
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(3500)
const out = {}
const FORBIDDEN = /Cobrar pedido|Comprar gu[ií]a|Confirmar cobro|Cancelar gu[ií]a/i
async function safeClick(locator) {
  const t = (await locator.innerText().catch(() => '')) + ' ' + ((await locator.getAttribute('aria-label').catch(() => '')) || '')
  if (FORBIDDEN.test(t)) throw new Error('refused forbidden click: ' + t)
  await locator.click()
}
// customer with address
if (!(await page.locator('[data-testid="unassign-customer-trigger"]').count())) {
  await page.locator('[data-testid="assign-customer-trigger"]').click(); await page.waitForTimeout(1000)
  await page.locator('[role="dialog"] input').first().fill('Bruno'); await page.waitForTimeout(1500)
  await page.locator('[role="dialog"]').getByText(/Carmen Prueba/).first().click(); await page.waitForTimeout(2000)
  await page.locator('[role="dialog"]').getByText(/Álvaro Obregón/).first().click(); await page.waitForTimeout(2500)
}
out.footer = (await page.locator('[data-testid="cart-footer"]').innerText()).replace(/\n+/g, ' | ')
await safeClick(page.locator('[data-testid="sale-to-order-trigger"]')); await page.waitForTimeout(3000)
await shot(page, 'B-order-initial-1920x1080')
out.orderText = (await page.locator('body').innerText()).slice(0, 2500).replace(/\n+/g, ' | ')
// delivery method controls
out.methods = await page.evaluate(() => [...document.querySelectorAll('[role="radio"], [role="tab"], button[aria-pressed], [role="radiogroup"] *')].filter((e) => /Recoger|Paqueter|Reparto|Domicilio|Entrega|Env/i.test(e.innerText || '')).map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName} role=${e.getAttribute('role')} pressed=${e.getAttribute('aria-pressed')} checked=${e.getAttribute('aria-checked')} "${e.innerText.trim().replace(/\n/g, ' ')}" ${Math.round(r.width)}x${Math.round(r.height)}` }).slice(0, 12))
for (const m of ['Recoger en tienda', 'Reparto', 'Paquetería']) {
  const loc = page.getByRole('radio', { name: new RegExp(m) }).or(page.getByRole('button', { name: new RegExp('^' + m) })).or(page.getByRole('tab', { name: new RegExp(m) })).first()
  if (!(await loc.count())) { out['method:' + m] = 'not found'; continue }
  await safeClick(loc); await page.waitForTimeout(3500)
  out['method:' + m] = (await page.locator('body').innerText()).match(/(Entrega[\s\S]{0,600})/)?.[1]?.replace(/\n+/g, ' | ').slice(0, 600)
  await shot(page, `B-method-${m.replace(/[^a-z]/gi, '')}-1920x1080`)
}
// Paquetería quote table
const table = page.locator('[aria-label="Tarifas de envío"]').first()
out.tableExists = await table.count()
if (out.tableExists) {
  for (const name of ['1920x1080', '1366x768', '3440x1440', '390x844']) {
    await page.setViewportSize(VIEWPORTS[name]); await page.waitForTimeout(1500)
    out['table:' + name] = await table.evaluate((t) => {
      const r = t.getBoundingClientRect(); const p = t.parentElement
      const heads = [...t.querySelectorAll('th, [role="columnheader"]')].map((h) => `${h.innerText.trim()}:${Math.round(h.getBoundingClientRect().width)}`)
      const pagaCells = [...t.querySelectorAll('td, [role="cell"]')].filter((c) => /\$/.test(c.innerText)).slice(0, 3).map((c) => { const b = c.getBoundingClientRect(); return `${c.innerText.trim().replace(/\n/g, ' ')} @${Math.round(b.right)}` })
      let sc = t; let scroller = null
      while (sc && sc !== document.body) { if (sc.scrollWidth > sc.clientWidth + 2 && getComputedStyle(sc).overflowX !== 'visible') { scroller = `${sc.className.toString().slice(0, 40)} sw=${sc.scrollWidth} cw=${sc.clientWidth}`; break } sc = sc.parentElement }
      return { w: Math.round(r.width), right: Math.round(r.right), vw: innerWidth, rows: t.querySelectorAll('tbody tr, [role="row"]').length, heads, pagaCells, scroller, docOverflowX: document.documentElement.scrollWidth > innerWidth }
    })
    await shot(page, `B-paqueteria-${name}`)
    await table.screenshot({ path: `odd/evidence/pos-sale-ux/shots/B-rate-table-${name}.png` }).catch(() => {})
  }
  await page.setViewportSize(VIEWPORTS['1920x1080']); await page.waitForTimeout(1000)
}
// «Por qué este apoyo» / support breakdown
const why = page.getByText(/Por qu[eé] este apoyo/).first()
if (await why.count()) { await safeClick(why); await page.waitForTimeout(1000); out.why = (await page.locator('[role="dialog"], [role="tooltip"], [data-state="open"]').allInnerTexts()).join(' || ').slice(0, 800); await shot(page, 'B-why-support-1920x1080'); await page.keyboard.press('Escape') }
else out.why = 'not found'
// upsell chip
out.upsell = await page.evaluate(() => { const el = [...document.querySelectorAll('*')].find((e) => /Te faltan/.test(e.innerText || '') && e.children.length < 3); if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { text: el.innerText, w: Math.round(r.width), sw: el.scrollWidth, cw: el.clientWidth, overflow: cs.overflow, ws: cs.whiteSpace, textOverflow: cs.textOverflow } })
// Ajustar cobro
const adj = page.getByRole('button', { name: /Ajustar cobro/ }).first()
out.adjustBtn = await adj.evaluate((e) => { const r = e.getBoundingClientRect(); return `"${e.innerText}" [${e.getAttribute('aria-label')}] ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.x)},${Math.round(r.y)}` }).catch(() => 'not found')
if (await adj.count()) {
  await safeClick(adj); await page.waitForTimeout(1200)
  out.adjust = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop(); return d ? { modal: true, text: d.innerText.slice(0, 900).replace(/\n+/g, ' | '), radios: d.querySelectorAll('[role="radio"],input[type=radio]').length, checks: d.querySelectorAll('[role="checkbox"],input[type=checkbox]').length, saveDisabled: [...d.querySelectorAll('button')].filter((b) => /Guardar|Aplicar/.test(b.innerText)).map((b) => `${b.innerText}:${b.disabled}`) } : { modal: false } })
  await shot(page, 'S9-adjust-open-1920x1080')
  // pick a preset if any
  const preset = page.locator('[aria-label="Atajo de ajuste"] button, [aria-label="Atajo de ajuste"] [role="radio"]').first()
  if (await preset.count()) { await preset.click(); await page.waitForTimeout(800); out.adjustAfterPreset = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop() || document.body; return { text: d.innerText.slice(0, 700).replace(/\n+/g, ' | '), save: [...d.querySelectorAll('button')].filter((b) => /Guardar|Aplicar/.test(b.innerText)).map((b) => `${b.innerText}:${b.disabled}`) } }); await shot(page, 'S9-adjust-preset-preview-1920x1080') }
  await page.keyboard.press('Escape'); await page.waitForTimeout(800)
  out.adjustClosedByEsc = (await page.locator('[role="dialog"]').count()) === 0
  out.focusAfterAdjustEsc = await page.evaluate(() => document.activeElement?.tagName + ' ' + (document.activeElement?.innerText?.slice(0, 30) || ''))
}
// Cambiar paquete (open, look, cancel)
const pkg = page.getByRole('button', { name: /Cambiar paquete/ }).first()
if (await pkg.count()) { await safeClick(pkg); await page.waitForTimeout(1200); out.pkg = (await page.locator('[role="dialog"]').last().innerText().catch(() => '')).slice(0, 600).replace(/\n+/g, ' | '); await shot(page, 'B-cambiar-paquete-1920x1080'); await page.keyboard.press('Escape'); await page.waitForTimeout(600) }
console.log(JSON.stringify(out, null, 1))
await browser.close()
