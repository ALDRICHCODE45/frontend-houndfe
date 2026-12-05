// Grants read:Employee, read:EmployeeTimeOff, read:EmployeeDocument, read:EmployeeEmergencyContact, read:Analytics to «Audit Rol RRHH Lector».
import { session, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page, log } = S
const out = (...a) => console.log(...a)
await page.goto(`${BASE}/admin/roles`); await page.waitForLoadState('networkidle'); await sleep(1200)
const row = page.locator('tbody tr').filter({ hasText: 'Audit Rol RRHH Lector' })
await row.locator('button').last().click(); await sleep(600)
out('ROW MENU', await page.getByRole('menu').innerText())
await page.getByRole('menuitem', { name: /ermisos/ }).first().click(); await sleep(1500)
out('URL', page.url())
const d = page.getByRole('dialog').last()
await shot(page, 'role-03-perms')
const t = (await d.innerText().catch(() => text(page))).replace(/\n{2,}/g, '\n')
out('PERMS UI (first 3000):', t.slice(0, 3000))
const want = { 'Analytics': [/ver|leer|read/i], 'Colaboradores': [/^ver|leer|read/i], 'Documentos de colaboradores': [/^ver|leer|read/i], 'Contactos de emergencia': [/^ver|leer|read/i], 'Ausencias': [/^ver|leer|read/i] }
for (const g of Object.keys(want)) {
  const head = d.getByText(g, { exact: true }).first()
  await head.click(); await sleep(500)
}
for (const code of ['analytics:read', 'employee:read', 'employeedocument:read', 'employeeemergencycontact:read', 'employeetimeoff:read']) {
  const el = d.getByText(code, { exact: true }).first()
  await el.scrollIntoViewIfNeeded(); await el.click(); await sleep(250)
}
out('footer', await d.getByText(/permisos seleccionados/).innerText())
await shot(page, 'role-04-perms-selected')
await d.getByRole('button', { name: 'Guardar permisos' }).click(); await sleep(2000)
out('after save', (await text(page)).match(/Audit Rol RRHH Lector[^\n]*\n[^\n]*\n[^\n]*/)?.[0])
await S.close()
