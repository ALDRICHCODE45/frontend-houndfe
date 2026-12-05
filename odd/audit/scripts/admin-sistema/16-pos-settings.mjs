// «Punto de venta» settings: validations, set 10 %, check the manager step in the sale (Audit Admin Cajero),
// then RESTORE the original value (read at start) in the same run, even on error.
import fs from 'node:fs'
import { launch, adminCreds, shot, BASE, apiGet, SECRETS, traceWrites } from './lib.mjs'

const store = JSON.parse(fs.readFileSync(`${SECRETS}/users.json`, 'utf8'))
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
traceWrites(page, /3003\/tenants\/[^/]+\/pos-settings/)
await asLogin(adminCreds())
const tid = JSON.parse(await page.evaluate(() => localStorage.getItem('hound.auth.currentTenant'))).id
const original = (await apiGet(page, `/tenants/${tid}/pos-settings`)).body
console.log('ORIGINAL', JSON.stringify(original))
const field = () => page.getByLabel(/Pedir gerente si el precio baja/)
const saveBtn = () => page.getByRole('button', { name: 'Guardar' })
const setValue = async (v) => {
  await page.goto(BASE + '/sistema/punto-de-venta'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
  await field().fill(v); await page.waitForTimeout(300)
  const enabled = await saveBtn().isEnabled()
  if (enabled) { await saveBtn().click(); await page.waitForTimeout(1800) }
  return enabled
}
const cj = await launch({ as: 'cajero' })
try {
  await page.goto(BASE + '/sistema/punto-de-venta'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
  console.log('save enabled with no change?', await saveBtn().isEnabled())
  for (const v of ['0', '100', '15.5', '-5', 'abc']) {
    await field().fill(v); await page.waitForTimeout(400)
    console.log(`value «${v}» → shown «${await field().inputValue()}» | save enabled ${await saveBtn().isEnabled()} |`, (await page.locator('body').innerText()).replace(/\s+/g, ' ').match(/Autorización de gerente(.*)Guardar/)?.[1])
    await shot(page, `pos-val-${v.replace(/\W/g, '_')}`, { fullPage: false })
  }
  await setValue('10')
  console.log('after save 10:', (await apiGet(page, `/tenants/${tid}/pos-settings`)).body, (await page.locator('body').innerText()).replace(/\s+/g, ' ').match(/Autorización de gerente(.*)Guardar/)?.[1])
  await shot(page, 'pos-saved-10', { fullPage: false })
  await page.reload(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
  console.log('after reload value', await field().inputValue())

  // cashier: change price of the first cart line to ~22 % lower
  await cj.asLogin({ email: store.cajero.email, password: store.cajero.password })
  const p = cj.page
  traceWrites(p, /3003\/sales\/drafts/)
  await p.goto(BASE + '/pos/ventas/nueva'); await p.waitForLoadState('networkidle'); await p.waitForTimeout(2500)
  const line = p.locator('.sales-pos-cart-row').first()
  console.log('cart line:', (await line.innerText().catch(() => '-')).replace(/\s+/g, ' '))
  await line.click(); await p.waitForTimeout(800)
  await shot(p, 'pos-line-open', { fullPage: false })
  await p.getByRole('button', { name: /Cambiar precio/ }).first().click(); await p.waitForTimeout(1500)
  let dlg = p.locator('[role="dialog"]').last()
  console.log('PRICE MODAL:', (await dlg.innerText()).replace(/\s+/g, ' ').slice(0, 900))
  await shot(p, 'pos-price-modal', { fullPage: false })
  // manual price option
  const manual = dlg.getByText(/manual/i).first()
  if (await manual.count()) { await manual.click(); await p.waitForTimeout(600) }
  await dlg.getByLabel('Nuevo precio por unidad').fill('100'); await p.waitForTimeout(600)
  console.log('PRICE MODAL @100:', (await dlg.innerText()).replace(/\s+/g, ' ').slice(0, 900))
  await shot(p, 'pos-price-100', { fullPage: false })
  await dlg.getByRole('button', { name: 'Igualar precio de otra tienda' }).click(); await p.waitForTimeout(500)
  console.log('DIFF LINE:', JSON.stringify((await dlg.innerText()).match(/Diferencia[^\n]*\n?[^\n]*/)?.[0]))
  const apply = dlg.getByRole('button', { name: /^Aplicar/ }).last()
  console.log('apply label', await apply.innerText(), 'enabled', await apply.isEnabled())
  await apply.click(); await p.waitForTimeout(2500)
  const top = p.locator('[role="dialog"], [role="alertdialog"]').last()
  console.log('AFTER APPLY @100:', (await top.innerText().catch(() => '(none)')).replace(/\s+/g, ' ').slice(0, 900))
  await shot(p, 'pos-approval-dialog', { fullPage: false })
  // cancel whatever dialog is open
  for (let i = 0; i < 3; i++) { const b = p.locator('[role="dialog"], [role="alertdialog"]').last().getByRole('button', { name: 'Cancelar' }); if (await b.count()) { await b.first().click(); await p.waitForTimeout(600) } }
  console.log('line after cancel:', (await p.locator('.sales-pos-cart-row').first().innerText()).replace(/\s+/g, ' '))
} finally {
  // RESTORE
  const v = original.manualPriceManagerApprovalPercent
  await setValue(v == null ? '' : String(v))
  const after = (await apiGet(page, `/tenants/${tid}/pos-settings`)).body
  console.log('RESTORED →', JSON.stringify(after), after.manualPriceManagerApprovalPercent === original.manualPriceManagerApprovalPercent ? 'OK' : 'MISMATCH!')
  await shot(page, 'pos-restored', { fullPage: false })
}
console.log('\n--- LOG\n' + log.join('\n') + '\n' + cj.log.join('\n'))
await cj.browser.close()
await browser.close()
