// Q3: cancel + delete; Q4: «Marcar como enviado» (no email); converted quotation view.
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP, scrollShots } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
async function newQuote(tag) {
  await page.goto(BASE + '/pos/cotizaciones/nueva')
  await page.waitForURL(u => !u.pathname.endsWith('/nueva'), { timeout: 20000 }).catch(() => {})
  await settle(page, 2000)
  const id = page.url().split('/').pop()
  const folio = (await apiGet(page, '/quotations/' + id)).body.folio
  console.log(tag, id, folio)
  await page.getByRole('button', { name: 'Agregar producto' }).click()
  await settle(page, 1200)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.locator('input').first().fill('Whiskas Gato Adulto Atún')
  await settle(page, 1500)
  await dlg.getByText(/Sobre Whiskas Gato Adulto Atún/).first().click()
  await settle(page, 1500)
  return { id, folio }
}
// --- Q3 cancel then delete
const q3 = await newQuote('Q3')
await page.getByRole('button', { name: 'Más acciones de la cotización' }).click()
await page.locator('[role=menu]').last().getByText(/Cancelar cotización/).click()
await settle(page, 800)
let d = page.locator('[role=dialog]').last()
console.log('CANCEL DLG', (await d.innerText()).replace(/\n+/g, ' | '))
await shot(page, 'q3-cancel-dialog')
// try to confirm without reason
const confirmBtn = d.getByRole('button', { name: /cancelar cotización|confirmar/i }).last()
console.log('confirm enabled w/o reason:', await confirmBtn.isEnabled().catch(() => 'n/a'))
const radios = d.locator('[role=radio], input[type=radio]')
console.log('radios', await radios.count())
if (await radios.count()) await radios.first().click()
else {
  const sel = d.locator('button[role=combobox], select').first()
  if (await sel.count()) { await sel.click(); await settle(page, 500); await page.locator('[role=option]').first().click() }
}
await settle(page, 500)
await shot(page, 'q3-cancel-dialog-filled')
await confirmBtn.click()
await settle(page, 2500)
await scrollShots(page, 'q3-cancelled', 1)
let q = (await apiGet(page, '/quotations/' + q3.id)).body
console.log('Q3 status', q.status, q.cancelReason)
console.log((await page.locator('body').innerText()).match(/Cancelada[\s\S]{0,300}/)?.[0])
await page.getByRole('button', { name: 'Más acciones de la cotización' }).click().catch(() => console.log('no kebab after cancel'))
await settle(page, 600)
const m2 = page.locator('[role=menu]').last()
console.log('KEBAB after cancel', (await m2.innerText().catch(() => '')).replace(/\n+/g, ' | '))
await m2.getByText(/Eliminar/).click()
await settle(page, 800)
d = page.locator('[role=dialog]').last()
console.log('DELETE DLG', (await d.innerText()).replace(/\n+/g, ' | '))
await shot(page, 'q3-delete-dialog')
await d.getByRole('button', { name: /eliminar/i }).last().click()
await settle(page, 2500)
console.log('after delete URL', page.url())
q = await apiGet(page, '/quotations/' + q3.id)
console.log('Q3 GET after delete', q.status)
// --- Q4 mark as sent (no email)
const q4 = await newQuote('Q4')
await page.getByRole('button', { name: 'Enviar cotización' }).click()
await settle(page, 800)
d = page.locator('[role=dialog]').last()
console.log('SEND DLG (no customer)', (await d.innerText()).replace(/\n+/g, ' | '))
await shot(page, 'q4-send-no-customer')
console.log('Enviar por email enabled:', await d.getByRole('button', { name: 'Enviar por email' }).isEnabled())
await d.getByRole('button', { name: 'Marcar como enviado' }).click()
await settle(page, 4000)
console.log('dialogs open after mark-sent:', await page.locator('[role=dialog]').count())
await shot(page, 'q4-after-mark-sent')
q = (await apiGet(page, '/quotations/' + q4.id)).body
console.log('Q4 status', q.status)
fs.writeFileSync(TMP + '/q34.json', JSON.stringify({ q3, q4 }))
// --- converted Q2 view
const q2 = fs.readFileSync(TMP + '/q2.id', 'utf8').trim()
await page.goto(BASE + '/pos/cotizaciones/' + q2)
await settle(page, 2500)
await scrollShots(page, 'q2-converted-view', 2)
console.log('Q2 VIEW', (await page.locator('body').innerText()).match(/Cotizaciones\n←[\s\S]{0,700}/)?.[0])
await browser.close()
