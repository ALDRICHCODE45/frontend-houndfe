import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url4 = fs.readFileSync('/tmp/houndfe-audit/productos/p4.txt', 'utf8').trim()
await withAdmin(async ({ page }) => {
  await go(page, '/pos/products?q=' + encodeURIComponent('alimento gato')); await sleep(1500)
  await shot(page, '41-search-multiword')
  console.log('multi', (await page.locator('tbody tr').allInnerTexts()).length)
  await go(page, '/pos/products?q=' + encodeURIComponent('gato')); await sleep(1500)
  console.log('gato', (await text(page)).match(/Mostrando[^\n]*/)?.[0])
  await page.goto(url4); await page.waitForLoadState('networkidle'); await sleep(1000)
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(600)
  await page.getByText('Precios de venta').first().scrollIntoViewIfNeeded()
  await shot(page, '41-margin-100')
  await go(page, '/pos/products/new')
  await page.locator('#product-brand').click(); await sleep(500)
  await page.getByRole('option', { name: 'Kong', exact: true }).scrollIntoViewIfNeeded()
  await shot(page, '41-brands-dup')
  await page.keyboard.press('Escape')
  await page.locator('#product-category').click(); await sleep(500)
  await shot(page, '41-categories-dup')
})
