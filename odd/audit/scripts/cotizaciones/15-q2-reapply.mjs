// Q2 sale draft: reapply the suppressed ADVANCED promotion and read exact totals.
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP } from './lib.mjs'

const SALE = '31eaa992-55b8-4fa4-ba1d-e2e8515cacd7'
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.evaluate((id) => { for (const k of Object.keys(localStorage)) if (k.startsWith('pos:active-tab')) localStorage.setItem(k, id) }, SALE)
await page.goto(BASE + '/pos/ventas/nueva')
await settle(page, 3000)
const tabs = await page.locator('header, nav').first().innerText()
console.log('TABS', tabs.replace(/\n+/g, ' | ').slice(0, 300))
const panel = page.getByText('Promociones disponibles').locator('xpath=ancestor::*[3]')
await page.getByRole('button', { name: 'Volver a aplicar' }).first().click()
await settle(page, 2500)
await shot(page, 'q2-pos-advanced-applied')
const drafts = (await apiGet(page, '/sales/drafts')).body
const arr = Array.isArray(drafts) ? drafts : drafts.data || drafts.items || []
const sale = arr.find(s => s.id === SALE)
console.log('SALE subtotal', sale.subtotalCents, 'discount', sale.discountCents, 'total', sale.totalCents)
for (const it of sale.items || []) console.log('  ', it.productName, 'x', it.quantity, 'unit', it.unitPriceCents, 'disc', it.discountAmountCents, 'promo', it.promotionId?.slice(0, 8), 'sub', it.subtotalCents)
fs.writeFileSync(TMP + '/q2-sale-after.json', JSON.stringify(sale, null, 1))
await browser.close()
