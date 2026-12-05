import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
const url2 = fs.readFileSync('/tmp/houndfe-audit/productos/p2.txt', 'utf8').trim()
await withAdmin(async ({ page }) => {
  await page.goto(url); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(800)
  await page.getByRole('button', { name: 'Ver imagen completa: foto 1 del producto' }).click(); await sleep(1000)
  await shot(page, '19-lightbox')
  console.log('LB', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 300))
  const lbBtns = await page.locator('[role=dialog] button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || e.innerText))
  console.log('LB BTNS', lbBtns)
  const zoom = page.locator('[role=dialog] button', { hasText: /zoom|Acercar/i })
  await page.keyboard.press('ArrowRight'); await sleep(500)
  await shot(page, '19-lightbox-next')
  await page.keyboard.press('Escape'); await sleep(500)
  console.log('dialog after esc', await page.locator('[role=dialog]').count(), 'focused:', await page.evaluate(() => document.activeElement?.getAttribute('aria-label')))
  await page.getByRole('button', { name: 'Acciones de la foto 2 del producto' }).click(); await sleep(500)
  console.log('PHOTO MENU', await page.locator('[role=menuitem]').allInnerTexts())
  await shot(page, '19-photo-menu')
  await page.keyboard.press('Escape')
  // summary image click
  await page.locator('aside img, img').first().click().catch(() => {})
  // P2 price lists display
  await page.goto(url2); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(800)
  const t = await text(page)
  console.log('P2 PRICES', t.slice(t.indexOf('Precios de venta'), t.indexOf('Precios de venta') + 300).replace(/\n/g, ' | '))
  const vals = await page.locator('input[aria-label^="Precio de venta de"]').evaluateAll((els) => els.map((e) => `${e.getAttribute('aria-label')}=${e.value}`))
  console.log(vals)
})
