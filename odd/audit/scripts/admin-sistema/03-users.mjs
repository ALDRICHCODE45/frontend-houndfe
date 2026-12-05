// Users: search, create (validations + 3 users), edit (name/email/multi-role), duplicate email, delete.
import fs from 'node:fs'
import crypto from 'node:crypto'
import { launch, adminCreds, shot, BASE, apiGet, SECRETS, text, traceWrites } from './lib.mjs'

const file = `${SECRETS}/users.json`
const store = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
const save = () => fs.writeFileSync(file, JSON.stringify(store, null, 2), { mode: 0o600 })
const USERS = {
  cajero: { name: 'Audit Admin Cajero', email: 'nocheblanca92+audit-admin-1@gmail.com', role: 'Cashier' },
  edicion: { name: 'Audit Admin Edicion', email: 'nocheblanca92+audit-admin-2@gmail.com', role: 'Vendedor' },
  borrar: { name: 'Audit Admin Borrar', email: 'nocheblanca92+audit-admin-3@gmail.com', role: 'Vendedor' },
}
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
traceWrites(page, /3003\/admin\/users/)
await asLogin(adminCreds())
const goUsers = async () => { await page.goto(BASE + '/admin/users'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800) }
async function openRole(d) {
  for (let i = 0; i < 3; i++) {
    await d.getByText('Selecciona un rol').click()
    await page.waitForTimeout(700)
    if (await page.getByRole('option').count()) return
    await d.getByText('Crear usuario').first().click().catch(() => {})
  }
}
const rowsText = async () => (await page.locator('tbody tr').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())

// A. search
await goUsers()
const search = page.getByPlaceholder(/Buscar/).first()
for (const q of ['audit-roles', 'Cajero', 'audit admin', 'CASHIER@houndfe']) {
  await search.fill(q)
  await page.waitForTimeout(1500)
  const rows = await rowsText()
  console.log(`search «${q}» →`, rows.length, rows.slice(0, 4))
  await shot(page, `u-search-${q.replace(/\W+/g, '_')}`, { fullPage: false })
}
await search.fill('')

// B. validations on create
await page.getByRole('button', { name: 'Crear usuario' }).first().click()
let dlg = page.locator('[role="dialog"]').last()
await dlg.getByLabel('Nombre').fill('A')
await dlg.getByLabel('Correo electrónico').fill('correo-malo')
await dlg.getByLabel('Contraseña').fill('123')
await dlg.getByRole('button', { name: 'Crear usuario' }).click()
await page.waitForTimeout(800)
console.log('VALIDATION:', (await dlg.innerText()).replace(/\s+/g, ' '))
await shot(page, 'u-create-validation', { fullPage: false })
// duplicate email
await dlg.getByLabel('Nombre').fill('Audit Admin Duplicado')
await dlg.getByLabel('Correo electrónico').fill('nocheblanca92+audit-roles-1@gmail.com')
await dlg.getByLabel('Contraseña').fill('Aud!t-duplicado-1')
await openRole(dlg)
console.log('ROLE OPTIONS:', await page.getByRole('option').allInnerTexts())
await shot(page, 'u-create-role-options', { fullPage: false })
await page.getByRole('option', { name: /^Vendedor/ }).click()
await dlg.getByRole('button', { name: 'Crear usuario' }).click()
await page.waitForTimeout(2500)
console.log('DUPLICATE:', (await dlg.innerText().catch(() => '(closed)')).replace(/\s+/g, ' '), '| toasts:', await page.locator('[data-sonner-toast], [role="status"], li[role="alert"], [aria-live] li').allInnerTexts())
await shot(page, 'u-create-duplicate', { fullPage: false })
await dlg.getByRole('button', { name: 'Cancelar' }).click().catch(() => {})

// C. create 3 users
for (const [key, u] of Object.entries(USERS)) {
  if (store[key]?.created) continue
  const password = store[key]?.password ?? `Aud!t-${crypto.randomBytes(6).toString('hex')}`
  store[key] = { ...u, password }; save()
  await goUsers()
  await page.getByRole('button', { name: 'Crear usuario' }).first().click()
  dlg = page.locator('[role="dialog"]').last()
  await dlg.getByLabel('Nombre').fill(u.name)
  await dlg.getByLabel('Correo electrónico').fill(u.email)
  await dlg.getByLabel('Contraseña').fill(password)
  await openRole(dlg)
  await page.getByRole('option', { name: new RegExp('^' + u.role) }).click()
  if (key === 'cajero') await shot(page, 'u-create-form', { fullPage: false })
  const t0 = Date.now()
  await dlg.getByRole('button', { name: 'Crear usuario' }).click()
  await page.waitForTimeout(2500)
  if (key === 'cajero') {
    console.log('AFTER CREATE toasts:', await page.locator('[data-sonner-toast], li[role="status"], [aria-live] li').allInnerTexts(), 'dialog open?', await page.locator('[role="dialog"]').count(), Date.now() - t0)
    await shot(page, 'u-after-create', { fullPage: false })
  }
  store[key].created = true; save()
}
const list = await apiGet(page, '/admin/users?limit=100')
const items = list.body.data ?? list.body.items ?? list.body
for (const it of items) if (/^Audit Admin/.test(it.name)) { console.log('CREATED', it.id, it.name, it.email, it.isActive, JSON.stringify(it.roles)); const k = Object.keys(USERS).find((k) => USERS[k].email === it.email || store[k]?.email === it.email); if (k) { store[k].id = it.id; save() } }

// D. edit: name, email, add role
await goUsers()
await search.fill('audit-admin-2')
await page.waitForTimeout(1500)
await page.locator('tbody tr').first().getByRole('button').last().click()
await page.getByRole('menuitem', { name: 'Editar' }).click()
dlg = page.locator('[role="dialog"]').last()
await page.waitForTimeout(1200)
await shot(page, 'u-edit-open', { fullPage: false })
console.log('EDIT FORM:', (await dlg.innerText()).replace(/\s+/g, ' '))
await dlg.getByLabel('Nombre').fill('Audit Admin Edicion Dos')
await dlg.getByLabel('Correo electrónico').fill('nocheblanca92+audit-admin-4@gmail.com')
await dlg.getByText('Vendedor').first().click()
await page.getByRole('option', { name: /^repartidor/ }).click()
await page.keyboard.press('Escape')
await shot(page, 'u-edit-multirole', { fullPage: false })
await dlg.getByRole('button', { name: 'Guardar cambios' }).click()
await page.waitForTimeout(2500)
console.log('AFTER EDIT toasts:', await page.locator('[data-sonner-toast], li[role="status"], [aria-live] li').allInnerTexts(), 'dialogs', await page.locator('[role="dialog"]').count())
store.edicion.email = 'nocheblanca92+audit-admin-4@gmail.com'; store.edicion.name = 'Audit Admin Edicion Dos'; save()
await page.reload(); await page.waitForLoadState('networkidle')
await search.fill('audit-admin-4'); await page.waitForTimeout(1500)
console.log('AFTER RELOAD rows:', await rowsText())
await shot(page, 'u-after-edit-reload', { fullPage: false })
// duplicate email on edit
await page.locator('tbody tr').first().getByRole('button').last().click()
await page.getByRole('menuitem', { name: 'Editar' }).click()
dlg = page.locator('[role="dialog"]').last()
await page.waitForTimeout(1200)
await dlg.getByLabel('Correo electrónico').fill('nocheblanca92+audit-roles-1@gmail.com')
await dlg.getByRole('button', { name: 'Guardar cambios' }).click()
await page.waitForTimeout(2500)
console.log('EDIT DUP:', (await dlg.innerText().catch(() => '(closed)')).replace(/\s+/g, ' '))
await shot(page, 'u-edit-duplicate', { fullPage: false })
await dlg.getByRole('button', { name: 'Cancelar' }).click().catch(() => {})

// E. delete
await goUsers()
await search.fill('audit-admin-3'); await page.waitForTimeout(1500)
await page.locator('tbody tr').first().getByRole('button').last().click()
console.log('ROW MENU:', await page.getByRole('menuitem').allInnerTexts())
await shot(page, 'u-row-menu', { fullPage: false })
await page.getByRole('menuitem', { name: /Eliminar/ }).click()
await page.waitForTimeout(600)
console.log('CONFIRM:', (await page.locator('[role="dialog"], [role="alertdialog"]').last().innerText()).replace(/\s+/g, ' '))
await shot(page, 'u-delete-confirm', { fullPage: false })
await page.locator('[role="dialog"], [role="alertdialog"]').last().getByRole('button', { name: 'Eliminar' }).click()
await page.waitForTimeout(2500)
console.log('AFTER DELETE rows:', await rowsText(), 'toasts', await page.locator('[data-sonner-toast], li[role="status"], [aria-live] li').allInnerTexts())
await shot(page, 'u-after-delete', { fullPage: false })
const del = await apiGet(page, `/admin/users/${store.borrar.id}`)
console.log('GET deleted user', del.status, JSON.stringify(del.body).slice(0, 300))
store.borrar.deleted = true; save()
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
