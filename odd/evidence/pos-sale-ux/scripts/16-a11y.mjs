// C: keyboard pass, focus visibility, target sizes, accessible names, contrast, live regions, landmarks (sale screen, 1920x1080 and 1366x768).
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(3500)
const out = {}
const step = async (n, fn) => { try { await fn() } catch (e) { out['ERR:' + n] = e.message.split('\n')[0] } }
// ensure sale mode on the 10-line tab
await step('sale', async () => { if (await page.getByRole('button', { name: 'Volver a venta' }).count()) { await page.getByRole('button', { name: 'Volver a venta' }).click(); await page.waitForTimeout(2000) } const tabs = page.locator('[data-testid^="tab-"]'); const t = await tabs.allInnerTexts(); const i = t.findIndex((x) => /\n10$/.test(x.trim())); if (i >= 0) { await tabs.nth(i).click(); await page.waitForTimeout(2000) } if (await page.getByRole('button', { name: 'Volver a venta' }).count()) { await page.getByRole('button', { name: 'Volver a venta' }).click(); await page.waitForTimeout(2000) } })
// Landmarks / lang / live regions
out.doc = await page.evaluate(() => ({
  lang: document.documentElement.lang,
  main: document.querySelectorAll('main, [role="main"]').length,
  nav: document.querySelectorAll('nav, [role="navigation"]').length,
  h1: [...document.querySelectorAll('h1')].map((h) => h.innerText),
  live: [...document.querySelectorAll('[aria-live], [role="status"], [role="alert"], [role="log"]')].map((e) => `${e.tagName} live=${e.getAttribute('aria-live')} role=${e.getAttribute('role')} "${(e.innerText || '').slice(0, 40).replace(/\n/g, ' ')}"`),
  totalInLive: !!document.querySelector('[data-testid="total-amount"]')?.closest('[aria-live], [role="status"]'),
}))
// Unlabeled interactive elements
out.unlabeled = await page.evaluate(() => {
  const name = (e) => (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') && document.getElementById(e.getAttribute('aria-labelledby'))?.innerText || e.innerText || e.getAttribute('title') || (e.id && document.querySelector(`label[for="${e.id}"]`)?.innerText) || e.closest('label')?.innerText || '').trim()
  return [...document.querySelectorAll('button, input, [role="combobox"], [role="button"], a[href]')].filter((e) => e.getBoundingClientRect().width > 0 && !name(e)).map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName} testid=${e.closest('[data-testid]')?.getAttribute('data-testid')} cls=${e.className.toString().slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}` }).slice(0, 40)
})
out.englishLabels = await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).filter((l) => /^(Show|Hide|Close|Open|Remove|Clear|Increment|Decrement|Search)\b/.test(l)).filter((v, i, a) => a.indexOf(v) === i))
// Target sizes (sale screen, 1920)
const targets = async () => page.evaluate(() => {
  const pick = (sel, label) => [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width > 0).slice(0, 1).map((e) => { const r = e.getBoundingClientRect(); const w = Math.round(r.width), h = Math.round(r.height); return `${label}: ${w}x${h}${Math.min(w, h) < 24 ? ' <24 FAIL 2.5.8' : Math.min(w, h) < 44 ? ' <44 (2.5.5 AAA / DS 44px)' : ''}` })[0] || `${label}: n/a`
  return [
    pick('[data-testid="sale-item-card"] button[aria-label="Decrementar"]', 'stepper −'),
    pick('[data-testid="sale-item-card"] button[aria-label="Incrementar"]', 'stepper +'),
    pick('[data-testid="sale-item-card"] input', 'qty input'),
    pick('[data-testid="sale-item-remove"]', 'trash'),
    pick('[data-testid="sale-item-card"] button[aria-label^="Opciones de"]', 'line ⋮'),
    pick('[data-testid^="close-tab-"]', 'close tab ×'),
    pick('[data-testid="create-tab"]', 'new tab +'),
    pick('.sales-pos-categories button', 'category chip'),
    pick('[data-testid="cart-header"] button[aria-label="Show popup"]', 'Lista chevron'),
    pick('button[aria-label="Opciones de venta"]', 'sale ⋯'),
    pick('[data-testid="totals-clear"]', 'Vaciar'),
    pick('[data-testid="unassign-customer-trigger"], [data-testid="assign-customer-trigger"]', 'customer action'),
    pick('button[aria-label="Colapsar barra lateral"]', 'sidebar collapse'),
  ]
})
out.targets1920 = await targets()
// Contrast
out.contrast = await page.evaluate(() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 } }
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const blend = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 })
  const bgOf = (el) => { const stack = []; let n = el; while (n) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break } n = n.parentElement } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (const c of stack.reverse()) bg = blend(c, bg); return bg }
  const ratio = (el) => { const cs = getComputedStyle(el); let fg = parse(cs.color); const bg = bgOf(el); fg = blend({ ...fg, a: fg.a * Number(cs.opacity) }, bg); const L1 = lum(fg), L2 = lum(bg); return { ratio: +(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)).toFixed(2)), size: cs.fontSize, weight: cs.fontWeight } }
  const find = (re, label) => { const el = [...document.querySelectorAll('span, p, div, button, kbd, small')].find((e) => e.children.length === 0 && re.test((e.innerText || '').trim()) && e.getBoundingClientRect().width > 0); return el ? `${label}: ${JSON.stringify(ratio(el))}` : `${label}: n/a` }
  return [
    find(/^Solo \d+ disponibles$/, '«Solo N disponibles» (warning)'),
    find(/^\d+ disponibles$/, '«N disponibles»'),
    find(/c\/u$/, '«$ c/u»'),
    find(/^Moneda MXN$/, '«Moneda MXN»'),
    find(/unidades · Revisa/, 'cart support line'),
    find(/^Subtotal$/, 'Subtotal label'),
    find(/^Descuentos$/, 'Descuentos'),
    find(/^K$/, 'kbd K'),
    find(/^F8$/, 'kbd F8 (on primary)'),
    find(/^103$/, 'chip count «103» (on primary)'),
    find(/^14$/, 'chip count «14»'),
    find(/^\d+$/, 'tab/count badge'),
    find(/^Sin asignar$/, '«Sin asignar»'),
    find(/artículos · \d+ unidades/, 'totals count line'),
    find(/^Lista:$/, '«Lista:»'),
    find(/^Cliente:$/, '«Cliente:»'),
  ]
})
// Focus ring visibility + Tab order (first 45 stops)
out.tabOrder = []
await page.locator('body').click({ position: { x: 700, y: 120 } })
for (let i = 0; i < 45; i++) {
  await page.keyboard.press('Tab')
  const f = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return 'BODY'; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none'); const n = (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 32); return `${e.tagName.toLowerCase()} "${n}" ring=${ring ? 'yes' : 'NO'} inView=${r.top >= 0 && r.bottom <= innerHeight}` })
  out.tabOrder.push(f)
}
await shot(page, 'C-focus-after-45-tabs-1920x1080')
// Esc + focus return on line ⋮ → Cambiar precio
await step('focusReturn', async () => {
  const b = page.locator('[data-testid="sale-item-card"] button[aria-label^="Opciones de"]').first()
  await b.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
  out.menuOpensWithEnter = await page.locator('[role="menuitem"]').count()
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(900)
  out.dialogAfterKeyboard = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].pop()?.querySelector('h2, [id*="title"]')?.innerText)
  // radios via keyboard
  await page.keyboard.press('Escape'); await page.waitForTimeout(600)
  out.focusAfterDialogEsc = await page.evaluate(() => document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('aria-label') || ''))
})
// 1366 targets & tab order reach of cart lines
await page.setViewportSize(VIEWPORTS['1366x768']); await page.waitForTimeout(1200)
out.targets1366 = await targets()
out.cartLinesReachable1366 = await page.evaluate(() => { const b = document.querySelector('[data-testid="cart-body"]'); return { bodyH: Math.round(b.getBoundingClientRect().height), scrollH: b.scrollHeight } })
console.log(JSON.stringify(out, null, 1))
await browser.close()
