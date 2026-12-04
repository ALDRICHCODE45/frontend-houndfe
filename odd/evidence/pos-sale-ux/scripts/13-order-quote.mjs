// B: build a quotable cart in a 2nd tab (only products with dimensions), then Pasar a pedido → Paquetería.
// NEVER «Cobrar pedido» / buy label. Steps are independent; output printed at the end even on error.
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(3500)
const out = {}
const FORBIDDEN = /Cobrar pedido|Comprar gu[ií]a|Confirmar cobro|Cancelar gu[ií]a|Generar gu[ií]a/i
async function safeClick(l) { const t = (await l.innerText().catch(() => '')) + ' ' + ((await l.getAttribute('aria-label').catch(() => '')) || ''); if (FORBIDDEN.test(t)) throw new Error('refused: ' + t); await l.click() }
const step = async (name, fn) => { try { await fn() } catch (e) { out['ERR:' + name] = e.message.split('\n')[0] } }
const MODE = process.argv[2] || 'build'

if (MODE === 'build') {
  await step('newtab', async () => {
    await page.locator('[data-testid="create-tab"]').click(); await page.waitForTimeout(2500)
    const ag = page.getByRole('button', { name: 'Agregar', exact: true })
    const n = await ag.count()
    for (let i = 10; i < Math.min(n, 30); i++) { const b = ag.nth(i); await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(700) }
    const s = page.locator('input[aria-label="Buscar producto"]'); await s.fill('Cachorro Raza Mediana'); await page.waitForTimeout(1500)
    await page.getByRole('button', { name: 'Agregar', exact: true }).first().click(); await page.waitForTimeout(1000); await s.fill('')
    out.lines = await page.locator('[data-testid="sale-item-card"]').count()
  })
  await step('customer', async () => {
    await page.locator('[data-testid="assign-customer-trigger"]').click(); await page.waitForTimeout(1000)
    await page.locator('[role="dialog"] input').first().fill('Bruno'); await page.waitForTimeout(1500)
    await page.locator('[role="dialog"]').getByText(/Carmen Prueba/).first().click(); await page.waitForTimeout(2000)
    await page.locator('[role="dialog"]').getByText(/Álvaro Obregón/).first().click(); await page.waitForTimeout(2500)
  })
  await step('missing', async () => {
    await safeClick(page.locator('[data-testid="sale-to-order-trigger"]')); await page.waitForTimeout(2500)
    await page.getByText('Paquetería', { exact: true }).first().click(); await page.waitForTimeout(5000)
    const items = await page.locator('li').allInnerTexts()
    out.missing = items.filter((t) => /peso|largo|ancho|alto/.test(t)).map((t) => t.split(':')[0].trim())
    await safeClick(page.getByRole('button', { name: 'Volver a venta' })); await page.waitForTimeout(2500)
    // remove missing lines
    for (const name of out.missing) {
      const row = page.locator('[data-testid="sale-item-card"]').filter({ has: page.locator('[data-testid="sale-item-name"]', { hasText: name }) }).first()
      if (await row.count()) { await row.locator('[data-testid="sale-item-remove"]').click(); await page.waitForTimeout(900); const dlg = page.locator('[role="dialog"], [role="alertdialog"]'); if (await dlg.count()) { out.removeConfirm = (await dlg.last().innerText()).slice(0, 200); await dlg.last().getByRole('button').filter({ hasText: /Eliminar|Quitar|Confirmar/ }).last().click(); await page.waitForTimeout(900) } }
    }
    out.remaining = await page.locator('[data-testid="sale-item-name"]').allInnerTexts()
    out.footer = (await page.locator('[data-testid="cart-footer"]').innerText()).replace(/\n+/g, ' | ')
  })
}
if (MODE === 'quote') {
  // switch to the tab with 2 lines
  await step('tab', async () => {
    const tabs = page.locator('[data-testid^="tab-"]')
    out.tabs = await tabs.allInnerTexts()
    const idx = out.tabs.findIndex((t) => /\n2$/.test(t.trim()))
    if (idx >= 0) { await tabs.nth(idx).click(); await page.waitForTimeout(2000) }
  })
  await step('order', async () => {
    await safeClick(page.locator('[data-testid="sale-to-order-trigger"]')); await page.waitForTimeout(2500)
    await page.getByText('Paquetería', { exact: true }).first().click(); await page.waitForTimeout(9000)
    await shot(page, 'B-paqueteria-quoted-1920x1080')
    out.quoteText = (await page.locator('body').innerText()).match(/Elige la tarifa[\s\S]{0,1500}/)?.[0]?.replace(/\n+/g, ' | ')
    out.summary = (await page.getByText('Resumen', { exact: true }).first().locator('xpath=ancestor::*[self::aside or self::section or self::div][3]').innerText().catch(() => '')).replace(/\n+/g, ' | ').slice(0, 900)
  })
  const table = page.locator('[aria-label="Tarifas de envío"]').first()
  await step('table', async () => {
    out.tableTag = await table.evaluate((t) => `${t.tagName} role=${t.getAttribute('role')}`)
    for (const name of ['1920x1080', '1366x768', '3440x1440', '390x844']) {
      await page.setViewportSize(VIEWPORTS[name]); await page.waitForTimeout(1500)
      out['table:' + name] = await table.evaluate((t) => {
        const r = t.getBoundingClientRect()
        const heads = [...t.querySelectorAll('th, [role="columnheader"]')].map((h) => `${h.innerText.trim()}:${Math.round(h.getBoundingClientRect().width)}`)
        const rows = [...t.querySelectorAll('tbody tr, [role="row"], [role="radio"], li')]
        let sc = t, scroller = null
        while (sc && sc !== document.body) { if (sc.scrollWidth > sc.clientWidth + 2 && getComputedStyle(sc).overflowX !== 'visible') { scroller = `${sc.tagName}.${sc.className.toString().slice(0, 30)} sw=${sc.scrollWidth} cw=${sc.clientWidth}`; break } sc = sc.parentElement }
        const paga = [...t.querySelectorAll('*')].filter((e) => /Paga el cliente/.test(e.innerText || '') && e.children.length === 0).map((e) => { const b = e.getBoundingClientRect(); return `${Math.round(b.left)}-${Math.round(b.right)} visible=${b.right <= innerWidth}` })
        return { w: Math.round(r.width), left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, rows: rows.length, firstRowH: rows[0] && Math.round(rows[0].getBoundingClientRect().height), heads, scroller, paga, docOverflowX: document.documentElement.scrollWidth - innerWidth }
      })
      await shot(page, `B-paqueteria-${name}`)
      await table.screenshot({ path: `odd/evidence/pos-sale-ux/shots/B-rate-table-${name}.png` }).catch(() => {})
    }
    await page.setViewportSize(VIEWPORTS['1920x1080']); await page.waitForTimeout(1200)
  })
  await step('selectRate', async () => {
    const sel = table.locator('[role="radio"], tbody tr, button').first()
    out.rateSel = await sel.evaluate((e) => `${e.tagName} role=${e.getAttribute('role')} checked=${e.getAttribute('aria-checked')}`)
    await sel.click(); await page.waitForTimeout(3500)
    out.summaryAfterRate = (await page.locator('body').innerText()).match(/Resumen[\s\S]{0,1800}/)?.[0]?.replace(/\n+/g, ' | ')
    await shot(page, 'B-rate-selected-1920x1080')
  })
  await step('why', async () => {
    const why = page.getByText(/Por qu[eé] este apoyo/).first()
    out.whyCount = await why.count()
    if (out.whyCount) { await why.click(); await page.waitForTimeout(1000); out.why = (await page.locator('[role="dialog"], [role="tooltip"], [data-state="open"], details[open]').allInnerTexts()).join(' || ').slice(0, 900); await shot(page, 'B-why-support-1920x1080'); await page.keyboard.press('Escape'); await page.waitForTimeout(500) }
  })
  await step('upsell', async () => {
    out.upsell = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => /Te faltan/.test(e.innerText || '') && e.children.length <= 2).map((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { text: el.innerText, w: Math.round(r.width), h: Math.round(r.height), sw: el.scrollWidth, cw: el.clientWidth, ws: cs.whiteSpace, to: cs.textOverflow, clipped: el.scrollWidth > el.clientWidth + 1 } }).slice(0, 3))
  })
  await step('adjust', async () => {
    const adj = page.locator('[data-testid="order-adjust-open"]')
    out.adjustBtn = await adj.evaluate((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return `"${e.innerText}" disabled=${e.disabled} ${Math.round(r.width)}x${Math.round(r.height)} font=${cs.fontSize} at ${Math.round(r.x)},${Math.round(r.y)}` })
    await page.locator('[data-testid="order-adjust-open"]').locator('xpath=ancestor::*[4]').screenshot({ path: 'odd/evidence/pos-sale-ux/shots/S9-adjust-button-context-1920x1080.png' }).catch(() => {})
    if (await adj.isDisabled()) return
    await adj.click(); await page.waitForTimeout(1200)
    out.adjust = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop(); const root = d || document.body; return { modal: !!d, text: (d ? d.innerText : '').slice(0, 1000).replace(/\n+/g, ' | '), radios: root.querySelectorAll('[role="radio"],input[type=radio]').length, saves: [...root.querySelectorAll('button')].filter((b) => /Guardar|Aplicar/.test(b.innerText)).map((b) => `${b.innerText}:disabled=${b.disabled}`) } })
    await shot(page, 'S9-adjust-open-1920x1080')
    const presets = page.locator('[aria-label="Atajo de ajuste"] button, [aria-label="Atajo de ajuste"] [role="radio"]')
    out.presets = await presets.allInnerTexts()
    if (await presets.count()) {
      await presets.first().click(); await page.waitForTimeout(800)
      out.afterPreset = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop() || document.body; return { text: d.innerText.slice(0, 900).replace(/\n+/g, ' | '), saves: [...d.querySelectorAll('button')].filter((b) => /Guardar|Aplicar/.test(b.innerText)).map((b) => `${b.innerText}:disabled=${b.disabled}`) } })
      await shot(page, 'S9-adjust-preset-preview-1920x1080')
    }
    await page.keyboard.press('Escape'); await page.waitForTimeout(800)
    out.adjustEsc = { open: await page.locator('[role="dialog"]').count(), focus: await page.evaluate(() => document.activeElement?.tagName + ' ' + (document.activeElement?.innerText?.slice(0, 30) || '')) }
  })
  await step('pkg', async () => {
    const pkg = page.getByRole('button', { name: /Cambiar paquete/ }).first()
    await pkg.click(); await page.waitForTimeout(1200)
    out.pkg = (await page.locator('[role="dialog"]').last().innerText().catch(() => '')).slice(0, 700).replace(/\n+/g, ' | ')
    out.pkgControls = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop(); return d ? [...d.querySelectorAll('select, input, [role="radio"], [role="checkbox"], [role="switch"]')].map((e) => `${e.tagName}:${e.type || e.getAttribute('role')}`) : [] })
    await shot(page, 'B-cambiar-paquete-1920x1080')
    await page.keyboard.press('Escape'); await page.waitForTimeout(600)
  })
  await step('mobile', async () => {
    await page.setViewportSize(VIEWPORTS['390x844']); await page.waitForTimeout(1500)
    await shot(page, 'B-order-mobile-top-390x844')
    await shot(page, 'B-order-mobile-full-390x844', { fullPage: true })
    out.mobile = await page.evaluate(() => ({ docH: document.documentElement.scrollHeight, overflowX: document.documentElement.scrollWidth - innerWidth, sticky: [...document.querySelectorAll('button')].filter((b) => /Cobrar pedido/.test(b.innerText)).map((b) => { const r = b.getBoundingClientRect(); return `${Math.round(r.top)} pos=${getComputedStyle(b.closest('[class]')).position}` }) }))
    await page.setViewportSize(VIEWPORTS['1920x1080']); await page.waitForTimeout(800)
  })
  await step('back', async () => {
    await safeClick(page.getByRole('button', { name: 'Volver a venta' })); await page.waitForTimeout(2500)
    out.backFooter = (await page.locator('[data-testid="cart-footer"]').innerText()).replace(/\n+/g, ' | ')
    await shot(page, 'B-back-to-sale-1920x1080')
  })
}
console.log(JSON.stringify(out, null, 1))
await browser.close()
