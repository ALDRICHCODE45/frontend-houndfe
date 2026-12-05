// Seller report (Cajero Centro) vs the rows of /pos/ventas (same list API), by month in CDMX.
import { launch, adminCreds, shot, BASE, apiGet } from './lib.mjs'

const SELLER = process.argv[2] ?? 'Cajero Centro'
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
const all = []
for (let p = 1; p < 30; p++) {
  const r = await apiGet(page, `/sales?limit=100&page=${p}`)
  const rows = r.body?.data ?? []
  all.push(...rows)
  if (rows.length < 100) break
}
const cdmxMonth = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }).slice(0, 7)
const mine = all.filter((s) => s.seller?.name === SELLER)
console.log('total sales listed', all.length, '| seller', SELLER, mine.length)
const agg = {}
for (const s of mine) {
  const k = `${s.confirmedAt ? cdmxMonth(s.confirmedAt) : 'sin-confirmar'} ${s.status}`
  agg[k] ??= { n: 0, total: 0, debt: 0, folios: [] }
  agg[k].n++; agg[k].total += s.totalCents; agg[k].debt += s.debtCents ?? 0; agg[k].folios.push(`${s.folio}:${s.paymentStatus}:${s.totalCents}`)
}
console.log(JSON.stringify(agg, null, 1))
await page.goto(BASE + '/admin/users'); await page.waitForLoadState('networkidle')
await page.getByPlaceholder(/Buscar/).first().fill(SELLER === 'Cajero Centro' ? 'cashier@houndfe' : SELLER); await page.waitForTimeout(1500)
await page.locator('tbody tr').first().getByRole('button').last().click()
await page.getByRole('menuitem', { name: 'Ver reporte de ventas' }).click()
await page.waitForTimeout(3000)
const dr = page.locator('[role="dialog"]').last()
for (const preset of ['Este mes', 'Mes anterior']) {
  await dr.getByRole('button', { name: preset }).first().click(); await page.waitForTimeout(3000)
  console.log(`\nREPORT ${preset}:`, (await dr.innerText()).replace(/\s+/g, ' ').slice(0, 2500))
  await shot(page, `u-report-cajero-${preset.replace(/\W+/g, '_')}`, { fullPage: true })
}
// custom range: try one-day range and an inverted range
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
