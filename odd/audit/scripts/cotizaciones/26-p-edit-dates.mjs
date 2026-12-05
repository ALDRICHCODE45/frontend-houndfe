// Edit «Audit Promo Producto 20%»: view detail (capacity), move start date to tomorrow (→ Programada), or back to today.
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, scrollShots } from './lib.mjs'

const PID = '1ac3a0ef-4896-4437-b745-fe8bf4fc5e85'
const [MODE = 'view'] = process.argv.slice(2)
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/promociones/' + PID)
await settle(page, 2500)
if (MODE === 'view') {
  await scrollShots(page, 'p1-detail', 4)
  const b = await page.locator('body').innerText()
  console.log(b.slice(b.lastIndexOf('Super Admin') + 12, b.lastIndexOf('Super Admin') + 2500).replace(/\n+/g, ' | '))
  const ins = await page.locator('input').evaluateAll(es => es.map(e => `${e.type} name=${e.name} aria=${e.getAttribute('aria-label')} val=${e.value}`))
  console.log(ins.join('\n'))
  // capacity: try typing into the limit field
  const lim = page.getByLabel('Límite de unidades')
  if (await lim.count()) {
    await lim.click(); await lim.press('Control+a'); await page.keyboard.type('10'); await page.locator('input[name=title]').click()
    console.log('typed 10 -> value', await lim.inputValue())
  }
}
if (MODE === 'nochange') {
  const before = (await apiGet(page, '/promotions/' + PID)).body
  console.log('before start', before.startDate, 'end', before.endDate, 'cap', before.maxProductUnits)
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await settle(page, 2500)
  const after = (await apiGet(page, '/promotions/' + PID)).body
  console.log('after  start', after.startDate, 'end', after.endDate, 'cap', after.maxProductUnits, 'url', page.url())
  await shot(page, 'p1-after-nochange-save')
}
if (MODE === 'tomorrow' || MODE === 'today') {
  const day = MODE === 'tomorrow' ? '6' : '5'
  // the start-date trigger shows the current date text
  await page.getByText(/de diciembre de 2026/).first().click()
  await settle(page, 800)
  await page.locator('[data-reka-popper-content-wrapper]').last().getByText(day, { exact: true }).first().click()
  await settle(page, 800)
  // re-pick the end date (31 dic) because the form shows it one day later than stored
  await page.getByText(/de enero de 2027/).first().click()
  await settle(page, 800)
  const cal = page.locator('[data-reka-popper-content-wrapper]').last()
  console.log('cal header', (await cal.innerText()).split('\n').slice(0, 3).join(' '))
  const prevBtns = await cal.locator('button').evaluateAll(bs => bs.slice(0, 4).map(b => b.getAttribute('aria-label')))
  console.log('nav buttons', JSON.stringify(prevBtns))
  await cal.locator('button').nth(1).click()
  await settle(page, 500)
  console.log('cal header now', (await cal.innerText()).split('\n').slice(0, 3).join(' '))
  await cal.getByText('31', { exact: true }).first().click()
  await settle(page, 800)
  await shot(page, 'p1-edit-' + MODE)
  const save = page.getByRole('button', { name: /Guardar/ }).first()
  console.log('save button:', await save.innerText().catch(() => 'none'))
  await save.click()
  await settle(page, 2500)
  const p = (await apiGet(page, '/promotions/' + PID)).body
  console.log('after save status', p.status, 'start', p.startDate, 'end', p.endDate)
  await shot(page, 'p1-after-' + MODE)
}
await browser.close()
