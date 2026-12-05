import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p4.txt', 'utf8').trim()
await withAdmin(async ({ page, log }) => {
  await page.goto(url); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(800)
  const gp = page.getByLabel('Precio público de Tamaño: Grande')
  console.log('grande price inputs', await gp.count(), await gp.inputValue().catch(() => ''))
  const respP = page.waitForResponse((r) => ['PATCH', 'PUT', 'POST'].includes(r.request().method()) && r.url().includes('/products/'), { timeout: 8000 }).catch(() => null)
  await gp.fill('150'); await page.keyboard.press('Enter'); await sleep(300)
  const r = await respP
  if (r) console.log('VARIANT PRICE SAVE', r.request().method(), r.url().replace('http://localhost:3003', ''), r.status(), r.request().postData()?.slice(0, 300))
  await sleep(1500)
  await shot(page, '24-variant-price')
  await page.reload(); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(800)
  console.log('after reload grande price', await page.getByLabel('Precio público de Tamaño: Grande').inputValue().catch(() => '?'), 'chico', await page.getByLabel('Precio público de Tamaño: Chico').inputValue().catch(() => '?'))
  await page.getByRole('button', { name: 'Inventario', exact: true }).click(); await sleep(1500)
  await shot(page, '24-p4-inventario')
  const t = await text(page)
  console.log('INV', t.slice(t.indexOf('Existencias\nTotal'), t.indexOf('Sin imagen')).replace(/\n\t?\n?/g, ' | '))
  await go(page, '/pos/products?q=AUDIT-PROD')
  await sleep(1200)
  console.log('LIST', (await page.locator('tbody tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')))
  await shot(page, '24-list-audit')
})
