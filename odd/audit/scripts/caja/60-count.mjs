// Cajero: start count (freeze), look at the blind declaration form.
import { launch, userCreds, shot, text, BASE, traceWrites } from './lib.mjs'
const MODE = process.argv[2] ?? 'start'
const { browser, page, log, asLogin } = await launch({ as: process.env.WHO ?? 'cajero' })
await asLogin(userCreds(process.env.WHO ?? 'cajero'))
traceWrites(page)
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1200)
if (MODE === 'start') {
  await page.getByRole('button', { name: 'Iniciar conteo' }).first().click()
  await page.waitForTimeout(1200)
  await shot(page, 'g-count-start-panel', { fullPage: false })
  const t = await text(page)
  console.log('BEFORE FREEZE:', t.slice(t.indexOf('Siguiente paso'), t.indexOf('Siguiente paso') + 400).replace(/\n+/g, ' | '))
  const a = t.indexOf('Iniciar conteo\n\nCuando')
  console.log('COUNT PANEL:', t.slice(a, a + 900).replace(/\n+/g, ' | '))
  const freeze = page.getByRole('button', { name: /congelar|iniciar conteo/i }).last()
  console.log('freeze btn:', await freeze.innerText())
  await freeze.click()
  await page.waitForTimeout(1500)
  const dlg = page.locator('[role="dialog"],[role="alertdialog"]').last()
  if (await dlg.count()) { console.log('CONFIRM DIALOG:', (await dlg.innerText()).replace(/\n+/g, ' | ')); await shot(page, 'g-count-confirm', { fullPage: false }); await dlg.getByRole('button').last().click(); await page.waitForTimeout(1500) }
  await page.waitForTimeout(1500)
  await shot(page, 'g-count-frozen', { fullPage: false })
  const t2 = await text(page)
  console.log('AFTER FREEZE:', t2.slice(0, 2500).replace(/\n+/g, ' | '))
}
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
