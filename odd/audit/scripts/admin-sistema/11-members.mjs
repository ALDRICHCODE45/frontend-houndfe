// (a) Fresh admin login: is «Audit Sucursal» in the branch switcher? (state not saved)
// (b) Members of Sucursal Norte: add Audit Admin Cajero, change role, user sees two branches, remove.
import fs from 'node:fs'
import { launch, login, adminCreds, shot, BASE, apiGet, SECRETS, traceWrites } from './lib.mjs'

const store = JSON.parse(fs.readFileSync(`${SECRETS}/users.json`, 'utf8'))
const toastsOf = (p) => p.locator('[data-sonner-toast], li[role="status"], [aria-live] li').allInnerTexts()
{
  const b = await launch({})
  await login(b.page, adminCreds())
  await b.page.getByRole('button', { name: /Sucursal Centro/ }).first().click(); await b.page.waitForTimeout(800)
  console.log('FRESH SWITCHER:', (await b.page.locator('[role="menu"]').last().innerText()).replace(/\s+/g, ' '))
  await shot(b.page, 's-switcher-fresh', { fullPage: false })
  await b.browser.close()
}
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
traceWrites(page, /3003\/admin\/tenants/)
await asLogin(adminCreds())
const tenants = (await apiGet(page, '/admin/tenants')).body
const norte = tenants.find((t) => t.slug === 'norte')
console.log('Norte roles:', JSON.stringify((await apiGet(page, `/admin/tenants/${norte.id}/roles`)).body))
await page.goto(`${BASE}/admin/tenants/${norte.id}/members`); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1200)
console.log('NORTE MEMBERS:', (await page.locator('tbody tr').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')))
await shot(page, 't-members-norte', { fullPage: false })
let dlg
if (!(await page.locator('tbody tr', { hasText: 'Audit Admin Cajero' }).count())) {
await page.getByRole('button', { name: /Agregar miembro/ }).first().click()
dlg = page.locator('[role="dialog"]').last(); await page.waitForTimeout(1000)
await dlg.getByText('Selecciona un usuario').click(); await page.waitForTimeout(800)
await page.locator('input[placeholder*="Buscar"]').last().fill('audit-admin-1').catch(() => {})
await page.waitForTimeout(1200)
await page.getByRole('option', { name: /Audit Admin Cajero/ }).first().click()
await dlg.getByText('Selecciona un rol').click(); await page.waitForTimeout(800)
const roles = await page.getByRole('option').allInnerTexts()
console.log('roles offered', roles)
await page.getByRole('option', { name: /^Cashier/ }).first().click()
await dlg.getByRole('button', { name: 'Agregar miembro' }).click(); await page.waitForTimeout(2500)
console.log('after add:', await toastsOf(page), (await page.locator('tbody tr').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).filter((t) => /Audit Admin/.test(t)))
await shot(page, 't-members-added', { fullPage: false })
// add same user again (dialog may reopen pre-filled)
await shot(page, 't-members-readd-open', { fullPage: false })
if (false) await page.getByRole('button', { name: /Agregar miembro/ }).first().click()
dlg = page.locator('[role="dialog"]').last(); await page.waitForTimeout(1000)
await dlg.getByText('Selecciona un usuario').click(); await page.waitForTimeout(800)
await page.locator('input[placeholder*="Buscar"]').last().fill('audit-admin-1').catch(() => {})
await page.waitForTimeout(1200)
console.log('eligible after add (audit-admin-1):', await page.getByRole('option').allInnerTexts())
await page.keyboard.press('Escape'); await page.waitForTimeout(300)
await dlg.getByRole('button', { name: 'Cancelar' }).click().catch(() => {})
}
// change role
const row = page.locator('tbody tr', { hasText: 'Audit Admin Cajero' }).first()
await row.getByRole('button').last().click()
console.log('MEMBER ROW MENU', await page.getByRole('menuitem').allInnerTexts())
await page.getByRole('menuitem').first().click()
dlg = page.locator('[role="dialog"]').last(); await page.waitForTimeout(1000)
console.log('EDIT MEMBER FORM', (await dlg.innerText()).replace(/\s+/g, ' '))
await dlg.getByText('Cashier').first().click(); await page.waitForTimeout(800)
await page.getByRole('option', { name: /^Cajero$/ }).first().click()
await shot(page, 't-members-change-role', { fullPage: false })
await dlg.getByRole('button', { name: 'Guardar cambios' }).click(); await page.waitForTimeout(2500)
console.log('after change:', await toastsOf(page), (await page.locator('tbody tr').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).filter((t) => /Audit Admin/.test(t)))
await browser.close()

// user with two branches logs in
{
  const b = await launch({})
  await b.page.goto(BASE + '/login')
  await b.page.getByLabel(/correo|email/i).first().fill(store.cajero.email)
  await b.page.getByLabel(/contraseña/i).first().fill(store.cajero.password)
  await b.page.getByRole('button', { name: /iniciar sesión|entrar|ingresar/i }).first().click()
  await b.page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 })
  await b.page.waitForTimeout(1500)
  console.log('cajero lands on', b.page.url(), '|', (await b.page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300))
  await shot(b.page, 's-cajero-select-tenant', { fullPage: false })
  if (b.page.url().includes('select-tenant')) {
    await b.page.getByText('Sucursal Norte', { exact: true }).click()
    await b.page.getByRole('button', { name: 'Continuar' }).click()
    await b.page.waitForTimeout(2500)
    console.log('in Norte →', b.page.url())
    await shot(b.page, 's-cajero-in-norte', { fullPage: false })
    await b.page.getByRole('button', { name: /Sucursal Norte/ }).first().click().catch(() => {}); await b.page.waitForTimeout(800)
    console.log('cajero switcher:', (await b.page.locator('[role="menu"]').last().innerText().catch(() => '-')).replace(/\s+/g, ' '))
    await shot(b.page, 's-cajero-switcher', { fullPage: false })
  }
  await b.browser.close()
}
console.log('\n--- LOG\n' + log.join('\n'))
