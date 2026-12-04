// T4g live verification (pos-sale-ux-redesign): walks the audit top-10 again on a local preview
// (:4176, dev API :3000) at 1366×768, 1920×1080, 3440×1440 and 390×844.
// Credentials only from env (source /tmp/houndfe-ux-audit.cred); never printed or written.
// Creates ONE sale tab and discards it at the end. Never presses «Cobrar», never buys labels,
// never changes promotions. The POS settings % is restored to its original value.
// Output: JSON on stdout (pasted into live-check.md) + shots/T4g-*.png.
import { BASE, launch, login, measureCart, shot, sleep, VIEWPORTS } from './T4g-lib.mjs'

const out = { steps: {}, errors: {} }
const CUSTOMER = process.env.T4G_CUSTOMER ?? 'Bruno'
let createdTabId = null
let originalPercent // undefined = not read; null = «Nunca»
let percentChanged = false // true while the POS % is 10 because of this script

async function step(name, fn) {
  try {
    out.steps[name] = (await fn()) ?? 'ok'
  } catch (error) {
    out.errors[name] = String(error?.message ?? error).split('\n').slice(0, 4).join(' / ')
  }
  console.error('step', name, out.errors[name] ? 'ERROR ' + out.errors[name] : 'done')
}

const toastTexts = (page) =>
  page
    .locator('[data-slot="viewport"] li, ol[data-sonner-toaster] li, [role="region"] li')
    .allInnerTexts()
    .then((list) => list.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean))
    .catch(() => [])

const activeTestId = (page) =>
  page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body) return 'BODY'
    return el.getAttribute('data-testid') || `${el.tagName.toLowerCase()}:${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)}`
  })

const visibleDialogs = (page) => page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible')

async function cartLines(page) {
  return page.locator('[data-testid="cart-body"]:visible [data-testid="sale-item-card"]').count()
}

async function openTab(page) {
  const ids = () =>
    page.locator('[data-testid="draft-tabs"] [data-testid^="tab-"][data-sales-pos-state]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
  const before = await ids()
  await page.locator('[data-testid="create-tab"]').click()
  await sleep(page, 2500)
  const after = await ids()
  return after.find((id) => !before.includes(id))?.replace('tab-', '') ?? null
}

async function addProducts(page, target = 10) {
  const agregar = page.getByRole('button', { name: 'Agregar', exact: true })
  for (let i = 0; (await cartLines(page)) < target && i < 40; i++) {
    const b = agregar.nth(i)
    if (!(await b.count())) break
    if (await b.isDisabled()) continue
    await b.scrollIntoViewIfNeeded()
    await b.click()
    await sleep(page, 1200)
    // A variant picker may open: take the first enabled option, or close it.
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

async function discountRows(page) {
  const toggle = page.locator('[data-testid="totals-discount-toggle"]:visible').first()
  if (!(await toggle.count())) return { summary: null, rows: [] }
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await sleep(page, 300)
  return {
    summary: (await toggle.innerText()).replace(/\s+/g, ' '),
    rows: await page.locator('[data-testid="totals-discount-breakdown"]:visible li').allInnerTexts().then((l) => l.map((t) => t.replace(/\s+/g, ' '))),
  }
}

async function choosePriceList(page, name) {
  const combo = page.getByRole('combobox', { name: /Lista de precios/ }).filter({ visible: true }).first()
  await combo.click()
  // UInputMenu filters by its text: type the list name.
  await combo.fill(name)
  await sleep(page, 700)
  if (!(await page.getByRole('option').count())) {
    await combo.press('ArrowDown')
    await sleep(page, 700)
  }
  await page.getByRole('option', { name: new RegExp(name) }).first().click()
  await sleep(page, 900)
  // The list change on a cart with products asks first.
  const confirm = visibleDialogs(page).getByRole('button', { name: /Cambiar|Confirmar|Aplicar/ }).last()
  if (await confirm.count()) await confirm.click()
  await sleep(page, 2500)
}

/** Carrier rates: when products lack measures, capture the package by hand (no label is bought). */
async function carrierWithRate(page, label) {
  const carrier = page.locator('[data-testid="order-methods"] [role="radio"][data-value="CARRIER"]')
  if ((await carrier.getAttribute('aria-checked')) !== 'true') await carrier.click()
  await page.waitForSelector('[data-testid="order-rate-row"], [data-testid="order-quote-problem"]', { timeout: 30000 }).catch(() => {})
  await sleep(page, 1500)
  const info = { quoteProblem: null, packageOverride: false }
  if (!(await page.locator('[data-testid="order-rate-row"]').count())) {
    info.quoteProblem = (await page.locator('[data-testid="order-quote-problem"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160)
    await shot(page, `order-carrier-problem-${label}`)
    await page.locator('[data-testid="order-package-change"]').click()
    await sleep(page, 600)
    await page.locator('[data-testid="pkg-length"] input, input[data-testid="pkg-length"]').first().fill('40')
    await page.locator('[data-testid="pkg-width"] input, input[data-testid="pkg-width"]').first().fill('30')
    await page.locator('[data-testid="pkg-height"] input, input[data-testid="pkg-height"]').first().fill('25')
    await page.locator('[data-testid="pkg-weight"] input, input[data-testid="pkg-weight"]').first().fill('12')
    await page.locator('[data-testid="pkg-reason"] textarea, [data-testid="pkg-reason"] input, textarea[data-testid="pkg-reason"], input[data-testid="pkg-reason"]').first().fill('Paquete de prueba T4g en dev')
    await page.locator('[data-testid="pkg-submit"]').click()
    info.packageOverride = true
    await page.waitForSelector('[data-testid="order-rate-row"]', { timeout: 40000 }).catch(() => {})
    await sleep(page, 1500)
  }
  const rows = page.locator('[data-testid="order-rate-row"]:not([aria-disabled="true"])')
  info.rates = await page.locator('[data-testid="order-rate-row"]').count()
  if ((await page.locator('[data-testid="order-rate-row"][aria-checked="true"]').count()) === 0 && (await rows.count())) {
    await rows.first().click()
    await page.waitForSelector('[data-testid="order-adjust-open"], [data-testid="order-adjust-locked"]', { timeout: 20000 }).catch(() => {})
    await sleep(page, 2000)
  }
  return info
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

  // #8 — Ctrl K does nothing on the sale screen.
  await step('ctrlK', async () => {
    const closePalette = async () => {
      for (let i = 0; i < 3 && (await visibleDialogs(page).count()); i++) {
        await page.keyboard.press('Escape')
        await sleep(page, 400)
      }
    }
    const before = await visibleDialogs(page).count()
    await page.keyboard.press('Control+k')
    await sleep(page, 800)
    const afterBody = await visibleDialogs(page).count()
    const paletteText = afterBody ? (await visibleDialogs(page).last().innerText()).split('\n').slice(0, 3).join(' | ') : null
    if (afterBody) await shot(page, 'ctrlk-body-1366x768')
    await closePalette()
    const search = page.getByLabel('Buscar producto')
    await search.click()
    await page.keyboard.press('Control+k')
    await sleep(page, 800)
    const afterInput = await visibleDialogs(page).count()
    const focus = await activeTestId(page)
    await shot(page, 'ctrlk-input-1366x768')
    await closePalette()
    const hints = await page.locator('kbd').evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()))
    return { dialogsBefore: before, afterBody, paletteText, afterInput, focusAfterInside: focus, visibleKbdHints: hints }
  })

  // S3 — catalog filters: Categoría, Con existencias with the server total.
  await step('catalogFilters', async () => {
    const countText = () => page.locator('.sales-pos-catalog-shell').first().getByText(/^(\d+ de )?\d+ productos?$/).first().innerText().catch(() => null)
    const total = await countText()
    const bar = page.locator('[data-testid="catalog-filters-desktop"]')
    await bar.getByRole('button', { name: 'Categoría' }).first().click()
    await sleep(page, 600)
    const options = await page.getByRole('option').allInnerTexts()
    await shot(page, 'catalog-category-open-1366x768')
    const pick = page.getByRole('option').filter({ hasText: /Alimento para gato/ }).first()
    await pick.click()
    await sleep(page, 1800)
    const withCategory = await countText()
    await page.locator('[data-testid="catalog-stock-toggle"]').getByRole('button', { name: 'Con existencias' }).click()
    await sleep(page, 1800)
    const withStockAndCategory = await countText()
    await shot(page, 'catalog-filters-on-1366x768')
    await page.locator('[data-testid="catalog-filters-clear"]').click()
    await sleep(page, 1500)
    await page.locator('[data-testid="catalog-stock-toggle"]').getByRole('button', { name: 'Con existencias' }).click()
    await sleep(page, 1800)
    const stockOnly = await countText()
    const pressed = await page.locator('[data-testid="catalog-stock-toggle"]').getByRole('button', { name: 'Con existencias' }).getAttribute('aria-pressed')
    await page.locator('[data-testid="catalog-filters-clear"]').click()
    await sleep(page, 1500)
    return { total, options: options.slice(0, 12), withCategory, withStockAndCategory, stockOnly, stockPressed: pressed, afterClear: await countText() }
  })

  // #1 — cart density at 1366 with 10 lines.
  await step('fill10', async () => addProducts(page, 10))
  await step('measure1366', async () => {
    await page.locator('[data-testid="cart-body"]').first().evaluate((el) => (el.scrollTop = 0))
    const m = await measureCart(page)
    await shot(page, 'cart-full-1366x768')
    return m
  })

  // #10 — keyboard: Esc on an expanded line returns focus to it; focus back after «Cambiar precio».
  await step('keyboardLine', async () => {
    const toggle = page.locator('[data-testid="sale-item-toggle"]').nth(1)
    await toggle.focus()
    await page.keyboard.press('Enter')
    await sleep(page, 500)
    const expanded = await toggle.getAttribute('aria-expanded')
    await shot(page, 'line-open-1366x768')
    await page.keyboard.press('Escape')
    await sleep(page, 400)
    return { expandedAfterEnter: expanded, expandedAfterEsc: await toggle.getAttribute('aria-expanded'), focusAfterEsc: await activeTestId(page) }
  })

  // #6 / S8 — «Cambiar precio»: no radios, lists without price disabled, focus back on close.
  await step('priceDialog', async () => {
    const toggle = page.locator('[data-testid="sale-item-toggle"]').first()
    await toggle.click()
    await sleep(page, 500)
    const trigger = page.locator('[data-testid="sale-item-expanded"]').first().getByRole('button', { name: 'Cambiar precio' })
    await trigger.click()
    await sleep(page, 1500)
    const dialog = visibleDialogs(page).last()
    const info = await dialog.evaluate((d) => ({
      radios: d.querySelectorAll('input[type="radio"], [role="radio"]').length,
      options: [...d.querySelectorAll('[role="option"]')].map((o) => `${o.textContent.replace(/\s+/g, ' ').trim()}${o.getAttribute('aria-disabled') === 'true' ? ' [disabled]' : ''}`),
      segments: [...d.querySelectorAll('[role="tab"], [role="radiogroup"] button, button')].map((b) => b.textContent.trim()).filter((t) => /Lista de precios|Precio manual/.test(t)),
    }))
    await shot(page, 'price-dialog-1366x768')
    await page.keyboard.press('Escape')
    await sleep(page, 600)
    info.focusAfterClose = await activeTestId(page)
    await page.keyboard.press('Escape')
    await sleep(page, 300)
    return info
  })

  // #7 — no phantom discount without customer.
  await step('noCustomerDiscount', async () => ({
    footer: (await page.locator('[data-testid="cart-footer"]:visible').first().innerText()).replace(/\s+/g, ' '),
    discounts: await discountRows(page),
  }))

  // #6 — Mayoreo: a line without that price says «Sin precio en Mayoreo: se usa PUBLICO» (no $0.00).
  await step('mayoreo', async () => {
    await choosePriceList(page, 'Mayoreo')
    const notes = await page.locator('[data-testid="sale-item-price-fallback"]:visible').allInnerTexts()
    const units = await page.locator('[data-testid="sale-item-unit"]:visible').allInnerTexts()
    const zero = units.filter((u) => /\$0\.00/.test(u))
    await page.locator('[data-testid="cart-body"]').first().evaluate((el) => (el.scrollTop = el.scrollHeight))
    await sleep(page, 400)
    await shot(page, 'mayoreo-fallback-1366x768')
    const label = await page.getByRole('combobox', { name: /Lista de precios/ }).filter({ visible: true }).first().getAttribute('aria-label')
    await choosePriceList(page, 'PUBLICO')
    await page.locator('[data-testid="cart-body"]').first().evaluate((el) => (el.scrollTop = 0))
    return { label, fallbackNotes: notes, zeroUnitLines: zero.length, backTo: await page.getByRole('combobox', { name: /Lista de precios/ }).filter({ visible: true }).first().getAttribute('aria-label') }
  })

  // #4 / #5 — assign a registered customer → breakdown + toast; remove → recalculated.
  async function assignCustomer() {
    await page.locator('[data-testid="assign-customer-trigger"]:visible').first().click()
    await sleep(page, 1200)
    await page.locator('[data-testid="customer-search-input"]:visible').first().fill(CUSTOMER)
    await sleep(page, 1800)
    await page.locator('[data-testid^="customer-row-"]:visible').first().click()
    await sleep(page, 2500)
    // Address step: take the first address.
    const address = page.locator('[data-testid^="shipping-address-option-"]:visible').first()
    if (await address.count()) {
      await address.click()
      await sleep(page, 2500)
    }
  }
  await step('assignCustomer', async () => {
    await assignCustomer()
    const t = await toastTexts(page)
    const d = await discountRows(page)
    await shot(page, 'customer-discount-1366x768')
    return { toasts: t, discounts: d, header: (await page.locator('[data-testid="cart-header"]:visible').first().innerText()).replace(/\s+/g, ' ') }
  })
  await step('removeCustomer', async () => {
    await sleep(page, 4000)
    await page.locator('[data-testid="unassign-customer-trigger"]:visible').first().click()
    await sleep(page, 1200)
    const confirm = visibleDialogs(page).getByRole('button', { name: /Quitar|Confirmar|Sí/ }).last()
    if (await confirm.count()) await confirm.click()
    await sleep(page, 2500)
    const t = await toastTexts(page)
    const d = await discountRows(page)
    await shot(page, 'customer-removed-1366x768')
    return { toasts: t, discounts: d }
  })

  // #2 — close-tab confirmation and stable names after reload.
  await step('closeTabConfirm', async () => {
    await page.locator(`[data-testid="close-tab-${createdTabId}"]`).click()
    await sleep(page, 700)
    const text = await page.locator('[data-testid="close-sale-dialog"]').innerText().catch(() => null)
    await shot(page, 'close-confirm-1366x768')
    await page.locator('[data-testid="close-sale-keep"]').click()
    await sleep(page, 500)
    const names = () =>
      page.locator('[data-testid="draft-tabs"] [data-testid^="tab-"][data-sales-pos-state]').evaluateAll((els) =>
        els.map((e) => `${e.getAttribute('data-testid')}=${e.querySelector('.sales-pos-tab-name')?.textContent?.trim()}`),
      )
    const before = await names()
    await page.reload()
    await sleep(page, 3500)
    const after = await names()
    await page.locator(`[data-testid="tab-${createdTabId}"]`).click()
    await sleep(page, 1500)
    return { dialog: text?.replace(/\s+/g, ' '), before, after, stable: JSON.stringify(before) === JSON.stringify(after) }
  })

  // #9 / #3 — «Pasar a pedido» at 1366 with a customer with an address.
  await step('order1366', async () => {
    await assignCustomer()
    await page.locator('[data-testid="sale-to-order-trigger"]:visible').first().click()
    await sleep(page, 3000)
    const carrierInfo = await carrierWithRate(page, '1366x768')
    const method = 'CARRIER'
    const summary = (await page.locator('[data-testid="order-summary"]:visible').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
    await shot(page, 'order-1366x768')
    const workspace = await page.evaluate(() => {
      const ws = document.querySelector('[data-testid="order-workspace"]')
      const body = ws?.querySelector('.sales-pos-order__body')
      return { scrollTrap: body ? body.scrollHeight > body.clientHeight + 4 && getComputedStyle(body).overflowY !== 'visible' : null, pageScrollH: document.scrollingElement.scrollHeight, vh: innerHeight }
    })
    // Charge row is the control → modal; Guardar disabled until the charge changes.
    const row = page.locator('[data-testid="order-adjust-open"]:visible').first()
    let modal = null
    if (await row.count()) {
      await row.click()
      await sleep(page, 900)
      const dialog = visibleDialogs(page).last()
      const save = dialog.locator('[data-testid="order-adjust-submit"]')
      modal = { title: await dialog.locator('h2').first().innerText().catch(() => null), saveDisabledInitially: await save.isDisabled() }
      await dialog.locator('[role="radio"][data-value="MANUAL"]').click()
      await sleep(page, 400)
      modal.manualDisabled = await save.isDisabled()
      modal.manualSame = await dialog.locator('[data-testid="order-adjust-same"]').innerText().catch(() => null)
      modal.manualLabel = await dialog.locator('label[for="order-adjust-amount"]').innerText().catch(() => null)
      modal.manualValue = await dialog.locator('[data-testid="order-adjust-amount"]').inputValue().catch(() => null)
      modal.insuranceNote = await dialog.locator('[data-testid="order-adjust-amount-insurance"]').innerText().catch(() => null)
      await shot(page, 'order-adjust-modal-1366x768')
      // Save «Envío gratis», then «Volver al predeterminado».
      await dialog.locator('[role="radio"][data-value="FREE"]').click()
      await sleep(page, 400)
      modal.freeDisabled = await save.isDisabled()
      if (modal.freeDisabled) {
        // Free already (policy): a manual charge of $50.00 does change it.
        await dialog.locator('[role="radio"][data-value="MANUAL"]').click()
        await sleep(page, 300)
        await dialog.locator('[data-testid="order-adjust-amount"] input, input[data-testid="order-adjust-amount"]').first().fill('50')
        await sleep(page, 500)
        modal.manual50Disabled = await save.isDisabled()
        modal.manual50Preview = (await dialog.locator('[data-testid="order-adjust-preview"]').innerText()).replace(/\s+/g, ' ')
      }
      if (!modal.freeDisabled || modal.manual50Disabled === false) {
        await dialog.locator('[data-testid="order-adjust-reason"]').fill('Prueba T4g en dev')
        await save.click()
        await sleep(page, 3000)
        modal.afterFree = (await page.locator('[data-testid="order-summary"]:visible').first().innerText()).replace(/\s+/g, ' ')
        await shot(page, 'order-free-saved-1366x768')
        await row.click()
        await sleep(page, 900)
        const d2 = visibleDialogs(page).last()
        await d2.locator('[role="radio"][data-value="DEFAULT"]').click()
        await sleep(page, 300)
        modal.defaultDisabled = await d2.locator('[data-testid="order-adjust-submit"]').isDisabled()
        await d2.locator('[data-testid="order-adjust-reason"]').fill('Volver a la política T4g')
        await d2.locator('[data-testid="order-adjust-submit"]').click()
        await sleep(page, 3000)
        modal.afterDefault = (await page.locator('[data-testid="order-summary"]:visible').first().innerText()).replace(/\s+/g, ' ')
      } else {
        await page.keyboard.press('Escape')
      }
      // Esc closes the modal and focus goes back to the row.
      await row.click()
      await sleep(page, 700)
      await page.keyboard.press('Escape')
      await sleep(page, 600)
      modal.focusAfterEsc = await activeTestId(page)
    }
    await page.locator('[data-testid="order-exit"]').click()
    await sleep(page, 2500)
    return { method, carrierInfo, summary, workspace, modal }
  })

  // Manager approval: POS % (set to 10 only if null), manual price −20 % → dialog, cancel, restore.
  await step('managerDialog', async () => {
    await page.goto(BASE + '/sistema/punto-de-venta')
    await sleep(page, 2500)
    const input = page.locator('[data-testid="pos-threshold-input"]')
    const current = await input.inputValue()
    originalPercent = current.trim() === '' ? null : Number(current.trim())
    let changed = false
    if (originalPercent === null) {
      await input.fill('10')
      await page.locator('[data-testid="pos-settings-save"]').click()
      await sleep(page, 1500)
      changed = true
      percentChanged = true
    }
    await page.goto(BASE + '/pos/ventas/nueva')
    await sleep(page, 3000)
    await page.locator(`[data-testid="tab-${createdTabId}"]`).click()
    await sleep(page, 1500)
    await page.locator('[data-testid="sale-item-toggle"]').first().click()
    await sleep(page, 400)
    await page.locator('[data-testid="sale-item-expanded"]').first().getByRole('button', { name: 'Cambiar precio' }).click()
    await sleep(page, 1500)
    const dialog = visibleDialogs(page).last()
    await dialog.getByRole('button', { name: 'Precio manual' }).or(dialog.getByRole('tab', { name: 'Precio manual' })).or(dialog.getByRole('radio', { name: 'Precio manual' })).first().click()
    await sleep(page, 400)
    const unit = await page.locator('[data-testid="sale-item-unit"]').first().innerText()
    const cents = Math.round(Number(unit.replace(/^.*\$/, '').replace(/,/g, '')) * 100)
    const target = Math.floor(cents * 0.8) / 100
    await dialog.locator('[data-testid="price-override-input"]').fill(target.toFixed(2))
    await dialog.getByRole('button', { name: 'Cliente frecuente' }).click()
    await sleep(page, 300)
    await dialog.getByRole('button', { name: /^Aplicar/ }).click()
    await sleep(page, 2500)
    const approval = page.locator('[data-testid="manager-approval"]:visible')
    const appeared = (await approval.count()) > 0
    const summary = appeared ? (await approval.locator('[data-testid="approval-summary"]').innerText()).replace(/\s+/g, ' ') : null
    await shot(page, 'manager-approval-1366x768')
    if (appeared) await visibleDialogs(page).last().getByRole('button', { name: 'Cancelar' }).click()
    await sleep(page, 800)
    while (await visibleDialogs(page).count()) {
      await page.keyboard.press('Escape')
      await sleep(page, 400)
    }
    const unitAfter = await page.locator('[data-testid="sale-item-unit"]').first().innerText()
    // Restore.
    if (changed) {
      await page.goto(BASE + '/sistema/punto-de-venta')
      await sleep(page, 2500)
      await page.locator('[data-testid="pos-threshold-input"]').fill('')
      await page.locator('[data-testid="pos-settings-save"]').click()
      await sleep(page, 1500)
      percentChanged = false
    }
    await page.goto(BASE + '/sistema/punto-de-venta')
    await sleep(page, 2000)
    const restored = await page.locator('[data-testid="pos-threshold-input"]').inputValue()
    await page.goto(BASE + '/pos/ventas/nueva')
    await sleep(page, 3000)
    await page.locator(`[data-testid="tab-${createdTabId}"]`).click()
    await sleep(page, 1500)
    return { originalPercent, setTo10: changed, unitBefore: unit, typed: target.toFixed(2), appeared, summary, unitAfter, restoredValue: restored === '' ? null : restored }
  })

  // #1 — 1920 and 3440.
  for (const name of ['1920x1080', '3440x1440']) {
    await step('measure' + name, async () => {
      await page.setViewportSize(VIEWPORTS[name])
      await sleep(page, 1500)
      await page.locator('[data-testid="cart-body"]').first().evaluate((el) => (el.scrollTop = 0))
      const m = await measureCart(page)
      await shot(page, `cart-full-${name}`)
      return m
    })
  }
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
  await step('mobileChips', async () => {
    const chips = await p.locator('[data-testid="catalog-mobile-chips"]').evaluate((el) => {
      // The testid sits on the scroller itself (overflow-x: auto).
      const s = el
      const before = s.scrollLeft
      s.scrollLeft = 200
      return { overflowX: getComputedStyle(s).overflowX, scrollable: s.scrollWidth > s.clientWidth, scrollW: s.scrollWidth, clientW: s.clientWidth, scrolledTo: s.scrollLeft, before }
    })
    chips.fade = await p.locator('[data-testid="catalog-mobile-fade"]').count()
    await shot(p, 'catalog-chips-390x844')
    await p.locator('[data-testid="catalog-filters-trigger"]').click()
    await sleep(p, 900)
    chips.sheet = (await p.locator('[data-testid="catalog-filters-sheet"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)
    await shot(p, 'catalog-filters-sheet-390x844')
    await p.locator('[data-testid="catalog-sheet-close"]').click().catch(() => p.keyboard.press('Escape'))
    await sleep(p, 600)
    return chips
  })
  await step('mobileCart', async () => {
    await p.locator('[data-testid="mobile-cart-fab"]').click()
    await sleep(p, 1400)
    const measure = await measureCart(p)
    await shot(p, 'cart-sheet-390x844')
    const header = (await p.locator('[data-testid="cart-header"]:visible').last().innerText()).replace(/\s+/g, ' ')
    await p.locator('[data-testid="sale-options-trigger"]:visible').last().click()
    await sleep(p, 600)
    const menu = await p.locator('[role="menu"] [role="menuitem"]').allInnerTexts()
    await shot(p, 'cart-sheet-menu-390x844')
    return { measure, header, menu: menu.map((t) => t.replace(/\s+/g, ' ')) }
  })
  await step('mobileOrder', async () => {
    await p.locator('[role="menuitem"]', { hasText: 'Pasar a pedido' }).first().click({ timeout: 10000 })
    await sleep(p, 4000)
    await p.waitForSelector('[data-testid="order-workspace"]', { timeout: 15000 })
    await sleep(p, 1500)
    await shot(p, 'order-top-390x844')
    const blockers = await p.evaluate(() => {
      const card = document.querySelector('[data-testid="order-methods"] [role="radio"][data-value="CARRIER"]')
      const r = card?.getBoundingClientRect()
      const hit = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null
      return {
        bodyPointerEvents: getComputedStyle(document.body).pointerEvents,
        hit: hit ? `${hit.tagName}.${[...hit.classList].slice(0, 3).join('.')}|${hit.getAttribute('data-testid')}` : null,
        hitInsideCard: !!(hit && card?.contains(hit)),
        openDialogs: [...document.querySelectorAll('[role="dialog"]')].map((d) => `${d.getAttribute('data-state')}|${d.getClientRects().length}`),
      }
    })
    out.mobileBlockers = blockers
    const carrierInfo = await carrierWithRate(p, '390x844')
    const chosenMethod = await p.locator('[data-testid="order-methods"] [role="radio"][aria-checked="true"]').getAttribute('data-value').catch(() => null)
    await shot(p, 'order-rates-390x844')
    const geo = await p.evaluate(() => ({ pageScrollH: document.scrollingElement.scrollHeight, vh: innerHeight }))
    const paq = p.locator('[data-testid="order-rate-row"]').first()
    const tappable = (await paq.count()) ? await paq.isVisible() : false
    // The summary bar / compact summary and the charge row control.
    const summaryToggle = p.locator('[data-testid="order-summary-toggle"]:visible').first()
    if (await summaryToggle.count()) {
      await summaryToggle.click()
      await sleep(p, 900)
    }
    const summary = (await p.locator('[data-testid="order-summary"]:visible').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
    await shot(p, 'order-summary-390x844')
    const row = p.locator('[data-testid="order-adjust-open"]:visible').first()
    let modal = null
    if (await row.count()) {
      await row.click()
      await sleep(p, 900)
      const dialog = visibleDialogs(p).last()
      modal = { saveDisabled: await dialog.locator('[data-testid="order-adjust-submit"]').isDisabled() }
      await shot(p, 'order-adjust-modal-390x844')
      await p.keyboard.press('Escape')
      await sleep(p, 600)
      modal.focusAfterEsc = await activeTestId(p)
    }
    while (await visibleDialogs(p).count()) {
      await p.keyboard.press('Escape')
      await sleep(p, 400)
    }
    await p.locator('[data-testid="order-exit"]').click()
    await sleep(p, 2500)
    return { chosenMethod, carrierInfo, geo, firstRateVisible: tappable, summary: summary.slice(0, 600), modal }
  })

  // Cleanup: discard the tab this script created.
  await step('discard', async () => {
    while (await visibleDialogs(p).count()) {
      await p.keyboard.press('Escape')
      await sleep(p, 400)
    }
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
  // Safety net: put the POS % back to «Nunca» if a step failed after setting it.
  if (percentChanged) {
    try {
      const r = await login(browser, VIEWPORTS['1366x768'])
      await r.page.goto(BASE + '/sistema/punto-de-venta')
      await r.page.waitForTimeout(2500)
      await r.page.locator('[data-testid="pos-threshold-input"]').fill('')
      await r.page.locator('[data-testid="pos-settings-save"]').click()
      await r.page.waitForTimeout(1500)
      percentChanged = false
      await r.ctx.close()
    } catch (error) {
      out.errors.restorePercent = String(error?.message ?? error).split('\n')[0]
    }
  }
  out.percentStillChanged = percentChanged
  await browser.close()
  out.createdTabId = createdTabId
  out.originalPercent = originalPercent
  console.log(JSON.stringify(out, null, 2))
}
