// Extra checks: duplicate method name (with category), «Desactivar…» on an inactive method, duplicate CLABE.
import fs from 'node:fs'
import { launch, adminCreds, shot, BASE, apiGet, SECRETS, traceWrites } from './lib.mjs'

const created = JSON.parse(fs.readFileSync(`${SECRETS}/created.json`, 'utf8'))
const keep = () => fs.writeFileSync(`${SECRETS}/created.json`, JSON.stringify(created, null, 2), { mode: 0o600 })
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
traceWrites(page, /3003\/admin\/payment-(details|methods)/)
await asLogin(adminCreds())
await page.goto(BASE + '/admin/payment-methods'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
await page.locator('tbody tr', { hasText: 'Audit Método Vales' }).first().getByRole('button').last().click()
console.log('INACTIVE PM MENU', await page.getByRole('menuitem').allInnerTexts())
await page.getByRole('menuitem', { name: /Desactivar/ }).click(); await page.waitForTimeout(600)
const c = page.locator('[role="dialog"], [role="alertdialog"]').last()
console.log('PM DEACTIVATE CONFIRM:', (await c.innerText()).replace(/\s+/g, ' '))
await shot(page, 'pm-deactivate-inactive-confirm', { fullPage: false })
await c.getByRole('button', { name: 'Cancelar' }).click()
// duplicate name with category
await page.getByRole('button', { name: 'Crear método' }).first().click()
let dlg = page.locator('[role="dialog"]').last(); await page.waitForTimeout(500)
await dlg.getByLabel('Nombre').fill('Audit Método Vales')
await dlg.getByRole('combobox').first().click().catch(() => {}); await page.waitForTimeout(500)
await page.getByRole('option', { name: 'Efectivo' }).first().click().catch(() => {})
await dlg.getByRole('button', { name: 'Crear método' }).click(); await page.waitForTimeout(2500)
console.log('PM DUP:', (await dlg.innerText().catch(() => '(closed)')).replace(/\s+/g, ' '))
await shot(page, 'pm-create-dup-name', { fullPage: false })
const dups = (await apiGet(page, '/admin/payment-methods')).body.filter((r) => r.name === 'Audit Método Vales')
console.log('Audit Método Vales rows', dups.map((d) => `${d.id}:${d.category}:${d.isActive}`))
created.paymentMethods = dups.map((d) => d.id); keep()
// deactivate the duplicate right away so the POS is not affected
for (const d of dups.filter((d) => d.isActive)) {
  await page.reload(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
  await page.locator('tbody tr', { hasText: 'Audit Método Vales' }).filter({ hasText: 'Activo' }).first().getByRole('button').last().click()
  await page.getByRole('menuitem', { name: /Desactivar/ }).click(); await page.waitForTimeout(600)
  await page.locator('[role="dialog"], [role="alertdialog"]').last().getByRole('button', { name: /Desactivar/ }).click(); await page.waitForTimeout(1500)
}
console.log('after', (await apiGet(page, '/admin/payment-methods')).body.map((x) => `${x.name}:${x.isActive}`))
// duplicate CLABE
await page.goto(BASE + '/admin/payment-details'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
await page.getByRole('button', { name: 'Crear cuenta' }).first().click()
dlg = page.locator('[role="dialog"]').last(); await page.waitForTimeout(500)
await dlg.getByLabel('Banco').fill('Audit Banco Duplicado')
await dlg.getByLabel('Beneficiario').fill('Audit Beneficiario')
await dlg.getByLabel('CLABE').fill('002180000000000013')
await dlg.getByLabel('Número de cuenta').fill('0000000001')
await dlg.getByRole('button', { name: 'Crear cuenta' }).click(); await page.waitForTimeout(2500)
console.log('PD DUP CLABE:', (await dlg.innerText().catch(() => '(closed)')).replace(/\s+/g, ' '))
await shot(page, 'pd-create-dup-clabe', { fullPage: false })
const pd2 = (await apiGet(page, '/admin/payment-details')).body.find((r) => r.bankName === 'Audit Banco Duplicado')
if (pd2) {
  created.paymentDetail2 = pd2.id; keep()
  await page.reload(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
  await page.locator('tbody tr', { hasText: 'Audit Banco Duplicado' }).first().getByRole('button').last().click()
  await page.getByRole('menuitem', { name: /Desactivar/ }).click(); await page.waitForTimeout(600)
  await page.locator('[role="dialog"], [role="alertdialog"]').last().getByRole('button', { name: 'Desactivar' }).click(); await page.waitForTimeout(1500)
}
console.log('PD rows', (await apiGet(page, '/admin/payment-details')).body.map((x) => `${x.bankName}:${x.clabe}:${x.isActive}`))
// mobile
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(800)
await shot(page, 'm390-payment-details', { fullPage: false })
await page.goto(BASE + '/admin/payment-methods'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1000)
await shot(page, 'm390-payment-methods', { fullPage: false })
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
