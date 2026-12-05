import { launch, adminCreds, text, shot, guardWhatsApp } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
const blocked = await guardWhatsApp(page) // PUT blocked
await asLogin(adminCreds())
await page.goto('http://localhost:4173/sistema/atencion-chatbot?tab=fechas', { waitUntil: 'commit' })
await page.getByRole('tablist', { name: 'Secciones' }).waitFor(); await page.waitForTimeout(800)
const sec = async () => { const t = await text(page); return t.slice(t.indexOf('Fechas cerradas\nDías completos'), t.indexOf('Fechas cerradas\nDías completos') + 900).replace(/\n+/g, ' | ') }
const typeDate = async (d, m, y) => {
  const segs = page.locator('#cbs-date-in [role=spinbutton], [aria-labelledby~="cbs-date-label"] [role=spinbutton]')
  const n = await segs.count()
  await segs.first().click()
  await page.keyboard.type(d); await page.keyboard.type(m); await page.keyboard.type(y)
  await page.waitForTimeout(200)
  return n
}
console.log('segments', await typeDate('24', '12', '2026'))
await page.getByRole('button', { name: 'Agregar fecha' }).click(); await page.waitForTimeout(400)
console.log('\n[add 24/12/2026]', await sec())
await typeDate('24', '12', '2026')
await page.getByRole('button', { name: 'Agregar fecha' }).click(); await page.waitForTimeout(400)
console.log('\n[dup 24/12/2026]', await sec())
await shot(page, 'cb-12-dates-dup', { fullPage: false })
// clear input then add a past date
await page.keyboard.press('Escape')
const segs = page.locator('#cbs-date-in [role=spinbutton], [aria-labelledby~="cbs-date-label"] [role=spinbutton]')
for (let i = 0; i < 3; i++) { await segs.nth(i).click(); for (let k = 0; k < 4; k++) await page.keyboard.press('Backspace') }
await typeDate('01', '11', '2026')
await page.getByRole('button', { name: 'Agregar fecha' }).click(); await page.waitForTimeout(400)
console.log('\n[past 01/11/2026]', await sec())
await shot(page, 'cb-12-dates-past', { fullPage: false })
// add without date
for (let i = 0; i < 3; i++) { await segs.nth(i).click(); for (let k = 0; k < 4; k++) await page.keyboard.press('Backspace') }
await page.getByRole('button', { name: 'Agregar fecha' }).click(); await page.waitForTimeout(400)
console.log('\n[empty]', await sec(), 'addDisabled=', await page.getByRole('button', { name: 'Agregar fecha' }).isDisabled())
// reason length
const reason = page.locator('[data-testid=dates-section] input[type=text], [data-testid=dates-section] input:not([id=cbs-date-in])').first()
if (await reason.count()) { await reason.fill('x'.repeat(90)); await reason.blur(); await page.waitForTimeout(300); console.log('\n[reason 90]', await sec(), 'value len', (await reason.inputValue()).length) }
await shot(page, 'cb-12-dates-reason')
// summary on Horario tab shows next closed date?
await page.getByRole('tab', { name: /Horario/ }).click(); await page.waitForTimeout(300)
const t = await text(page); console.log('\n[summary]', t.slice(t.indexOf('Resumen')).replace(/\n+/g, ' | ').slice(0, 400))
// resolve < claim on Plazos
await page.getByRole('tab', { name: /Plazos/ }).click(); await page.waitForTimeout(300)
const inp = page.locator('[role=tabpanel] input')
await inp.nth(0).fill('5'); await inp.nth(1).fill('1'); await inp.nth(1).blur(); await page.waitForTimeout(300)
let t2 = await text(page); console.log('\n[claim 5h resolve 1h]', t2.slice(t2.indexOf('Reposición\nUn cliente'), t2.indexOf('Caducidad\nSe')).replace(/\n+/g, ' | '))
await page.getByRole('button', { name: 'Guardar cambios' }).click(); await page.waitForTimeout(600)
t2 = await text(page); console.log('[after guardar]', t2.slice(-300).replace(/\n+/g, ' | '))
await shot(page, 'cb-12-claim-gt-resolve', { fullPage: false })
// leave with unsaved changes
page.on('dialog', async (d) => { console.log('DIALOG', d.type(), d.message()); await d.dismiss() })
await page.getByRole('link', { name: 'Resumen' }).first().click(); await page.waitForTimeout(1200)
console.log('\n[leave] url', page.url(), (await text(page)).slice(0, 0))
const modal = await page.locator('[role=dialog], [role=alertdialog]').allInnerTexts(); console.log('modal', modal)
await shot(page, 'cb-12-leave-guard', { fullPage: false })
console.log('BLOCKED', blocked)
console.log(log.join('\n'))
await browser.close()
