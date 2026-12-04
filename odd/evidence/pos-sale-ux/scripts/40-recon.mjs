// Read-only recon for script 40: response shapes of drafts, catalog default order, price lists.
import { api, loginApi } from './40-api-lib.mjs'
const { tenant } = await loginApi()
console.log('tenant', tenant?.name)
const drafts = await api('GET', '/sales/drafts')
console.log('drafts', drafts.length)
for (const d of drafts) console.log(' ', d.id, 'items', d.items?.length, 'disc', d.discountCents, 'unattr', d.unattributedDiscountCents, 'cust', !!d.customerId, 'list', d.priceListName ?? d.priceListId)
if (drafts[0]) console.log('draft keys', Object.keys(drafts[0]).join(','), '\nitem keys', Object.keys(drafts[0].items?.[0] || {}).join(','))
const cat = await api('GET', '/sales/pos-catalog?limit=50&offset=0')
const rows = cat.data || cat.items || cat.products || cat
console.log('catalog keys', Object.keys(cat).join(','), 'rows', rows.length)
console.log('row keys', Object.keys(rows[0] || {}).join(','))
rows.slice(0, 24).forEach((p, i) => console.log(i, p.id, p.name, JSON.stringify({ hasVariants: p.hasVariants, variants: p.variants?.length, stock: p.stock ?? p.availableStock, price: p.priceCents ?? p.price, type: p.type })))
