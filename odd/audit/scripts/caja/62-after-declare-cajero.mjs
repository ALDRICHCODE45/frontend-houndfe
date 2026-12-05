// Cajero after declaration: summary column, comparison, «Verificar» step without permission, note, persistence.
import { launch, userCreds, shot, text, BASE, traceWrites, apiGet } from './lib.mjs'
const MODE = process.argv[2] ?? 'look'
const { browser, page, log, asLogin } = await launch({ as: process.env.WHO ?? 'cajero' })
await asLogin(userCreds(process.env.WHO ?? 'cajero'))
traceWrites(page)
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1500)
await shot(page, 'h-cajero-declared-top', { fullPage: false })
const aside = await page.locator('aside, [class*="summary"]').allInnerTexts()
console.log('ASIDE-ish:', aside.map((s) => s.replace(/\n+/g, ' | ')).join('\n  '))
const stepBtn = async (title) => page.locator('li, div', { hasText: title }).filter({ has: page.getByRole('button', { name: /Abrir|Ver/ }) }).last().getByRole('button', { name: /Abrir|Ver/ }).first().click()
if (MODE === 'look') {
  await stepBtn('Verificar el conteo')
  await page.waitForTimeout(1000)
  const t = await text(page)
  const a = t.indexOf('Verificar el conteo\n')
  console.log('VERIFY STEP (cajero):', t.slice(a, a + 700).replace(/\n+/g, ' | '))
  await shot(page, 'h-cajero-verify-step', { fullPage: false })
  const sid = '67be01e4-bbad-459e-9898-9d42d1502e44'
  const d = await apiGet(page, `/cash-sessions/${sid}`)
  console.log('API detail (cajero):', d.status, JSON.stringify(d.body).slice(0, 3000))
}
if (MODE === 'note') {
  if (await page.getByRole('button', { name: 'Agregar nota' }).count()) await page.getByRole('button', { name: 'Agregar nota' }).click(); else { const h = page.locator('p, span, h3', { hasText: /^Declarar a ciegas$/ }).first(); await h.locator('xpath=ancestor::*[.//button][1]').getByRole('button', { name: /^(Abrir|Ver)/ }).first().click() }
  await page.waitForTimeout(800)
  await page.getByLabel('Nota explicativa').fill(process.env.NOTE ?? 'Audit nota posterior: revisé la venta de las 08:52, el cambio fue correcto')
  await page.getByRole('button', { name: 'Guardar nota' }).click()
  await page.waitForTimeout(2000)
  const t = await text(page)
  const a = t.indexOf('Notas de la declaración')
  console.log('AFTER NOTE:', t.slice(a, a + 700).replace(/\n+/g, ' | '))
  await shot(page, (process.env.WHO ?? 'h-cajero') + '-note-saved', { fullPage: false })
  await page.reload(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1500)
  const t2 = await text(page)
  console.log('NOTE AFTER RELOAD present?', t2.includes((process.env.NOTE ?? 'Audit nota posterior').slice(0, 20)))
}
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
