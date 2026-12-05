// Supervisor: «Recepciones de caja». MODE look | validate | receive
import { launch, userCreds, shot, text, BASE, traceWrites } from './lib.mjs'
const MODE = process.argv[2] ?? 'look'
const who = process.argv[3] ?? 'supervisor'
const { browser, page, log, asLogin } = await launch({ as: who })
await asLogin(userCreds(who))
traceWrites(page)
await page.goto(BASE + '/pos/caja/recepciones')
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1800)
console.log('URL', page.url())
console.log('PAGE:', (await text(page)).split('\n').filter(Boolean).join(' | ').slice(0, 2500))
await shot(page, `k-recep-${MODE}-${who}`, { fullPage: false })
const card = (amount) => page.locator('article, li, section, div', { hasText: amount }).filter({ has: page.getByRole('button') }).last()
const cardOf = (title) => page.locator('article, section, li, div', { hasText: title }).filter({ has: page.getByRole('button', { name: /^Recibir/ }) }).filter({ hasNotText: 'Fondo para el siguiente turno' === title ? 'Retiro a resguardo' : 'Fondo para el siguiente turno' }).last()
const dump = async (label) => console.log(label, (await text(page)).split('\n').filter(Boolean).join(' | ').slice(200, 1500))
if (MODE === 'validate') {
  const c = cardOf('Retiro a resguardo')
  await c.getByRole('button', { name: /^Recibir/ }).click(); await page.waitForTimeout(1200)
  await dump('EMPTY AMOUNT:'); await shot(page, 'k-recep-empty', { fullPage: false })
  await c.getByLabel(/Monto recibido/).fill('660')
  await page.waitForTimeout(400)
  console.log('button label with 660:', await c.getByRole('button', { name: /^Recibir/ }).innerText())
  await c.getByRole('button', { name: /^Recibir/ }).click(); await page.waitForTimeout(1500)
  await dump('660 NO NOTE:'); await shot(page, 'k-recep-diff-nonote', { fullPage: false })
}
if (MODE === 'receive') {
  let c = cardOf('Retiro a resguardo')
  await c.getByLabel(/Monto recibido/).fill('663.50')
  await c.getByRole('button', { name: /^Recibir/ }).click(); await page.waitForTimeout(2500)
  await dump('AFTER WITHDRAWAL:'); await shot(page, 'k-recep-withdrawal-done', { fullPage: false })
  c = cardOf('Fondo para el siguiente turno')
  await c.getByLabel(/Monto recibido/).fill('200')
  await c.getByRole('button', { name: /^Recibir/ }).click(); await page.waitForTimeout(2500)
  await dump('AFTER FLOAT:'); await shot(page, 'k-recep-float-done', { fullPage: false })
  await page.reload(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1500)
  await dump('AFTER RELOAD:'); await shot(page, 'k-recep-after-reload', { fullPage: false })
}
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
