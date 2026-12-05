// ODD global-search T3a — visual check of the shell palette at 1366 and 390 against the
// local preview (:4180). Synthetic session only: the same localStorage contract as
// e2e/responsive/fixtures/auth.ts (no real account, no credentials). Every request that
// leaves the preview origin is answered locally (no backend is called).
// Run: node odd/evidence/global-search/capture.mjs  (writes ./shots/*.png and ./report.json)
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ORIGIN = 'http://127.0.0.1:4180'
const here = dirname(fileURLToPath(import.meta.url))
const shots = join(here, 'shots')
mkdirSync(shots, { recursive: true })

const TENANTS = [
  { id: 'e2e-tenant-0001', name: 'Sucursal Centro', slug: 'centro' },
  { id: 'e2e-tenant-0002', name: 'Sucursal Norte', slug: 'norte' },
]
const PERMISSIONS = [
  'read:Sale', 'update:Sale', 'create:Sale', 'read:Customer', 'read:Product', 'create:Product',
  'read:Quotation', 'create:Quotation', 'read:CashRegister', 'create:CashSession', 'create:CashClosing',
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

const now = '2026-12-04T12:00:00.000Z'
const item = (id, name, qty, cents) => ({ id, productId: `p-${id}`, variantId: null, productName: name, variantName: null, quantity: qty, unitPriceCents: cents, unitPriceCurrency: 'MXN', subtotalCents: qty * cents, totalCents: qty * cents })
const DRAFTS = [{
  id: 'sale-1', userId: 'e2e-user-0001', status: 'DRAFT', createdAt: now, updatedAt: now,
  items: [item('1', 'Alimento Premium para Perro Adulto 15 kg', 1, 124900), item('2', 'Premios de Entrenamiento Mini Hígado 200 g', 2, 8900), item('3', 'Plato de acero inoxidable antiderrapante M', 1, 11900)],
  subtotalCents: 233600, totalCents: 233600, customer: null, globalPriceListId: null,
}]

function mockFor(url) {
  const path = new URL(url).pathname
  if (path.endsWith('/sales/drafts')) return DRAFTS
  if (/\/count$/.test(path)) return { count: 0 }
  if (path.includes('applicable-promotions')) return { saleId: 'sale-1', promotions: [] }
  return { data: [], items: [], total: 0, meta: { total: 0, page: 1, limit: 20, totalPages: 0 } }
}

const report = { external: [], consoleErrors: [], checks: {} }

async function session(browser, viewport, theme = 'light') {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: theme })
  await context.addInitScript(({ entries, theme }) => {
    for (const [k, v] of entries) localStorage.setItem(k, v)
    localStorage.setItem('vueuse-color-scheme', theme)
  }, { entries: seed(PERMISSIONS), theme })
  await context.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith(ORIGIN)) return route.continue()
    if (url.startsWith('data:')) return route.continue()
    report.external.push(`${route.request().method()} ${new URL(url).pathname}`)
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockFor(url)) })
  })
  const page = await context.newPage()
  page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 160)) })
  return { context, page }
}

async function openWithCtrlK(page) {
  await page.keyboard.press('Control+k')
  await page.waitForSelector('.hf-gs-dialog input[role="combobox"]', { timeout: 5000 })
  await page.waitForTimeout(350)
}

async function a11yProbe(page) {
  return page.evaluate(() => {
    const input = document.querySelector('.hf-gs-dialog input[role="combobox"]')
    const dialog = document.querySelector('[role="dialog"]')
    const list = input && document.getElementById(input.getAttribute('aria-controls'))
    const active = input && document.getElementById(input.getAttribute('aria-activedescendant'))
    const chips = [...document.querySelectorAll('[aria-label="Filtrar resultados"] button')].map((b) => {
      const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), h: Math.round(r.height), pressed: b.getAttribute('aria-pressed') }
    })
    const rows = [...document.querySelectorAll('[role="option"]')].map((o) => Math.round(o.getBoundingClientRect().height))
    const dr = dialog?.getBoundingClientRect()
    return {
      dialogName: dialog && document.getElementById(dialog.getAttribute('aria-labelledby'))?.textContent.trim(),
      dialogRect: dr && { x: Math.round(dr.x), y: Math.round(dr.y), w: Math.round(dr.width), h: Math.round(dr.height) },
      focused: document.activeElement === input,
      listboxRole: list?.getAttribute('role'),
      activeSelected: active?.getAttribute('aria-selected'),
      groups: [...document.querySelectorAll('[role="listbox"] [role="group"]')].map((g) => document.getElementById(g.getAttribute('aria-labelledby'))?.textContent.trim()),
      status: document.querySelector('.hf-gs-dialog [role="status"]')?.textContent.trim(),
      chips, minRow: rows.length ? Math.min(...rows) : null,
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  })
}

const browser = await chromium.launch()
try {
  // 1366 · sale screen, empty field: «En esta venta» first.
  {
    const { context, page } = await session(browser, { width: 1366, height: 768 })
    await page.goto(`${ORIGIN}/pos/ventas/nueva`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await openWithCtrlK(page)
    report.checks.sale1366 = await a11yProbe(page)
    await page.screenshot({ path: join(shots, '01-1366-venta-vacio.png') })
    await page.keyboard.type('caja')
    await page.waitForTimeout(250)
    report.checks.typing1366 = await a11yProbe(page)
    await page.screenshot({ path: join(shots, '02-1366-escribiendo-caja.png') })
    await page.keyboard.press('Control+a'); await page.keyboard.press('Backspace')
    await page.keyboard.type('>cam')
    await page.waitForTimeout(250)
    await page.screenshot({ path: join(shots, '03-1366-prefijo-acciones.png') })
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace')
    await page.keyboard.type('#87')
    await page.waitForTimeout(250)
    report.checks.folios1366 = await a11yProbe(page)
    await page.screenshot({ path: join(shots, '04-1366-folios-pronto.png') })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    report.checks.closed1366 = await page.evaluate(() => ({ open: !!document.querySelector('.hf-gs-dialog input[role="combobox"]'), active: document.activeElement?.tagName }))
    // Sidebar search button → opens; Esc → focus back on the button.
    const trigger = page.locator('.hf-shell-search').first()
    if (await trigger.isVisible()) {
      await trigger.click()
      await page.waitForSelector('.hf-gs-dialog input[role="combobox"]')
      await page.waitForTimeout(250)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(500)
      report.checks.focusReturn = await page.evaluate(() => document.activeElement?.classList.contains('hf-shell-search') ?? false)
    }
    await context.close()
  }
  // 1366 dark · outside the sale, no-results in a scope.
  {
    const { context, page } = await session(browser, { width: 1366, height: 768 }, 'dark')
    await page.goto(`${ORIGIN}/pos/ventas`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await openWithCtrlK(page)
    await page.screenshot({ path: join(shots, '05-1366-oscuro-vacio-fuera-de-venta.png') })
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab')
    await page.keyboard.type('xoloitzcuintle')
    await page.waitForTimeout(250)
    report.checks.emptyScopeDark = await a11yProbe(page)
    await page.screenshot({ path: join(shots, '06-1366-oscuro-sin-resultados-paginas.png') })
    await context.close()
  }
  // 390 · full-screen sheet.
  {
    const { context, page } = await session(browser, { width: 390, height: 844 })
    await page.goto(`${ORIGIN}/pos/ventas/nueva`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await page.locator('button[aria-label="Buscar"]').first().click()
    await page.waitForSelector('.hf-gs-dialog input[role="combobox"]')
    await page.waitForTimeout(400)
    report.checks.phone = await a11yProbe(page)
    report.checks.phoneTargets = await page.evaluate(() => {
      const box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) } }
      return { back: box('.gs-back'), field: box('.gs-field'), fadeEnd: !!document.querySelector('.gs-scope-fade--end') }
    })
    await page.screenshot({ path: join(shots, '07-390-venta-vacio.png') })
    await page.keyboard.type('ped')
    await page.waitForTimeout(250)
    await page.screenshot({ path: join(shots, '08-390-escribiendo.png') })
    await page.locator('.gs-scope').evaluate((el) => el.scrollBy({ left: 400 }))
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(shots, '09-390-chips-desplazados.png') })
    await context.close()
  }
} finally {
  await browser.close()
}
report.external = [...new Set(report.external)]
writeFileSync(join(here, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report.checks, null, 2))
console.log('external (answered locally):', report.external.length, '· console errors:', report.consoleErrors.length)
