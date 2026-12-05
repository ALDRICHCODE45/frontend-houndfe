// Q6: pick automatic ORDER / ADVANCED promos from «Agregar promoción» and see what happens.
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP } from './lib.mjs'

const QID = fs.readFileSync(TMP + '/q6.id', 'utf8').trim()
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/cotizaciones/' + QID)
await settle(page, 2500)
for (const name of ['Audit Promo Pedido $50 desde $300', 'Audit Promo Avanzada Plato y Premios 50%']) {
  await page.getByText('Selecciona una promoción…').click()
  await settle(page, 800)
  await page.getByRole('option', { name: new RegExp(name.replace(/[$%]/g, '.')) }).click()
  await settle(page, 2500)
  const q = (await apiGet(page, '/quotations/' + QID)).body
  console.log(`AFTER selecting "${name}": disc ${q.discountCents} total ${q.totalCents} opted ${JSON.stringify(q.optedInManualPromotionIds)} applied ${JSON.stringify(q.appliedPromotions.map(a => a.discountCents))}`)
  const toasts = await page.locator('li[role=status], [role=status]').allInnerTexts()
  console.log('  toasts', JSON.stringify(toasts).slice(0, 300))
  await shot(page, 'q6-select-' + (name.includes('Pedido') ? 'order' : 'advanced'))
}
const t = await page.locator('body').innerText()
console.log('PROMO CARD', t.slice(t.indexOf('Promociones\n'), t.indexOf('Promociones\n') + 600).replace(/\n+/g, ' | '))
const pl = await page.locator('button[role=combobox], [role=combobox]').evaluateAll(es => es.map(e => e.innerText || e.getAttribute('aria-label')))
console.log('combos', JSON.stringify(pl))
await browser.close()
