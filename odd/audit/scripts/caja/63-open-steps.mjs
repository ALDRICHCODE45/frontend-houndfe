// Open each timeline step («Ver»/«Abrir») for a user and dump its content. node 63-open-steps.mjs <who> <prefix> [sessionCardText]
import { launch, userCreds, adminCreds, shot, text, BASE } from './lib.mjs'
const [who, prefix, pick] = process.argv.slice(2)
const { browser, page, log, asLogin } = await launch({ as: who })
await asLogin(who === 'admin' ? adminCreds() : userCreds(who))
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1500)
if (pick) { await page.getByText(pick, { exact: false }).first().click(); await page.waitForTimeout(1500) }
const titles = ['Abrir caja', 'Vender y registrar entradas o salidas', 'Iniciar conteo', 'Declarar a ciegas', 'Entregar el efectivo y recibirlo', 'Verificar el conteo', 'Liberar el cajón', 'Cerrar caja', 'Corte de caja']
for (const [i, title] of titles.entries()) {
  const head = page.locator('h3, h4, p, span, strong', { hasText: new RegExp('^' + title + '$') }).first()
  if (!(await head.count())) { console.log('NO STEP', title); continue }
  const row = head.locator('xpath=ancestor::*[.//button][1]')
  const btn = row.getByRole('button', { name: /^(Abrir|Ver)/ }).first()
  if (!(await btn.count())) { console.log(`== ${title}: (no button)`); continue }
  await btn.click()
  await page.waitForTimeout(900)
  const t = await text(page)
  const a = t.indexOf(title + '\n')
  console.log(`== ${title}:`, t.slice(a, a + 1500).split('\n').filter(Boolean).join(' | ').slice(0, 1500))
  await shot(page, `${prefix}-step${i}`, { fullPage: false })
  const hide = row.getByRole('button', { name: 'Ocultar' }).first()
  if (await hide.count()) await hide.click()
}
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
