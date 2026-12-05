// ODD global-search T3b/T3c — visual + behaviour check of the live palette at 1366 and 390
// against the local preview (:4180) of `pnpm build`.
//
// SYNTHETIC: no credentials were available for the dev API (:3000), and no account may be
// created. The session is the same localStorage contract as capture.mjs /
// e2e/responsive/fixtures/auth.ts, and every request that leaves the preview origin is
// answered locally. GET /search answers are built from the handoff 47 examples
// (odd/handoff/47-global-search.md §3–§4); /me/search-recents follows §7.
// Run: node odd/evidence/global-search/capture-t3b.mjs  (writes ./shots/T3b-*.png and ./report-t3b.json)
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ORIGIN = 'http://127.0.0.1:4180'
const here = dirname(fileURLToPath(import.meta.url))
const shots = join(here, 'shots')
mkdirSync(shots, { recursive: true })

const TENANTS = [{ id: 'e2e-tenant-0001', name: 'Sucursal Centro', slug: 'centro' }]
const PERMISSIONS = [
  'read:Sale', 'update:Sale', 'create:Sale', 'read:Customer', 'read:Product', 'create:Product',
  'read:Quotation', 'create:Quotation', 'read:Shipment', 'read:CashRegister', 'create:CashSession', 'create:CashClosing',
  'read:Promotion',
]
const seed = (permissions) => [
  ['hound.auth.accessToken', 'e2e-access-token-0001'],
  ['hound.auth.refreshToken', 'e2e-refresh-token-0001'],
  ['hound.auth.user', JSON.stringify({ id: 'e2e-user-0001', email: 'e2e.session@hound.test', name: 'Paula García', isActive: true, createdAt: '2025-01-02T03:04:05.000Z' })],
  ['hound.auth.permissionCodes', JSON.stringify(permissions)],
  ['hound.auth.currentTenant', JSON.stringify(TENANTS[0])],
  ['hound.auth.memberships', JSON.stringify(TENANTS)],
  ['hound.auth.isSuperAdmin', 'false'],
]

const now = new Date().toISOString()
const line = (id, name, qty, cents) => ({ id, productId: `p-${id}`, variantId: null, productName: name, variantName: null, quantity: qty, unitPriceCents: cents, unitPriceCurrency: 'MXN', subtotalCents: qty * cents, totalCents: qty * cents })
const DRAFTS = [{
  id: 'sale-1', userId: 'e2e-user-0001', status: 'DRAFT', createdAt: now, updatedAt: now,
  items: [line('1', 'Alimento Premium para Perro Adulto 15 kg', 1, 124900), line('2', 'Premios de Entrenamiento Mini Hígado 200 g', 2, 8900)],
  subtotalCents: 142700, totalCents: 142700, customer: null, globalPriceListId: null,
}]

// ── handoff 47 shapes ─────────────────────────────────────────────────────────
const product = (id, title, meta = {}, extra = {}) => ({
  id, title, subtitle: `${meta.brand ?? 'Pro Plan'} · ${meta.sku ?? 'PP-' + id}`,
  meta: { productId: id, variantId: null, sellInPos: true, stock: 18, addable: true, priceCents: 68900, sku: `PP-${id}`, barcode: null, brand: 'Pro Plan', isService: false, hasVariants: false, ...meta },
  ...extra,
})
const PRODUCTS = [
  product('6f0c-01', 'Croquetas Pro Plan Cachorro Raza Mediana 3 kg', { sku: 'PP-CAC-3M' }),
  product('6f0c-02', 'Croquetas Premium Adulto', { brand: 'Marca', sku: 'CRQ-001', priceCents: 25000, stock: 5, barcode: '0012345678905' }),
  product('6f0c-03', "Croquetas Hill's Gato Esterilizado 2 kg", { brand: "Hill's", sku: 'HL-GE-2', priceCents: 38900, stock: 0, addable: false }),
  product('6f0c-04', 'Croquetas Arena Sanitaria', { brand: 'Ever Clean', sku: 'EC-AR', hasVariants: true, addable: false, stock: 40, priceCents: 45900 }),
  product('6f0c-05', 'Croquetas Light Senior 7 kg', { priceCents: 0 }),
  product('6f0c-06', 'Croquetas Whiskas Lata 156 g', { brand: 'Whiskas', priceCents: 4600, stock: 48 }),
  product('6f0c-07', 'Croquetas Pedigree Adulto 4 kg', { brand: 'Pedigree', priceCents: 41900, stock: 1 }),
  product('6f0c-08', 'Croquetas Nupec Cachorro 2 kg', { brand: 'Nupec', priceCents: 52900 }),
  product('6f0c-09', 'Croquetas Diamond Naturals 6 kg', { brand: 'Diamond', priceCents: 99900 }),
  product('6f0c-10', 'Croquetas Royal Canin Mini 3 kg', { brand: 'Royal Canin', priceCents: 74900 }),
]
const CUSTOMERS = [
  { id: 'c1', title: 'Bruno Hernández', subtitle: 'bruno@example.com', meta: { customerId: 'c1', phone: '55 **** 5678', petNames: ['Max'], purchasesCount: 14, lastPurchaseAt: now } },
  { id: 'c2', title: 'Diana Paz Olvera', subtitle: null, match: { field: 'pet', value: 'Bruno' }, meta: { customerId: 'c2', phone: '55 **** 0098', petNames: ['Bruno', 'Lola', 'Kira'], purchasesCount: 2, lastPurchaseAt: null } },
]
const SALES = [{ id: 's46', title: 'A-202612-000046', subtitle: 'José Pérez', meta: { saleId: 's46', folio: 'A-202612-000046', status: 'CONFIRMED', totalCents: 31000, createdAt: '2026-12-03T17:00:00.000Z', customerName: 'José Pérez' } }]
const ORDERS = [{ id: 's45', title: 'A-202612-000045', subtitle: 'Ana Crotte Ruiz', match: { field: 'trackingNumber', value: 'TRK123456789MX' }, meta: { saleId: 's45', folio: 'A-202612-000045', status: 'CONFIRMED', totalCents: 143800, createdAt: '2026-12-03T17:42:00.000Z', customerName: 'Ana Crotte Ruiz', deliveryMethod: 'CARRIER', carrier: 'DHL', trackingNumber: 'TRK123456789MX', shipmentStatus: 'IN_TRANSIT' } }]
const QUOTATIONS = [{ id: 'q77', title: 'C-202612-000077', subtitle: 'José Pérez', meta: { quotationId: 'q77', folio: 'C-202612-000077', status: 'DRAFT', totalCents: 9900, createdAt: '2026-12-04T16:00:00.000Z', expiresAt: '2026-12-11T16:00:00.000Z', customerName: 'José Pérez' } }]
const SHIPMENTS = [{ id: 'sh1', title: 'TRK123456789MX', subtitle: 'DHL · A-202612-000045', meta: { saleId: 's45', shipmentId: 'sh1', carrier: 'DHL', trackingNumber: 'TRK123456789MX', status: 'IN_TRANSIT' } }]

const ORDER = ['products', 'customers', 'sales', 'orders', 'quotations', 'shipments']
function group(scope, items, total, limit) {
  const shown = items.slice(0, limit)
  return { scope, total, totalCapped: total > 100, hasMore: total > shown.length, items: shown }
}
function searchResponse(url) {
  const u = new URL(url)
  const q = (u.searchParams.get('q') ?? '').toLowerCase()
  const scopes = (u.searchParams.get('scopes') ?? ORDER.join(',')).split(',')
  const limit = Number(u.searchParams.get('limit') ?? 3)
  const by = { products: [], customers: [], sales: [], orders: [], quotations: [], shipments: [] }
  const totals = { products: 0, customers: 0, sales: 0, orders: 0, quotations: 0, shipments: 0 }
  let exact = null
  if (q.startsWith('cro')) { by.products = PRODUCTS; totals.products = 23; by.orders = ORDERS; totals.orders = 1 }
  if (q.startsWith('bru')) { by.customers = CUSTOMERS; totals.customers = 2; by.sales = SALES; totals.sales = 1 }
  if (q === 'arena') { by.products = [PRODUCTS[3]]; totals.products = 1 }
  if (q === '0012345678905' || q === '012345678905') {
    by.products = [PRODUCTS[1]]; totals.products = 1
    exact = { scope: 'products', item: { ...PRODUCTS[1], match: { field: 'barcode', value: '0012345678905' } } }
  }
  if (q === '45') {
    by.sales = SALES; totals.sales = 1; by.orders = ORDERS; totals.orders = 1; by.quotations = QUOTATIONS; totals.quotations = 1; by.shipments = SHIPMENTS; totals.shipments = 1
  }
  return {
    groups: ORDER.filter((s) => scopes.includes(s)).map((s) => group(s, by[s], totals[s], limit)),
    exact: exact && scopes.includes(exact.scope) ? exact : null,
  }
}

let recents = [
  { kind: 'customer', refId: 'c1', label: 'Bruno Hernández', at: now },
  { kind: 'sale', refId: 's46', label: 'A-202612-000046', at: now },
  { kind: 'query', label: 'croqueta', at: now },
  { kind: 'page', refId: '/pos/caja', label: 'Caja', at: now },
]

const report = { mode: 'synthetic (no dev-API credentials; responses from handoff 47 examples)', external: [], requests: [], consoleErrors: [], checks: {} }

function api(route, { failSearch = false, delaySearch = 0 } = {}) {
  const req = route.request()
  const url = new URL(req.url())
  const path = url.pathname
  const method = req.method()
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  if (path.endsWith('/search')) {
    // Never record the query text in the report (privacy, risk item 2): scopes and limit only.
    report.requests.push(`GET /search scopes=${url.searchParams.get('scopes')} limit=${url.searchParams.get('limit')}`)
    if (failSearch) return json({ message: 'boom' }, 500)
    const body = searchResponse(req.url())
    return delaySearch ? new Promise((r) => setTimeout(r, delaySearch)).then(() => json(body)) : json(body)
  }
  if (path.endsWith('/me/search-recents')) {
    report.requests.push(`${method} /me/search-recents${method === 'POST' ? ' ' + JSON.stringify({ kind: req.postDataJSON()?.kind, hasRefId: !!req.postDataJSON()?.refId }) : ''}`)
    if (method === 'GET') return json(recents)
    if (method === 'DELETE') { recents = []; return route.fulfill({ status: 204, body: '' }) }
    if (method === 'POST') return json({ ...req.postDataJSON(), at: now }, 201)
  }
  if (/\/sales\/drafts\/[^/]+\/items$/.test(path) && method === 'POST') {
    report.requests.push(`POST ${path} ${JSON.stringify(req.postDataJSON())}`)
    return json(DRAFTS.find((d) => path.includes(`/${d.id}/`)) ?? DRAFTS[0])
  }
  if (/\/sales\/pos-catalog\/[^/]+$/.test(path)) {
    return json({ id: '6f0c-04', name: 'Croquetas Arena Sanitaria', description: null, sku: 'EC-AR', barcode: null, unit: null, hasVariants: true, useStock: true, enabledForPos: true, category: null, brand: { id: 'b', name: 'Ever Clean' }, mainImage: null, images: [], price: null, stock: null,
      variants: [
        { id: 'v5', name: '5 kg', sku: 'EC-AR-5', barcode: null, mainImage: null, price: { priceCents: 45900, priceDecimal: 459, priceListName: 'PUBLICO' }, stock: { quantity: 16, minQuantity: 0, location: null } },
        { id: 'v10', name: '10 kg', sku: 'EC-AR-10', barcode: null, mainImage: null, price: { priceCents: 79900, priceDecimal: 799, priceListName: 'PUBLICO' }, stock: { quantity: 24, minQuantity: 0, location: null } },
      ] })
  }
  if (path.endsWith('/price-lists/global') || path.includes('price-lists')) return json([{ id: 'pl-may', name: 'MAYOREO', isDefault: false }, { id: 'pl-pub', name: 'PUBLICO', isDefault: true }])
  if (path.endsWith('/sales/drafts') && method === 'POST') {
    report.requests.push('POST /sales/drafts')
    const created = { id: `sale-${DRAFTS.length + 1}`, userId: 'e2e-user-0001', status: 'DRAFT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), items: [], subtotalCents: 0, totalCents: 0, customer: null, globalPriceListId: null }
    DRAFTS.push(created)
    return json(created, 201)
  }
  if (path.endsWith('/sales/drafts')) return json(DRAFTS)
  if (path.endsWith('/cash-registers') || path.endsWith('/users/assignable')) return json([])
  if (/\/count$/.test(path)) return json({ count: 0 })
  if (path.includes('applicable-promotions')) return json({ saleId: 'sale-1', promotions: [] })
  return json({ data: [], items: [], total: 0, meta: { total: 0, page: 1, limit: 20, totalPages: 0 } })
}

async function session(browser, viewport, opts = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: opts.theme ?? 'light' })
  await context.addInitScript(({ entries, theme }) => {
    for (const [k, v] of entries) localStorage.setItem(k, v)
    localStorage.setItem('vueuse-color-scheme', theme)
  }, { entries: seed(PERMISSIONS), theme: opts.theme ?? 'light' })
  await context.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith(ORIGIN) || url.startsWith('data:')) return route.continue()
    report.external.push(`${route.request().method()} ${new URL(url).pathname}`)
    return api(route, opts)
  })
  const page = await context.newPage()
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'log') report.consoleErrors.push(`${m.type()}: ${m.text().slice(0, 160)}`) })
  return { context, page }
}

const FIELD = '.hf-gs-dialog input[role="combobox"]'
async function openWithCtrlK(page) {
  await page.keyboard.press('Control+k')
  await page.waitForSelector(FIELD, { timeout: 5000 })
  await page.waitForTimeout(400)
}
async function typeQuery(page, text, wait = 450) {
  await page.fill(FIELD, '')
  await page.type(FIELD, text, { delay: 15 })
  await page.waitForTimeout(wait)
}
const probe = (page) => page.evaluate(() => {
  const input = document.querySelector('.hf-gs-dialog input[role="combobox"]')
  const active = input && document.getElementById(input.getAttribute('aria-activedescendant'))
  return {
    groups: [...document.querySelectorAll('[role="listbox"] [role="group"]')].map((g) => document.getElementById(g.getAttribute('aria-labelledby'))?.textContent.trim()),
    groupActions: [...document.querySelectorAll('[data-slot="gs-group-action"]')].map((b) => b.textContent.trim()),
    active: active?.querySelector('.gs-ti')?.textContent.trim(),
    activeGroup: active?.dataset.group,
    activePrimary: active?.querySelector('[data-slot="gs-primary"]')?.getAttribute('aria-label') ?? null,
    footer: document.querySelector('[data-slot="gs-footer"]')?.textContent.replace(/\s+/g, ' ').trim(),
    status: document.querySelector('.hf-gs-dialog [role="status"]')?.textContent.trim(),
    alert: document.querySelector('.hf-gs-dialog [role="alert"]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
    state: document.querySelector('[data-slot="gs-state"]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
    open: !!document.querySelector('.hf-gs-dialog input[role="combobox"]'),
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }
})

const browser = await chromium.launch()
try {
  // ── 1366 · sale screen ──────────────────────────────────────────────────────
  {
    const { context, page } = await session(browser, { width: 1366, height: 768 })
    await page.goto(`${ORIGIN}/pos/ventas/nueva`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await openWithCtrlK(page)
    report.checks.saleEmpty = await probe(page)
    await page.screenshot({ path: join(shots, 'T3b-01-1366-venta-recientes.png') })

    await typeQuery(page, 'cro')
    report.checks.saleCro = await probe(page)
    await page.screenshot({ path: join(shots, 'T3b-02-1366-venta-cro.png') })

    // Scanner: type the barcode and press Enter at once (before the answer). Nothing is added.
    const addsBefore = report.requests.filter((r) => r.includes('/items')).length
    await page.fill(FIELD, '')
    await page.type(FIELD, '0012345678905', { delay: 5 })
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    report.checks.scannerEarlyEnter = { ...(await probe(page)), addsAfterEarlyEnter: report.requests.filter((r) => r.includes('/items')).length - addsBefore }
    await page.screenshot({ path: join(shots, 'T3b-03-1366-venta-exacta.png') })
    await page.keyboard.press('Enter')
    await page.waitForTimeout(700)
    report.checks.scannerConfirm = { open: !!(await page.$(FIELD)), addsAfterConfirm: report.requests.filter((r) => r.includes('/items')).length - addsBefore }
    await page.screenshot({ path: join(shots, 'T3b-04-1366-venta-agregado.png') })

    // Parent with variants: Ctrl ↵ opens the catalog variant picker.
    await openWithCtrlK(page)
    await typeQuery(page, 'arena')
    report.checks.variantRow = await probe(page)
    await page.keyboard.press('Control+Enter')
    await page.waitForTimeout(900)
    report.checks.variantPicker = await page.evaluate(() => ({ dialogs: [...document.querySelectorAll('[role="dialog"]')].map((d) => d.textContent.replace(/\s+/g, ' ').trim().slice(0, 120)) }))
    await page.screenshot({ path: join(shots, 'T3b-05-1366-venta-variante.png') })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)

    // «Cambiar lista de precios» → the cart selector opens.
    await openWithCtrlK(page)
    await typeQuery(page, 'lista', 300)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(900)
    report.checks.priceList = await page.evaluate(() => ({
      listboxOpen: [...document.querySelectorAll('[role="listbox"]')].some((l) => l.textContent.includes('MAYOREO')),
      focused: document.activeElement?.getAttribute('data-testid'),
    }))
    await page.screenshot({ path: join(shots, 'T3b-06-1366-venta-lista-precios.png') })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)

    // Customers in the sale: «Asignar a esta venta» (masked phone as sent).
    await openWithCtrlK(page)
    await typeQuery(page, 'bru')
    report.checks.saleBru = await probe(page)
    await page.screenshot({ path: join(shots, 'T3b-07-1366-venta-clientes.png') })
    await context.close()
  }

  // ── 1366 · outside the sale ─────────────────────────────────────────────────
  {
    const { context, page } = await session(browser, { width: 1366, height: 768 })
    await page.goto(`${ORIGIN}/pos/ventas`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await openWithCtrlK(page)
    await typeQuery(page, 'cro')
    report.checks.outsideCro = await probe(page)
    await page.screenshot({ path: join(shots, 'T3b-08-1366-fuera-vender-ahora.png') })
    await page.keyboard.press('Tab')
    await page.waitForTimeout(500)
    report.checks.productsScope = await probe(page)
    await page.screenshot({ path: join(shots, 'T3b-09-1366-productos-mostrando.png') })
    await typeQuery(page, 'xoloitzcuintle')
    report.checks.noResults = await probe(page)
    await page.screenshot({ path: join(shots, 'T3b-10-1366-sin-resultados.png') })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
    await openWithCtrlK(page)
    await typeQuery(page, '#45')
    report.checks.folios = await probe(page)
    await page.screenshot({ path: join(shots, 'T3b-11-1366-folios.png') })
    // «Vender ahora» from here: Ctrl ↵ on a product opens the POS and adds it there.
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    await openWithCtrlK(page)
    await typeQuery(page, 'cro')
    const before = report.requests.filter((r) => r.includes('/items')).length
    await page.keyboard.press('Control+Enter')
    await page.waitForTimeout(1500)
    report.checks.sellNow = { path: new URL(page.url()).pathname, adds: report.requests.filter((r) => r.includes('/items')).length - before }
    await page.screenshot({ path: join(shots, 'T3b-12-1366-vender-ahora-en-pos.png') })
    // «Borrar recientes».
    await openWithCtrlK(page)
    const clear = page.locator('[data-slot="gs-group-action"]', { hasText: 'Borrar recientes' })
    if (await clear.count()) { await clear.click(); await page.waitForTimeout(400) }
    report.checks.afterClear = await probe(page)
    await context.close()
  }

  // ── 1366 · loading and error ────────────────────────────────────────────────
  {
    const { context, page } = await session(browser, { width: 1366, height: 768 }, { theme: 'dark', delaySearch: 4000 })
    await page.goto(`${ORIGIN}/pos/ventas`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await openWithCtrlK(page)
    await typeQuery(page, 'cro', 600)
    report.checks.loading = await probe(page)
    await page.screenshot({ path: join(shots, 'T3b-13-1366-oscuro-cargando.png') })
    await context.close()
  }
  {
    const { context, page } = await session(browser, { width: 1366, height: 768 }, { failSearch: true })
    await page.goto(`${ORIGIN}/pos/ventas`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await openWithCtrlK(page)
    await typeQuery(page, 'cro', 800)
    report.checks.error = await probe(page)
    await page.screenshot({ path: join(shots, 'T3b-14-1366-error.png') })
    await context.close()
  }

  // ── 390 · phone ─────────────────────────────────────────────────────────────
  {
    const { context, page } = await session(browser, { width: 390, height: 844 })
    await page.goto(`${ORIGIN}/pos/ventas/nueva`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await page.locator('button[aria-label="Buscar"]').first().click()
    await page.waitForSelector(FIELD)
    await page.waitForTimeout(500)
    report.checks.phoneEmpty = await probe(page)
    await page.screenshot({ path: join(shots, 'T3b-15-390-venta-recientes.png') })
    await typeQuery(page, 'cro')
    report.checks.phoneCro = await probe(page)
    report.checks.phoneTargets = await page.evaluate(() => [...document.querySelectorAll('[data-slot="gs-primary"]')].slice(0, 3).map((b) => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), name: b.getAttribute('aria-label') } }))
    await page.screenshot({ path: join(shots, 'T3b-16-390-venta-cro.png') })
    await typeQuery(page, 'bru')
    await page.screenshot({ path: join(shots, 'T3b-17-390-venta-clientes.png') })
    await context.close()
  }
} finally {
  await browser.close()
}
report.external = [...new Set(report.external)]
writeFileSync(join(here, 'report-t3b.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report.checks, null, 2))
console.log('requests:', JSON.stringify(report.requests.filter((r) => !r.startsWith('GET /search')), null, 1))
console.log('console:', report.consoleErrors.length, JSON.stringify(report.consoleErrors.slice(0, 8)))
