// Cajero: declare handovers (custody). MODE validate | do
import { launch, userCreds, shot, text, BASE, traceWrites } from './lib.mjs'
const MODE = process.argv[2] ?? 'validate'
const { browser, page, log, asLogin } = await launch({ as: 'cajero' })
await asLogin(userCreds('cajero'))
traceWrites(page)
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1500)
if (MODE !== 'release-early') { await page.getByRole('button', { name: 'Entregar efectivo' }).first().click(); await page.waitForTimeout(1000) }
const panel = async () => { const t = await text(page); const a = t.indexOf('Entrega de efectivo'); return t.slice(a, a + 900).split('\n').filter(Boolean).join(' | ') }
const amount = page.getByLabel('Importe declarado (pesos)')
const send = page.getByRole('button', { name: 'Declarar entrega' })
const kind = async (k) => page.getByRole('radio', { name: k }).check({ force: true }).catch(async () => page.getByText(k, { exact: true }).first().click())
const recipient = async (name) => page.getByRole('radio', { name: new RegExp(name) }).check({ force: true }).catch(async () => page.getByText(name, { exact: true }).first().click())
console.log('PANEL:', await panel())
await shot(page, 'i-handover-panel', { fullPage: false })
if (MODE === 'validate') {
  await send.click(); await page.waitForTimeout(800)
  console.log('EMPTY:', await panel()); await shot(page, 'i-handover-empty', { fullPage: false })
  await kind('Retiro'); await page.waitForTimeout(800)
  console.log('RETIRO RECIPIENTS:', await panel())
  await recipient('Audit Supervisor'); await amount.fill('900')
  await send.click(); await page.waitForTimeout(1500)
  console.log('OVER AVAILABLE:', await panel()); await shot(page, 'i-handover-over', { fullPage: false })
}
if (MODE === 'do') {
  await kind('Retiro'); await page.waitForTimeout(600); await recipient('Audit Supervisor'); await amount.fill('663.50')
  await page.getByTestId('cash-handover-notes').fill('Audit retiro a supervisor')
  await send.click(); await page.waitForTimeout(2000)
  console.log('AFTER WITHDRAWAL:', await panel()); await shot(page, 'i-handover-withdrawal-done', { fullPage: false })
  await kind('Fondo'); await page.waitForTimeout(600); await recipient('Audit Supervisor'); await amount.fill('200')
  await send.click(); await page.waitForTimeout(2000)
  console.log('AFTER FLOAT:', await panel()); await shot(page, 'i-handover-float-done', { fullPage: false })
  await page.reload(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1500)
  const t = await text(page)
  console.log('AFTER RELOAD:', t.slice(0, 1800).split('\n').filter(Boolean).join(' | '))
  await shot(page, 'i-handover-after-reload', { fullPage: false })
}
if (MODE === 'release-early') {
  const head = page.locator('p, span, h3', { hasText: /^Liberar el cajón$/ }).first()
  await head.locator('xpath=ancestor::*[.//button][1]').getByRole('button', { name: 'Abrir' }).click()
  await page.waitForTimeout(800)
  const btn = page.getByRole('button', { name: 'Liberar cajón' }).first()
  console.log('release button disabled?', await btn.isDisabled(), 'aria-disabled', await btn.getAttribute('aria-disabled'))
  await page.getByRole('button', { name: 'Liberar cajón' }).first().click({ force: true }).catch((e) => console.log('click failed', e.message.slice(0, 100)))
  await page.waitForTimeout(1500)
  const t = await text(page); const a = t.indexOf('Liberar cajón físico')
  console.log('RELEASE EARLY:', t.slice(a - 200, a + 600).split('\n').filter(Boolean).join(' | '))
  await shot(page, 'i-release-early', { fullPage: false })
}
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
