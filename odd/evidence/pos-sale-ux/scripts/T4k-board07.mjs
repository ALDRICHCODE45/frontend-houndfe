// T4k: screenshots of board 07 (Pasar a pedido: resumen y ajuste del cobro de envío), opened as a file.
// Output: shots/T4k-board07-*.png. Read-only on the board.
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require('@playwright/test')
const SHOTS = path.resolve('odd/evidence/pos-sale-ux/shots')
const FILE = 'file://' + path.resolve('design/pos-sale-ux-redesign/07-pedido-ajuste-envio.html')
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1446, height: 900 }, locale: 'es-MX' })
await page.goto(FILE)
await page.waitForTimeout(800)
const shot = async (name, loc) => {
  const p = path.join(SHOTS, `T4k-board07-${name}.png`)
  if (loc) await loc.screenshot({ path: p })
  else await page.screenshot({ path: p, fullPage: true })
  console.log('shot', path.relative(process.cwd(), p))
}
const info = await page.evaluate(() =>
  [...document.querySelectorAll('.frame-wrap, .states, section, .frame')].map((e) => {
    const r = e.getBoundingClientRect()
    return `${e.tagName}.${e.className} ${Math.round(r.x)},${Math.round(r.y + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)} | ${e.textContent.replace(/\s+/g, ' ').trim().slice(0, 60)}`
  }),
)
console.log(info.join('\n'))
await shot('full')
const wraps = page.locator('.frame-wrap')
const n = await wraps.count()
for (let i = 0; i < n; i++) await shot(`frame${i + 1}`, wraps.nth(i))
// Frame 1 zoom on the summary panel.
const sums = page.locator('.osum')
for (let i = 0; i < (await sums.count()); i++) await shot(`summary${i + 1}`, sums.nth(i))
// Modal states (frame 2 dialog is the first [data-adjust]).
const dlg = page.locator('[data-adjust]').first()
await shot('modal-free', dlg)
const cards = dlg.locator('.ccards > .ccard')
const names = ['free', 'percent', 'amount', 'fixed', 'default']
for (let i = 1; i < (await cards.count()); i++) {
  const c = cards.nth(i)
  if ((await c.getAttribute('class')).includes('off')) continue
  await c.click()
  await page.waitForTimeout(200)
  await shot(`modal-${names[i] ?? i}`, dlg)
}
await cards.first().click()
const dlg2 = page.locator('[data-adjust]').nth(1)
if (await dlg2.count()) await shot('modal-unchanged-state', dlg2)
await shot('states', page.locator('section.sect').last())
// Remaining states blocks after the frames.
const tail = await page.evaluate(() => {
  const all = [...document.querySelectorAll('.frame-wrap')]
  const last = all[all.length - 1]
  return { y: last.getBoundingClientRect().bottom + scrollY, h: document.documentElement.scrollHeight }
})
console.log('tail', JSON.stringify(tail))
await browser.close()
