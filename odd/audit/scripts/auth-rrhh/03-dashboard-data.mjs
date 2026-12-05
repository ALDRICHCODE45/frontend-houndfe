// Cross-checks dashboard aggregates against the sales list (read-only GETs with the session token).
import { launch, BASE, sleep, PRIV } from './lib.mjs'

const { browser, page } = await launch({ state: `${PRIV}/admin-centro-state.json` })
await page.goto(`${BASE}/dashboard`)
await page.waitForLoadState('networkidle')
const res = await page.evaluate(async () => {
  const tok = localStorage.getItem('hound.auth.accessToken')
  const h = { Authorization: `Bearer ${tok}` }
  const g = async (p) => {
    const r = await fetch(`http://localhost:3003${p}`, { headers: h })
    let b = await r.text()
    try { b = JSON.parse(b) } catch {}
    return { s: r.status, b }
  }
  const summary = await g('/analytics/sales/summary?from=2026-12-01&to=2026-12-06')
  const ts = await g('/analytics/sales/timeseries?from=2026-12-01&to=2026-12-06&interval=day')
  const sales = await g('/sales?status=CONFIRMED&sortBy=confirmedAt&sortOrder=desc&page=1&limit=50')
  const today = await g('/analytics/sales/summary?from=2026-12-05&to=2026-12-06')
  const prev = await g('/analytics/sales/summary?from=2026-11-01&to=2026-12-01')
  return { summary, ts, sales, today, prev }
})
const unwrap = (x) => x?.data ?? x
console.log('SUMMARY', JSON.stringify(unwrap(res.summary.b)))
console.log('TODAY', JSON.stringify(unwrap(res.today.b)))
console.log('PREV', JSON.stringify(unwrap(res.prev.b)))
console.log('TS', JSON.stringify(unwrap(res.ts.b)?.points?.map((p) => [p.date, p.netSalesCents, p.grossSalesCents, p.saleCount])))
const sl = unwrap(res.sales.b)
const items = sl.items ?? sl.data ?? sl
console.log('sales keys', Object.keys(sl), Array.isArray(items) ? items.length : typeof items)
if (Array.isArray(items)) {
  console.log('first item keys', Object.keys(items[0] ?? {}))
  for (const s of items.filter((s) => (s.confirmedAt ?? '') >= '2026-12-01T06:00')) {
    console.log(s.folio, s.confirmedAt, s.totalCents ?? s.total, s.subtotalCents, s.discountCents ?? s.discountTotalCents, s.shippingCents ?? s.shippingCostCents, s.paidCents ?? s.paidAmountCents, s.paymentStatus, s.deliveryMethod)
  }
}
await browser.close()
