import fs from 'node:fs'
import { launch, ensureSession, adminCreds, apiGet, TMP } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin', log: false })
await ensureSession(page, context, adminCreds(), 'admin')
const r = await apiGet(page, '/promotions?limit=100')
fs.writeFileSync(TMP + '/promotions.json', JSON.stringify(r.body, null, 1))
const items = r.body.data || r.body.items || r.body
for (const p of items) {
  console.log(`${p.status} | ${p.type} | ${p.method} | ${p.title} | ${p.discountType} ${p.discountValue} | min ${p.minPurchaseAmountCents} | buy ${p.buyQuantity} get ${p.getQuantity} @${p.getDiscountPercent}% | ${p.appliesTo} | ${p.startDate} → ${p.endDate} | scope ${p.customerScope} | cap ${p.maxProductUnits} used ${p.consumedProductUnits} | targets ${p.targetItems.map(t => t.targetType + ':' + t.targetId.slice(0, 8)).join(',')} | days ${p.daysOfWeek.map(d => d.day).join(',')} | pl ${p.priceLists.length} | bot ${p.botEligible} | id ${p.id}`)
}
const bo = await apiGet(page, '/backorders?limit=100')
fs.writeFileSync(TMP + '/backorders.json', JSON.stringify(bo.body, null, 1))
console.log('BACKORDERS', bo.status, JSON.stringify(bo.body.counts), bo.body.total)
for (const b of bo.body.items || []) console.log(b.folio, b.status, b.productName, b.quantity, b.customer?.name, b.version, b.id)
await browser.close()
