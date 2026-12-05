// Cajero: open «Audit Caja A» with $500.00 fund. Checks validation (empty, negative, 3 decimals, letters) and fund confirmation.
import { launch, userCreds, shot, text, BASE, traceWrites } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'cajero' })
await asLogin(userCreds('cajero'))
traceWrites(page)
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.getByText('Audit Caja A', { exact: true }).first().click()
await page.waitForTimeout(800)
const panel = page.locator('main')
const step = async (label, id) => {
  await page.waitForTimeout(900)
  const t = await text(page)
  const a = t.indexOf('2.')
  console.log(`--- ${label}:\n${t.slice(a + 150, a + 420).replace(/\n+/g, " | ")}`)
  if (id) await shot(page, id, { fullPage: false })
}
await step('after select', 'd-open-selected')
const MODE = process.argv[2] ?? 'validate'
const amount = page.getByLabel(/fondo|monto/i).first()
console.log('amount field attrs:', await amount.evaluate((e) => ({ type: e.type, inputmode: e.inputMode, placeholder: e.placeholder, name: e.name, id: e.id })))
if (MODE === 'validate') {
  for (const v of ['', '-50', '12.345', 'abc', '0']) {
    await amount.fill(v)
    const confirm = page.getByRole('button', { name: /confirm/i }).first()
    if (await confirm.count()) await confirm.click()
    await step(`value «${v}» + confirm`, v === '' ? 'd-open-empty' : v === '12.345' ? 'd-open-3dec' : null)
  }
}
if (MODE === 'open') {
  await amount.fill('500')
  await page.getByRole('button', { name: /confirm/i }).first().click()
  await step('confirmed 500', 'd-open-confirmed')
  await page.getByRole('button', { name: /^Abrir/ }).last().click()
  await page.waitForTimeout(2500)
  await shot(page, 'd-open-done', { fullPage: false })
  console.log((await text(page)).slice(0, 2500))
}
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
