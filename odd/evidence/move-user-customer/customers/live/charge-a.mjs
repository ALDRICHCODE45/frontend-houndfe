// WRITES on dev: NEW POS tab A (verified ours) with «Prueba MUC Producto» and «Prueba MUC Cliente»,
// opened up to the payment sheet. CHARGE=1 confirms the cash charge (our own till «Prueba MUC Caja Centro»).
import { readFileSync, writeFileSync } from 'node:fs'
import { open, BASE, shot } from './lib.mjs'
const label = process.env.TAB ?? 'a'
const out = {}
const { browser, page, errors } = await open()
await page.goto(`${BASE}/pos/ventas/nueva`, { waitUntil: 'networkidle' })
const created = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/sales/drafts', { timeout: 15000 })
await page.getByTestId('create-tab').click()
const draft = await (await created).json()
out.draft = { id: draft.id, items: draft.items?.length ?? 0, customer: draft.customer ?? null, userId: draft.userId }
writeFileSync(`/tmp/cmlive/draft-${label}.json`, JSON.stringify(out.draft))
await page.waitForTimeout(600)
out.activeIsOurs = (await page.evaluate(() => localStorage.getItem('pos:active-tab'))) === draft.id
await page.getByPlaceholder('Nombre, SKU o código').fill('Prueba MUC Producto')
await page.waitForTimeout(1500)
const addItem = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes(`/sales/drafts/${draft.id}/items`), { timeout: 15000 })
await page.getByRole('button', { name: /Agregar/ }).first().click()
out.addItem = (await addItem).status()
await page.getByTestId('assign-customer-trigger').click()
await page.getByTestId('customer-search-input').fill('Prueba MUC Cliente')
await page.waitForTimeout(1500)
const put = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes(`/sales/drafts/${draft.id}/customer`), { timeout: 15000 })
await page.getByTestId(`customer-row-${process.env.M}`).click()
out.assign = (await put).status()
await page.getByTestId('skip-shipping-address').click().catch(() => {})
await page.waitForTimeout(800)
await page.getByTestId('cart-footer').getByRole('button', { name: /Cobrar/ }).first().click()
await page.waitForTimeout(1500)
await shot(page, `charge-${label}-sheet`)
out.sheet = (await page.locator('[role="dialog"]').last().textContent())?.replace(/\s+/g, ' ').slice(0, 800)
out.confirm = { disabled: await page.getByTestId('confirm-charge').isDisabled().catch(() => null), label: (await page.getByTestId('confirm-charge').textContent().catch(() => null))?.trim() }
if (process.env.CHARGE === '1') {
  const charge = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes(`/sales/drafts/${draft.id}/charge`), { timeout: 20000 })
  await page.getByTestId('confirm-charge').click()
  const res = await charge
  out.charge = { status: res.status(), body: (await res.text()).slice(0, 300) }
  await page.waitForTimeout(1500)
  await shot(page, `charge-${label}-done`)
}
out.errors = errors
console.log(JSON.stringify(out, null, 1))
await browser.close()
