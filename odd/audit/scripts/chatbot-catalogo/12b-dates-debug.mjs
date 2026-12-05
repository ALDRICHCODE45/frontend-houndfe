import { launch, adminCreds, text, shot, guardWhatsApp } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
const blocked = await guardWhatsApp(page)
await asLogin(adminCreds())
await page.goto('http://localhost:4173/sistema/atencion-chatbot?tab=fechas', { waitUntil: 'commit' })
await page.getByRole('button', { name: 'Agregar fecha' }).waitFor(); await page.waitForTimeout(1000)
const segs = page.locator('#cbs-date-in [role=spinbutton], [aria-labelledby~="cbs-date-label"] [role=spinbutton]')
const vals = () => segs.evaluateAll((els) => els.map((e) => `${e.getAttribute('aria-label')}=${e.innerText}`).join(' '))
const list = async () => { const t = await text(page); const i = t.indexOf('Puedes escribir un motivo'); return t.slice(i, i + 500).replace(/\n+/g, ' | ') }
for (const [d, m, y] of [['24', '12', '2026'], ['24', '12', '2026'], ['25', '12', '2026'], ['01', '11', '2026'], ['31', '02', '2027']]) {
  await segs.first().focus(); await page.keyboard.type(d, { delay: 80 }); await page.keyboard.type(m, { delay: 80 }); await page.keyboard.type(y, { delay: 80 })
  await page.waitForTimeout(300)
  const before = await vals()
  await page.getByRole('button', { name: 'Agregar fecha' }).click(); await page.waitForTimeout(500)
  console.log(`\n${d}/${m}/${y} typed→ ${before}\n  list: ${await list()}`)
}
await shot(page, 'cb-12-dates-list')
const t = await text(page)
await page.getByRole('tab', { name: /Horario/ }).click(); await page.waitForTimeout(300)
const t2 = await text(page); console.log('\n[summary]', t2.slice(t2.indexOf('Resumen\n')).replace(/\n+/g, ' | ').slice(0, 300))
console.log('tabs', await page.getByRole('tab').allInnerTexts())
console.log('BLOCKED', blocked, log.join('\n'))
await browser.close()
