// Read-only: why are some «Incluir en catálogo en línea» products absent from the public catalog?
import { launch, adminCreds, apiGet } from './lib.mjs'
const { browser, page, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
let all = []
for (let p = 1; p <= 5; p++) { const r = await apiGet(page, `/products?limit=100&page=${p}`); if (!Array.isArray(r.body) || !r.body.length) break; all = all.concat(r.body); if (r.body.length < 100) break }
const names = ['Impermeable para Perro Talla M', 'Arnés Acolchado para Paseo', 'Collar Ajustable de Nailon', 'Collar ajustable', 'Suéter tejido para perro (variantes ocultas)', 'Kit de pecera de vidrio 20 L', 'Paseo de Perros (1 hora)']
for (const n of names) {
  const p = all.find((x) => x.name === n)
  const d = await apiGet(page, `/products/${p.id}`)
  const v = d.body?.variants ?? []
  console.log(`${n}: type=${p.type} hasVariants=${p.hasVariants} variantCount=${p.variantCount} qty=${p.quantity} avail=${p.availableToSell} useStock=${p.useStock} categoryId=${p.categoryId ? 'yes' : 'NO'} onlineStock=${p.onlineStockPresentation}`)
  for (const x of v) console.log(`   variant ${x.name} price=${x.priceCents ?? x.price} qty=${x.quantity} online=${x.includeInOnlineCatalog ?? x.visibleInCatalog ?? x.isVisible ?? '?'}`)
  const pub = await page.evaluate(async (u) => { const r = await fetch(u, { credentials: 'omit' }); return [r.status, (await r.text()).slice(0, 160)] }, `http://localhost:3003/public/catalog/centro/products/${p.id}`)
  console.log('   public detail', pub)
}
await browser.close()
