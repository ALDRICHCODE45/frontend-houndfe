import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

async function addVariant(page, { opt, value, sku, qty }) {
  await page.getByRole('button', { name: 'Agregar variante' }).first().click(); await sleep(700)
  const d = page.locator('[role=dialog]').last()
  await d.getByRole('combobox').click(); await sleep(300)
  await page.getByRole('option', { name: opt, exact: true }).click(); await sleep(200)
  await d.locator('input[name=value]').fill(value)
  await d.locator('input[name=sku]').fill(sku)
  const sp = d.getByRole('spinbutton').first()
  await sp.click(); await page.keyboard.press('Control+A'); await page.keyboard.type(String(qty)); await page.keyboard.press('Tab')
  await d.getByRole('button', { name: 'Agregar variante' }).click(); await sleep(800)
  console.log('modal still open?', await page.locator('[role=dialog]').count())
}

await withAdmin(async ({ page, log }) => {
  await go(page, '/pos/products/new')
  await page.locator('#product-name').fill('Audit Producto 4')
  await page.locator('#product-barcode').fill('7509990000011') // duplicate of P1 on purpose
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(600)
  await page.getByRole('switch').filter({ hasText: 'Tiene variantes' }).click().catch(async () => page.getByText('Tiene variantes').click())
  await sleep(600)
  await addVariant(page, { opt: 'Tamaño', value: 'Chico', sku: 'AUDIT-PROD-4-CH', qty: 5 })
  await addVariant(page, { opt: 'Tamaño', value: 'Grande', sku: 'AUDIT-PROD-4-GR', qty: 3 })
  await shot(page, '23-variants-table')
  let t = await text(page)
  console.log('VARIANTS', t.slice(t.indexOf('Variantes\nAgregar'), t.indexOf('Variantes\nAgregar') + 600).replace(/\n/g, ' | '))
  const ins = await page.locator('input:visible').evaluateAll((els) => els.map((e) => `${e.getAttribute('aria-label')}|${e.name}|${e.placeholder}|${e.value}`))
  console.log(ins.join('\n'))
  // price per variant
  const vp = page.locator('input[aria-label*="Chico" i]')
  console.log('chico inputs', await vp.count())
  await page.getByLabel('Precio de venta de PUBLICO, con impuestos incluidos').fill('120').catch((e) => console.log('no product PUBLICO input'))
  const resp = page.waitForResponse((r) => r.request().method() === 'POST' && /\/products$/.test(r.url()), { timeout: 10000 }).catch(() => null)
  await page.getByRole('button', { name: 'Crear producto' }).click()
  const r = await resp
  if (r) console.log('CREATE1', r.status(), (await r.text()).slice(0, 200), '\nBODY', r.request().postData()?.slice(0, 1500))
  await sleep(1500)
  await shot(page, '23-create-dup-barcode')
  console.log('MSG', (await text(page)).match(/(código de barras|already|existe|Error)[^\n]*/gi), page.url())
  // fix barcode
  await page.getByRole('button', { name: 'Identidad', exact: true }).click(); await sleep(400)
  await page.locator('#product-barcode').fill('')
  const resp2 = page.waitForResponse((r) => r.request().method() === 'POST' && /\/products$/.test(r.url()), { timeout: 10000 }).catch(() => null)
  await page.getByRole('button', { name: 'Crear producto' }).click()
  const r2 = await resp2
  if (r2) console.log('CREATE2', r2.status(), (await r2.text()).slice(0, 120))
  await sleep(3000)
  console.log('URL', page.url())
  if (/products\/[0-9a-f-]{36}/.test(page.url())) fs.writeFileSync('/tmp/houndfe-audit/productos/p4.txt', page.url())
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(800)
  await shot(page, '23-p4-created', { full: false })
  t = await text(page)
  console.log('P4', t.slice(t.indexOf('Variantes\nAgregar'), t.indexOf('Variantes\nAgregar') + 700).replace(/\n/g, ' | '))
})
