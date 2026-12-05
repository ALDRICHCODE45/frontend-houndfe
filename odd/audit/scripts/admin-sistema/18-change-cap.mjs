// charge-change-cap: card + cash where the change would exceed the cash tendered must be blocked before sending.
// Never presses «Confirmar cobro» unless the button is disabled-check only.
import fs from 'node:fs'
import { launch, shot, SECRETS, traceWrites } from './lib.mjs'
import { openPaymentModal } from './13-pos-probe.mjs'

const store = JSON.parse(fs.readFileSync(`${SECRETS}/users.json`, 'utf8'))
const { browser, page, log, asLogin } = await launch({ as: 'cajero' })
traceWrites(page, /3003\/sales/)
await asLogin({ email: store.cajero.email, password: store.cajero.password })
const { dlg, t } = await openPaymentModal(page, 'cc')
console.log('total line', t.match(/Total a cobrar \$[\d.,]+/)?.[0])
await dlg.getByText('Tarjeta crédito', { exact: true }).first().click(); await page.waitForTimeout(800)
console.log('after card:', (await dlg.innerText()).replace(/\s+/g, ' ').match(/Pagos agregados(.*?)Sesión de caja/)?.[1])
const inputs = dlg.locator('input[inputmode="decimal"], input[type="number"], input[type="text"]')
console.log('inputs', await inputs.count())
await inputs.first().fill('130'); await page.waitForTimeout(400)
await dlg.getByText('Efectivo', { exact: true }).first().click(); await page.waitForTimeout(800)
const n = await inputs.count()
await inputs.nth(n - 1).fill('50'); await page.waitForTimeout(800)
const txt = (await dlg.innerText()).replace(/\s+/g, ' ')
console.log('CARD 130 + CASH 50 on 129:', txt.match(/Pagos agregados(.*?)Cancelar Confirmar cobro/)?.[1])
const confirm = dlg.getByRole('button', { name: 'Confirmar cobro' })
console.log('Confirmar enabled?', await confirm.isEnabled())
await shot(page, 'cc-card-cash-overpay', { fullPage: false })
await dlg.getByRole('button', { name: 'Cancelar' }).last().click()
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
