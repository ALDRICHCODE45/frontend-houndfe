// Read-only cross-check: products with «Incluir en catálogo en línea» off must not appear in the public
// catalog (list API nor detail page); hidden-price products show «Consultar precio». Admin GET + anonymous GET.
import { launch, adminCreds, apiGet, shot } from './lib.mjs'
const { browser, page, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
let all = []
for (let p = 1; p <= 5; p++) { const r = await apiGet(page, `/products?limit=100&page=${p}`); if (!Array.isArray(r.body) || !r.body.length) break; all = all.concat(r.body); if (r.body.length < 100) break }
console.log('admin products', all.length)
const off = all.filter((p) => p.includeInOnlineCatalog === false)
const hidden = all.filter((p) => p.hidePriceInOnlineCatalog)
const rx = all.filter((p) => p.requiresPrescription)
const zeroStockOn = all.filter((p) => p.includeInOnlineCatalog && p.useStock && (p.availableToSell ?? p.quantity) <= 0)
console.log('includeInOnlineCatalog=false:', off.map((p) => `${p.name} (${p.id})`))
console.log('hidePrice:', hidden.map((p) => p.name), '| rx:', rx.map((p) => p.name))
console.log('in catalog with 0 stock:', zeroStockOn.map((p) => p.name))
// public list (all pages, default price context)
const pub = []
for (let p = 1; p <= 10; p++) {
  const r = await page.evaluate(async (u) => (await fetch(u, { credentials: 'omit' })).json(), `http://localhost:3003/public/catalog/centro/products?page=${p}&limit=50`)
  const items = r.items ?? r.data ?? []
  pub.push(...items)
  if (!items.length || items.length < 50) { console.log('public meta', JSON.stringify(r.meta ?? {}).slice(0, 200)); break }
}
const pubIds = new Set(pub.map((p) => p.id))
console.log('public count', pub.length, 'admin includeInOnline count', all.filter((p) => p.includeInOnlineCatalog).length)
console.log('LEAK (off but public):', off.filter((p) => pubIds.has(p.id)).map((p) => p.name))
console.log('MISSING (on but not public):', all.filter((p) => p.includeInOnlineCatalog && !pubIds.has(p.id)).map((p) => `${p.name} price=${p.priceCents} prl=${p.supportsAllCatalogPriceLists}/${(p.supportedCatalogPriceListIds ?? []).length}`))
// detail page of an «off» product, anonymously
await page.context().clearCookies()
for (const p of off.slice(0, 2)) {
  const anon = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-MX' })
  const ap = await anon.newPage()
  await ap.goto(`http://localhost:4173/catalogo/centro/p/${p.id}`, { waitUntil: 'commit' }); await ap.waitForTimeout(2500)
  console.log(`detail of off product «${p.name}»:`, (await ap.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, 400))
  await ap.screenshot({ path: `odd/audit/shots/chatbot-catalogo/cat-35-off-product-${p.id.slice(0, 8)}.png` })
  await anon.close()
}
await browser.close()
