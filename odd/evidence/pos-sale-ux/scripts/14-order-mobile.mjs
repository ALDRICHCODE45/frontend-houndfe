// B mobile (fresh 390x844 touch context): cart sheet → Pasar a pedido → Paquetería, scroll the workspace.
import fs from 'node:fs'
import { launch, login, shot, BASE, STATE } from './lib.mjs'
const browser = await launch()
if (!fs.existsSync(STATE)) { const { ctx } = await login(browser); await ctx.close() }
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: STATE, locale: 'es-MX' })
const page = await ctx.newPage()
const out = {}
const step = async (n, fn) => { try { await fn() } catch (e) { out['ERR:' + n] = e.message.split('\n')[0] } }
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(4000)
await shot(page, 'B-mobile-fresh-load-390x844')
out.initial = { docH: await page.evaluate(() => document.documentElement.scrollHeight), hasVolver: await page.getByRole('button', { name: 'Volver a venta' }).count() }
await step('tab', async () => { const tabs = page.locator('[data-testid^="tab-"]'); const t = await tabs.allInnerTexts(); const i = t.findIndex((x) => /\n2$/.test(x.trim())); if (i >= 0) { await tabs.nth(i).click(); await page.waitForTimeout(2000) } })
await step('enterOrder', async () => {
  if (await page.getByRole('button', { name: 'Volver a venta' }).count()) return
  await page.locator('[data-testid="mobile-cart-fab"]').click(); await page.waitForTimeout(1200)
  await page.locator('[role="dialog"] [data-testid="sale-to-order-trigger"]').click(); await page.waitForTimeout(3000)
})
await shot(page, 'B-mobile-order-top-390x844')
await step('paq', async () => { const p = page.getByText('Paquetería', { exact: true }).first(); if (await p.count()) { await p.click(); await page.waitForTimeout(8000) } })
await shot(page, 'B-mobile-order-paq-390x844')
await shot(page, 'B-mobile-order-paq-full-390x844', { fullPage: true })
out.layout = await page.evaluate(() => {
  const vis = (re) => [...document.querySelectorAll('h2,h3,p,span,div')].filter((e) => e.children.length === 0 && re.test(e.innerText || '')).slice(0, 2).map((e) => { const r = e.getBoundingClientRect(); return `${e.innerText.slice(0, 30)} y=${Math.round(r.top)} h=${Math.round(r.height)}` })
  return { docH: document.documentElement.scrollHeight, overflowX: document.documentElement.scrollWidth - innerWidth, entrega: vis(/^Entrega$/), tarifa: vis(/^Elige la tarifa$/), cobrar: [...document.querySelectorAll('button')].filter((b) => /Cobrar pedido/.test(b.innerText)).map((b) => { const r = b.getBoundingClientRect(); return `y=${Math.round(r.top)} h=${Math.round(r.height)}` }) }
})
// try scrolling every scroller to see the workspace
await step('scroll', async () => {
  const sc = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).map((e) => `${e.tagName}.${e.className.toString().slice(0, 40)} sh=${e.scrollHeight} ch=${e.clientHeight}`))
  out.scrollers = sc
  await page.evaluate(() => { const s = [...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)); s.forEach((e) => (e.scrollTop = 600)) })
  await page.waitForTimeout(600)
  await shot(page, 'B-mobile-order-scrolled-390x844')
})
await step('upsellChip', async () => {
  out.chip = await page.evaluate(() => { const el = [...document.querySelectorAll('span,p,div')].find((e) => e.children.length === 0 && /^Te faltan/.test((e.innerText || '').trim())); if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); const p = el.parentElement.getBoundingClientRect(); return { text: el.innerText, w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), parentRight: Math.round(p.right), vw: innerWidth, ws: cs.whiteSpace, clipped: el.scrollWidth > el.clientWidth + 1 } })
})
console.log(JSON.stringify(out, null, 1))
await browser.close()
