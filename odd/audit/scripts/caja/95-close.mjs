// Supervisor: verify-step state, close the session, corte detail and PDF. MODE look | close
import fs from 'node:fs'
import { launch, userCreds, shot, text, BASE, traceWrites, SHOTS } from './lib.mjs'
const MODE = process.argv[2] ?? 'look'
const { browser, page, log, asLogin } = await launch({ as: 'supervisor' })
await asLogin(userCreds('supervisor'))
traceWrites(page)
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1500)
await page.getByText('Por verificar o cerrar', { exact: true }).first().click()
await page.waitForTimeout(1500)
await page.getByText(/Audit Cajero · Desde 5 dic/).first().click()
await page.waitForTimeout(1800)
const openStep = async (title) => {
  const head = page.locator('p, span, h3, strong', { hasText: new RegExp('^' + title + '$') }).first()
  const b = head.locator('xpath=ancestor::*[.//button][1]').getByRole('button', { name: /^(Abrir|Ver)/ }).first()
  if (await b.count()) await b.click()
  await page.waitForTimeout(1000)
}
const all = async () => (await text(page)).split('\n').filter(Boolean).join(' | ')
console.log('TIMELINE:', (await all()).slice(0, 1800))
await openStep('Verificar el conteo')
let t = await all(); let i = t.indexOf('Verificación independiente')
console.log('VERIFY STEP NOW:', t.slice(i, i + 900))
await shot(page, 'm-sup-verify-after-reload', { fullPage: false })
await openStep('Cerrar caja')
t = await all(); i = t.indexOf('Cerrar caja | ')
console.log('CLOSE STEP:', t.slice(i, i + 1500))
await shot(page, (process.env.TAG ?? '') + 'm-close-step', { fullPage: false })
if (MODE === 'close') {
  const notes = page.getByLabel(/Nota de cierre/).last()
  if (await notes.count()) await notes.fill('Audit cierre: faltante de $10.00 explicado por el cajero')
  const btn = page.getByRole('button', { name: /^Cerrar Audit Caja A/ }).last()
  console.log('close btn:', await btn.innerText(), 'disabled', await btn.isDisabled())
  await btn.click()
  await page.waitForTimeout(1500)
  const dlg = page.locator('[role="dialog"],[role="alertdialog"]').last()
  if (await dlg.count()) { console.log('CONFIRM:', (await dlg.innerText()).replace(/\n+/g, ' | ')); await shot(page, (process.env.TAG ?? '') + 'm-close-confirm', { fullPage: false }); await dlg.getByRole('button', { name: /cerrar/i }).last().click() }
  await page.waitForTimeout(3000)
  await shot(page, (process.env.TAG ?? '') + 'm-close-after', { fullPage: false })
  t = await all()
  console.log('AFTER CLOSE:', t.slice(0, 3500))
}
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
