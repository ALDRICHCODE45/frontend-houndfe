import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url2 = fs.readFileSync('/tmp/houndfe-audit/productos/p2.txt', 'utf8').trim()
await withAdmin(async ({ page, log }) => {
  await go(page, '/pos/products')
  await page.getByRole('button', { name: 'Nuevo producto' }).click(); await sleep(800)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.getByPlaceholder('Ej: Jabón artesanal').fill('Audit Producto 3')
  await dlg.getByPlaceholder('Ej: JAB-001').fill('AUDIT-PROD-3')
  await dlg.getByPlaceholder('199.90').fill('75')
  const stock = dlg.getByRole('spinbutton').first()
  await stock.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('4')
  const resp = page.waitForResponse((r) => r.request().method() === 'POST' && /\/products$/.test(r.url()))
  await dlg.getByRole('button', { name: 'Crear producto' }).click()
  const r = await resp
  const body = await r.json().catch(() => ({}))
  console.log('CREATE', r.status(), body.id)
  await sleep(2000)
  await shot(page, '21-quick-ok')
  console.log('URL after quick create', page.url(), 'dialog', await page.locator('[role=dialog]').count())
  console.log('toast', (await text(page)).match(/Producto creado[^\n]*\n?[^\n]*/)?.[0])
  if (body.id) fs.writeFileSync('/tmp/houndfe-audit/productos/p3.txt', `http://localhost:4173/pos/products/${body.id}`)
  console.log('req body', r.request().postData())

  // edit P2: duplicate SKU
  await page.goto(url2); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.locator('#product-sku').fill('AUDIT-PROD-1')
  await page.getByRole('button', { name: /^Guardar/ }).first().click(); await sleep(2000)
  await shot(page, '21-edit-dup-sku')
  console.log('EDIT DUP', (await text(page)).match(/(SKU|existe|Error|Guardado)[^\n]*/gi))
  // restore & check unsaved guard on leaving
  await page.locator('#product-sku').fill('AUDIT-PROD-2b')
  await page.getByRole('button', { name: 'Volver a productos' }).click(); await sleep(1000)
  await shot(page, '21-leave-guard')
  console.log('LEAVE', page.url(), (await text(page, '[role=dialog], [role=alertdialog]').catch(() => 'no dialog')).replace(/\n/g, ' | ').slice(0, 300))
})
