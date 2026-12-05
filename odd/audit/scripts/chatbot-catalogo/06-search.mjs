import { launch, adminCreds, text, shot, guardWhatsApp } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await guardWhatsApp(page)
await asLogin(adminCreds())
const reqLog = []
page.on('request', (r) => { if (r.url().includes('3003/chatbot-requests')) reqLog.push(r.url().split('3003')[1]) })
await page.goto('http://localhost:4173/chatbot/solicitudes', { waitUntil: 'commit' })
await page.getByText('clientes cargados').first().waitFor()
const tail = async () => { const t = await text(page); const i = t.indexOf('Solicitud\tEstado'); return (i >= 0 ? t.slice(i, i + 500) : t.slice(t.indexOf('Tipo · Todos'), t.indexOf('Tipo · Todos') + 400)).replace(/\s*\n\s*/g, ' | ') }
for (const q of ['S-000016', 's-000016', '000016', 'E2E Prueba', 'Arena', '5550002222', '+525550002222', 'zzzzznoexiste']) {
  reqLog.length = 0
  await page.getByPlaceholder(/Folio o nombre/).fill(q); await page.waitForTimeout(1500)
  console.log(`\nQ «${q}» url=${page.url().split('?')[1] ?? ''} req=${reqLog.join(' ; ')}\n  ${await tail()}`)
  if (q === 'zzzzznoexiste') await shot(page, 'cb-06-search-empty', { fullPage: false })
}
// search + Agendadas tab persistence; reload persistence
await page.getByPlaceholder(/Folio o nombre/).fill('Prueba FE'); await page.waitForTimeout(1500)
await page.reload({ waitUntil: 'commit' }); await page.waitForTimeout(3000)
console.log('\nafter reload url', page.url(), 'input=', await page.getByPlaceholder(/Folio o nombre/).inputValue())
// history search
await page.goto('http://localhost:4173/chatbot/solicitudes?tab=history', { waitUntil: 'commit' }); await page.waitForTimeout(3000)
console.log('history has search input:', await page.getByPlaceholder(/Folio o nombre/).count())
const t = await text(page); console.log('history bottom:', t.slice(-400).replace(/\s*\n\s*/g, ' | '))
console.log(log.join('\n'))
await browser.close()
