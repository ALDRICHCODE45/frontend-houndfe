// Admin read-only: which branches exist and which have the catalog published; product statuses for visibility checks.
import fs from 'node:fs'
import { launch, adminCreds, apiGet } from './lib.mjs'
const { browser, page, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
for (const p of ['/tenants', '/tenants?limit=50', '/auth/me', '/tenants/ced6cc10-a037-4f41-92af-ee69bbb51c8b/catalog-settings']) {
  const r = await apiGet(page, p); console.log(p, r.status, JSON.stringify(r.body).slice(0, 900))
}
const prods = await apiGet(page, '/products?limit=100&page=1')
console.log('products', prods.status, Object.keys(prods.body ?? {}), JSON.stringify(prods.body?.meta ?? prods.body?.total ?? prods.body?.message))
const items = Array.isArray(prods.body) ? prods.body : (prods.body?.data ?? prods.body?.items ?? [])
const statusCount = {}
for (const p of items) { const s = `${p.status ?? p.isActive ?? '?'}|sell=${p.sellInPos ?? p.isSellable ?? '?'}|cat=${p.showInCatalog ?? p.catalogVisible ?? p.publishedOnline ?? '?'}`; statusCount[s] = (statusCount[s] ?? 0) + 1 }
console.log('status combos', statusCount)
console.log('sample keys', Object.keys(items[0] ?? {}).join(','))
fs.writeFileSync('/tmp/houndfe-audit/chatbot-catalogo/products-admin.json', JSON.stringify(items.map((p) => ({ id: p.id, name: p.name, status: p.status, isActive: p.isActive, archivedAt: p.archivedAt, deletedAt: p.deletedAt, showInCatalog: p.showInCatalog, catalog: p.catalog, sellInPos: p.sellInPos })), null, 1))
await browser.close()
