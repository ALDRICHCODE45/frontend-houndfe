// Stage D: qty, price override, manual promo list, expiry, notes, save, reload persistence.
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP } from './lib.mjs'

const QID = '92d2ed36-379c-4623-b752-edeb215595d0'
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/cotizaciones/' + QID)
await settle(page, 2000)
// notes
const notes = page.locator('textarea').last()
console.log('textarea ph:', await notes.getAttribute('placeholder'))
await notes.fill('Audit nota: entrega en tienda, pago contra entrega.')
await page.getByRole('button', { name: 'Guardar borrador' }).click()
await settle(page, 2000)
await shot(page, 'q-after-save')
await page.reload()
await settle(page, 2500)
const q = await apiGet(page, '/quotations/' + QID)
fs.writeFileSync(TMP + '/q1b.json', JSON.stringify(q.body, null, 1))
const b = q.body
console.log('AFTER RELOAD subtotal', b.subtotalCents, 'discount', b.discountCents, 'total', b.totalCents, 'expiresAt', b.expiresAt, 'notes', b.customerNotes)
for (const it of b.items) console.log(' ', it.productName, 'x', it.quantity, 'unit', it.unitPriceCents, it.priceSource, 'custom', it.customPriceCents, 'disc', it.discountAmountCents, 'sub', it.subtotalCents)
console.log('applied', JSON.stringify(b.appliedPromotions))
const body = await page.locator('body').innerText()
console.log('UI expiry:', body.match(/Expira\n[^\n]+/)?.[0], '| notes in UI:', body.includes('Audit nota'))
await browser.close()
