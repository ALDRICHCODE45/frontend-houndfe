// T4k-A live capture (pos-sale-ux-redesign): the rebuilt «Pasar a pedido» summary + «Ajustar cobro de
// envío» (board 07) on a local preview (:4178, dev API :3000) at 1366×768 and 390×844.
// Adapted from T4k-live.mjs.
// Credentials only from env (source /tmp/houndfe-ux-audit.cred); never printed or written.
// Creates ONE sale tab (3 products + customer with address), discards it at the end.
// Never presses «Cobrar», never buys labels. Output: JSON on stdout + shots/T4k-A-*.png.
import fs from 'node:fs'
import { launch, shot as baseShot, VIEWPORTS } from './lib.mjs'

const BASE = process.env.T4K_BASE ?? 'http://127.0.0.1:4178'
const STATE = '/tmp/t4kA-preview-state.json' // outside the repo
const CUSTOMER = process.env.T4K_CUSTOMER ?? 'Bruno'
const out = { steps: {}, errors: {} }
let createdTabId = null

const shot = (page, name, opts) => baseShot(page, `T4k-A-${name}`, opts)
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
    await page.locator('[data-testid="pkg-length"] input, input[data-testid="pkg-length"]').first().fill('40')
    await page.locator('[data-testid="pkg-width"] input, input[data-testid="pkg-width"]').first().fill('30')
    await page.locator('[data-testid="pkg-height"] input, input[data-testid="pkg-height"]').first().fill('25')
    await page.locator('[data-testid="pkg-weight"] input, input[data-testid="pkg-weight"]').first().fill('12')
    await page.locator('[data-testid="pkg-reason"] textarea, [data-testid="pkg-reason"] input, textarea[data-testid="pkg-reason"], input[data-testid="pkg-reason"]').first().fill('Paquete de prueba T4k en dev')
    await page.locator('[data-testid="pkg-submit"]').click()
    info.packageOverride = true
    await page.waitForSelector('[data-testid="order-rate-row"]', { timeout: 40000 }).catch(() => {})
    await sleep(page, 1500)
  }
  info.rates = await page.locator('[data-testid="order-rate-row"]').count()
  const rows = page.locator('[data-testid="order-rate-row"]:not([aria-disabled="true"])')
  if ((await page.locator('[data-testid="order-rate-row"][aria-checked="true"]').count()) === 0 && (await rows.count())) {
    await rows.first().click()
    await page.waitForSelector('[data-testid="order-adjust-open"], [data-testid="order-adjust-locked"]', { timeout: 20000 }).catch(() => {})
    await sleep(page, 2000)
  }
  return info
}

/** Geometry + typography of the order screen regions (for the gap table). */
async function measureOrder(page) {
  return page.evaluate(() => {
    const box = (sel, root = document) => {
      const el = [...root.querySelectorAll(sel)].find((e) => e.getClientRects().length)
      if (!el) return null
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return {
        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
        font: `${cs.fontWeight} ${cs.fontSize}`, color: cs.color, bg: cs.backgroundColor, border: `${cs.borderTopWidth} ${cs.borderTopColor}`, radius: cs.borderTopLeftRadius,
      }
    }
    const summary = [...document.querySelectorAll('[data-testid="order-summary"]')].find((e) => e.getClientRects().length)
    const rows = summary
      ? [...summary.querySelectorAll('.order-summary-row, .order-charge-row, .order-summary-upsell, [data-testid="order-items-toggle"], [data-testid="order-insurance-toggle"], [data-testid="charge-why-toggle"], [data-testid="charge-why"], .order-summary-note, [data-testid="order-total"], [data-testid="order-charge"]')]
          .filter((e) => e.getClientRects().length)
          .map((e) => `${e.getAttribute('data-testid') ?? e.className.toString().split(' ')[0]}: ${e.innerText.replace(/\s+/g, ' ').trim().slice(0, 110)}`)
      : []
    const body = summary?.querySelector('.sales-pos-order__body')
    return {
      vw: innerWidth, vh: innerHeight,
      pageScrollH: document.scrollingElement.scrollHeight,
      workspace: box('[data-testid="order-workspace"]'),
      summary: box('[data-testid="order-summary"]'),
      summaryBodyScroll: body ? { scrollH: body.scrollHeight, clientH: body.clientHeight, overflowY: getComputedStyle(body).overflowY } : null,
      summaryFoot: box('[data-testid="order-summary"] .sales-pos-order-summary__foot'),
      upsellFont: box('[data-testid="support-upsell"]'),
      header: box('[data-testid="order-summary"] .sales-pos-order__header'),
      methods: box('[data-testid="order-methods"]'),
      methodCard: box('[data-testid="order-methods"] [role="radio"]'),
      rateRow: box('[data-testid="order-rate-row"]'),
      rateHead: [...document.querySelectorAll('[data-testid="order-rates"] th, [data-testid="order-rates"] [role="columnheader"]')].map((e) => e.innerText.trim()),
      rateRowText: clean(document.querySelector('[data-testid="order-rate-row"]')?.innerText),
      chargeRow: box('[data-testid="order-adjust-open"]'),
      chargeRowAmount: box('[data-testid="order-adjust-open"] .order-charge-row__amount'),
      chargeRowPen: box('[data-testid="order-adjust-open"] .order-charge-row__pen'),
      chargeRowName: document.querySelector('[data-testid="order-adjust-open"]')?.getAttribute('aria-label'),
      upsell: box('[data-testid="support-upsell"]'),
      total: box('[data-testid="order-total"]'),
      chargeBtn: box('[data-testid="order-charge"]'),
      bar: box('[data-testid="order-summary-bar"]'),
      title: clean(document.querySelector('[data-testid="order-workspace"] h1, [data-testid="order-workspace"] h2')?.innerText),
      rows,
    }
    function clean(t) { return (t ?? '').replace(/\s+/g, ' ').trim() }
  })
}

async function modalInfo(dialog) {
  return dialog.evaluate((d) => {
    const c = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
    const r = d.getBoundingClientRect()
    const cards = [...d.querySelectorAll('[role="radio"]')].map((e) => {
      const b = e.getBoundingClientRect()
      return `${c(e.innerText)} [${Math.round(b.width)}x${Math.round(b.height)}${e.getAttribute('aria-checked') === 'true' ? ' checked' : ''}${e.getAttribute('aria-disabled') === 'true' || e.hasAttribute('disabled') || e.getAttribute('data-disabled') !== null ? ' disabled' : ''}]`
    })
    const save = d.querySelector('[data-testid="order-adjust-submit"]')
    return {
      size: `${Math.round(r.width)}x${Math.round(r.height)} @${Math.round(r.x)},${Math.round(r.y)}`,
      title: c(d.querySelector('h2')?.innerText),
      description: c(d.querySelector('p')?.innerText),
      cards,
      preview: c(d.querySelector('[data-testid="order-adjust-preview"]')?.innerText),
      reasonChips: [...d.querySelectorAll('.hf-toggle-chip')].map((e) => `${c(e.innerText)}${e.getAttribute('aria-pressed') === 'true' ? '*' : ''}`),
      hasReasonTextarea: !!d.querySelector('[data-testid="order-adjust-reason"]'),
      footer: c(d.querySelector('.order-adjust__foot')?.innerText),
      saveDisabled: save ? save.disabled : null,
      scroll: (() => { const b = [...d.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)); return b ? { scrollH: b.scrollHeight, clientH: b.clientHeight } : null })(),
    }
  })
}

const summaryText = async (page) => clean(await page.locator('[data-testid="order-summary"]:visible').first().innerText().catch(() => ''))

/** Opens the adjust modal, picks a card, captures, saves a preset, then «Volver al predeterminado». */
async function adjustFlow(page, label, openSummary = async () => {}) {
  const res = {}
  const row = page.locator('[data-testid="order-adjust-open"]:visible').first()
  if (!(await row.count())) return { noRow: true, locked: await page.locator('[data-testid="order-adjust-locked"]').count() }
  await row.click()
  await sleep(page, 900)
  let dialog = visibleDialogs(page).last()
  res.open = await modalInfo(dialog)
  await shot(page, `modal-open-${label}`)
  await dialog.locator('[role="radio"][data-value="FREE"]').click()
  await sleep(page, 500)
  res.free = await modalInfo(dialog)
  await shot(page, `modal-card-free-${label}`)
  await dialog.evaluate((d) => {
    for (const el of d.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight
  })
  await sleep(page, 300)
  await shot(page, `modal-bottom-${label}`)
  await dialog.locator('[role="radio"][data-value="PERCENT"]').click()
  await sleep(page, 400)
  await dialog.locator('#order-adjust-percent').fill('50').catch(() => {})
  await sleep(page, 400)
  res.percent = await modalInfo(dialog)
  await shot(page, `modal-card-percent-${label}`)
  await dialog.locator('[role="radio"][data-value="MANUAL"]').click()
  await sleep(page, 500)
  res.manualSame = await modalInfo(dialog)
  await shot(page, `modal-unchanged-${label}`)
  // Save «Envío gratis» with a reason chip («Otro» first, to capture the revealed field).
  await dialog.locator('[role="radio"][data-value="FREE"]').click()
  await sleep(page, 300)
  await dialog.locator('.hf-toggle-chip', { hasText: 'Otro' }).click()
  await sleep(page, 400)
  res.other = await modalInfo(dialog)
  await shot(page, `modal-other-${label}`)
  await dialog.locator('.hf-toggle-chip', { hasText: 'Cliente frecuente' }).click()
  await sleep(page, 300)
  res.beforeSave = await modalInfo(dialog)
  if (res.beforeSave.saveDisabled) {
    await page.keyboard.press('Escape')
    res.saved = false
    return res
  }
  await dialog.locator('[data-testid="order-adjust-submit"]').click()
  await sleep(page, 3500)
  res.dialogsAfterSave = await visibleDialogs(page).count()
  await openSummary()
  res.afterFree = await summaryText(page)
  res.afterFreeGeo = await measureOrder(page)
  await shot(page, `after-free-${label}`)
  const sum = page.locator('[data-testid="order-summary"]:visible').first()
  if (await sum.count()) {
    await sum.screenshot({ path: `odd/evidence/pos-sale-ux/shots/T4k-A-summary-after-free-${label}.png` })
    console.log(`shot odd/evidence/pos-sale-ux/shots/T4k-A-summary-after-free-${label}.png`)
  }
  // «Volver al predeterminado».
  await page.locator('[data-testid="order-adjust-open"]:visible').first().click()
  await sleep(page, 900)
  dialog = visibleDialogs(page).last()
  res.reopen = await modalInfo(dialog)
  await dialog.locator('[role="radio"][data-value="DEFAULT"]').click()
  await sleep(page, 300)
  await dialog.locator('.hf-toggle-chip', { hasText: 'Otro' }).click()
  await sleep(page, 300)
  await dialog.locator('[data-testid="order-adjust-reason"]').fill('Volver a la política T4k-A')
  await sleep(page, 300)
  res.defaultModal = await modalInfo(dialog)
  await shot(page, `modal-default-${label}`)
  if (!res.defaultModal.saveDisabled) {
    await dialog.locator('[data-testid="order-adjust-submit"]').click()
    await sleep(page, 3500)
  } else await page.keyboard.press('Escape')
  await openSummary()
  res.afterDefault = await summaryText(page)
  await shot(page, `after-default-${label}`)
  return res
}

/** Scrolls every scroll container of the order workspace (and the page) back to the top. */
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
    const carrierInfo = await carrierWithRate(page, '1366x768')
    await page.mouse.move(5, 5)
    await sleep(page, 400)
    const geoIdle = await measureOrder(page)
    await shot(page, 'order-1366x768')
    await scrollOrderTop(page)
    await shot(page, 'order-top-1366x768')
    await shot(page, 'order-full-1366x768', { fullPage: true })
    await page.locator('[data-testid="order-summary"]:visible').first().screenshot({ path: 'odd/evidence/pos-sale-ux/shots/T4k-A-summary-1366x768.png' })
    console.log('shot odd/evidence/pos-sale-ux/shots/T4k-A-summary-1366x768.png')
    // «Por qué» expanded.
    const why = page.locator('[data-testid="order-summary"]:visible').first().getByRole('button', { name: /Por qué/ }).first()
    let whyText = null
    if (await why.count()) {
      await why.click()
      await sleep(page, 500)
      whyText = clean(await page.locator('[data-testid="order-summary"]:visible').first().innerText())
      await page.locator('[data-testid="order-summary"]:visible').first().screenshot({ path: 'odd/evidence/pos-sale-ux/shots/T4k-A-summary-why-1366x768.png' })
      console.log('shot odd/evidence/pos-sale-ux/shots/T4k-A-summary-why-1366x768.png')
      await why.click()
      await sleep(page, 300)
    }
    // Tooltip on the charge row.
    const row = page.locator('[data-testid="order-adjust-open"]:visible').first()
    if (await row.count()) {
      await row.hover()
      await sleep(page, 900)
      await shot(page, 'charge-row-tooltip-1366x768')
    }
    return { carrierInfo, summary: await summaryText(page), whyText, geoIdle, geo: await measureOrder(page), header: clean(await page.locator('[data-testid="order-workspace"]').first().innerText()).slice(0, 400) }
  })
  await step('adjust1366', async () => adjustFlow(page, '1366x768'))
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
    await shot(p, 'order-390x844')
    await scrollOrderTop(p)
    await shot(p, 'order-top-390x844')
    await shot(p, 'order-full-390x844', { fullPage: true })
    const geo = await measureOrder(p)
    await p.locator('[data-testid="order-summary-toggle"]:visible').first().click()
    await sleep(p, 1000)
    await shot(p, 'summary-sheet-390x844')
    const geoSheet = await measureOrder(p)
    await p.evaluate(() => {
      const body = [...document.querySelectorAll('[data-testid="order-summary"] .sales-pos-order__body')].find((e) => e.getClientRects().length)
      if (body) body.scrollTop = body.scrollHeight
    })
    await sleep(p, 300)
    await shot(p, 'summary-sheet-bottom-390x844')
    return { carrierInfo, geo, geoSheet, summary: await summaryText(p) }
  })
  await step('adjust390', async () =>
    adjustFlow(p, '390x844', async () => {
      if (!(await p.locator('[data-testid="order-summary"]:visible').count())) {
        await p.locator('[data-testid="order-summary-toggle"]:visible').first().click()
        await sleep(p, 1000)
      }
    }),
  )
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
