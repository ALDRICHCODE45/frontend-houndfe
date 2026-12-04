// S6: assign customer Bruno, observe discount explanation; pet select; price list; remove customer.
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva')
await page.waitForTimeout(3500)
const out = {}
const totals = async () => page.locator('[data-testid="cart-footer"]').innerText().then((t) => t.replace(/\n+/g, ' | '))
if (await page.locator('[data-testid="unassign-customer-trigger"]').count()) {
  out.preassigned = await totals()
  out.unassignTarget = await page.locator('[data-testid="unassign-customer-trigger"]').evaluate((e) => { const r = e.getBoundingClientRect(); return `${e.getAttribute('aria-label')} "${e.innerText}" ${Math.round(r.width)}x${Math.round(r.height)}` })
  await page.locator('[data-testid="unassign-customer-trigger"]').click()
  await page.waitForTimeout(2000)
  out.afterUnassignDialogs = await page.locator('[role="dialog"], [role="alertdialog"]').allInnerTexts()
  if (out.afterUnassignDialogs.length) { await shot(page, 'A-unassign-confirm-1920x1080'); const c = page.getByRole('button', { name: /Quitar|Confirmar|Sí/ }).last(); await c.click(); await page.waitForTimeout(2000) }
}
out.before = await totals()
await page.locator('[data-testid="assign-customer-trigger"]').click()
await page.waitForTimeout(1200)
await shot(page, 'S6-assign-customer-panel-1920x1080')
out.panel = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop(); return d && { text: d.innerText.slice(0, 500).replace(/\n+/g, ' | '), w: Math.round(d.getBoundingClientRect().width), focus: document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('placeholder') || '') } })
const input = page.locator('[role="dialog"] input').first()
await input.fill('Bruno')
await page.waitForTimeout(1500)
await shot(page, 'S6-assign-customer-search-1920x1080')
const opt = page.locator('[role="dialog"]').getByText(/Bruno/i).first()
await opt.click()
await page.waitForTimeout(2500)
// collect toasts immediately
out.toasts = await page.locator('li[data-sonner-toast], [role="region"] li, [role="alert"]').allInnerTexts()
out.dialogStillOpen = await page.locator('[role="dialog"]').count()
out.totalsDuringAddressStep = await totals()
if (out.dialogStillOpen) {
  await page.locator('[role="dialog"]').getByText(/Álvaro Obregón/).first().click()
  await page.waitForTimeout(3000)
  out.toastsAfterAddress = await page.locator('li[data-sonner-toast]').allInnerTexts()
  out.dialogAfterAddress = await page.locator('[role="dialog"]').count()
}
out.after = await totals()
out.customerSlot = await page.locator('[data-testid="cart-footer"]').innerText().then((t) => t.split('\n').slice(0, 6).join(' | '))
out.badges = await page.locator('[data-testid="sale-item-badge-group"]').allInnerTexts()
out.orderPromoRow = await page.locator('[data-testid="order-promotion-row"]').allInnerTexts()
out.orderPromoRowVisible = await page.locator('[data-testid="order-promotion-row"]').isVisible().catch(() => false)
await shot(page, 'S6-customer-assigned-1920x1080')
await page.locator('[data-testid="cart-footer"]').screenshot({ path: 'odd/evidence/pos-sale-ux/shots/S6-customer-assigned-footer-1920x1080.png' })
const desc = page.getByText('Descuentos', { exact: true })
await desc.hover(); await page.waitForTimeout(800)
out.tooltip = await page.locator('[role="tooltip"]').allInnerTexts()
// pet select on lines
out.petControls = await page.locator('[data-testid="sale-item-pet-row"]').evaluateAll((els) => els.slice(0, 2).map((e) => { const c = e.querySelector('button, select, [role="combobox"]'); const r = c?.getBoundingClientRect(); return `${c?.tagName} role=${c?.getAttribute('role')} "${e.innerText.trim()}" ${r && Math.round(r.width) + 'x' + Math.round(r.height)}` }))
// row height with customer (pet row appears?)
out.rowH = await page.locator('[data-testid="sale-item-card"]').first().evaluate((e) => Math.round(e.getBoundingClientRect().height))
out.linesVisible1920 = await page.evaluate(() => { const b = document.querySelector('[data-testid="cart-body"]'); const br = b.getBoundingClientRect(); return { bodyH: Math.round(br.height), full: [...b.querySelectorAll('[data-testid="sale-item-card"]')].filter((c) => { const r = c.getBoundingClientRect(); return r.top >= br.top - 1 && r.bottom <= br.bottom + 1 }).length } })
await page.locator('[data-testid="sale-item-card"]').first().screenshot({ path: 'odd/evidence/pos-sale-ux/shots/S2-row-with-pet-1920x1080.png' })
// open pet picker on first line
const pet = page.locator('[data-testid="sale-item-pet-row"] button, [data-testid="sale-item-pet-row"] [role="combobox"]').first()
if (await pet.count()) {
  await pet.click(); await page.waitForTimeout(800)
  out.petOptions = await page.locator('[role="option"], [role="menuitem"], [role="menuitemradio"]').allInnerTexts()
  await shot(page, 'A-pet-picker-1920x1080')
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
}
// Lista select
const lista = page.locator('[data-testid="cart-header"]').locator('button, select, [role="combobox"]').filter({ hasText: /PUBLICO|Lista/ }).first()
out.listaTag = await lista.evaluate((e) => `${e.tagName} role=${e.getAttribute('role')} label=${e.getAttribute('aria-label')}`).catch((e) => 'n/a')
await lista.click().catch(() => {}); await page.waitForTimeout(800)
out.listaOptions = await page.locator('[role="option"]').allInnerTexts()
await shot(page, 'A-lista-open-1920x1080')
const mayoreo = page.getByRole('option', { name: /Mayoreo/ })
if (await mayoreo.count()) {
  await mayoreo.click(); await page.waitForTimeout(2500)
  out.afterMayoreo = await totals()
  out.toastsMayoreo = await page.locator('li[data-sonner-toast]').allInnerTexts()
  out.unitsMayoreo = await page.locator('[data-testid="sale-item-unit"]').allInnerTexts()
  out.badgesMayoreo = await page.locator('[data-testid="sale-item-badge-group"]').allInnerTexts()
  await shot(page, 'A-lista-mayoreo-1920x1080')
  await lista.click(); await page.waitForTimeout(800)
  await page.getByRole('option', { name: /PUBLICO/ }).click(); await page.waitForTimeout(2500)
  out.afterPublico = await totals()
}
console.log(JSON.stringify(out, null, 1))
await browser.close()
