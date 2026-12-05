// Supervisor: find the audit session, look at the verification panel. MODE look | validate | verify
import { launch, userCreds, shot, text, BASE, traceWrites } from './lib.mjs'
const MODE = process.argv[2] ?? 'look'
const { browser, page, log, asLogin } = await launch({ as: 'supervisor' })
await asLogin(userCreds('supervisor'))
traceWrites(page)
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1500)
await page.getByText('Por verificar o cerrar', { exact: true }).first().click()
await page.waitForTimeout(1500)
const list = await text(page)
const a = list.indexOf('Sesiones de la sucursal')
console.log('LIST (pendientes):', list.slice(a, a + 1200).split('\n').filter(Boolean).join(' | '))
await shot(page, 'j-sup-pending-list', { fullPage: false })
await page.getByText(/Audit Cajero · Desde 5 dic/).first().click()
await page.waitForTimeout(1800)
await shot(page, 'j-sup-selected', { fullPage: false })
const t = await text(page)
console.log('SELECTED:', t.slice(t.indexOf('Audit Caja A'), t.indexOf('Audit Caja A') + 1500).split('\n').filter(Boolean).join(' | '))
const openStep = async (title) => {
  const head = page.locator('p, span, h3, strong', { hasText: new RegExp('^' + title + '$') }).first()
  const b = head.locator('xpath=ancestor::*[.//button][1]').getByRole('button', { name: /^(Abrir|Ver)/ }).first()
  if (await b.count()) await b.click()
  await page.waitForTimeout(1000)
}
const vpanel = async () => { const x = await text(page); const i = x.indexOf('Verificación independiente'); return x.slice(i, i + 2500).split('\n').filter(Boolean).join(' | ') }
await openStep('Verificar el conteo')
console.log('VERIFY PANEL:', await vpanel())
await shot(page, 'j-sup-verify-panel', { fullPage: false })
const ch = (l) => page.locator('main').getByLabel(l, { exact: true }).last()
const send = page.getByRole('button', { name: /Enviar verificación/ })
if (MODE === 'validate') {
  await send.click(); await page.waitForTimeout(900)
  console.log('EMPTY VERIFY:', await vpanel())
  await ch('Efectivo').fill('863.50'); await ch('Tarjeta de débito').fill('249'); await ch('Transferencia SPEI').fill('149')
  await send.click(); await page.waitForTimeout(2000)
  console.log('NO NOTES WITH DIFF:', await vpanel())
  await shot(page, 'j-sup-verify-nonotes', { fullPage: false })
}
if (MODE === 'verify') {
  await ch('Efectivo').fill('863.50'); await ch('Tarjeta de débito').fill('249'); await ch('Transferencia SPEI').fill('149')
  const notes = page.locator('main textarea, main input[type="text"]').filter({ hasNot: page.locator('[inputmode]') })
  await page.locator('main').getByLabel(/Notas/).last().fill('Audit verificación: recuento confirma faltante de $10.00')
  await send.click(); await page.waitForTimeout(2500)
  console.log('AFTER VERIFY:', await vpanel())
  await shot(page, 'j-sup-verified', { fullPage: false })
}
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
