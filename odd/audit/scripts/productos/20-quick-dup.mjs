import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

await withAdmin(async ({ page, log }) => {
  await go(page, '/pos/products')
  await page.getByRole('button', { name: 'Nuevo producto' }).click(); await sleep(800)
  const dlg = page.locator('[role=dialog]').last()
  const price = dlg.getByPlaceholder('199.90')
  console.log('price placeholder present', await price.count(), 'value=', await price.inputValue().catch(() => '?'))
  // empty submit
  await dlg.getByRole('button', { name: 'Crear producto' }).click(); await sleep(800)
  await shot(page, '20-quick-empty')
  console.log('EMPTY', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 900))
  // dup SKU
  await dlg.getByPlaceholder('Ej: Jabón artesanal').fill('Audit Producto 3')
  await dlg.getByPlaceholder('Ej: JAB-001').fill('RC-CAC-3')
  await price.fill('75')
  await dlg.getByRole('button', { name: 'Crear producto' }).click(); await sleep(2000)
  await shot(page, '20-quick-dup-sku')
  console.log('DUPSKU', (await text(page)).match(/(SKU|existe|duplic|registrad|Error)[^\n]*/gi))
  // dup barcode
  await dlg.getByPlaceholder('Ej: JAB-001').fill('AUDIT-PROD-3')
  await dlg.getByPlaceholder('Opcional').first().fill('7509990000011')
  await dlg.getByRole('button', { name: 'Crear producto' }).click(); await sleep(2000)
  await shot(page, '20-quick-dup-barcode')
  console.log('DUPBAR', (await text(page)).match(/(código|existe|duplic|registrad|Error)[^\n]*/gi))
  console.log('URL', page.url(), 'dialog open', await page.locator('[role=dialog]').count())
})
