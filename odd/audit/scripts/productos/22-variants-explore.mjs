import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url1 = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
const url3 = fs.readFileSync('/tmp/houndfe-audit/productos/p3.txt', 'utf8').trim()
await withAdmin(async ({ page, log }) => {
  await page.goto(url1); await page.waitForLoadState('networkidle'); await sleep(800)
  const v = await page.locator('input').evaluateAll((els) => els.filter((e) => e.id).map((e) => `${e.id}=${e.value}`))
  console.log('P1 inputs', v.slice(0, 10))
  await page.goto(url3); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(800)
  const vals = await page.locator('input[aria-label^="Precio de venta de"]').evaluateAll((els) => els.map((e) => `${e.getAttribute('aria-label').replace('Precio de venta de ', '')}=${e.value}`))
  console.log('P3 prices', vals, (await text(page)).match(/Stock\n\d+/g))

  await go(page, '/pos/products/new')
  await page.locator('#product-name').fill('Audit Producto 4')
  await page.locator('#product-barcode').fill('7509990000011') // duplicate of P1 on purpose
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(600)
  await page.getByRole('switch').filter({ hasText: 'Tiene variantes' }).click().catch(async () => {
    await page.getByText('Tiene variantes').click()
  })
  await sleep(600)
  await page.getByRole('button', { name: 'Agregar variante' }).click(); await sleep(800)
  await shot(page, '22-variant-modal')
  console.log('VARIANT MODAL', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 1500))
  const ctrls = await page.locator('[role=dialog]').last().evaluate((d) => [...d.querySelectorAll('button,input,textarea,[role=combobox]')].map((e) => `${e.tagName}|${e.getAttribute('role')}|${e.getAttribute('aria-label')}|${e.name}|${e.id}|${e.placeholder || ''}|${(e.innerText || '').slice(0, 25)}`))
  console.log(ctrls.join('\n'))
})
