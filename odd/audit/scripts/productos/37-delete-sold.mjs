import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const folio = fs.readFileSync('/tmp/houndfe-audit/productos/sale-p2.txt', 'utf8').trim()
await withAdmin(async ({ page, log }) => {
  await go(page, '/pos/products?q=AUDIT-PROD-2'); await sleep(1200)
  await page.getByRole('button', { name: 'Acciones de Audit Producto 2' }).click(); await sleep(400)
  await page.getByRole('menuitem', { name: /Eliminar/ }).click(); await sleep(800)
  const resp = page.waitForResponse((r) => r.request().method() === 'DELETE', { timeout: 8000 }).catch(() => null)
  await page.locator('[role=dialog] button, [role=alertdialog] button').filter({ hasText: /^Eliminar/ }).last().click()
  const r = await resp
  if (r) console.log('DELETE', r.status(), (await r.text()).slice(0, 300))
  await sleep(1500)
  await shot(page, '37-delete-sold')
  console.log('MSG', (await text(page)).match(/(eliminad|Error|No se puede|ventas)[^\n]*/gi))
  // find sale
  await go(page, `/pos/ventas?q=${folio}`); await sleep(1500)
  const row = page.getByText(folio).first()
  if (await row.count()) { await row.click(); await sleep(2000) }
  await shot(page, '37-sale-detail-after-delete')
  const t = await text(page)
  console.log('SALE', page.url(), t.slice(t.indexOf(folio), t.indexOf(folio) + 900).replace(/\n/g, ' | '))
})
