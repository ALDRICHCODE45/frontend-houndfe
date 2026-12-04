// Mobile 390x844 (touch): chips swipe, cart sheet, row anatomy, line menu, price dialog, header actions.
import fs from 'node:fs'
import { launch, login, shot, BASE, STATE } from './lib.mjs'
const browser = await launch()
// ensure state exists
if (!fs.existsSync(STATE)) { const { ctx } = await login(browser); await ctx.close() }
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: STATE, locale: 'es-MX' })
const page = await ctx.newPage()
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(4000)
const out = {}
// chip row swipe via touch-scroll (dispatch scrollBy as a swipe proxy) and check affordance
const row = page.locator('.sales-pos-categories').first()
out.chipRow = await row.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, sl: e.scrollLeft, mask: getComputedStyle(e).maskImage || getComputedStyle(e).webkitMaskImage, scrollbar: getComputedStyle(e).scrollbarWidth, snap: getComputedStyle(e).scrollSnapType }))
// real touch swipe with CDP
const box = await row.boundingBox()
const cdp = await ctx.newCDPSession(page)
await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(box.x + box.width - 30), y: Math.round(box.y + box.height / 2), xDistance: -250, yDistance: 0, gestureSourceType: 'touch', speed: 800 })
await page.waitForTimeout(800)
out.chipRowAfterSwipe = await row.evaluate((e) => e.scrollLeft)
await shot(page, 'S4-chips-after-swipe-390x844')
await row.evaluate((e) => (e.scrollLeft = 0))
// header + tabs on mobile
await shot(page, 'A-mobile-catalog-390x844', { fullPage: false })
// open cart sheet
await page.locator('[data-testid="mobile-cart-fab"]').click(); await page.waitForTimeout(1500)
await shot(page, 'A-mobile-cart-sheet-390x844')
out.sheet = await page.evaluate(() => {
  const d = [...document.querySelectorAll('[role="dialog"]')].pop()
  const body = d?.querySelector('[data-testid="cart-body"]')
  const br = body?.getBoundingClientRect()
  const cards = body ? [...body.querySelectorAll('[data-testid="sale-item-card"]')] : []
  return {
    dialog: !!d, sheetH: d && Math.round(d.getBoundingClientRect().height),
    bodyH: br && Math.round(br.height), rowH: cards[0] && Math.round(cards[0].getBoundingClientRect().height),
    full: cards.filter((c) => { const r = c.getBoundingClientRect(); return r.top >= br.top - 1 && r.bottom <= br.bottom + 1 }).length,
    total: cards.length,
    headerText: d?.querySelector('[data-testid="cart-heading"]')?.innerText.replace(/\n/g, ' | '),
    headerCtrls: d ? [...d.querySelectorAll('[data-testid="cart-header"] button, [data-testid="cart-header"] input, [data-testid="cart-actions-toolbar"] button')].map((e) => { const r = e.getBoundingClientRect(); return `[${e.getAttribute('aria-label') || ''}] "${e.innerText.trim()}" ${Math.round(r.width)}x${Math.round(r.height)}` }) : [],
    rowTargets: cards[0] ? [...cards[0].querySelectorAll('button, input')].map((e) => { const r = e.getBoundingClientRect(); return `[${e.getAttribute('aria-label') || ''}] ${Math.round(r.width)}x${Math.round(r.height)}` }) : [],
  }
})
// line menu inside sheet
const sheet = page.locator('[role="dialog"]').last()
const mb = sheet.locator('button[aria-label^="Opciones de"]').filter({ hasNot: page.locator('[aria-label="Opciones de venta"]') })
const lineMenu = sheet.locator('[data-testid="sale-item-card"] button[aria-label^="Opciones de"]').first()
await lineMenu.click(); await page.waitForTimeout(700)
out.menuItems = await page.locator('[role="menuitem"]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return `${e.innerText.trim()} ${Math.round(r.width)}x${Math.round(r.height)}` }))
await shot(page, 'A-mobile-line-menu-390x844')
await page.getByRole('menuitem', { name: 'Cambiar precio' }).click(); await page.waitForTimeout(1200)
await shot(page, 'S8-price-dialog-390x844')
out.priceDlg = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop(); const r = d.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), radios: d.querySelectorAll('[role="radio"]').length, radioSize: [...d.querySelectorAll('[role="radio"]')].map((x) => { const b = x.getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)}` }).join(',') } })
await page.keyboard.press('Escape'); await page.waitForTimeout(800)
out.sheetStillOpenAfterEsc = await page.locator('[role="dialog"]').count()
// sale ⋯ menu inside the sheet
const saleMenu = sheet.getByRole('button', { name: 'Opciones de venta' })
if (await saleMenu.count()) { await saleMenu.click(); await page.waitForTimeout(600); out.saleMenu = await page.locator('[role="menuitem"]').allInnerTexts(); await shot(page, 'S5-mobile-sale-menu-390x844'); await page.keyboard.press('Escape'); await page.waitForTimeout(400) }
// scroll sheet to bottom (totals)
await sheet.evaluate((d) => d.querySelectorAll('*').forEach((e) => { if (e.scrollHeight > e.clientHeight + 4) e.scrollTop = e.scrollHeight }))
await shot(page, 'A-mobile-cart-sheet-bottom-390x844')
console.log(JSON.stringify(out, null, 1))
await browser.close()
