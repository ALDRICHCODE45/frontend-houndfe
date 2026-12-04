// S5 header actions, ⋯ menu, Lista selector; S6 stale discount after removing customer.
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva')
await page.waitForTimeout(3500)
const out = {}
const totals = async () => page.locator('[data-testid="cart-footer"]').innerText().then((t) => t.replace(/\n+/g, ' | '))
out.header = await page.evaluate(() => {
  const h = document.querySelector('[data-testid="cart-header"]')
  const head = document.querySelector('[data-testid="cart-heading"]')
  const ctrls = [...(h?.parentElement?.querySelectorAll('button, select, input, [role="combobox"]') || [])].filter((e) => e.closest('[data-testid="cart-body"]') === null && e.closest('[data-testid="cart-footer"]') === null)
  return {
    headingText: head?.innerText.replace(/\n/g, ' | '),
    ctrls: ctrls.map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName} role=${e.getAttribute('role')} [${e.getAttribute('aria-label') || ''}] "${(e.innerText || '').trim().replace(/\n/g, ' ')}" ${Math.round(r.width)}x${Math.round(r.height)} disabled=${e.disabled}` }),
  }
})
await page.locator('[data-testid="cart-heading"]').locator('..').screenshot({ path: 'odd/evidence/pos-sale-ux/shots/S5-cart-header-1920x1080.png' }).catch(() => {})
// ⋯ menu
await page.getByRole('button', { name: 'Opciones de venta' }).click(); await page.waitForTimeout(600)
out.saleMenu = await page.locator('[role="menuitem"]').allInnerTexts()
await shot(page, 'S5-sale-menu-1920x1080')
await page.keyboard.press('Escape'); await page.waitForTimeout(300)
// Lista selector
const lista = page.locator('[data-testid="cart-header"] [role="combobox"], [data-testid="cart-header"] select').first()
out.listaTag = await lista.evaluate((e) => `${e.tagName} role=${e.getAttribute('role')} aria-label=${e.getAttribute('aria-label')} labelledby=${e.getAttribute('aria-labelledby')} text=${e.innerText}`).catch((e) => 'n/a ' + e.message.split('\n')[0])
await lista.click().catch(() => {}); await page.waitForTimeout(800)
out.listaOptions = await page.locator('[role="option"]').allInnerTexts()
await shot(page, 'A-lista-open-1920x1080')
const opt = page.getByRole('option', { name: /Mayoreo/ })
if (await opt.count()) {
  await opt.click(); await page.waitForTimeout(3000)
  out.afterMayoreo = await totals()
  out.toastsMayoreo = await page.locator('li[data-sonner-toast]').allInnerTexts()
  out.unitsMayoreo = (await page.locator('[data-testid="sale-item-unit"]').allInnerTexts()).slice(0, 3)
  out.netMayoreo = (await page.locator('[data-testid="sale-item-line-net"]').allInnerTexts()).slice(0, 3)
  await shot(page, 'A-lista-mayoreo-1920x1080')
  await lista.click(); await page.waitForTimeout(800)
  await page.getByRole('option', { name: /PUBLICO/ }).click(); await page.waitForTimeout(3000)
  out.afterPublico = await totals()
} else await page.keyboard.press('Escape')
// S6 stale discount: unassign → wait → reload
out.assigned = await totals()
await page.locator('[data-testid="unassign-customer-trigger"]').click(); await page.waitForTimeout(1000)
out.after1s = await totals()
await page.waitForTimeout(4000)
out.after5s = await totals()
await page.reload(); await page.waitForTimeout(4000)
out.afterReload = await totals()
await page.locator('[data-testid="cart-footer"]').screenshot({ path: 'odd/evidence/pos-sale-ux/shots/S6-after-remove-customer-reload-1920x1080.png' })
console.log(JSON.stringify(out, null, 1))
await browser.close()
