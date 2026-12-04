// Per-line non-null promotion/discount fields of the audit drafts (no personal data printed).
import { launch, login, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { page } = await login(browser, VIEWPORTS['1920x1080'])
page.on('response', async (res) => {
  if (!res.url().endsWith('/sales/drafts') || res.request().method() !== 'GET') return
  const j = await res.json().catch(() => null)
  const drafts = Array.isArray(j) ? j : j?.data || j?.items || [j]
  for (const d of drafts) {
    console.log('draft', d.id, 'discountCents', d.discountCents, 'appliedOrderPromotion', JSON.stringify(d.appliedOrderPromotion), 'keys', Object.keys(d).filter((k) => /promo|discount|reward|coupon/i.test(k)).join(','))
    for (const it of d.items || []) {
      const nn = Object.fromEntries(Object.entries(it).filter(([k, v]) => /promo|discount|reward|price|override/i.test(k) && v !== null && v !== false))
      console.log('  ', it.productName, JSON.stringify(nn).slice(0, 300))
    }
  }
})
await page.goto(BASE + '/pos/ventas/nueva')
await page.waitForTimeout(4000)
await browser.close()
