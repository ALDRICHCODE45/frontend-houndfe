/**
 * small-pending-2 T5 — visual pass over permissive mocked `/__e2e-api` responses (no live backend).
 * Screenshots at 320 / 390 / 768 / 1280 land under /tmp/night-visual/ with a per-shot audit
 * (`/tmp/night-visual/<shot>.json`): document horizontal overflow, phone touch targets below 44px,
 * clipped text without an accessible full value, and the radii of cards / controls / sheets
 * (design/system.md: 12px cards, 6px controls, 16px sheet tops).
 * Run on demand: `pnpm exec playwright test --config=playwright.responsive.config.ts --grep @night-visual`.
 * T6 adds the app bar 44px phone targets and the saved-view tabs edge fade (shots in /tmp/night-visual-2/).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import type { Page, Route } from '@playwright/test'
import { expect, test, RESPONSIVE_ORIGIN } from '../fixtures/test'
import { seedAuthSession } from '../fixtures/auth'

const SHOTS = '/tmp/night-visual'
const SHOTS_T6 = '/tmp/night-visual-2'
const WIDTHS = [320, 390, 768, 1280] as const
const PHONE_MAX = 767
const TOTAL = 86
const LONG_NAMES = [
  'Clínica Veterinaria Huellitas del Valle S.A. de C.V.',
  'María Fernanda Garza Lozano',
  'Héctor Villarreal Elizondo',
  'Estética Canina Patitas Felices',
]
const PERMISSIONS = [
  'read:Customer', 'create:Customer', 'update:Customer', 'delete:Customer', 'read:Sale', 'create:Sale',
  'read:Product', 'create:Product', 'update:Product', 'read:Quotation', 'create:Quotation',
  'read:NotificationConfig', 'update:NotificationConfig',
]

function customerRow(index: number) {
  const name = LONG_NAMES[index % LONG_NAMES.length]!
  const [firstName, ...rest] = name.split(' ')
  const debt = index % 3 === 0 ? 1248000 + index * 100 : 0
  return {
    id: `c-${index}`, firstName, lastName: rest.join(' '), businessName: null, phoneCountryCode: '+52',
    phone: '5512345678', email: `cliente${index}@hound.test`, globalPriceList: null, rfc: null, fiscalRegime: null,
    isTrusted: index % 5 === 0, createdAt: '2026-01-02T03:04:05.000Z', primaryAddress: null,
    activePetsCount: index % 2, petSpecies: index % 2 ? ['DOG'] : [], matchedPetName: null,
    metrics: {
      openDebtCents: debt, overdueDebtCents: debt, overdueCount: debt ? 1 : 0,
      oldestOverdueDueDate: debt ? '2026-08-12' : null, salesCount: 4, totalSoldCents: 900000,
      averageTicketCents: 225000, lastPurchaseAt: index % 4 === 1 ? null : '2026-11-18T12:00:00.000Z',
    },
  }
}

function saleRow(index: number) {
  return {
    id: `s-${index}`, folio: `A-202611-${String(10480 + index).padStart(6, '0')}`, status: 'CONFIRMED',
    paymentStatus: index % 2 ? 'PARTIAL' : 'PAID', deliveryStatus: 'PENDING', totalCents: 893000 + index * 100,
    debtCents: index % 2 ? 493000 : 0, confirmedAt: '2026-11-28T17:40:00.000Z', dueDate: index % 2 ? '2026-12-05' : null,
    customer: { id: `c-${index}`, name: LONG_NAMES[index % LONG_NAMES.length] }, cashier: { id: 'u-1', name: 'César' },
    seller: null, paymentMethods: ['CASH'], channel: 'POS',
  }
}

function productRow(index: number) {
  return {
    id: `p-${index}`,
    name: index % 2 ? 'Croquetas Nupec Adulto Raza Mediana Sabor Pollo y Arroz 15 kg' : 'Arena aglutinante Fresh Step sin aroma 9 kg',
    type: 'PRODUCT', sku: `NUP-AD-RM-POLLO-ARROZ-${index}`, categoryName: 'Alimento seco', brandName: 'Nupec', priceCents: 138900,
    quantity: index % 3 === 0 ? 2 : 12, minQuantity: 5, useStock: true, hasVariants: false, status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
  }
}

const CUSTOMER_DETAIL = {
  id: 'c-3', firstName: 'Clínica Veterinaria', lastName: 'Huellitas del Valle S.A. de C.V.', phoneCountryCode: '+52',
  phone: '5512345678', email: 'huellitas@hound.test', globalPriceListId: null, comments: null, businessName: null,
  rfc: null, fiscalRegime: null, globalPriceList: null, addresses: [], activePetsCount: 2, isTrusted: true,
  createdAt: '2026-01-02T03:04:05.000Z', updatedAt: '2026-11-02T03:04:05.000Z',
}

const NOTIFICATION_CONFIG = { enabled: true, recipients: ['e2e-user-1'], enabledActions: ['LOW_STOCK'] }

function paged<T>(url: URL, row: (index: number) => T) {
  const limit = Number(url.searchParams.get('limit') ?? 10)
  const page0 = Number(url.searchParams.get('page') ?? 1)
  const data = Array.from({ length: Math.max(0, Math.min(limit, TOTAL - (page0 - 1) * limit)) }, (_, i) => row((page0 - 1) * limit + i + 1))
  return { data, pagination: { page: page0, limit, total: TOTAL, totalPages: Math.ceil(TOTAL / limit) } }
}

interface MockOptions { failCustomers?: boolean }

async function mockApi(page: Page, unmocked: string[], options: MockOptions = {}) {
  await page.route('**/*', (route: Route) => {
    const url = new URL(route.request().url())
    if (url.origin !== RESPONSIVE_ORIGIN) return route.abort()
    return route.fallback()
  })
  await page.route('**/__e2e-api/**', (route: Route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace('/__e2e-api', '')
    const method = route.request().method()
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path === '/notifications/unread-count') return json({ count: 0 })
    if (path === '/customers/listing') {
      if (options.failCustomers) return json({ message: 'Servicio no disponible (e2e)' }, 503)
      return json({ ...paged(url, customerRow), filterSummary: { count: TOTAL, openDebtCents: 5400000 } })
    }
    if (path === '/customers/listing/options') return json({ field: url.searchParams.get('field'), data: [{ value: 'Monterrey', count: 40 }, { value: 'San Nicolás', count: 30 }] })
    if (path === '/customers/c-3') return json(CUSTOMER_DETAIL)
    if (path === '/customers/c-3/sales-summary') return json({ customerId: 'c-3', metrics: customerRow(3).metrics })
    if (path === '/customers/c-3/payments') return json({ data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    if (path === '/sales') {
      return json({ ...paged(url, saleRow), counts: { all: TOTAL, pendingPayments: 40, notDelivered: 20 }, summary: { salesCount: TOTAL, totalSoldCents: 76000000, outstandingDebtCents: 20000000 }, filterSummary: { count: TOTAL, totalCents: 76000000, debtCents: 20000000 } })
    }
    if (path === '/products') return json(Array.from({ length: TOTAL }, (_, i) => productRow(i + 1)))
    if (path === '/notification-config') return json(NOTIFICATION_CONFIG)
    if (path === '/users/assignable') return json([{ id: 'e2e-user-1', name: 'Usuario E2E' }, { id: 'e2e-user-2', name: 'Ana Garza' }])
    unmocked.push(`${method} ${path}`)
    return json([])
  })
}

async function open(page: Page, path: string, width: number, scheme: 'light' | 'dark' = 'light', options: MockOptions = {}) {
  const unmocked: string[] = []
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
  await page.addInitScript((mode) => window.localStorage.setItem('vueuse-color-scheme', mode), scheme)
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
  await seedAuthSession(page, { permissions: PERMISSIONS })
  await mockApi(page, unmocked, options)
  await page.goto(`${RESPONSIVE_ORIGIN}${path}`)
  return unmocked
}

/** Geometry/readability audit of the current page, saved next to the screenshot. */
async function audit(page: Page, shot: string, unmocked: string[] = [], scope?: string) {
  const width = page.viewportSize()!.width
  const result = await page.evaluate(({ phone, scopeSelector }) => {
    const root: ParentNode = (scopeSelector && document.querySelector(scopeSelector)) || document
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
    }
    const describe = (el: Element) => {
      const r = el.getBoundingClientRect()
      const name = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)
      return `${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? `[${el.getAttribute('data-testid')}]` : ''}${el.className && typeof el.className === 'string' ? `.${el.className.split(' ').filter(Boolean).slice(0, 3).join('.')}` : ''} «${name}» ${Math.round(r.width)}×${Math.round(r.height)}`
    }
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth
    const interactive = Array.from(root.querySelectorAll('button, a[href], [role="button"], [role="switch"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], input:not([type="hidden"]), select, textarea'))
      .filter(visible)
      .filter((el) => !(el as HTMLInputElement).disabled)
    const smallTargets = phone
      ? interactive.filter((el) => {
        // A target counts its own box or an enclosing label/row that activates it.
        const r = (el.closest('label') ?? el).getBoundingClientRect()
        return r.height + 0.5 < 44 || r.width + 0.5 < 24
      }).map(describe)
      : []
    const clipped = Array.from(root.querySelectorAll('body *'))
      .filter(visible)
      .filter((el) => el.children.length === 0 && (el.textContent ?? '').trim().length > 0)
      .filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible')
      .filter((el) => {
        const full = (el.textContent ?? '').trim()
        const holder = el.closest('[title], [aria-label]')
        const accessible = holder && ((holder.getAttribute('title') ?? '').includes(full) || (holder.getAttribute('aria-label') ?? '').includes(full))
        return !accessible
      })
      .map((el) => `${describe(el)} overflowX=${getComputedStyle(el).overflowX} textOverflow=${getComputedStyle(el).textOverflow}`)
    const radius = (selector: string) => Array.from(root.querySelectorAll(selector)).filter(visible).slice(0, 3)
      .map((el) => `${selector} ${getComputedStyle(el).borderTopLeftRadius}/${getComputedStyle(el).borderBottomLeftRadius}`)
    const self = root instanceof Element
      ? [`${scopeSelector} ${getComputedStyle(root).borderTopLeftRadius}/${getComputedStyle(root).borderBottomLeftRadius}`]
      : []
    const radii = [
      ...self, ...radius('.hf-table-surface'), ...radius('[data-testid="mobile-list-card"]'), ...radius('.hf-section-card'),
      ...radius('.hf-field-control'), ...radius('.hf-primary-control'), ...radius('.hf-empty-state'), ...radius('[role="dialog"]'),
    ]
    return { overflow, smallTargets, clipped, radii }
  }, { phone: width <= PHONE_MAX, scopeSelector: scope })
  mkdirSync(SHOTS, { recursive: true })
  writeFileSync(`${SHOTS}/${shot}.json`, JSON.stringify({ shot, width, unmocked: [...new Set(unmocked)], ...result }, null, 2))
  await page.screenshot({ path: `${SHOTS}/${shot}.png`, fullPage: !scope })
  expect.soft(result.overflow, `${shot}: document horizontal overflow`).toBeLessThanOrEqual(0)
  return result
}

async function focusRing(page: Page, shot: string) {
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el) return null
    const drawn = (s: CSSStyleDeclaration) => (s.outlineStyle !== 'none' && s.outlineWidth !== '0px') || s.boxShadow !== 'none'
    const pseudo = (['::after', '::before'] as const).some((w) => { const s = getComputedStyle(el, w); return s.content !== 'none' && s.content !== 'normal' && drawn(s) })
    const s = getComputedStyle(el)
    return { el: `${el.tagName} ${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)}`, focusVisible: el.matches(':focus-visible'), indicator: drawn(s) || pseudo, outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, boxShadow: s.boxShadow }
  })
  mkdirSync(SHOTS, { recursive: true })
  writeFileSync(`${SHOTS}/${shot}.json`, JSON.stringify(ring, null, 2))
  await page.screenshot({ path: `${SHOTS}/${shot}.png` })
  expect.soft(ring?.focusVisible, `${shot}: focus-visible`).toBe(true)
  expect.soft(ring?.indicator, `${shot}: visible focus indicator`).toBe(true)
}

test.describe('small-pending-2 visual pass @night-visual', () => {
  for (const width of WIDTHS) {
    const phone = width <= PHONE_MAX

    test(`customers list ${width}`, async ({ page }) => {
      const unmocked = await open(page, '/pos/customers', width)
      await (phone ? page.getByTestId('mobile-list-row').first() : page.locator('table tbody tr').first()).waitFor()
      if (phone) await expect(page.locator('table')).toHaveCount(0)
      await page.waitForTimeout(300)
      await audit(page, `customers-list-${width}-light`, unmocked)
    })

    test(`sales list ${width}`, async ({ page }) => {
      const unmocked = await open(page, '/pos/ventas', width)
      await (phone ? page.getByTestId('mobile-list-card').first() : page.locator('table tbody tr').first()).waitFor()
      await page.waitForTimeout(300)
      await audit(page, `sales-list-${width}`, unmocked)
      const size = page.locator('.hf-pagination-size').first()
      if (await size.count()) {
        const box = (await size.boundingBox())!
        expect.soft(box.height, `sales ${width}: page-size trigger height`).toBeGreaterThanOrEqual(44)
      }
    })

    test(`products list ${width}`, async ({ page }) => {
      const unmocked = await open(page, '/pos/products', width)
      await (phone ? page.getByTestId('mobile-list-row').first() : page.locator('table tbody tr').first()).waitFor()
      await page.waitForTimeout(300)
      await audit(page, `products-list-${width}`, unmocked)
    })

    test(`customer detail ${width}`, async ({ page }) => {
      const unmocked = await open(page, '/pos/customers/c-3', width)
      await page.getByTestId('customer-detail-header').waitFor()
      await page.locator('[role="tab"]').first().waitFor()
      await page.waitForTimeout(400)
      await audit(page, `customer-detail-${width}`, unmocked)
    })

    test(`empty state Reintentar ${width}`, async ({ page }) => {
      const unmocked = await open(page, '/pos/customers', width, 'light', { failCustomers: true })
      const retry = page.getByRole('button', { name: 'Reintentar' }).first()
      await retry.waitFor({ timeout: 15_000 })
      await page.waitForTimeout(300)
      await audit(page, `empty-state-retry-${width}`, unmocked)
      const box = (await retry.boundingBox())!
      expect.soft(box.height, `Reintentar ${width} height`).toBeGreaterThanOrEqual(44)
    })

    test(`notifications ${width}`, async ({ page }) => {
      const unmocked = await open(page, '/sistema/configuracion/notificaciones', width)
      await page.locator('[data-testid="notifications-group-actions"]').waitFor()
      // Make the form dirty so the save bar shows its full state.
      await page.getByRole('switch').first().click()
      await page.waitForTimeout(300)
      await audit(page, `notifications-${width}`, unmocked)
    })
  }

  for (const width of [390, 1280]) {
    test(`Nuevo cliente slideover ${width}`, async ({ page }) => {
      const unmocked = await open(page, '/pos/customers', width)
      await page.locator('.hf-toolbar').first().waitFor()
      await page.getByRole('button', { name: 'Crear cliente' }).first().click()
      await page.locator('[role="dialog"]').last().waitFor()
      await page.waitForTimeout(500)
      await audit(page, `new-customer-${width}`, unmocked, '[role="dialog"]')
    })
  }

  for (const width of [320, 390]) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`customers filters sheet ${width} ${scheme}`, async ({ page }) => {
        const unmocked = await open(page, '/pos/customers', width, scheme)
        await page.getByTestId('mobile-list-row').first().waitFor()
        await page.getByTestId('toolbar-filtros-button').click()
        await page.getByTestId('toolbar-filters-layout').waitFor()
        await page.waitForTimeout(500)
        await audit(page, `customers-filters-${width}-${scheme}`, unmocked, '[role="dialog"]')
      })
    }
  }

  for (const width of [390, 1280]) {
    test(`customers list ${width} dark`, async ({ page }) => {
      const unmocked = await open(page, '/pos/customers', width, 'dark')
      await (width <= PHONE_MAX ? page.getByTestId('mobile-list-row').first() : page.locator('table tbody tr').first()).waitFor()
      await page.waitForTimeout(300)
      await audit(page, `customers-list-${width}-dark`, unmocked)
    })
  }

  test('products 768 sideways-scroll hint and fade', async ({ page }) => {
    await open(page, '/pos/products', 768)
    await page.locator('table tbody tr').first().waitFor()
    await page.waitForTimeout(300)
    const hint = page.getByText('Desplaza la tabla de lado para ver todas las columnas')
    const info = await page.evaluate(() => {
      const scroller = Array.from(document.querySelectorAll('*')).find((el) => el.querySelector('table') && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible')
      return { overflowing: !!scroller, scroller: scroller ? `${scroller.className}` : null }
    })
    writeFileSync(`${SHOTS}/products-768-scroll-hint.json`, JSON.stringify({ ...info, hintCount: await hint.count(), hintVisible: await hint.first().isVisible().catch(() => false) }, null, 2))
    await page.screenshot({ path: `${SHOTS}/products-768-scroll-hint.png` })
    expect.soft(info.overflowing, 'table overflows sideways at 768').toBe(true)
    await expect.soft(hint.first()).toBeVisible()
  })

  // T6: design/system.md asks ≥ 44px touch targets on phones; the app bar icon buttons were 32px.
  for (const width of [320, 390]) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`app bar 44px targets ${width} ${scheme}`, async ({ page }) => {
        await open(page, '/pos/customers', width, scheme)
        await page.getByTestId('mobile-list-row').first().waitFor()
        await page.waitForTimeout(300)
        const bar = page.locator('.hf-shell-navbar')
        const names = ['Buscar', 'Abrir menú de usuario']
        const info = await bar.evaluate((nav) => {
          const box = nav.getBoundingClientRect()
          const buttons = Array.from(nav.querySelectorAll('button')).filter((el) => {
            const r = el.getBoundingClientRect()
            return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none'
          })
          return {
            bar: { height: Math.round(box.height), top: box.top, bottom: box.bottom, right: box.right },
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            buttons: buttons.map((el) => {
              const r = el.getBoundingClientRect()
              return { name: (el.getAttribute('aria-label') || el.textContent || '').trim(), width: r.width, height: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right }
            }),
          }
        })
        mkdirSync(SHOTS_T6, { recursive: true })
        writeFileSync(`${SHOTS_T6}/app-bar-${width}-${scheme}.json`, JSON.stringify(info, null, 2))
        await page.screenshot({ path: `${SHOTS_T6}/app-bar-${width}-${scheme}.png`, clip: { x: 0, y: 0, width, height: 120 } })
        // Menu, search, bell, theme and avatar: at least 5 visible buttons, every one 44×44.
        expect(info.buttons.length).toBeGreaterThanOrEqual(5)
        for (const name of names) expect(info.buttons.map((b) => b.name)).toContain(name)
        for (const button of info.buttons) {
          expect.soft(button.width, `${button.name} width`).toBeGreaterThanOrEqual(44)
          expect.soft(button.height, `${button.name} height`).toBeGreaterThanOrEqual(44)
          // Inside the bar and on screen.
          expect.soft(button.top, `${button.name} top`).toBeGreaterThanOrEqual(info.bar.top - 0.5)
          expect.soft(button.bottom, `${button.name} bottom`).toBeLessThanOrEqual(info.bar.bottom + 0.5)
          expect.soft(button.left, `${button.name} left`).toBeGreaterThanOrEqual(0)
          expect.soft(button.right, `${button.name} right`).toBeLessThanOrEqual(width)
        }
        expect.soft(info.bar.height, 'bar height unchanged on phones').toBe(60)
        expect.soft(info.overflow, 'no document overflow').toBeLessThanOrEqual(0)
        // The page name still reads beside the buttons.
        const current = await page.locator('.hf-shell-breadcrumb-current').boundingBox()
        expect.soft(current?.width ?? 0, 'page name keeps room').toBeGreaterThan(40)
      })
    }
  }

  test('app bar desktop 1280 keeps 32px icon buttons', async ({ page }) => {
    await open(page, '/pos/customers', 1280)
    await page.locator('table tbody tr').first().waitFor()
    const search = (await page.locator('.hf-shell-navbar').getByRole('button', { name: 'Buscar', exact: true }).boundingBox())!
    mkdirSync(SHOTS_T6, { recursive: true })
    await page.screenshot({ path: `${SHOTS_T6}/app-bar-1280.png`, clip: { x: 0, y: 0, width: 1280, height: 120 } })
    expect(search.width).toBe(32)
    expect(search.height).toBe(32)
    expect((await page.locator('.hf-shell-navbar').boundingBox())!.height).toBe(65)
  })

  // T6: «Nuevos este mes» was cut at the strip's edge at 1280 with no hint.
  for (const scheme of ['light', 'dark'] as const) {
    test(`customers saved-view tabs fade 1280 ${scheme}`, async ({ page }) => {
      await open(page, '/pos/customers', 1280, scheme)
      await page.locator('table tbody tr').first().waitFor()
      await page.waitForTimeout(300)
      const strip = page.getByRole('tablist', { name: 'Vistas guardadas' })
      const state = () => strip.evaluate((el) => ({
        overflow: el.scrollWidth - el.clientWidth,
        scrollLeft: el.scrollLeft,
        className: el.className,
        mask: getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage,
      }))
      const atStart = await state()
      mkdirSync(SHOTS_T6, { recursive: true })
      await page.screenshot({ path: `${SHOTS_T6}/customers-views-1280-${scheme}-start.png`, clip: { x: 0, y: 0, width: 1280, height: 320 } })
      // The fade shows only while the strip overflows, on the side with more tabs.
      if (atStart.overflow > 1) {
        expect.soft(atStart.className).toContain('hf-views__tabs--fade-right')
        expect.soft(atStart.className).not.toContain('hf-views__tabs--fade-left')
        expect.soft(atStart.mask).toContain('linear-gradient')
      } else {
        expect.soft(atStart.className).not.toMatch(/fade-(left|right)/)
      }

      // Selecting the last view scrolls it fully into the strip, clear of the fade.
      const last = page.getByRole('tab', { name: /Nuevos este mes/ })
      await last.click()
      await page.waitForTimeout(300)
      const atEnd = await state()
      const tabBox = (await last.boundingBox())!
      const stripBox = (await strip.boundingBox())!
      await page.screenshot({ path: `${SHOTS_T6}/customers-views-1280-${scheme}-end.png`, clip: { x: 0, y: 0, width: 1280, height: 320 } })
      writeFileSync(`${SHOTS_T6}/customers-views-1280-${scheme}.json`, JSON.stringify({ atStart, atEnd, tabBox, stripBox }, null, 2))
      expect.soft(tabBox.x, 'active tab starts inside the strip').toBeGreaterThanOrEqual(stripBox.x - 0.5)
      expect.soft(tabBox.x + tabBox.width, 'active tab ends inside the strip').toBeLessThanOrEqual(stripBox.x + stripBox.width + 0.5)
      if (atStart.overflow > 1) {
        expect.soft(atEnd.className).toContain('hf-views__tabs--fade-left')
        expect.soft(atEnd.className).not.toContain('hf-views__tabs--fade-right')
      }
      // At 1280 the strip did overflow (the reported clip); fail loudly if the fixture stops proving it.
      expect(atStart.overflow, 'strip overflows at 1280').toBeGreaterThan(1)
    })
  }

  test('keyboard focus ring on customers controls (1280 and 390)', async ({ page }) => {
    await open(page, '/pos/customers', 1280)
    await page.locator('table tbody tr').first().waitFor()
    const search = page.getByRole('searchbox').or(page.getByPlaceholder(/buscar/i)).first()
    await search.focus()
    await page.keyboard.press('Tab')
    await focusRing(page, 'focus-customers-1280-after-search')
    await page.keyboard.press('Tab')
    await focusRing(page, 'focus-customers-1280-next')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByTestId('mobile-list-row').first().waitFor()
    await page.getByTestId('toolbar-filtros-button').focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await focusRing(page, 'focus-customers-390-filtros')
  })
})

