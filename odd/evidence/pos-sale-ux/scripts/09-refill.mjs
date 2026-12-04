// Refill the remaining audit draft to ~10 lines (simple in-stock products).
import { launch, login, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(3500)
const ag = page.getByRole('button', { name: 'Agregar', exact: true })
let i = 0
while ((await page.locator('[data-testid="sale-item-card"]').count()) < 10 && i < 25) {
  const b = ag.nth(i++); await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(900)
}
console.log('lines', await page.locator('[data-testid="sale-item-card"]').count(), (await page.locator('[data-testid="cart-footer"]').innerText()).replace(/\n+/g, ' | '))
await browser.close()
