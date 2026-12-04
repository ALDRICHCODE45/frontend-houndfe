// Find POS products that carry shipping dimensions (to get a quotable Paquetería cart). Prints names + dim fields only.
import { launch, login, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { page } = await login(browser, VIEWPORTS['1920x1080'])
const found = new Map()
page.on('response', async (res) => {
  if (!res.url().includes(':3000') || res.request().method() !== 'GET' || !/product/i.test(res.url())) return
  const j = await res.json().catch(() => null); if (!j) return
  const list = Array.isArray(j) ? j : j.data || j.items || []
  for (const p of list) {
    const dims = Object.fromEntries(Object.entries(p).filter(([k, v]) => /weight|length|width|height|peso|dimension/i.test(k) && v != null))
    if (Object.keys(dims).length) found.set(p.name || p.productName, JSON.stringify(dims).slice(0, 160))
  }
  if (!list.length) console.log('url', res.url().replace(/.*:3000/, ''), Object.keys(j).slice(0, 10))
})
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(5000)
console.log([...found].slice(0, 40).map((x) => x.join(' :: ')).join('\n') || 'no dims in catalog payload')
await browser.close()
