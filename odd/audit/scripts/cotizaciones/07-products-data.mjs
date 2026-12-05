import fs from 'node:fs'
import { launch, ensureSession, adminCreds, apiGet, TMP } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin', log: false })
await ensureSession(page, context, adminCreds(), 'admin')
const r = await apiGet(page, '/products')
const arr = Array.isArray(r.body) ? r.body : (r.body.data || r.body.items || [])
fs.writeFileSync(TMP + '/products.json', JSON.stringify(arr, null, 1))
console.log('products', r.status, arr.length)
const want = ['523ecbf3', 'd08db9fb', 'feedfd3f', '5cd19400', '923df214', '39456f4f']
for (const p of arr) {
  const mark = want.some(w => p.id.startsWith(w)) ? '***' : '   '
  const price = p.price ?? p.salePriceCents ?? p.prices?.[0]?.priceCents ?? JSON.stringify(p.priceCents ?? p.publicPrice ?? '')
  console.log(mark, p.id.slice(0, 8), '|', p.name, '|', price, '| qty', p.quantity, '| avail', p.availableToSell, '| var', p.hasVariants, '| sku', p.sku)
}
console.log(Object.keys(arr[0] || {}).join(','))
await browser.close()
