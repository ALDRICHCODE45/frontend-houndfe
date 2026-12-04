// T4a visual check (pos-sale-ux-redesign S1/S2/S5/S11) against a local preview
// on :4175. Credentials only from env (source /tmp/houndfe-ux-audit.cred); never
// logged. Session state is kept outside the repo. Never presses «Cobrar».
// Creates its own sale tab, adds 10 products, measures, and discards that tab.
import fs from 'node:fs'
import { launch, shot, VIEWPORTS } from './lib.mjs'

const BASE = process.env.T4A_BASE ?? 'http://127.0.0.1:4175'
const STATE = '/tmp/t4a-preview-state.json'
const out = {}

async function login(browser, vp, extra = {}) {
  const { HOUNDFE_UX_EMAIL: email, HOUNDFE_UX_PASSWORD: pass } = process.env
  if (!email || !pass) throw new Error('credentials env missing')
  if (fs.existsSync(STATE)) {
    const ctx = await browser.newContext({ viewport: vp, storageState: STATE, locale: 'es-MX', ...extra })
    const page = await ctx.newPage()
    await page.goto(BASE + '/pos/ventas/nueva')
    await page.waitForTimeout(3000)
    if (!page.url().includes('login') && !page.url().includes('select-tenant')) return { ctx, page }
    await ctx.close()
  }
  const ctx = await browser.newContext({ viewport: vp, locale: 'es-MX', ...extra })
  const page = await ctx.newPage()
  await page.goto(BASE + '/login')
  await page.locator('input[type="email"], input[name="email"]').first().fill(email)
  await page.locator('input[type="password"]').first().fill(pass)
  await page.locator('button[type="submit"]').first().click()
  await page.waitForTimeout(3000)
  if (page.url().includes('select-tenant')) {
    await page.getByText('Sucursal Centro').first().click()
    await page.waitForTimeout(3000)
  }
  await ctx.storageState({ path: STATE })
  await page.goto(BASE + '/pos/ventas/nueva')
  await page.waitForTimeout(3000)
  return { ctx, page }
}

async function measure(page, label) {
  out['measure:' + label] = await page.evaluate(() => {
    const visible = (el) => el && el.getClientRects().length > 0
    const bodies = [...document.querySelectorAll('[data-testid="cart-body"]')].filter(visible)
    const body = bodies[bodies.length - 1]
    if (!body) return null
    const br = body.getBoundingClientRect()
    const cards = [...body.querySelectorAll('[data-testid="sale-item-card"]')]
    const fully = cards.filter((c) => {
      const r = c.getBoundingClientRect()
      return r.height > 0 && r.top >= br.top - 1 && r.bottom <= br.bottom + 1
    }).length
    const panel = body.closest('.sales-pos-cart-panel')
    const rect = (sel) => {
      const el = panel?.querySelector(sel)
      return el ? Math.round(el.getBoundingClientRect().height) : null
    }
    const sidebar = document.querySelector('.hf-shell-sidebar')
    const grid = document.querySelector('.sales-pos-product-grid')
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : null
    const split = document.querySelector('.sales-pos-split')?.getBoundingClientRect()
    return {
      vw: innerWidth,
      vh: innerHeight,
      lines: cards.length,
      fullyVisibleLines: fully,
      lineH: cards.length ? Math.round(cards[0].getBoundingClientRect().height) : 0,
      cartBodyH: Math.round(br.height),
      cartW: panel ? Math.round(panel.getBoundingClientRect().width) : null,
      headerH: rect('[data-testid="cart-header"]'),
      footerH: rect('[data-testid="cart-footer"]'),
      sidebarCollapsed: sidebar?.getAttribute('data-collapsed') ?? null,
      sidebarW: sidebar ? Math.round(sidebar.getBoundingClientRect().width) : null,
      catalogColumns: cols,
      splitLeft: split ? Math.round(split.left) : null,
      splitRightGap: split ? Math.round(innerWidth - split.right) : null,
      tabsInTopBar: !!document.querySelector('.hf-shell-navbar [data-testid="draft-tabs"]'),
      visibleH1: [...document.querySelectorAll('h1')].filter((h) => h.getBoundingClientRect().height > 2).map((h) => h.textContent?.trim()),
    }
  })
  console.log(label, JSON.stringify(out['measure:' + label]))
}

const browser = await launch()
let createdTabId = null
try {
  // ── Desktop ──────────────────────────────────────────────────────────────
  const { ctx, page } = await login(browser, VIEWPORTS['1366x768'])
  await page.waitForSelector('[data-testid="draft-tabs"]', { timeout: 15000 })
  const before = await page.locator('[data-testid^="tab-"][data-sales-pos-state]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
  await page.locator('[data-testid="create-tab"]').click()
  await page.waitForTimeout(2500)
  const after = await page.locator('[data-testid^="tab-"][data-sales-pos-state]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
  createdTabId = after.find((id) => !before.includes(id))?.replace('tab-', '') ?? null
  out.createdTab = createdTabId
  out.tabsBefore = before
  out.tabLabels = await page.locator('[data-testid="draft-tabs"] .sales-pos-tab-name').allInnerTexts()
  await shot(page, 'T4a-empty-1366x768')

  // Add products until the sale has 10 distinct lines.
  const agregar = page.getByRole('button', { name: 'Agregar', exact: true })
  const lineCount = () => page.locator('[data-testid="cart-body"]').first().locator('[data-testid="sale-item-card"]').count()
  let added = 0
  for (let i = 0; (await lineCount()) < 10 && i < 40; i++) {
    const b = agregar.nth(i)
    if (!(await b.count())) break
    if (await b.isDisabled()) continue
    await b.scrollIntoViewIfNeeded()
    await b.click()
    await page.waitForTimeout(1100)
    added++
  }
  await page.waitForTimeout(1500)
  out.added = added
  await page.locator('[data-testid="cart-body"]').first().evaluate((el) => (el.scrollTop = 0))
  await measure(page, '1366x768')
  await shot(page, 'T4a-cart-full-1366x768')

  // Expanded line + ⋯ menu + close confirmation (kept: «Seguir con la venta»).
  await page.locator('[data-testid="sale-item-toggle"]').nth(1).click()
  await page.waitForTimeout(500)
  out.expandedAria = await page.locator('[data-testid="sale-item-toggle"]').nth(1).getAttribute('aria-expanded')
  await shot(page, 'T4a-line-open-1366x768')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  out.afterEscFocusIsRow = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))
  await page.locator('[data-testid="sale-options-trigger"]').first().click()
  await page.waitForTimeout(500)
  out.saleMenu = await page.locator('[role="menu"] [role="menuitem"]').allInnerTexts()
  await shot(page, 'T4a-sale-menu-1366x768')
  await page.keyboard.press('Escape')
  if (createdTabId) {
    await page.locator(`[data-testid="close-tab-${createdTabId}"]`).click()
    await page.waitForTimeout(600)
    out.closeDialog = await page.locator('[data-testid="close-sale-dialog"]').innerText().catch(() => null)
    await shot(page, 'T4a-close-confirm-1366x768')
    await page.locator('[data-testid="close-sale-keep"]').click()
    await page.waitForTimeout(400)
  }

  // Stable names (per sale id) and tab order after reload.
  const tabsNow = () =>
    page.locator('[data-testid="draft-tabs"] [data-testid^="tab-"]').evaluateAll((els) =>
      els.map((e) => `${e.getAttribute('data-testid')}=${e.querySelector('.sales-pos-tab-name')?.textContent?.trim()}`),
    )
  const labelsBefore = await tabsNow()
  await page.reload()
  await page.waitForTimeout(3500)
  const labelsAfter = await tabsNow()
  out.tabsAfterReload = labelsAfter
  out.labelsStableAfterReload = JSON.stringify(labelsBefore) === JSON.stringify(labelsAfter)
  if (createdTabId) {
    await page.locator(`[data-testid="tab-${createdTabId}"]`).click()
    await page.waitForTimeout(1500)
  }

  // Sidebar rail: expand on click, remembered after reload, then back to the rail.
  await page.locator('.hf-shell-collapse').click()
  await page.waitForTimeout(500)
  await page.reload()
  await page.waitForTimeout(3000)
  out.railExpandedRemembered = await page.locator('.hf-shell-sidebar').getAttribute('data-collapsed')
  await shot(page, 'T4a-rail-expanded-1366x768')
  await page.locator('.hf-shell-collapse').click()
  await page.waitForTimeout(500)
  out.railBack = await page.locator('.hf-shell-sidebar').getAttribute('data-collapsed')
  await page.goto(BASE + '/pos/ventas')
  await page.waitForTimeout(2500)
  out.otherScreenSidebarCollapsed = await page.locator('.hf-shell-sidebar').getAttribute('data-collapsed')
  out.otherScreenBreadcrumb = await page.locator('.hf-shell-breadcrumb').count()
  await page.goto(BASE + '/pos/ventas/nueva')
  await page.waitForTimeout(3000)
  if (createdTabId) {
    await page.locator(`[data-testid="tab-${createdTabId}"]`).click()
    await page.waitForTimeout(1500)
  }

  for (const name of ['1920x1080', '3440x1440']) {
    await page.setViewportSize(VIEWPORTS[name])
    await page.waitForTimeout(1500)
    await page.locator('[data-testid="cart-body"]').first().evaluate((el) => (el.scrollTop = 0))
    await measure(page, name)
    await shot(page, `T4a-cart-full-${name}`)
  }
  await ctx.storageState({ path: STATE })
  await ctx.close()

  // ── Phone 390 ────────────────────────────────────────────────────────────
  const m = await login(browser, VIEWPORTS['390x844'], { isMobile: true, hasTouch: true })
  if (createdTabId) {
    await m.page.locator('[data-testid="sales-switcher-trigger"]').click()
    await m.page.waitForTimeout(800)
    await shot(m.page, 'T4a-switcher-390x844')
    await m.page.locator(`[data-testid="switcher-pick-${createdTabId}"]`).click()
    await m.page.waitForTimeout(1500)
  }
  await shot(m.page, 'T4a-catalog-390x844')
  // The order view (T4f) mounts inside the catalog pane: no ancestor may create a
  // containing block for position: fixed (transform / filter / perspective / contain).
  out.fixedBreakingAncestors390 = await m.page.evaluate(() => {
    const bad = []
    let el = document.querySelector('.sales-pos-catalog-shell')
    while (el && el !== document.documentElement) {
      const cs = getComputedStyle(el)
      if (cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' || /paint|layout|strict|content/.test(cs.contain))
        bad.push(`${el.tagName}.${[...el.classList].slice(0, 3).join('.')}`)
      el = el.parentElement
    }
    const body = document.querySelector('.hf-shell-workspace')
    return { bad, bodyOverflowY: body ? getComputedStyle(body).overflowY : null }
  })
  await m.page.locator('[data-testid="mobile-cart-fab"]').click()
  await m.page.waitForTimeout(1200)
  await measure(m.page, '390x844')
  await shot(m.page, 'T4a-cart-sheet-390x844')
  await m.page.locator('[data-testid="mobile-cart-drawer"] [data-testid="mobile-drawer-close"], [data-testid="mobile-drawer-close"]').first().click()
  await m.page.waitForTimeout(800)

  // Earlier T4a runs that stopped before cleanup (ids passed explicitly).
  for (const id of (process.env.T4A_DISCARD_IDS ?? '').split(',').filter(Boolean)) {
    await m.page.locator('[data-testid="sales-switcher-trigger"]').click()
    await m.page.waitForTimeout(800)
    if (!(await m.page.locator(`[data-testid="switcher-close-${id}"]`).count())) {
      await m.page.keyboard.press('Escape')
      continue
    }
    await m.page.locator(`[data-testid="switcher-close-${id}"]`).click()
    await m.page.waitForTimeout(800)
    await m.page.locator('[data-testid="close-sale-discard"]').click()
    await m.page.waitForTimeout(1500)
    ;(out.discardedEarlier ??= []).push(id)
  }

  // Cleanup: discard the tab this script created (confirmation → «Cerrar y descartar»).
  if (createdTabId) {
    await m.page.locator('[data-testid="sales-switcher-trigger"]').click()
    await m.page.waitForTimeout(800)
    await m.page.locator(`[data-testid="switcher-close-${createdTabId}"]`).click()
    await m.page.waitForTimeout(800)
    await shot(m.page, 'T4a-close-confirm-390x844')
    await m.page.locator('[data-testid="close-sale-discard"]').click()
    await m.page.waitForTimeout(1500)
    out.discarded = true
  }
  await m.ctx.close()
} finally {
  await browser.close()
  console.log(JSON.stringify(out, null, 2))
}
