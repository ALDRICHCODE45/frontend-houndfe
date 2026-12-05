// POS cart: new sale tab with Audit Cliente Cotizaciones 1 + products targeted by the four Audit promos.
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin', log: false })
await ensureSession(page, context, adminCreds(), 'admin')
let draftId = null
page.on('response', async r => {
  if (r.request().method() === 'POST' && /\/sales\/drafts$/.test(r.url()) && r.status() === 201) {
    try { draftId = (await r.json()).id } catch {}
  }
  if (r.status() >= 400 && r.url().includes(':3003')) console.log('[api-err]', r.request().method(), r.url().replace('http://localhost:3003', ''), r.status(), (await r.text().catch(() => '')).slice(0, 300))
})
await page.goto(BASE + '/pos/ventas/nueva')
await settle(page, 3000)
await page.getByRole('button', { name: 'Nueva venta', exact: true }).click()
await settle(page, 2500)
console.log('new draft', draftId)
fs.writeFileSync(TMP + '/pos-draft.id', String(draftId))
// customer
await page.getByText('Asignar cliente', { exact: false }).first().click()
await settle(page, 1200)
const sheet = page.locator('[role=dialog]').last()
await sheet.locator('input').first().fill('Audit Cliente')
await settle(page, 1500)
await sheet.getByText('Audit Cliente Cotizaciones 1').first().click()
await settle(page, 2000)
for (const d of await page.locator('[role=dialog]').all()) console.log('open dialog:', (await d.innerText()).slice(0, 200).replace(/\n+/g, ' | '))
await page.keyboard.press('Escape')
await settle(page, 800)
async function addProduct(term, name, times = 1) {
  const s = page.getByPlaceholder('Nombre, SKU o código').first()
  await s.fill(term)
  await settle(page, 1500)
  const card = page.locator('article, [data-testid*=product], li, div').filter({ hasText: name }).filter({ has: page.getByRole('button', { name: /Agregar/ }) }).last()
  for (let i = 0; i < times; i++) { await card.getByRole('button', { name: /Agregar/ }).first().click(); await settle(page, 1500) }
}
await addProduct('Peine Antipulgas', 'Peine Antipulgas Metálico')
await addProduct('Hueso de Nailon', 'Hueso de Nailon Sabor Pollo', 2)
await addProduct('Plato de acero', 'Plato de acero inoxidable antideslizante 1 L')
await addProduct('Mini Hígado', 'Premios de Entrenamiento Mini Hígado 200 g')
await page.getByPlaceholder('Nombre, SKU o código').first().fill('')
await settle(page, 2000)
await shot(page, 'pos-promos-cart')
const drafts = (await apiGet(page, '/sales/drafts')).body
const arr = Array.isArray(drafts) ? drafts : drafts.data || drafts.items || []
const sale = arr.find(s => s.id === draftId)
fs.writeFileSync(TMP + '/pos-promos-sale.json', JSON.stringify(sale, null, 1))
console.log('customer', sale.customer?.firstName, sale.customer?.lastName)
console.log('subtotal', sale.subtotalCents, 'discount', sale.discountCents, 'total', sale.totalCents, 'orderPromo', JSON.stringify(sale.appliedOrderPromotion))
for (const it of sale.items || []) console.log('  ', it.productName, 'x', it.quantity, 'unit', it.unitPriceCents, 'disc', it.discountAmountCents, 'promo', it.promotionId?.slice(0, 8), 'sub', it.subtotalCents)
const cart = await page.locator('aside, [class*=cart], [class*=ticket]').last().innerText().catch(() => '')
console.log('CART UI', cart.replace(/\n+/g, ' | ').slice(0, 1500))
await browser.close()
