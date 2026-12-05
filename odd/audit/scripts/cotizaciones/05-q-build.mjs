// Stage A: assign a new audit customer to C-202612-000001 and open the product picker.
import { launch, ensureSession, adminCreds, shot, settle, BASE } from './lib.mjs'

const QID = '92d2ed36-379c-4623-b752-edeb215595d0'
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/cotizaciones/' + QID)
await settle(page, 2000)
await page.getByRole('button', { name: 'Cambiar cliente' }).click()
await settle(page, 1000)
await page.getByRole('button', { name: 'Nuevo cliente' }).first().click()
await settle(page, 1000)
const dlg = page.locator('[role=dialog]').last()
// validation first: submit empty
await dlg.getByRole('button', { name: 'Crear cliente' }).click()
await settle(page, 800)
await shot(page, 'q-newcustomer-empty-submit')
console.log('EMPTY SUBMIT ->', (await dlg.innerText()).slice(0, 600).replace(/\n+/g, ' | '))
await dlg.locator('input[name=firstName]').fill('Audit Cliente')
await dlg.locator('input[name=lastName]').fill('Cotizaciones 1')
await dlg.locator('input[name=phone]').fill('5599001101')
await dlg.locator('input[name=email]').fill('nocheblanca92+audit-cotizaciones-1@gmail.com')
await dlg.getByRole('button', { name: 'Crear cliente' }).click()
await settle(page, 2000)
await shot(page, 'q-after-customer')
console.log('DIALOGS open:', await page.locator('[role=dialog]').count())
for (let i = 0; i < await page.locator('[role=dialog]').count(); i++) console.log('DLG', i, (await page.locator('[role=dialog]').nth(i).innerText()).slice(0, 500).replace(/\n+/g, ' | '))
await browser.close()
