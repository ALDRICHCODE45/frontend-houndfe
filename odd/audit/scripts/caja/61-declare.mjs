// Cajero: blind declaration. MODE look | validate | submit
import { launch, userCreds, shot, text, BASE, traceWrites } from './lib.mjs'
const MODE = process.argv[2] ?? 'look'
const { browser, page, log, asLogin } = await launch({ as: 'cajero' })
await asLogin(userCreds('cajero'))
traceWrites(page)
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1200)
await page.getByRole('button', { name: 'Declarar conteo' }).first().click()
await page.waitForTimeout(1200)
const panel = async () => { const t = await text(page); const a = t.indexOf('Declarar a ciegas\n'); return t.slice(a, a + 1800).replace(/\n+/g, ' | ') }
console.log('PANEL:', await panel())
await shot(page, 'g-declare-panel', { fullPage: false })
const inputs = page.locator('main input')
const n = await inputs.count()
for (let i = 0; i < n; i++) {
  const el = inputs.nth(i)
  const info = await el.evaluate((e) => ({ id: e.id, type: e.type, im: e.inputMode, ph: e.placeholder, label: (e.labels?.[0]?.innerText ?? e.getAttribute('aria-label') ?? '').replace(/\n/g, ' ') }))
  console.log('input', i, JSON.stringify(info))
}
console.log('buttons:', (await page.locator('main button').allInnerTexts()).map((s) => s.replace(/\n/g, ' ')).filter(Boolean).join(' / '))
const send = page.getByRole('button', { name: 'Enviar conteo ciego' })
const dn = (k) => page.locator(`main input[id$="-dn-${k}"]`).first()
const ch = (l) => page.getByLabel(l, { exact: true })
if (MODE === 'validate') {
  await ch('Efectivo').fill('863.50')
  await send.click(); await page.waitForTimeout(900)
  console.log('BLANK CHANNELS:', await panel()); await shot(page, 'g-declare-blank', { fullPage: false })
  await ch('Tarjeta de débito').fill('249'); await ch('Transferencia SPEI').fill('149')
  await dn('50000').fill('1'); await dn('20000').fill('1'); await dn('10000').fill('1')
  await page.waitForTimeout(500)
  await send.click(); await page.waitForTimeout(900)
  console.log('DENOM MISMATCH:', await panel()); await shot(page, 'g-declare-denom-mismatch', { fullPage: false })
  await ch('Efectivo').fill('abc'); await send.click(); await page.waitForTimeout(700)
  console.log('BAD CASH:', await panel())
}
if (MODE === 'submit') {
  await ch('Efectivo').fill('863.50'); await ch('Tarjeta de débito').fill('249'); await ch('Transferencia SPEI').fill('149')
  for (const k of ['50000', '20000', '10000', '5000', '1000', '200', '100', '50']) await dn(k).fill('1')
  await page.getByLabel('Notas (opcional)').first().fill('Audit: faltan 10 pesos, posible error al dar cambio')
  await page.waitForTimeout(500)
  console.log('READY:', await panel()); await shot(page, 'g-declare-ready', { fullPage: false })
  await send.click(); await page.waitForTimeout(1500)
  const dlg = page.locator('[role="dialog"],[role="alertdialog"]').last()
  if (await dlg.count()) { console.log('CONFIRM:', (await dlg.innerText()).replace(/\n+/g, ' | ')); await shot(page, 'g-declare-confirm', { fullPage: false }); await dlg.getByRole('button').last().click() }
  await page.waitForTimeout(2500)
  await shot(page, 'g-declare-done', { fullPage: false })
  console.log('AFTER SUBMIT:', (await text(page)).slice(0, 3500).replace(/\n+/g, ' | '))
}
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
