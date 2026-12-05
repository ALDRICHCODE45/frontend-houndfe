// Datos bancarios: validations, create/edit/deactivate «Audit Banco». Métodos de cobro: create «Audit Método Vales»,
// check it in the POS «Cobrar» modal (Audit Admin Cajero), deactivate, check again, delete.
import fs from 'node:fs'
import { launch, adminCreds, shot, BASE, apiGet, SECRETS, traceWrites } from './lib.mjs'
import { openPaymentModal } from './13-pos-probe.mjs'

const store = JSON.parse(fs.readFileSync(`${SECRETS}/users.json`, 'utf8'))
const created = fs.existsSync(`${SECRETS}/created.json`) ? JSON.parse(fs.readFileSync(`${SECRETS}/created.json`, 'utf8')) : {}
const keep = () => fs.writeFileSync(`${SECRETS}/created.json`, JSON.stringify(created, null, 2), { mode: 0o600 })
const clabeWithCheck = (d17) => { const w = [3, 7, 1]; const s = [...d17].reduce((a, c, i) => a + ((+c * w[i % 3]) % 10), 0); return d17 + ((10 - (s % 10)) % 10) }
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
traceWrites(page, /3003\/admin\/payment-(details|methods)/)
await asLogin(adminCreds())
const toasts = async () => page.locator('[data-sonner-toast], li[role="status"]').allInnerTexts()

// ---- Datos bancarios
await page.goto(BASE + '/admin/payment-details'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
await page.getByRole('button', { name: 'Crear cuenta' }).first().click()
let dlg = page.locator('[role="dialog"]').last(); await page.waitForTimeout(500)
await dlg.getByRole('button', { name: 'Crear cuenta' }).click(); await page.waitForTimeout(600)
console.log('PD EMPTY:', (await dlg.innerText()).replace(/\s+/g, ' '))
await shot(page, 'pd-create-empty', { fullPage: false })
await dlg.getByLabel('Banco').fill('Audit Banco')
await dlg.getByLabel('Beneficiario').fill('Audit Beneficiario SA de CV')
await dlg.getByLabel('CLABE').fill('01218000123456789A')
console.log('CLABE typed with letter →', await dlg.getByLabel('CLABE').inputValue())
await dlg.getByLabel('CLABE').fill('0121800012345')
await dlg.getByLabel('Número de cuenta').fill('12')
await dlg.getByRole('button', { name: 'Crear cuenta' }).click(); await page.waitForTimeout(600)
console.log('PD SHORT:', (await dlg.innerText()).replace(/\s+/g, ' '))
await shot(page, 'pd-create-short', { fullPage: false })
const badCheck = clabeWithCheck('00218000000000001').slice(0, 17) + String((+clabeWithCheck('00218000000000001').slice(17) + 1) % 10)
await dlg.getByLabel('CLABE').fill(badCheck)
await dlg.getByLabel('Número de cuenta').fill('0000000001')
await dlg.getByRole('button', { name: 'Crear cuenta' }).click(); await page.waitForTimeout(2500)
console.log('PD BAD CHECK DIGIT', badCheck, '→', (await dlg.innerText().catch(() => '(closed)')).replace(/\s+/g, ' '), await toasts())
await shot(page, 'pd-create-badcheck', { fullPage: false })
let audit = (await apiGet(page, '/admin/payment-details')).body.find((r) => r.bankName === 'Audit Banco')
if (audit) { created.paymentDetail = audit.id; keep() }
if (!audit) {
  await dlg.getByLabel('CLABE').fill(clabeWithCheck('00218000000000001'))
  await dlg.getByRole('button', { name: 'Crear cuenta' }).click(); await page.waitForTimeout(2500)
  audit = (await apiGet(page, '/admin/payment-details')).body.find((r) => r.bankName === 'Audit Banco')
  created.paymentDetail = audit?.id; keep()
}
console.log('PD created', JSON.stringify(audit))
await page.reload(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
const pdRow = page.locator('tbody tr', { hasText: 'Audit Banco' }).first()
await pdRow.getByRole('button').last().click()
console.log('PD ROW MENU', await page.getByRole('menuitem').allInnerTexts())
await page.getByRole('menuitem', { name: 'Editar' }).click()
dlg = page.locator('[role="dialog"]').last(); await page.waitForTimeout(800)
console.log('PD EDIT FORM', (await dlg.innerText()).replace(/\s+/g, ' '))
await dlg.getByLabel('Beneficiario').fill('Audit Beneficiario Editado')
await dlg.getByRole('button', { name: 'Guardar cambios' }).click(); await page.waitForTimeout(2000)
console.log('PD after edit toasts', await toasts())
await page.locator('tbody tr', { hasText: 'Audit Banco' }).first().getByRole('button').last().click()
await page.getByRole('menuitem', { name: /Desactivar/ }).click(); await page.waitForTimeout(600)
const c = page.locator('[role="dialog"], [role="alertdialog"]').last()
console.log('PD CONFIRM:', (await c.innerText()).replace(/\s+/g, ' '))
await shot(page, 'pd-deactivate-confirm', { fullPage: false })
await c.getByRole('button', { name: 'Desactivar' }).click(); await page.waitForTimeout(2000)
console.log('PD after deactivate', await toasts(), (await page.locator('tbody tr').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')))
await page.locator('tbody tr', { hasText: 'Audit Banco' }).first().getByRole('button').last().click()
console.log('PD INACTIVE ROW MENU', await page.getByRole('menuitem').allInnerTexts())
await shot(page, 'pd-inactive-menu', { fullPage: false })
await page.keyboard.press('Escape')

// ---- Métodos de cobro
await page.goto(BASE + '/admin/payment-methods'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
let pm = (await apiGet(page, '/admin/payment-methods')).body.find((r) => r.name === 'Audit Método Vales')
if (!pm) {
  await page.getByRole('button', { name: 'Crear método' }).first().click()
  dlg = page.locator('[role="dialog"]').last(); await page.waitForTimeout(500)
  console.log('PM FORM', (await dlg.innerText()).replace(/\s+/g, ' '))
  await dlg.getByRole('button', { name: 'Crear método' }).click(); await page.waitForTimeout(600)
  console.log('PM EMPTY', (await dlg.innerText()).replace(/\s+/g, ' '))
  await shot(page, 'pm-create-empty', { fullPage: false })
  await dlg.getByLabel('Nombre').fill('Efectivo en mostrador')
  await dlg.getByRole('button', { name: 'Crear método' }).click(); await page.waitForTimeout(2000)
  console.log('PM DUP NAME', (await dlg.innerText().catch(() => '(closed)')).replace(/\s+/g, ' '), await toasts())
  await shot(page, 'pm-create-dup', { fullPage: false })
  pm = (await apiGet(page, '/admin/payment-methods')).body.filter((r) => r.name === 'Efectivo en mostrador')
  console.log('rows named Efectivo en mostrador:', pm.length)
  if (pm.length > 1) { created.dupMethod = pm.map((r) => r.id); keep() }
  if (await dlg.isVisible().catch(() => false)) {
    await dlg.getByLabel('Nombre').fill('Audit Método Vales')
  } else {
    await page.getByRole('button', { name: 'Crear método' }).first().click()
    dlg = page.locator('[role="dialog"]').last(); await page.waitForTimeout(500)
    await dlg.getByLabel('Nombre').fill('Audit Método Vales')
  }
  await dlg.getByLabel(/Subtítulo/).fill('Vales de auditoría')
  await dlg.getByRole('combobox').first().click().catch(() => {}); await page.waitForTimeout(600)
  console.log('PM categories', await page.getByRole('option').allInnerTexts())
  await shot(page, 'pm-categories', { fullPage: false })
  await page.getByRole('option').last().click().catch(() => {})
  await dlg.getByRole('button', { name: 'Crear método' }).click(); await page.waitForTimeout(2500)
  pm = (await apiGet(page, '/admin/payment-methods')).body.find((r) => r.name === 'Audit Método Vales')
  created.paymentMethod = pm?.id; keep()
}
console.log('PM created', JSON.stringify(pm))

// POS check as the audit cashier
const cj = await launch({ as: 'cajero' })
await cj.asLogin({ email: store.cajero.email, password: store.cajero.password })
let r = await openPaymentModal(cj.page, 'pm-pos-active')
console.log('POS with Audit method active → contains?', r.t.includes('Audit Método Vales'), '|', r.t.slice(0, 420))
await r.dlg.getByRole('button', { name: 'Cancelar' }).click().catch(() => {})

// deactivate via edit
await page.reload(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
await page.locator('tbody tr', { hasText: 'Audit Método Vales' }).first().getByRole('button').last().click()
console.log('PM ROW MENU', await page.getByRole('menuitem').allInnerTexts())
await shot(page, 'pm-row-menu', { fullPage: false })
await page.getByRole('menuitem', { name: 'Editar' }).click()
dlg = page.locator('[role="dialog"]').last(); await page.waitForTimeout(800)
console.log('PM EDIT FORM', (await dlg.innerText()).replace(/\s+/g, ' '))
await dlg.getByRole('switch').first().click()
await shot(page, 'pm-edit-inactive', { fullPage: false })
await dlg.getByRole('button', { name: 'Guardar cambios' }).click(); await page.waitForTimeout(2000)
console.log('PM after deactivate', (await apiGet(page, `/admin/payment-methods/${created.paymentMethod}`)).body?.isActive)
r = await openPaymentModal(cj.page, 'pm-pos-inactive')
console.log('POS with Audit method inactive → contains?', r.t.includes('Audit Método Vales'))
await r.dlg.getByRole('button', { name: 'Cancelar' }).click().catch(() => {})
await cj.browser.close()

// delete
await page.reload(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
await page.locator('tbody tr', { hasText: 'Audit Método Vales' }).first().getByRole('button').last().click()
await page.getByRole('menuitem', { name: /Eliminar/ }).click(); await page.waitForTimeout(600)
const c2 = page.locator('[role="dialog"], [role="alertdialog"]').last()
console.log('PM DELETE CONFIRM:', (await c2.innerText()).replace(/\s+/g, ' '))
await shot(page, 'pm-delete-confirm', { fullPage: false })
await c2.getByRole('button', { name: /Eliminar/ }).last().click(); await page.waitForTimeout(2000)
console.log('PM after delete', await toasts(), (await apiGet(page, '/admin/payment-methods')).body.map((x) => `${x.name}:${x.isActive}`))
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
