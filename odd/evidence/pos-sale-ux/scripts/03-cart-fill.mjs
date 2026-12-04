// A: search variants, add many products, measure lines per viewport, stepper/trash/menu.
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1366x768'])
await page.goto(BASE + '/pos/ventas/nueva')
await page.waitForTimeout(3000)
const search = page.locator('input[aria-label="Buscar producto"]')
const out = {}
async function countCards() {
  return page.locator('button:has-text("Agregar"), button:has-text("Ver variantes")').count()
}
for (const q of ['collar', 'DEVSEED-ACU-001', '7501', 'zzzzqx', 'perro mediano']) {
  await search.fill(q)
  await page.waitForTimeout(1500)
  out['search:' + q] = { results: await countCards(), text: (await page.locator('body').innerText()).match(/\d+ productos?|Sin resultados[^\n]*|No (hay|encontramos)[^\n]*/gi) }
  await shot(page, `A-search-${q.replace(/[^a-z0-9]/gi, '_')}-1366x768`)
}
await search.fill('')
await page.waitForTimeout(1500)
// category chip
await page.getByRole('button', { name: /Alimento para gato/ }).first().click()
await page.waitForTimeout(1200)
out.chipGato = { results: await countCards(), pressed: await page.getByRole('button', { name: /Alimento para gato/ }).first().getAttribute('aria-pressed') }
await page.getByRole('button', { name: /^Todo/ }).first().click()
await page.waitForTimeout(1200)

// Add products: first 10 «Agregar» buttons (simple products)
const before = await page.locator('[data-testid="sale-item-card"]').count()
out.linesBefore = before
const agregar = page.getByRole('button', { name: 'Agregar', exact: true })
const n = await agregar.count()
let added = 0
const toasts = []
for (let i = 0; i < n && added < 11; i++) {
  const b = agregar.nth(i)
  await b.scrollIntoViewIfNeeded()
  await b.click()
  await page.waitForTimeout(900)
  const t = await page.locator('[data-sonner-toast], [role="status"], li[role="alert"], .hf-shell-toast, [data-state="open"][role="alert"]').allInnerTexts().catch(() => [])
  if (t.length) toasts.push(t.join(' / ').slice(0, 160))
  added++
}
out.toasts = [...new Set(toasts)]
await page.waitForTimeout(1500)
out.linesAfter = await page.locator('[data-testid="sale-item-card"]').count()

async function measure(label) {
  const m = await page.evaluate(() => {
    const body = document.querySelector('[data-testid="cart-body"]')
    if (!body) return null
    const br = body.getBoundingClientRect()
    const cards = [...body.querySelectorAll('[data-testid="sale-item-card"]')]
    const heights = cards.map((c) => c.getBoundingClientRect().height)
    const fully = cards.filter((c) => { const r = c.getBoundingClientRect(); return r.top >= br.top - 1 && r.bottom <= br.bottom + 1 }).length
    const panel = body.closest('aside, section')?.parentElement
    const cart = body.parentElement.getBoundingClientRect()
    const cat = document.querySelector('input[aria-label="Buscar producto"]')?.closest('section, div.sales-pos-catalog, div')
    const footer = document.querySelector('[data-testid="cart-footer"]')?.getBoundingClientRect()
    const header = document.querySelector('[data-testid="cart-header"]')?.getBoundingClientRect()
    const heading = document.querySelector('[data-testid="cart-heading"]')?.getBoundingClientRect()
    return {
      cartBodyH: Math.round(br.height), cartW: Math.round(cart.width), cartTop: Math.round(cart.top),
      rowH: heights.length ? Math.round(heights[0]) : 0, rowHmax: Math.round(Math.max(...heights, 0)),
      fullyVisible: fully, total: cards.length,
      footerH: footer && Math.round(footer.height), headerH: header && Math.round(header.height), headingH: heading && Math.round(heading.height),
      bodyShare: Math.round((br.height / innerHeight) * 100) + '%',
      vw: innerWidth, vh: innerHeight, docScrollH: document.documentElement.scrollHeight,
    }
  })
  out['measure:' + label] = m
}
await page.locator('[data-testid="cart-body"]').evaluate((el) => (el.scrollTop = 0))
await measure('1366x768')
await shot(page, 'A-cart-full-1366x768')
for (const name of ['1920x1080', '3440x1440']) {
  await page.setViewportSize(VIEWPORTS[name])
  await page.waitForTimeout(1200)
  await measure(name)
  await shot(page, `A-cart-full-${name}`)
}
await page.setViewportSize(VIEWPORTS['1366x768'])
await page.waitForTimeout(800)
// element-level row screenshot
const firstRow = page.locator('[data-testid="sale-item-card"]').first()
await firstRow.screenshot({ path: 'odd/evidence/pos-sale-ux/shots/A-cart-row-detail-1366x768.png' })
// row anatomy targets
out.rowTargets = await firstRow.evaluate((row) => [...row.querySelectorAll('button, input, select, [role="combobox"]')].map((e) => {
  const r = e.getBoundingClientRect()
  return `${e.tagName.toLowerCase()} [${e.getAttribute('aria-label') || ''}] "${(e.innerText || e.value || '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`
}))
console.log(JSON.stringify(out, null, 1))
await browser.close()
