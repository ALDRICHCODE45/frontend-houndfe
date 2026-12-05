// Backorders: list tabs/search/sort/filters, detail per status, cancel dialog (opened, NOT confirmed: it notifies the customer's bot).
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, TMP, scrollShots } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/pedidos-reposicion')
await settle(page, 2500)
const rows = async () => (await page.locator('tbody tr').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim())
for (const tab of ['Apartados', 'Confirmados', 'Vencidos', 'Cancelados', 'En espera']) {
  await page.getByRole('tab', { name: new RegExp(tab) }).or(page.getByRole('button', { name: new RegExp('^' + tab) })).first().click()
  await settle(page, 1500)
  console.log(`TAB ${tab} (${page.url().split('?')[1] || ''})`)
  for (const r of await rows()) console.log('   ', r.slice(0, 220))
  await shot(page, 'b-tab-' + tab.replace(' ', '-').toLowerCase())
}
// search
const s = page.getByPlaceholder(/Buscar por cliente/)
for (const q of ['Rosa', '5500000911', 'Collar', 'zzz']) {
  await page.getByRole('tab', { name: /Cancelados/ }).or(page.getByRole('button', { name: /^Cancelados/ })).first().click()
  await s.fill(q)
  await settle(page, 1800)
  const tabsTxt = await page.locator('[role=tablist]').first().innerText().catch(() => '')
  console.log(`SEARCH "${q}" tabs=[${tabsTxt.replace(/\n+/g, ' ')}] rows:`, (await rows()).map(r => r.split(' ')[0]).join(', '))
}
await shot(page, 'b-search-empty')
await s.fill('')
await settle(page, 1200)
// detail pages
const data = JSON.parse(fs.readFileSync(TMP + '/backorders.json', 'utf8'))
for (const folio of ['BO-000001', 'BO-000004', 'BO-000005', 'BO-000007']) {
  const b = data.items.find(x => x.folio === folio)
  await page.goto(BASE + '/pos/pedidos-reposicion/' + b.id)
  await settle(page, 2200)
  await scrollShots(page, 'b-detail-' + folio, 2)
  const t = await page.locator('body').innerText()
  console.log('=====', folio, b.status, '\n', t.slice(t.lastIndexOf('Pedidos por reposición'), t.lastIndexOf('Pedidos por reposición') + 1400).replace(/\n+/g, ' | '))
}
// cancel dialog on the WAITING one, then close without confirming
const w = data.items.find(x => x.folio === 'BO-000001')
await page.goto(BASE + '/pos/pedidos-reposicion/' + w.id)
await settle(page, 2000)
await page.getByRole('button', { name: /Cancelar pedido/ }).click()
await settle(page, 1000)
const d = page.locator('[role=dialog], [role=alertdialog]').last()
console.log('CANCEL DLG', (await d.innerText()).replace(/\n+/g, ' | '))
await shot(page, 'b-cancel-dialog')
await page.keyboard.press('Escape')
await settle(page, 500)
console.log('dialogs after escape', await page.locator('[role=dialog], [role=alertdialog]').count())
// unknown id
await page.goto(BASE + '/pos/pedidos-reposicion/00000000-0000-4000-8000-000000000000')
await settle(page, 2000)
await shot(page, 'b-detail-404')
const t404 = await page.locator('body').innerText()
console.log('404 ->', t404.slice(t404.lastIndexOf('Pedidos por reposición'), t404.lastIndexOf('Pedidos por reposición') + 300).replace(/\n+/g, ' | '))
await browser.close()
