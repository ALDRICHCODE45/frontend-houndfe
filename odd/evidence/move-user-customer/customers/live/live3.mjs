// WRITES on dev: a NEW POS draft tab (verified as ours) gets «Prueba Mover Borrador»; then that customer
// is moved to Norte; then the POS search shows moved rows and refuses them (no PUT). No charge.
import { writeFileSync } from 'node:fs'
import { open, BASE, shot, tag } from './lib.mjs'
const out = {}
const { browser, page, errors } = await open()
const puts = []
page.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/customer')) puts.push(r.url()) })
await page.goto(`${BASE}/pos/ventas/nueva`, { waitUntil: 'networkidle' })
const created = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/sales/drafts', { timeout: 15000 })
await page.getByTestId('create-tab').click()
const draft = await (await created).json()
out.newDraft = { id: draft.id, folio: draft.folio ?? null, items: draft.items?.length ?? 0, customer: draft.customer ?? null }
writeFileSync('/tmp/cmlive/draft.json', JSON.stringify(out.newDraft))
await page.waitForTimeout(800)
out.activeTab = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => /active/i.test(k)).map(([k, v]) => `${k}=${v}`))
await page.getByTestId('assign-customer-trigger').click()
await page.getByTestId('customer-search-input').fill('Prueba Mover Borrador')
await page.waitForTimeout(1200)
const putDone = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes(`/sales/drafts/${draft.id}/customer`), { timeout: 15000 })
await page.getByTestId(`customer-row-${process.env.C5}`).click()
out.assign = (await putDone).status()
await page.waitForTimeout(800)
await page.getByTestId('skip-shipping-address').click().catch(() => {})
await page.waitForTimeout(800)
await shot(page, 'pos-draft-with-customer-before-move')
// Move «Prueba Mover Borrador» to Norte.
await page.goto(`${BASE}/pos/customers/${process.env.C5}`, { waitUntil: 'networkidle' })
await page.getByRole('button', { name: /Más acciones del cliente/ }).click()
await page.getByRole('menuitem', { name: 'Mover a otra sucursal…' }).click()
await page.getByRole('radio', { name: /Sucursal Norte/ }).click()
await page.waitForTimeout(1200)
out.c5Preview = (await page.getByTestId('customer-move-panel').textContent())?.replace(/\s+/g, ' ').match(/Se queda en Centro.*?(Qué va a pasar)/)?.[0]
await page.fill('#customer-move-reason', 'Prueba: se registró en Centro por error')
const moved = page.waitForResponse((r) => r.request().method() === 'POST' && /\/move$/.test(new URL(r.url()).pathname), { timeout: 20000 })
await page.getByTestId('customer-move-primary').click()
out.c5Move = (await moved).status()
await page.waitForTimeout(1500)
// Back to OUR draft: the search shows moved rows and refuses them.
await page.evaluate((id) => localStorage.setItem('pos:active-tab', id), draft.id)
await page.goto(`${BASE}/pos/ventas/nueva`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
out.cartCustomer = (await page.locator('.sales-pos-cart-customer-text, [data-testid="assigned-customer"]').first().textContent().catch(() => null))?.replace(/\s+/g, ' ')
await shot(page, 'pos-draft-after-move')
out.errors = errors
console.log(JSON.stringify(out, null, 1))
await browser.close()
