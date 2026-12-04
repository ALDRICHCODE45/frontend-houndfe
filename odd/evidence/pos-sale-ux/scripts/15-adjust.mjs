// S9 at 1366x768: rate → summary panel; «Ajustar cobro» inline panel; preset «Envío gratis» → preview → Aplicar;
// then «Volver al predeterminado» → Aplicar. Also «Cambiar paquete» inline. NEVER «Cobrar pedido».
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1366x768'])
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(3500)
const out = {}
const step = async (n, fn) => { try { await fn() } catch (e) { out['ERR:' + n] = e.message.split('\n')[0] } }
const summary = () => page.locator('[data-testid="order-adjust-open"]').locator('xpath=ancestor::*[contains(@class,"overflow-y-auto")][1]')
const summaryText = async () => (await page.locator('body').innerText()).match(/Env[ií]o · [\s\S]{0,900}?Total del pedido\n?[^\n]*/)?.[0]?.replace(/\n+/g, ' | ')
await step('tab', async () => { const tabs = page.locator('[data-testid^="tab-"]'); const t = await tabs.allInnerTexts(); const i = t.findIndex((x) => /\n2$/.test(x.trim())); if (i >= 0) { await tabs.nth(i).click(); await page.waitForTimeout(2000) } })
await step('enter', async () => { if (!(await page.getByRole('button', { name: 'Volver a venta' }).count())) { await page.locator('[data-testid="sale-to-order-trigger"]').click(); await page.waitForTimeout(2500) } })
await step('paq', async () => { await page.getByText('Paquetería', { exact: true }).first().click(); await page.waitForTimeout(9000) })
await step('rate', async () => { await page.locator('[aria-label="Tarifas de envío"] [role="radio"]').first().click(); await page.waitForTimeout(3500) })
await shot(page, 'S9-summary-1366x768')
await step('summaryScroll', async () => {
  out.summaryPanel = await page.evaluate(() => { const b = document.querySelector('[data-testid="order-adjust-open"]'); let s = b; while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement; const r = b.getBoundingClientRect(); return { scroller: s ? `sh=${s.scrollHeight} ch=${s.clientHeight}` : 'none', btn: `${Math.round(r.width)}x${Math.round(r.height)} y=${Math.round(r.top)} visible=${r.bottom < innerHeight}` } })
  out.chip = await page.evaluate(() => { const el = [...document.querySelectorAll('span,p,div')].find((e) => e.children.length === 0 && /^Te faltan/.test((e.innerText || '').trim())); if (!el) return null; const r = el.getBoundingClientRect(); const p = el.closest('div').parentElement.getBoundingClientRect(); return { text: el.innerText, w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), containerRight: Math.round(p.right), clipped: el.scrollWidth > el.clientWidth + 1, ws: getComputedStyle(el).whiteSpace } })
  await page.locator('[data-testid="order-adjust-open"]').scrollIntoViewIfNeeded()
  await shot(page, 'S9-summary-scrolled-1366x768')
})
await step('openAdjust', async () => {
  await page.locator('[data-testid="order-adjust-open"]').click(); await page.waitForTimeout(1200)
  const panel = page.getByText('Ajustar cobro de envío').first()
  await panel.scrollIntoViewIfNeeded(); await page.waitForTimeout(400)
  out.adjustPanel = await page.evaluate(() => { const h = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.innerText?.trim() === 'Ajustar cobro de envío'); const box = h?.closest('div.rounded-lg, div[class*="border"]') || h?.parentElement?.parentElement; const r = box?.getBoundingClientRect(); return { text: box?.innerText.replace(/\n+/g, ' | ').slice(0, 900), w: r && Math.round(r.width), h: r && Math.round(r.height), radios: box?.querySelectorAll('[role="radio"]').length, inputs: box ? [...box.querySelectorAll('input, textarea, select')].map((i) => `${i.tagName}:${i.type}[${i.getAttribute('aria-label') || i.placeholder || ''}]`) : [], buttons: box ? [...box.querySelectorAll('button')].map((b) => `${b.innerText.trim().replace(/\n/g, ' ')}${b.disabled ? '(disabled)' : ''}`) : [] } })
  await shot(page, 'S9-adjust-panel-1366x768')
  out.escCloses = await (async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(500); return (await page.getByText('Ajustar cobro de envío').count()) === 0 })()
  if (!out.escCloses) out.note = 'Esc does not close the inline adjust panel'
})
await step('preset', async () => {
  if (!(await page.getByText('Ajustar cobro de envío').count())) { await page.locator('[data-testid="order-adjust-open"]').click(); await page.waitForTimeout(1000) }
  await page.locator('[aria-label="Atajo de ajuste"]').getByText('Envío gratis').click(); await page.waitForTimeout(1000)
  await page.getByText('Ajustar cobro de envío').first().scrollIntoViewIfNeeded()
  out.afterPreset = await page.evaluate(() => { const h = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.innerText?.trim() === 'Ajustar cobro de envío'); const box = h?.parentElement?.parentElement; return { text: box?.innerText.replace(/\n+/g, ' | ').slice(0, 900), buttons: [...(box?.querySelectorAll('button') || [])].map((b) => `${b.innerText.trim().replace(/\n/g, ' ')}${b.disabled ? '(disabled)' : ''}`) } })
  await shot(page, 'S9-adjust-preset-envio-gratis-1366x768')
  const reason = page.locator('textarea, input[placeholder*="otivo"]').first()
  if (await reason.count()) await reason.fill('Auditoría UX (dev) — prueba de ajuste')
  await page.getByRole('button', { name: 'Aplicar ajuste' }).click(); await page.waitForTimeout(3000)
  out.afterApply = await summaryText()
  out.toastApply = await page.locator('li[data-sonner-toast]').allInnerTexts()
  await shot(page, 'S9-adjust-applied-1366x768')
})
await step('restore', async () => {
  await page.locator('[data-testid="order-adjust-open"]').click(); await page.waitForTimeout(1000)
  await page.locator('[aria-label="Atajo de ajuste"]').getByText('Volver al predeterminado').click(); await page.waitForTimeout(1000)
  out.restoreButtons = await page.getByRole('button', { name: /Aplicar ajuste|Guardar/ }).evaluateAll((bs) => bs.map((b) => `${b.innerText}:${b.disabled}`))
  await shot(page, 'S9-adjust-restore-preview-1366x768')
  const reason = page.locator('textarea, input[placeholder*="otivo"]').first()
  if (await reason.count() && !(await reason.inputValue())) await reason.fill('Auditoría UX (dev) — restaurar')
  await page.getByRole('button', { name: 'Aplicar ajuste' }).click(); await page.waitForTimeout(3000)
  out.afterRestore = await summaryText()
  await shot(page, 'S9-adjust-restored-1366x768')
})
await step('pkg', async () => {
  await page.getByRole('button', { name: 'Cambiar paquete' }).click(); await page.waitForTimeout(1500)
  out.pkg = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop(); if (d) return 'dialog: ' + d.innerText.replace(/\n+/g, ' | ').slice(0, 700); const h = [...document.querySelectorAll('*')].find((e) => /Usar caja automática/.test(e.innerText || '') && e.children.length < 6); return 'inline: ' + (h?.closest('section, div')?.innerText.replace(/\n+/g, ' | ').slice(0, 700) || 'not found') })
  await shot(page, 'B-cambiar-paquete-1366x768')
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
})
console.log(JSON.stringify(out, null, 1))
await browser.close()
