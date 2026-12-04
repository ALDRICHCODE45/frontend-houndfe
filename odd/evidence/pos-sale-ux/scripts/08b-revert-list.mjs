// Revert the audit draft to the PUBLICO price list.
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(3500)
const trig = page.locator('[data-testid="cart-header"] button[aria-label="Show popup"]')
await trig.click(); await page.waitForTimeout(1000)
console.log('options', await page.locator('[role="option"]').allInnerTexts(), 'listbox', await page.locator('[role="listbox"]').count())
await shot(page, 'A-lista-reopen-1920x1080')
await page.locator('[role="option"]').filter({ hasText: 'PUBLICO' }).first().click(); await page.waitForTimeout(1000)
await page.getByRole('button', { name: 'Cambiar lista' }).click(); await page.waitForTimeout(3000)
console.log((await page.locator('[data-testid="cart-footer"]').innerText()).replace(/\n+/g, ' | '))
await browser.close()
