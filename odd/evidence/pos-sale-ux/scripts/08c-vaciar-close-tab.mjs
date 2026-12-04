// Finish the tab flow: Vaciar the 2nd tab (confirm «Quitar todos»), close it; collect tab/F8/quote semantics.
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(3500)
const out = {}
out.tabs = await page.locator('[data-testid^="tab-"]').evaluateAll((els) => els.map((e) => `${e.tagName} role=${e.getAttribute('role')} sel=${e.getAttribute('aria-selected')} cur=${e.getAttribute('aria-current')} "${e.innerText.replace(/\n/g, ' ')}"`))
out.tabSemantics = await page.locator('[data-testid="draft-tabs-scroll"]').evaluate((e) => ({ role: e.getAttribute('role') }))
out.closeTabTarget = await page.locator('[data-testid^="close-tab-"]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return `[${e.getAttribute('aria-label')}] ${Math.round(r.width)}x${Math.round(r.height)}` }))
out.plusTarget = await page.locator('[data-testid="create-tab"]').evaluate((e) => { const r = e.getBoundingClientRect(); return `[${e.getAttribute('aria-label')}] ${Math.round(r.width)}x${Math.round(r.height)}` })
const tabs = page.locator('[data-testid^="tab-"]')
const n = await tabs.count()
if (n > 1) {
  await tabs.nth(n - 1).click(); await page.waitForTimeout(1500)
  if (await page.locator('[data-testid="sale-item-card"]').count()) {
    await page.locator('[data-testid="totals-clear"]').click(); await page.waitForTimeout(800)
    await page.getByRole('button', { name: 'Quitar todos' }).click(); await page.waitForTimeout(2000)
  }
  out.emptyCart = (await page.locator('[data-testid="cart-body"]').innerText()).replace(/\n+/g, ' | ')
  out.emptyCartActions = await page.evaluate(() => ['sale-to-quotation-trigger', 'sale-to-order-trigger', 'totals-clear'].map((id) => { const e = document.querySelector(`[data-testid="${id}"]`); return `${id} disabled=${e?.disabled ?? 'n/a'}` }))
  await shot(page, 'A-cart-empty-after-vaciar-1920x1080')
  await page.locator('[data-testid^="close-tab-"]').nth(n - 1).click(); await page.waitForTimeout(1500)
  out.closeDialog = await page.locator('[role="dialog"], [role="alertdialog"]').allInnerTexts()
  if (out.closeDialog.length) { await shot(page, 'A-close-tab-confirm-1920x1080'); await page.keyboard.press('Escape') }
}
out.tabsEnd = await page.locator('[data-testid^="tab-"]').allInnerTexts()
console.log(JSON.stringify(out, null, 1))
await browser.close()
