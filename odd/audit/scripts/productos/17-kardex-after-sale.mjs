import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
await withAdmin(async ({ page }) => {
  await page.goto(url); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Inventario', exact: true }).click(); await sleep(1500)
  await shot(page, '17-kardex-after-sale')
  const t = await text(page)
  console.log('KARDEX', t.slice(t.indexOf('Existencias\nTotal'), t.indexOf('Sin imagen')).replace(/\n\t?\n?/g, ' | '))
  // clickable movement rows?
  const links = await page.locator('a:visible').evaluateAll((els) => els.map((e) => `${e.innerText.trim().slice(0, 40)} -> ${e.getAttribute('href')}`))
  console.log('LINKS', links.filter((l) => /venta|A-2026|sales/i.test(l)))
  console.log('HEADER', t.match(/(Sin stock|Activo|Stock bajo)[^\n]*/)?.[0], 'summary', t.match(/Stock\n\d+/g))
  await go(page, '/pos/products?q=AUDIT-PROD')
  await sleep(1500)
  await shot(page, '17-list-after-sale')
  console.log('LIST', (await page.locator('tbody tr').allInnerTexts()).map((r) => r.replace(/\s+/g, ' ')))
  // kardex at 390
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Inventario', exact: true }).click().catch(() => {}); await sleep(1500)
  await page.getByText('Movimientos').first().scrollIntoViewIfNeeded().catch(() => {})
  await shot(page, '17-kardex-390')
  console.log('ov', await page.evaluate(() => document.documentElement.scrollWidth))
})
