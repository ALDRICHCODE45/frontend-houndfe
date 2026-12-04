// T4k: board 08 order frames (3 · Pasar a pedido, 4 · Resumen del pedido) at 390. Output: shots/T4k-board08-*.png.
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require('@playwright/test')
const SHOTS = path.resolve('odd/evidence/pos-sale-ux/shots')
const FILE = 'file://' + path.resolve('design/pos-sale-ux-redesign/08-movil-y-estados.html')
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1446, height: 900 }, locale: 'es-MX' })
await page.goto(FILE)
await page.waitForTimeout(800)
const wraps = page.locator('.frame-wrap')
const n = await wraps.count()
for (let i = 0; i < n; i++) {
  const label = (await wraps.nth(i).innerText()).split('\n')[0]
  if (!/Pasar a pedido|Resumen del pedido/.test(label)) continue
  const p = path.join(SHOTS, `T4k-board08-frame${i + 1}.png`)
  await wraps.nth(i).screenshot({ path: p })
  console.log('shot', path.relative(process.cwd(), p), label)
}
await browser.close()
