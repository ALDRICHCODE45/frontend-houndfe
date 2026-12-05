// Q2: /nueva without customer, products + small price override, convert from DRAFT (⋮ menu).
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP, scrollShots } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/cotizaciones/nueva')
await page.waitForURL(u => !u.pathname.endsWith('/nueva'), { timeout: 20000 }).catch(() => {})
await settle(page, 2000)
const QID = page.url().split('/').pop()
console.log('Q2 id', QID)
fs.writeFileSync(TMP + '/q2.id', QID)
async function add(term, nameRe) {
  await page.getByRole('button', { name: 'Agregar producto' }).click()
  await settle(page, 1200)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.locator('input').first().fill(term)
  await settle(page, 1500)
  await dlg.getByText(nameRe).first().click()
  await settle(page, 1500)
}
await add('Fancy', /Paté Fancy Feast/)
await add('Dentastix', /Premios Pedigree Dentastix/)
await add('catnip', /Ratón con catnip/)
// qty 3 on Fancy by typing
const qtyInput = page.locator('input[type=number], input[inputmode=numeric]').first()
await qtyInput.fill('3')
await qtyInput.press('Enter')
await settle(page, 1500)
// price override 5% on Dentastix: 89 -> 85
await page.getByRole('button', { name: 'Acciones de Premios Pedigree Dentastix Raza Mediana 7 piezas' }).click()
await page.locator('[role=menu]').last().getByText(/Cambiar precio/).click()
await settle(page, 800)
const pd = page.locator('[role=dialog]').last()
await pd.locator('input').first().fill('85')
await pd.getByRole('button', { name: 'Aplicar' }).click()
await settle(page, 1500)
const before = (await apiGet(page, '/quotations/' + QID)).body
fs.writeFileSync(TMP + '/q2-before.json', JSON.stringify(before, null, 1))
console.log('Q2', before.folio, 'sub', before.subtotalCents, 'disc', before.discountCents, 'total', before.totalCents)
for (const it of before.items) console.log('  ', it.productName, 'x', it.quantity, 'unit', it.unitPriceCents, it.priceSource, 'disc', it.discountAmountCents, 'sub', it.subtotalCents)
await scrollShots(page, 'q2-draft', 3)
// ⋮ menu
await page.getByRole('button', { name: 'Más acciones de la cotización' }).click()
await settle(page, 800)
const menu = page.locator('[role=menu]').last()
console.log('KEBAB', (await menu.innerText()).replace(/\n+/g, ' | '))
await shot(page, 'q2-kebab')
await menu.getByText('Convertir en venta').click()
await settle(page, 800)
await page.locator('[role=dialog]').last().getByRole('button', { name: /Convertir en venta/ }).click()
await page.waitForURL(/\/pos\/ventas/, { timeout: 20000 }).catch(() => {})
await settle(page, 4000)
console.log('URL', page.url())
await scrollShots(page, 'q2-pos', 3)
const body = await page.locator('body').innerText()
console.log(body.slice(body.indexOf('Nueva venta', 300), 4000))
const q = (await apiGet(page, '/quotations/' + QID)).body
console.log('Q status', q.status, 'saleId', q.saleId, 'saleStatus', q.saleStatus, 'convertedAt', q.convertedAt, 'folio', q.folio)
const drafts = (await apiGet(page, '/sales/drafts')).body
const arr = Array.isArray(drafts) ? drafts : drafts.data || drafts.items || []
const sale = arr.find(s => s.id === q.saleId)
fs.writeFileSync(TMP + '/q2-sale.json', JSON.stringify(sale, null, 1))
if (sale) {
  console.log('SALE', sale.id, 'folio', sale.folio, 'quotationId', sale.quotationId, 'subtotal', sale.subtotalCents, 'discount', sale.discountCents ?? sale.totalDiscountCents, 'total', sale.totalCents)
  for (const it of sale.items || []) console.log('  ', it.productName ?? it.name, 'x', it.quantity, 'unit', it.unitPriceCents, 'disc', it.discountAmountCents ?? it.discountCents, 'promo', it.promotionId?.slice(0, 8), 'sub', it.subtotalCents ?? it.totalCents)
  console.log('KEYS', Object.keys(sale).join(','))
}
await browser.close()
