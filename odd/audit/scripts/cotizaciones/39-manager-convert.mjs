// As Audit Gerente Cotizaciones: convert his own DRAFT quotation (from the POS) back into a sale.
import fs from 'node:fs'
import { launch, ensureSession, shot, settle, BASE, TMP, apiGet, scrollShots } from './lib.mjs'

const u = JSON.parse(fs.readFileSync(TMP + '/users.json', 'utf8')).manager
const QID = fs.readFileSync(TMP + '/q-from-sale.id', 'utf8').trim()
const { browser, context, page } = await launch({ state: 'manager' })
await ensureSession(page, context, { email: u.email, password: u.password }, 'manager')
await page.goto(BASE + '/pos/cotizaciones/' + QID)
await settle(page, 2500)
await page.getByRole('button', { name: 'Más acciones de la cotización' }).click()
await page.locator('[role=menu]').last().getByText('Convertir en venta').click()
await settle(page, 800)
await page.locator('[role=dialog]').last().getByRole('button', { name: /Convertir en venta/ }).click()
await page.waitForURL(/\/pos\/ventas/, { timeout: 20000 }).catch(() => {})
await settle(page, 4000)
console.log('URL', page.url())
await shot(page, 'mgr-converted-pos')
const q = (await apiGet(page, '/quotations/' + QID)).body
console.log('Q', q.folio, q.status, 'saleId', q.saleId, 'saleStatus', q.saleStatus, 'total', q.totalCents)
const drafts = (await apiGet(page, '/sales/drafts')).body
const arr = Array.isArray(drafts) ? drafts : drafts.data || drafts.items || []
const sale = arr.find(s => s.id === q.saleId)
console.log('SALE quotationFolio', sale?.quotationFolio, 'subtotal', sale?.subtotalCents, 'discount', sale?.discountCents, 'total', sale?.totalCents)
for (const it of sale?.items || []) console.log('  ', it.productName, 'x', it.quantity, 'unit', it.unitPriceCents, 'disc', it.discountAmountCents)
const active = await page.locator('[aria-selected=true]').first().innerText().catch(() => '')
console.log('active tab', active.replace(/\n+/g, ' '))
await browser.close()
