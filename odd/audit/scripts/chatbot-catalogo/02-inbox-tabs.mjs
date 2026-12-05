import { launch, adminCreds, text, shot, guardWhatsApp } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await guardWhatsApp(page)
await asLogin(adminCreds())
const go = async () => { await page.goto('http://localhost:4173/chatbot/solicitudes'); await page.waitForLoadState('networkidle') }
const body = async (n = 1500) => (await text(page)).split('SA\nSolicitudes')[1]?.slice(0, n) ?? (await text(page)).slice(0, n)
const reqLog = []
page.on('request', (r) => { if (r.url().includes('3003/chatbot-requests')) reqLog.push(r.url().split('3003')[1]) })
await go()
for (const tab of ['Agendadas', 'Resueltas', 'Canceladas', 'Historial']) {
  reqLog.length = 0
  await page.getByRole('tab', { name: new RegExp(tab) }).or(page.getByRole('button', { name: new RegExp(tab) })).first().click()
  await page.waitForLoadState('networkidle'); await page.waitForTimeout(500)
  console.log(`\n===== TAB ${tab} url=${page.url()}\n  req: ${reqLog.join(' ; ')}\n`, await body(2500))
  await shot(page, `cb-02-tab-${tab.toLowerCase()}`)
}
await go()
for (const chip of ['Mías', 'Sin responsable', 'Vencidas', 'Ventana por cerrar']) {
  reqLog.length = 0
  const b = page.getByRole('button', { name: new RegExp('^' + chip) }).first()
  await b.click(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(400)
  console.log(`\n===== CHIP ${chip} pressed=${await b.getAttribute('aria-pressed')} url=${page.url()}\n  req: ${reqLog.join(' ; ')}\n`, (await body(700)))
  await shot(page, `cb-02-chip-${chip.replace(/ /g, '-').toLowerCase()}`, { fullPage: false })
  await b.click(); await page.waitForLoadState('networkidle')
}
// type select
await page.getByText('Tipo · Todos').click(); await page.waitForTimeout(400)
const opts = await page.getByRole('option').allInnerTexts()
console.log('\nTYPE OPTIONS', opts)
await shot(page, 'cb-02-type-select', { fullPage: false })
await page.getByRole('option').nth(1).click(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(400)
console.log('after type select url', page.url(), (await body(600)))
// search
await go()
reqLog.length = 0
await page.getByPlaceholder(/Folio o nombre/).fill('S-000016'); await page.waitForTimeout(1200); await page.waitForLoadState('networkidle')
console.log('\n===== SEARCH folio req:', reqLog.join(' ; '), '\n', await body(600))
await page.getByPlaceholder(/Folio o nombre/).fill('E2E Prueba'); await page.waitForTimeout(1200); await page.waitForLoadState('networkidle')
console.log('\n===== SEARCH name\n', await body(600))
await page.getByPlaceholder(/Folio o nombre/).fill('zzzzznoexiste'); await page.waitForTimeout(1200); await page.waitForLoadState('networkidle')
console.log('\n===== SEARCH none\n', await body(600))
await shot(page, 'cb-02-search-empty', { fullPage: false })
await page.getByPlaceholder(/Folio o nombre/).fill('5550002222'); await page.waitForTimeout(1200); await page.waitForLoadState('networkidle')
console.log('\n===== SEARCH phone\n', await body(400))
// column headers sortable?
const ths = await page.locator('th').evaluateAll((els) => els.map((e) => `${e.innerText.trim()}|aria-sort=${e.getAttribute('aria-sort')}|btn=${!!e.querySelector('button')}`))
console.log('TH', ths)
console.log(log.join('\n'))
await browser.close()
