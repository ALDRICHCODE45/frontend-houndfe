// Stage C: add more products, change quantity, read totals and promotions.
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP } from './lib.mjs'

const QID = '92d2ed36-379c-4623-b752-edeb215595d0'
const { browser, context, page } = await launch({ state: 'admin', log: false })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/cotizaciones/' + QID)
await settle(page, 2000)
async function add(term, nameRe) {
  await page.getByRole('button', { name: 'Agregar producto' }).click()
  await settle(page, 1200)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.locator('input').first().fill(term)
  await settle(page, 1500)
  await dlg.getByText(nameRe).first().click()
  await settle(page, 1500)
}
await add("Hill's Science Diet Gato", /Croqueta Hill's Science Diet Gato Adulto 1\.8 kg/)
await add('Dentastix', /Premios Pedigree Dentastix/)
await add('catnip', /Ratón con catnip/)
await add('Pelota de Goma', /Pelota de Goma Resistente/)
// qty of the Fancy Feast line -> 2 using the + button of the first row
const fancyRow = page.locator('text=Paté Fancy Feast para gato Salmón 85 g').first().locator('xpath=ancestor::*[.//button][1]/ancestor::*[.//button[contains(@aria-label,"umentar") or contains(@aria-label,"Aumentar") or contains(@aria-label,"+")]][1]')
const plusButtons = page.locator('button[aria-label*="umentar"], button[aria-label*="Más"], button[aria-label*="más"]')
console.log('plus buttons', await plusButtons.count())
const allAria = await page.locator('button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label')).filter(Boolean))
console.log('ARIA', JSON.stringify([...new Set(allAria)]))
await shot(page, 'q-filled', { fullPage: true })
const q = await apiGet(page, '/quotations/' + QID)
fs.writeFileSync(TMP + '/q1.json', JSON.stringify(q.body, null, 1))
const b = q.body
console.log('subtotal', b.subtotalCents, 'discount', b.discountCents ?? b.totalDiscountCents, 'total', b.totalCents, 'iva', JSON.stringify(b.ivaBreakdown))
for (const it of b.items) console.log(' item', it.productName ?? it.product?.name, 'qty', it.quantity, 'unit', it.unitPriceCents, 'disc', it.discountCents ?? it.promotionDiscountCents, 'line', it.lineTotalCents ?? it.totalCents, JSON.stringify(it.appliedPromotions ?? it.promotions ?? it.promotion ?? null).slice(0, 200))
console.log('KEYS', Object.keys(b).join(','))
console.log('ITEMKEYS', Object.keys(b.items[0] || {}).join(','))
await browser.close()
