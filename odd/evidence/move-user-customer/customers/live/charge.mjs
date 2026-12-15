// WRITES on dev: charges OUR draft (DRAFT_ID, created by charge-a.mjs) in cash on our own till «Prueba MUC
// Caja Centro». EXPECT=moved: the server refuses (CUSTOMER_MOVED) → SaleCustomerMovedDialog; REMOVE=1 then
// «Quitar cliente» and charge again.
import { open, BASE, shot, tag } from './lib.mjs'
const width = Number(process.env.W ?? 1440), theme = process.env.THEME ?? 'light'
const out = {}
const { browser, page, errors } = await open({ width, height: width < 800 ? 844 : 900, theme })
const charges = []
page.on('response', async (r) => { if (r.request().method() === 'POST' && r.url().includes('/charge')) charges.push({ status: r.status(), body: (await r.text().catch(() => '')).slice(0, 400) }) })
await page.addInitScript((id) => localStorage.setItem('pos:active-tab', id), process.env.DRAFT_ID)
await page.goto(`${BASE}/pos/ventas/nueva`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
out.activeIsOurs = (await page.evaluate(() => localStorage.getItem('pos:active-tab'))) === process.env.DRAFT_ID
if (!out.activeIsOurs) throw new Error('not our tab')
async function chargeOnce(name) {
  if (width < 800) { await page.getByTestId('mobile-cart-fab').click(); await page.waitForTimeout(600) }
  await page.locator('[data-testid="cart-footer"]:visible').getByRole('button', { name: /Cobrar/ }).first().click()
  await page.waitForTimeout(1000)
  await page.getByRole('button', { name: /^Efectivo/ }).first().click()
  await page.waitForTimeout(600)
  out[`${name}-confirmLabel`] = (await page.getByTestId('confirm-charge').textContent())?.trim()
  await shot(page, `${name}-sheet-${tag(width, theme)}`)
  const done = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/charge'), { timeout: 20000 })
  await page.getByTestId('confirm-charge').click()
  await done
  await page.waitForTimeout(1500)
  await shot(page, `${name}-after-${tag(width, theme)}`)
}
await chargeOnce('charge')
out.dialog = (await page.getByTestId('sale-customer-moved').textContent().catch(() => null))?.replace(/\s+/g, ' ')
out.dialogTitle = (await page.locator('[role="dialog"]').last().textContent().catch(() => null))?.replace(/\s+/g, ' ').slice(0, 300)
if (process.env.REMOVE === '1' && out.dialog) {
  const del = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes(`/sales/drafts/${process.env.DRAFT_ID}/customer`), { timeout: 15000 })
  await page.getByTestId('sale-customer-moved-remove').click()
  out.unassign = (await del).status()
  await page.waitForTimeout(1500)
  await shot(page, `removed-${tag(width, theme)}`)
  await chargeOnce('recharge')
}
out.charges = charges
out.errors = errors.filter((e) => !e.includes('401'))
console.log(JSON.stringify(out, null, 1))
await browser.close()
