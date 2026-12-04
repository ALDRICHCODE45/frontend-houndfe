// A: line ⋮ menu (every option), price dialog (S8), discount source (S6 w/o customer), stepper, trash.
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva')
await page.waitForTimeout(3500)
const out = {}
const rows = page.locator('[data-testid="sale-item-card"]')
out.lines = await rows.count()
out.badges = await rows.evaluateAll((els) => els.map((e) => {
  const name = e.querySelector('[data-testid="sale-item-name"]')?.innerText
  const b = e.querySelector('[data-testid="sale-item-badge-group"]')?.innerText?.replace(/\n/g, ' | ')
  const unit = e.querySelector('[data-testid="sale-item-unit"]')?.innerText?.replace(/\n/g, ' ')
  return `${name} :: ${unit} :: ${b || ''}`
}))
// «Descuentos» row: role / clickable?
out.descuentos = await page.evaluate(() => {
  const el = [...document.querySelectorAll('span')].find((s) => s.innerText.trim() === 'Descuentos')
  if (!el) return null
  const cs = getComputedStyle(el)
  return { tag: el.tagName, role: el.getAttribute('role'), tabindex: el.getAttribute('tabindex'), cursor: cs.cursor, color: cs.color, parentTag: el.parentElement.tagName, title: el.getAttribute('title') }
})
const desc = page.getByText('Descuentos', { exact: true })
if (await desc.count()) {
  await desc.hover(); await page.waitForTimeout(700)
  out.descTooltip = await page.locator('[role="tooltip"]').allInnerTexts()
  await desc.click(); await page.waitForTimeout(700)
  out.descClickDialogs = await page.locator('[role="dialog"], [role="menu"]').count()
  await page.locator('[data-testid="cart-footer"]').screenshot({ path: 'odd/evidence/pos-sale-ux/shots/S6-descuentos-no-customer-1920x1080.png' })
}
out.orderPromoRow = await page.locator('[data-testid="order-promotion-row"]').allInnerTexts()

// ⋮ menu of the first line
const menuBtn = rows.first().locator('[data-testid="sale-item-menu"] button, button[aria-label^="Opciones de"]').first()
await menuBtn.click(); await page.waitForTimeout(600)
out.menuItems = await page.locator('[role="menuitem"]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return `${e.innerText.trim()} ${Math.round(r.width)}x${Math.round(r.height)}` }))
await shot(page, 'A-line-menu-1920x1080')
await page.keyboard.press('Escape'); await page.waitForTimeout(400)
out.focusAfterMenuEsc = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName)

async function openMenuItem(label) {
  await menuBtn.click(); await page.waitForTimeout(500)
  await page.getByRole('menuitem', { name: label }).click(); await page.waitForTimeout(1000)
}
async function dialogInfo() {
  return page.evaluate(() => {
    const d = [...document.querySelectorAll('[role="dialog"]')].pop()
    if (!d) return null
    const r = d.getBoundingClientRect()
    return {
      text: d.innerText.slice(0, 900).replace(/\n+/g, ' | '),
      w: Math.round(r.width), h: Math.round(r.height),
      radios: d.querySelectorAll('[role="radio"], input[type="radio"]').length,
      checks: d.querySelectorAll('[role="checkbox"], input[type="checkbox"]').length,
      nativeSelect: d.querySelectorAll('select').length,
      inputs: [...d.querySelectorAll('input')].map((i) => `${i.type}[${i.getAttribute('aria-label') || i.id || ''}]=${i.value}`),
      labelledBy: d.getAttribute('aria-labelledby'), name: d.getAttribute('aria-label'),
      focus: document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('aria-label') || document.activeElement?.innerText?.slice(0, 30) || ''),
    }
  })
}
for (const [label, file] of [['Ver detalles', 'A-line-detalles'], ['Agregar descuento', 'A-line-descuento'], ['Cambiar precio', 'S8-price-dialog']]) {
  try {
    await openMenuItem(label)
    out['dlg:' + label] = await dialogInfo()
    await shot(page, `${file}-1920x1080`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(600)
    out['dlgEsc:' + label] = { open: await page.locator('[role="dialog"]').count(), focus: await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName) }
  } catch (e) { out['dlg:' + label] = 'ERR ' + e.message.split('\n')[0] }
}
// Price dialog at 1366 and 390 too (zero price list visible?)
for (const vpn of ['1366x768', '390x844']) {
  await page.setViewportSize(VIEWPORTS[vpn]); await page.waitForTimeout(800)
  if (vpn === '390x844') {
    // open cart sheet
    const ver = page.getByRole('button', { name: /Ver carrito/ })
    if (await ver.count()) { await ver.click(); await page.waitForTimeout(1000) }
  }
  try {
    const mb = page.locator('button[aria-label^="Opciones de"]:visible').first()
    await mb.click({ timeout: 5000 }); await page.waitForTimeout(500)
    await page.getByRole('menuitem', { name: 'Cambiar precio' }).click(); await page.waitForTimeout(1000)
    out['price:' + vpn] = await dialogInfo()
    await shot(page, `S8-price-dialog-${vpn}`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  } catch (e) { out['price:' + vpn] = 'ERR ' + e.message.split('\n')[0]; await shot(page, `S8-price-dialog-fail-${vpn}`) }
  if (vpn === '390x844') { await page.keyboard.press('Escape'); await page.waitForTimeout(500) }
}
await page.setViewportSize(VIEWPORTS['1920x1080']); await page.waitForTimeout(800)
// Stepper: + then − then − at 1, then type 999
const r0 = rows.first()
const qty = r0.locator('input').first()
out.qtyStart = await qty.inputValue()
await r0.getByRole('button', { name: 'Incrementar' }).click(); await page.waitForTimeout(1200)
out.qtyAfterInc = await qty.inputValue()
await r0.getByRole('button', { name: 'Decrementar' }).click(); await page.waitForTimeout(1200)
out.qtyAfterDec = await qty.inputValue()
out.decDisabledAt1 = await r0.getByRole('button', { name: 'Decrementar' }).isDisabled()
await qty.fill('999'); await qty.press('Enter'); await page.waitForTimeout(1500)
out.qtyAfter999 = await qty.inputValue()
out.toastAfter999 = await page.locator('li[data-sonner-toast], [role="alert"], [role="status"]').allInnerTexts()
await shot(page, 'A-qty-999-1920x1080')
await qty.fill('1'); await qty.press('Enter'); await page.waitForTimeout(1500)
console.log(JSON.stringify(out, null, 1))
await browser.close()
