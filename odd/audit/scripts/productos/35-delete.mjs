import { withAdmin, go, shot, text, sleep } from './lib.mjs'

await withAdmin(async ({ page, log }) => {
  await go(page, '/pos/products?q=AUDIT-PROD-3'); await sleep(1200)
  await page.getByRole('button', { name: 'Acciones de Audit Producto 3' }).click(); await sleep(400)
  await page.getByRole('menuitem', { name: /Eliminar/ }).click(); await sleep(800)
  await shot(page, '35-delete-confirm')
  console.log('CONFIRM', (await text(page, '[role=dialog], [role=alertdialog]')).replace(/\n/g, ' | '))
  const resp = page.waitForResponse((r) => r.request().method() === 'DELETE', { timeout: 8000 }).catch(() => null)
  await page.locator('[role=dialog] button, [role=alertdialog] button').filter({ hasText: /^Eliminar/ }).last().click()
  const r = await resp
  if (r) console.log('DELETE', r.status(), r.url().replace('http://localhost:3003', ''), (await r.text()).slice(0, 200))
  await sleep(1500)
  await shot(page, '35-after-delete')
  console.log('AFTER', (await page.locator('tbody tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')), (await text(page)).match(/(eliminad|Error)[^\n]*/gi))
  // still in POS search / catalog?
  await go(page, '/pos/products?q=Audit Producto'); await sleep(1200)
  console.log('LIST AUDIT', (await page.locator('tbody tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').slice(0, 60)))
  // detail on header: any archive/delete control?
  await page.getByText('Audit Producto 2', { exact: true }).first().click(); await sleep(1500)
  const b = await page.locator('button:visible').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 40)).filter((x) => /Eliminar|Archivar|Más|Acciones|Desactivar/i.test(x)))
  console.log('DETAIL delete/archive controls', b)
})
