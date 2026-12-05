// Stage F: «Convertir en venta» from the SENT quotation; inspect the POS draft it opens.
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP, scrollShots } from './lib.mjs'

const QID = '92d2ed36-379c-4623-b752-edeb215595d0'
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/cotizaciones/' + QID)
await settle(page, 2000)
await page.getByRole('button', { name: 'Convertir en venta' }).first().click()
await settle(page, 1000)
const d = page.locator('[role=dialog]').last()
console.log('CONVERT DLG', (await d.innerText()).replace(/\n+/g, ' | '))
await shot(page, 'q-convert-dialog')
const confirm = d.getByRole('button', { name: /convertir/i }).last()
await confirm.click()
await page.waitForURL(/\/pos\/ventas/, { timeout: 20000 }).catch(() => {})
await settle(page, 4000)
console.log('URL', page.url())
await scrollShots(page, 'q-converted-pos', 3)
const body = await page.locator('body').innerText()
console.log(body.slice(0, 5000))
const q = await apiGet(page, '/quotations/' + QID)
console.log('Q status', q.body.status, 'saleId', q.body.saleId, 'saleStatus', q.body.saleStatus, 'convertedAt', q.body.convertedAt)
const drafts = await apiGet(page, '/sales/drafts')
fs.writeFileSync(TMP + '/drafts-after-convert.json', JSON.stringify(drafts.body, null, 1))
const arr = Array.isArray(drafts.body) ? drafts.body : drafts.body.data || drafts.body.items || []
const sale = arr.find(s => s.id === q.body.saleId)
if (sale) {
  console.log('SALE', sale.id, 'folio', sale.folio, 'quotationId', sale.quotationId, 'subtotal', sale.subtotalCents, 'discount', sale.discountCents ?? sale.totalDiscountCents, 'total', sale.totalCents, 'customer', sale.customer?.firstName ?? sale.customerId)
  for (const it of sale.items || []) console.log('  ', it.productName ?? it.name, 'x', it.quantity, 'unit', it.unitPriceCents, 'disc', it.discountAmountCents ?? it.discountCents, 'promo', it.promotionId?.slice(0, 8), 'sub', it.subtotalCents ?? it.totalCents)
  console.log('KEYS', Object.keys(sale).join(','))
} else console.log('sale draft not found among', arr.length)
await browser.close()
