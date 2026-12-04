// Lista via popup button, tabs (+/switch/close), Vaciar on a 2nd tab, F8 charge dialog (cancel), cotización modal (cancel).
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva')
await page.waitForTimeout(3500)
const out = {}
const totals = async () => page.locator('[data-testid="cart-footer"]').innerText().then((t) => t.replace(/\n+/g, ' | '))
// Lista: covered in the first run of this script + 08b-revert-list.mjs
// F8 → charge dialog
await page.locator('body').click({ position: { x: 600, y: 120 } })
await page.keyboard.press('F8'); await page.waitForTimeout(1500)
out.f8 = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop(); return d && { text: d.innerText.slice(0, 600).replace(/\n+/g, ' | '), w: Math.round(d.getBoundingClientRect().width), h: Math.round(d.getBoundingClientRect().height), focus: document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('aria-label') || document.activeElement?.innerText?.slice(0, 20)) } })
await shot(page, 'A-f8-charge-dialog-1920x1080')
await page.keyboard.press('Escape'); await page.waitForTimeout(800)
out.f8closed = (await page.locator('[role="dialog"]').count()) === 0
out.f8focusReturn = await page.evaluate(() => document.activeElement?.tagName + ' ' + (document.activeElement?.innerText?.slice(0, 20) || ''))

// Ctrl+K while focus inside product search
const search = page.locator('input[aria-label="Buscar producto"]')
await search.click(); await page.keyboard.press('Control+k'); await page.waitForTimeout(800)
out.ctrlKFromInput = await page.evaluate(() => ({ active: document.activeElement?.getAttribute('placeholder'), palette: !!document.querySelector('[role="dialog"]') }))
await page.keyboard.press('Escape'); await page.waitForTimeout(500)

// Pasar a cotización modal (look, cancel)
await page.locator('[data-testid="sale-to-quotation-trigger"]').click(); await page.waitForTimeout(1500)
out.quote = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop(); return d && d.innerText.slice(0, 600).replace(/\n+/g, ' | ') })
await shot(page, 'S5-pasar-a-cotizacion-1920x1080')
await page.keyboard.press('Escape'); await page.waitForTimeout(800)

// Tabs: + creates a new sale tab
const tabsBefore = await page.locator('[data-testid^="tab-"]').count()
await page.locator('[data-testid="create-tab"]').click(); await page.waitForTimeout(2500)
out.tabsAfterPlus = await page.locator('[data-testid^="tab-"]').evaluateAll((els) => els.map((e) => e.innerText.replace(/\n/g, ' ')))
out.tabSemantics = await page.locator('[data-testid="draft-tabs-scroll"]').evaluate((e) => ({ role: e.getAttribute('role'), childRoles: [...e.children].map((c) => c.getAttribute('role') || c.tagName).join(','), selected: [...e.querySelectorAll('[aria-selected],[aria-current]')].length }))
out.closeTabTarget = await page.locator('[data-testid^="close-tab-"]').first().evaluate((e) => { const r = e.getBoundingClientRect(); return `${e.getAttribute('aria-label')} ${Math.round(r.width)}x${Math.round(r.height)}` })
await shot(page, 'A-tab-new-empty-1920x1080')
// Add 2 products in the new tab, then Vaciar
const ag = page.getByRole('button', { name: 'Agregar', exact: true })
await ag.nth(0).click(); await page.waitForTimeout(1000)
await ag.nth(3).click(); await page.waitForTimeout(1500)
out.newTabLines = await page.locator('[data-testid="sale-item-card"]').count()
await page.locator('[data-testid="totals-clear"]').click(); await page.waitForTimeout(1000)
out.vaciarDialog = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].pop(); return d && d.innerText.replace(/\n+/g, ' | ') })
await shot(page, 'A-vaciar-confirm-1920x1080')
const conf = page.locator('[role="dialog"], [role="alertdialog"]').getByRole('button', { name: /Vaciar|Confirmar|Sí/ }).last()
if (await conf.count()) { await conf.click(); await page.waitForTimeout(1500) }
out.afterVaciar = await page.locator('[data-testid="sale-item-card"]').count()
out.emptyCartText = await page.locator('[data-testid="cart-body"]').innerText().catch(() => '')
await shot(page, 'A-after-vaciar-1920x1080')
// Close the new (now empty) tab
const tabs = await page.locator('[data-testid^="close-tab-"]').all()
await tabs[tabs.length - 1].click(); await page.waitForTimeout(1500)
out.closeDialog = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].pop(); return d && d.innerText.replace(/\n+/g, ' | ') })
if (out.closeDialog) { await shot(page, 'A-close-tab-confirm-1920x1080'); await page.locator('[role="dialog"], [role="alertdialog"]').getByRole('button').filter({ hasText: /Cerrar|Descartar|Eliminar|Confirmar/ }).last().click(); await page.waitForTimeout(1500) }
out.tabsEnd = await page.locator('[data-testid^="tab-"]').evaluateAll((els) => els.map((e) => e.innerText.replace(/\n/g, ' ')))
console.log(JSON.stringify(out, null, 1))
await browser.close()
