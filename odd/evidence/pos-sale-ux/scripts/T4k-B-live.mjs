// T4k-B live check (pos-sale-ux-redesign, board 07 frame 1 / board 08 frame 3): the order workspace
// (left column) on a local preview (:4179, dev API) at 1366×768 and 390×844.
// Credentials only from env (source /tmp/houndfe-ux-audit.cred); never printed or written.
// Creates ONE sale tab (3 products + customer with address), discards it at the end.
// Never presses «Cobrar pedido», never buys labels. Output: JSON on stdout + shots/T4k-B-*.png.
import fs from 'node:fs'
import { launch, shot as baseShot, VIEWPORTS } from './lib.mjs'

const BASE = process.env.T4K_BASE ?? 'http://127.0.0.1:4179'
const STATE = '/tmp/t4kb-preview-state.json' // outside the repo
const CUSTOMER = process.env.T4K_CUSTOMER ?? 'Bruno'
const out = { steps: {}, errors: {} }
let createdTabId = null

const shot = (page, name, opts) => baseShot(page, `T4k-B-${name}`, opts)
const sleep = (page, ms) => page.waitForTimeout(ms)
const clean = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const visibleDialogs = (page) => page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible')

async function step(name, fn) {
  try {
    out.steps[name] = (await fn()) ?? 'ok'
  } catch (error) {
    out.errors[name] = String(error?.message ?? error).split('\n').slice(0, 4).join(' / ')
  }
  console.error('step', name, out.errors[name] ? 'ERROR ' + out.errors[name] : 'done')
}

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

const cartLines = (page) => page.locator('[data-testid="cart-body"]:visible [data-testid="sale-item-card"]').count()

async function openTab(page) {
  const ids = () =>
    page.locator('[data-testid="draft-tabs"] [data-testid^="tab-"][data-sales-pos-state]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
  const before = await ids()
  await page.locator('[data-testid="create-tab"]').click()
  await sleep(page, 2500)
  const after = await ids()
  return after.find((id) => !before.includes(id))?.replace('tab-', '') ?? null
}

async function addProducts(page, target) {
  const agregar = page.getByRole('button', { name: 'Agregar', exact: true })
  for (let i = 0; (await cartLines(page)) < target && i < 30; i++) {
    const b = agregar.nth(i)
    if (!(await b.count())) break
    if (await b.isDisabled()) continue
    await b.scrollIntoViewIfNeeded()
    await b.click()
    await sleep(page, 1200)
    if (await visibleDialogs(page).count()) {
      const pick = visibleDialogs(page).getByRole('button', { name: /Agregar|Elegir|Seleccionar/ }).first()
      if (await pick.count()) await pick.click().catch(() => {})
      else await page.keyboard.press('Escape')
      await sleep(page, 1000)
    }
  }
  await sleep(page, 1500)
  return cartLines(page)
}

async function assignCustomer(page) {
  await page.locator('[data-testid="assign-customer-trigger"]:visible').first().click()
  await sleep(page, 1200)
  await page.locator('[data-testid="customer-search-input"]:visible').first().fill(CUSTOMER)
  await sleep(page, 1800)
  await page.locator('[data-testid^="customer-row-"]:visible').first().click()
  await sleep(page, 2500)
  const address = page.locator('[data-testid^="shipping-address-option-"]:visible').first()
  if (await address.count()) {
    await address.click()
    await sleep(page, 2500)
  }
}

async function carrierWithRate(page, label) {
  const carrier = page.locator('[data-testid="order-methods"] [role="radio"][data-value="CARRIER"]')
  if ((await carrier.getAttribute('aria-checked')) !== 'true') await carrier.click()
  await page.waitForSelector('[data-testid="order-rate-row"], [data-testid="order-quote-problem"]', { timeout: 30000 }).catch(() => {})
  await sleep(page, 1500)
  const info = { quoteProblem: null, packageOverride: false }
  if (!(await page.locator('[data-testid="order-rate-row"]').count())) {
    info.quoteProblem = clean(await page.locator('[data-testid="order-quote-problem"]').innerText().catch(() => '')).slice(0, 160)
    await shot(page, `quote-problem-${label}`)
    await page.locator('[data-testid="order-package-change"]').click()
    await sleep(page, 600)
    await shot(page, `package-form-${label}`)
    await page.locator('[data-testid="pkg-length"] input, input[data-testid="pkg-length"]').first().fill('40')
    await page.locator('[data-testid="pkg-width"] input, input[data-testid="pkg-width"]').first().fill('30')
    await page.locator('[data-testid="pkg-height"] input, input[data-testid="pkg-height"]').first().fill('25')
    await page.locator('[data-testid="pkg-weight"] input, input[data-testid="pkg-weight"]').first().fill('12')
    await page.locator('[data-testid="pkg-reason"] textarea, [data-testid="pkg-reason"] input, textarea[data-testid="pkg-reason"], input[data-testid="pkg-reason"]').first().fill('Paquete de prueba T4k-B en dev')
    await page.locator('[data-testid="pkg-submit"]').click()
    info.packageOverride = true
    await page.waitForSelector('[data-testid="order-rate-row"]', { timeout: 40000 }).catch(() => {})
    await sleep(page, 1500)
  }
  info.rates = await page.locator('[data-testid="order-rate-row"]').count()
  const rows = page.locator('[data-testid="order-rate-row"]:not([aria-disabled="true"])')
  if ((await page.locator('[data-testid="order-rate-row"][aria-selected="true"]').count()) === 0 && (await rows.count())) {
    await rows.first().click()
    await page.waitForSelector('[data-testid="order-adjust-open"], [data-testid="order-adjust-locked"]', { timeout: 20000 }).catch(() => {})
    await sleep(page, 2000)
  }
  return info
}

/** Geometry of the workspace pieces (board 07 frame 1 / board 08 frame 3 contract). */
async function measure(page) {
  return page.evaluate(() => {
    const c = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
    const vis = (sel, root = document) => [...root.querySelectorAll(sel)].filter((e) => e.getClientRects().length)
    const box = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
    }
    const ws = vis('[data-testid="order-workspace"]')[0]
    const cs = ws ? getComputedStyle(ws) : null
    const body = ws?.querySelector('.sales-pos-order__body')
    const rows = vis('[data-testid="order-rate-row"]')
    const buttons = ws ? vis('button', ws).filter((b) => !['option', 'radio'].includes(b.getAttribute('role') ?? '')) : []
    return {
      vw: innerWidth,
      vh: innerHeight,
      workspace: box(ws),
      workspaceChrome: cs ? { bg: cs.backgroundColor, border: cs.borderTopWidth, radius: cs.borderTopLeftRadius } : null,
      bodyScroll: body ? { scrollH: body.scrollHeight, clientH: body.clientHeight, top: body.scrollTop } : null,
      header: box(ws?.querySelector('.sales-pos-order__header')),
      title: c(ws?.querySelector('#order-workspace-title')?.textContent),
      subtitle: c(ws?.querySelector('[data-testid="order-workspace-subtitle"]')?.textContent),
      exit: { ...box(ws?.querySelector('[data-testid="order-exit"]')), text: c(ws?.querySelector('[data-testid="order-exit"]')?.innerText) },
      methods: vis('[data-testid="order-methods"] [role="radio"]').map((e) => ({ ...box(e), text: c(e.innerText), checked: e.getAttribute('aria-checked') })),
      addressPackage: box(vis('[data-testid="order-address-package"]')[0]),
      addressChange: { ...box(vis('[data-testid="order-address-change"]')[0]), text: c(vis('[data-testid="order-address-change"]')[0]?.innerText), name: vis('[data-testid="order-address-change"]')[0]?.textContent?.trim() },
      packageChange: { ...box(vis('[data-testid="order-package-change"]')[0]), text: c(vis('[data-testid="order-package-change"]')[0]?.innerText) },
      packageClear: { ...box(vis('[data-testid="order-package-clear"]')[0]), text: c(vis('[data-testid="order-package-clear"]')[0]?.innerText) },
      rateTitle: c(vis('[data-testid="order-rates-title"]')[0]?.innerText),
      rateHead: vis('[data-testid="order-rates"] .sales-pos-order-rates__head > span').map((e) => c(e.innerText)),
      rateRows: rows.slice(0, 6).map((e) => ({ ...box(e), text: c(e.innerText), selected: e.getAttribute('aria-selected') })),
      ratesVisibleInViewport: rows.filter((e) => {
        const r = e.getBoundingClientRect()
        return r.top >= 0 && r.bottom <= innerHeight
      }).length,
      radioMarksInRates: vis('[data-testid="order-rates"] .hf-sel-mark').length,
      radioInputs: document.querySelectorAll('input[type="radio"]').length,
      smallButtons: buttons.map((b) => ({ t: c(b.innerText) || b.getAttribute('aria-label'), ...box(b) })).filter((b) => b.h < 44 || b.w < 44),
      horizontalOverflow: document.scrollingElement.scrollWidth > innerWidth,
    }
  })
}

async function scrollOrderTop(page) {
  await page.evaluate(() => {
    scrollTo(0, 0)
    for (const el of document.querySelectorAll('*')) {
      if (el.scrollTop > 0 && el.closest('[data-testid="order-workspace"], main, #app') && !el.closest('[data-testid="order-summary"]')) el.scrollTop = 0
    }
  })
  await page.waitForTimeout(400)
}

const browser = await launch()
try {
  // ════════════════ Desktop 1366×768 ════════════════
  const { ctx, page } = await login(browser, VIEWPORTS['1366x768'])
  await page.waitForSelector('[data-testid="draft-tabs"]', { timeout: 15000 })
  await step('createTab', async () => {
    createdTabId = await openTab(page)
    if (!createdTabId) throw new Error('no new tab id')
    return createdTabId
  })
  await step('fill3', async () => addProducts(page, 3))
  await step('customer', async () => {
    await assignCustomer(page)
    return clean(await page.locator('[data-testid="cart-header"]:visible').first().innerText())
  })
  await step('order1366', async () => {
    await page.locator('[data-testid="sale-to-order-trigger"]:visible').first().click()
    await sleep(page, 3000)
    await shot(page, 'methods-1366x768')
    const carrierInfo = await carrierWithRate(page, '1366x768')
    await page.mouse.move(5, 5)
    await sleep(page, 400)
    await scrollOrderTop(page)
    const geo = await measure(page)
    await shot(page, 'order-1366x768')
    await page.locator('[data-testid="order-workspace"]').screenshot({ path: 'odd/evidence/pos-sale-ux/shots/T4k-B-workspace-1366x768.png' })
    console.log('shot odd/evidence/pos-sale-ux/shots/T4k-B-workspace-1366x768.png')
    return { carrierInfo, geo }
  })
  await step('keyboard1366', async () => {
    // Focus ring on the checked method card and on a rate row (Tab / arrows never write on the rates).
    const checked = page.locator('[data-testid="order-methods"] [role="radio"][aria-checked="true"]')
    await checked.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await sleep(page, 200)
    await shot(page, 'focus-method-1366x768')
    const selected = page.locator('[data-testid="order-rate-row"][aria-selected="true"]')
    await selected.focus()
    await page.keyboard.press('ArrowDown')
    await sleep(page, 200)
    const focused = await page.evaluate(() => ({ role: document.activeElement?.getAttribute('role'), selected: document.activeElement?.getAttribute('aria-selected') }))
    await shot(page, 'focus-rate-1366x768')
    await page.keyboard.press('ArrowUp')
    return { focused, stillSelected: await page.locator('[data-testid="order-rate-row"][aria-selected="true"]').count() }
  })
  await step('addressPanel1366', async () => {
    await page.locator('[data-testid="order-address-change"]').click()
    await sleep(page, 1500)
    await shot(page, 'address-panel-1366x768')
    const close = page.locator('[data-testid="order-address-close"]')
    await close.click()
    await sleep(page, 500)
    return { closed: !(await page.locator('[data-testid="order-address-panel"]').count()), focusBack: await page.evaluate(() => document.activeElement?.getAttribute('data-testid')) }
  })
  await step('packageForm1366', async () => {
    const change = page.locator('[data-testid="order-package-change"]')
    if (!(await change.count())) return 'no package control (cashier)'
    await change.click()
    await sleep(page, 600)
    await shot(page, 'package-form-open-1366x768')
    await page.locator('[data-testid="order-package-form"]').getByRole('button', { name: 'Cancelar' }).click()
    await sleep(page, 400)
    return 'cancelled'
  })
  await step('exit1366', async () => {
    while (await visibleDialogs(page).count()) {
      await page.keyboard.press('Escape')
      await sleep(page, 400)
    }
    await page.locator('[data-testid="order-exit"]').click()
    await sleep(page, 2500)
  })
  await ctx.close()

  // ════════════════ Phone 390×844 ════════════════
  const m = await login(browser, VIEWPORTS['390x844'], { isMobile: true, hasTouch: true })
  const p = m.page
  await step('mobileSwitch', async () => {
    await p.locator('[data-testid="sales-switcher-trigger"]').click()
    await sleep(p, 800)
    await p.locator(`[data-testid="switcher-pick-${createdTabId}"]`).click()
    await sleep(p, 1500)
  })
  await step('mobileOrder', async () => {
    await p.locator('[data-testid="mobile-cart-fab"]').click()
    await sleep(p, 1400)
    const toOrder = p.locator('[data-testid="sale-to-order-trigger"]:visible')
    if (await toOrder.count()) await toOrder.first().click()
    else {
      await p.locator('[data-testid="sale-options-trigger"]:visible').last().click()
      await sleep(p, 600)
      await p.locator('[role="menuitem"]', { hasText: 'Pasar a pedido' }).first().click({ timeout: 10000 })
    }
    await sleep(p, 4000)
    await p.waitForSelector('[data-testid="order-workspace"]', { timeout: 15000 })
    const carrierInfo = await carrierWithRate(p, '390x844')
    await scrollOrderTop(p)
    const geo = await measure(p)
    await shot(p, 'order-top-390x844')
    await p.locator('[data-testid="order-rates"]').scrollIntoViewIfNeeded()
    await sleep(p, 400)
    await shot(p, 'order-rates-390x844')
    await shot(p, 'order-full-390x844', { fullPage: true })
    // N1 regression: the «Paquetería» card takes a real tap (nothing covers it).
    await scrollOrderTop(p)
    const carrier = p.locator('[data-testid="order-methods"] [role="radio"][data-value="CARRIER"]')
    const hit = await carrier.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return el.contains(top)
    })
    return { carrierInfo, geo, carrierCardHittable: hit }
  })
  await step('discard', async () => {
    while (await visibleDialogs(p).count()) {
      await p.keyboard.press('Escape')
      await sleep(p, 400)
    }
    await p.locator('[data-testid="order-exit"]').click().catch(() => {})
    await sleep(p, 2500)
    await p.locator('[data-testid="sales-switcher-trigger"]').click()
    await sleep(p, 800)
    await p.locator(`[data-testid="switcher-close-${createdTabId}"]`).click()
    await sleep(p, 800)
    await p.locator('[data-testid="close-sale-discard"]').click()
    await sleep(p, 2000)
    await p.locator('[data-testid="sales-switcher-trigger"]').click()
    await sleep(p, 800)
    const left = await p.locator(`[data-testid="switcher-pick-${createdTabId}"]`).count()
    await p.keyboard.press('Escape')
    return { discarded: left === 0 }
  })
  await m.ctx.close()
} finally {
  await browser.close()
  out.createdTabId = createdTabId
  console.log(JSON.stringify(out, null, 2))
}
