// Promotions list: search, filters, row menu of an Audit promo, columns.
import { launch, ensureSession, adminCreds, shot, settle, BASE } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/promociones')
await settle(page, 2500)
const rows = async () => (await page.locator('tbody tr').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim())
await page.getByPlaceholder(/Buscar promociones/).fill('Audit')
await settle(page, 2000)
console.log('SEARCH Audit:'); for (const r of await rows()) console.log('  ', r.slice(0, 160))
await shot(page, 'p-list-audit')
// filters
for (const [label, opt] of [['Tipo · Todos', 'Promoción avanzada'], ['Estado · Todos', 'Programada'], ['Método · Todos', 'Manual']]) {
  await page.getByPlaceholder(/Buscar promociones/).fill('')
  await settle(page, 1000)
  await page.getByText(label).first().click()
  await settle(page, 600)
  const lb = page.locator('[role=listbox]').last()
  console.log(label, 'OPTIONS:', (await lb.innerText().catch(() => 'n/a')).replace(/\n+/g, ' | '))
  await page.getByRole('option', { name: opt }).first().click().catch(() => {})
  await settle(page, 1800)
  console.log(`  FILTER ${opt} (${page.url().split('?')[1] || ''}):`, (await rows()).map(r => r.slice(0, 70)).join(' || '))
  await page.goto(BASE + '/pos/promociones')
  await settle(page, 1500)
}
// row menu of the audit product promo
await page.getByPlaceholder(/Buscar promociones/).fill('Audit Promo Producto')
await settle(page, 1800)
const row = page.locator('tbody tr').first()
await row.locator('button').last().click()
await settle(page, 800)
console.log('ROW MENU', (await page.locator('[role=menu]').last().innerText().catch(() => 'n/a')).replace(/\n+/g, ' | '))
await shot(page, 'p-list-row-menu')
await page.keyboard.press('Escape')
// columns
await page.getByRole('button', { name: 'Columnas' }).click()
await settle(page, 600)
console.log('COLUMNS', (await page.locator('[role=menu], [role=dialog], [data-reka-popper-content-wrapper]').last().innerText().catch(() => 'n/a')).replace(/\n+/g, ' | '))
await browser.close()
