// Reads + refused clicks only: in OUR draft tab, the customer picker searches «Prueba Mover» and shows
// the moved rows («Se movió a …»); clicking one sends no PUT. 4 variants.
import { readFileSync } from 'node:fs'
import { open, BASE, shot, tag } from './lib.mjs'
const draft = JSON.parse(readFileSync('/tmp/cmlive/draft.json', 'utf8'))
const out = {}
for (const [width, height] of [[1440, 900], [390, 844]]) {
  for (const theme of ['light', 'dark']) {
    const { browser, page, errors } = await open({ width, height, theme })
    const puts = []
    page.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/customer')) puts.push(r.url()) })
    await page.addInitScript((id) => localStorage.setItem('pos:active-tab', id), draft.id)
    await page.goto(`${BASE}/pos/ventas/nueva`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(1000)
    if (width < 800) {
      await page.getByTestId('mobile-cart-fab').click()
      await page.waitForTimeout(800)
    }
    const active = await page.evaluate(() => localStorage.getItem('pos:active-tab'))
    await page.locator('[data-testid="change-customer-trigger"]:visible').first().click()
    await page.getByTestId('customer-search-input').fill('Prueba Mover')
    await page.waitForTimeout(1500)
    await shot(page, `pos-search-moved-${tag(width, theme)}`)
    const hints = await page.getByTestId('customer-moved-hint').allTextContents()
    const movedRow = page.locator('[aria-disabled="true"][data-testid^="customer-row-"]').first()
    await movedRow.click().catch(() => {})
    await page.waitForTimeout(800)
    out[tag(width, theme)] = { activeIsOurs: active === draft.id, hints: hints.map((h) => h.trim()), putsAfterClick: puts.length, overflow: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), errors }
    await browser.close()
  }
}
console.log(JSON.stringify(out, null, 1))
