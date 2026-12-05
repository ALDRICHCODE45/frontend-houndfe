import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

await withAdmin(async ({ page }) => {
  await go(page, '/pos/ventas/nueva')
  await sleep(1000)
  const search = page.getByPlaceholder(/Buscar/).last()
  const phs = await page.locator('input:visible').evaluateAll((els) => els.map((e) => e.placeholder))
  console.log('PH', phs)
  const s = page.locator('input[placeholder="Nombre, SKU o código"]').first()
  await s.fill('AUDIT-PROD-1'); await sleep(2000)
  await shot(page, '12-sale-search')
  const card = page.locator('text=Audit Producto 1').first()
  console.log('card count', await page.locator('text=Audit Producto 1').count())
  await page.getByRole('button', { name: /Agregar/ }).first().click(); await sleep(1500)
  // increment qty
  const inc = page.getByRole('button', { name: /Aumentar|Incrementar|Sumar|\+/ }).first()
  if (await inc.count()) { await inc.click(); await sleep(1200) }
  await shot(page, '12-sale-cart')
  const t = await text(page)
  console.log('CART', t.slice(t.indexOf('Audit Producto 1'), t.indexOf('Audit Producto 1') + 600))
  await page.getByRole('button', { name: /^Cobrar/ }).first().click(); await sleep(1500)
  await shot(page, '12-sale-pay')
  console.log('PAY', (await text(page, '[role=dialog]').catch(() => '')).replace(/\n/g, ' | ').slice(0, 1200))
})
