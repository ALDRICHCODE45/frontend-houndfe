// C: contrast of specific muted/badge texts on the sale and order screens (computed styles, alpha-blended backgrounds).
import { launch, login, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(3500)
const measure = (specs) => page.evaluate((specs) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) { const o = c.match(/oklch|color\(/); return o ? null : null } const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 } }
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const blend = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 })
  const bgOf = (el) => { const st = []; let n = el; while (n) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { st.push(c); if (c.a >= 1) break } n = n.parentElement } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (const c of st.reverse()) bg = blend(c, bg); return bg }
  const opac = (el) => { let o = 1, n = el; while (n) { o *= Number(getComputedStyle(n).opacity); n = n.parentElement } return o }
  return specs.map(([sel, re, label]) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0 && new RegExp(re).test((e.innerText || '').trim()))
    if (!el) return `${label}: n/a`
    const cs = getComputedStyle(el); const raw = parse(cs.color); if (!raw) return `${label}: unparsable color ${cs.color}`
    const bg = bgOf(el); const fg = blend({ ...raw, a: raw.a * opac(el) }, bg)
    const L1 = lum(fg), L2 = lum(bg); const r = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
    const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && Number(cs.fontWeight) >= 700)
    return `${label}: ${r.toFixed(2)}:1 (${cs.fontSize}/${cs.fontWeight})${r < (big ? 3 : 4.5) ? ' FAIL 1.4.3' : ''}`
  })
}, specs)
const sale = await measure([
  ['span, p, div', '^Solo \\d+ disponibles$', '«Solo N disponibles»'],
  ['span, p, div', '^\\d+ disponibles$', '«N disponibles»'],
  ['span', '^Descuentos$', '«Descuentos» label'],
  ['span', '^-\\$', 'discount amount'],
  ['kbd', '^CTRL$|^Ctrl$', 'kbd CTRL (search)'],
  ['span, p', '^Sin asignar$', '«Sin asignar»'],
  ['button', '^Pasar a pedido$', '«Pasar a pedido» button text'],
  ['button', '^Pasar a cotización$', '«Pasar a cotización» button text'],
  ['button', 'Cobrar', 'Cobrar button'],
  ['p, span', '^Alimento básico', 'catalog description'],
  ['p, span, div', '^Tetra ·', 'catalog brand line'],
  ['button', '^Asignar cliente$', '«Asignar cliente»'],
])
// order screen (2-line tab)
const tabs = page.locator('[data-testid^="tab-"]'); const t = await tabs.allInnerTexts(); const i = t.findIndex((x) => /\n2$/.test(x.trim())); if (i >= 0) { await tabs.nth(i).click(); await page.waitForTimeout(2000) }
if (!(await page.getByRole('button', { name: 'Volver a venta' }).count())) { await page.locator('[data-testid="sale-to-order-trigger"]').click(); await page.waitForTimeout(2500) }
const order0 = await measure([
  ['button', 'Cobrar pedido', '«Cobrar pedido» disabled (no method)'],
  ['span, p', '^Elige cómo se entrega', 'warning «Elige cómo…»'],
  ['span, p', '^Se paga completo', 'method description'],
])
await page.getByText('Paquetería', { exact: true }).first().click(); await page.waitForTimeout(9000)
const order = await measure([
  ['span', '^Recomendada$', 'badge «Recomendada»'],
  ['span', '^Skydropx$', 'chip «Skydropx»'],
  ['span', '^Envíos Perros$', 'chip «Envíos Perros»'],
  ['span', '^Pedido$', 'badge «Pedido»'],
  ['span, p', 'cotizado', 'quote meta line'],
  ['span, p, div', '^Seguro no disponible', 'insurance note (disabled block)'],
  ['span, p, div', '^Asegurar el envío$', '«Asegurar el envío» (disabled block)'],
  ['span, p', '^Paquete:$', '«Paquete:»'],
  ['p, span', '^Puede quedar saldo', 'summary note'],
])
console.log(JSON.stringify({ sale, order0, order }, null, 1))
await page.getByRole('button', { name: 'Volver a venta' }).click(); await page.waitForTimeout(1500)
await browser.close()
