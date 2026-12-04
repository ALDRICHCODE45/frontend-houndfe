// Inspect the draft payload (promotion fields only) to explain the «Descuentos» amount.
import { launch, login, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1920x1080'])
const seen = []
page.on('response', async (res) => {
  const u = res.url()
  if (!u.includes(':3000') || res.request().method() !== 'GET') return
  try {
    const j = await res.json()
    const s = JSON.stringify(j)
    if (!/discount|promotion/i.test(s)) return
    const pick = (o, depth = 0) => {
      if (!o || typeof o !== 'object' || depth > 6) return
      for (const [k, v] of Object.entries(o)) {
        if (/promotion|discount|total|subtotal/i.test(k) && (typeof v !== 'object' || v === null || /applied/i.test(k))) seen.push(`${u.replace(/.*:3000/, '')} ${k}=${JSON.stringify(v).slice(0, 200)}`)
        else pick(v, depth + 1)
      }
    }
    pick(j)
  } catch {}
})
await page.goto(BASE + '/pos/ventas/nueva')
await page.waitForTimeout(4000)
console.log([...new Set(seen)].slice(0, 80).join('\n'))
await browser.close()
