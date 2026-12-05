// Supervisor: open «Audit Caja B» using the received FLOAT ($200). MODE look | open
import { launch, userCreds, shot, text, BASE, traceWrites } from './lib.mjs'
const MODE = process.argv[2] ?? 'look'
const { browser, page, log, asLogin } = await launch({ as: 'supervisor' })
await asLogin(userCreds('supervisor'))
traceWrites(page)
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1500)
await page.getByText('Audit Caja B', { exact: true }).first().click()
await page.waitForTimeout(1200)
const sect = async () => { const t = await text(page); const a = t.indexOf('2. Fondo inicial'); return t.slice(a, a + 900).split('\n').filter(Boolean).join(' | ') }
console.log('FUND SECTION:', await sect())
await page.getByText('2. Fondo inicial').scrollIntoViewIfNeeded()
await shot(page, 'p-open-float-section', { fullPage: false })
if (MODE === 'open') {
  await page.getByRole('radio', { name: /200/ }).first().check({ force: true }).catch(async () => page.getByText(/\$200\.00/).first().click())
  await page.waitForTimeout(800)
  console.log('AFTER PICK FLOAT:', await sect())
  await page.getByRole('button', { name: /confirm/i }).first().click()
  await page.waitForTimeout(800)
  console.log('AFTER CONFIRM:', await sect())
  await shot(page, 'p-open-float-confirmed', { fullPage: false })
  await page.getByRole('button', { name: /^Abrir caja con/ }).last().click()
  await page.waitForTimeout(2500)
  await shot(page, 'p-open-float-done', { fullPage: false })
  console.log('AFTER OPEN:', (await text(page)).slice(0, 900).split('\n').filter(Boolean).join(' | '))
}
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
