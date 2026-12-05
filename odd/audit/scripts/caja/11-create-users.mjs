// Creates audit users through /admin/users (UI). Passwords stay in /tmp/houndfe-audit/caja/users.json.
import fs from 'node:fs'
import crypto from 'node:crypto'
import { launch, login, adminCreds, shot, BASE, apiGet, SECRETS } from './lib.mjs'

const USERS = {
  cajero: { name: 'Audit Cajero', email: 'nocheblanca92+audit-caja-1@gmail.com', role: 'Audit Rol Cajero Caja' },
  supervisor: { name: 'Audit Supervisor', email: 'nocheblanca92+audit-caja-2@gmail.com', role: 'Audit Rol Supervisor Caja' },
}
const file = `${SECRETS}/users.json`
const store = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}

const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
for (const [key, u] of Object.entries(USERS)) {
  if (store[key]?.created) continue
  const password = store[key]?.password ?? `Aud!t-${crypto.randomBytes(6).toString('hex')}`
  store[key] = { ...u, password }
  fs.writeFileSync(file, JSON.stringify(store, null, 2), { mode: 0o600 })
  await page.goto(BASE + '/admin/users')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Crear usuario' }).first().click()
  const dlg = page.locator('[role="dialog"]').last()
  await dlg.getByLabel('Nombre').fill(u.name)
  await dlg.getByLabel('Correo electrónico').fill(u.email)
  await dlg.getByLabel('Contraseña').fill(password)
  await dlg.getByText('Selecciona un rol').click()
  await page.getByRole('option', { name: u.role }).click()
  await shot(page, `x-user-form-${key}`, { fullPage: false })
  await dlg.getByRole('button', { name: 'Crear usuario' }).click()
  await page.waitForTimeout(2500)
  await shot(page, `x-user-created-${key}`, { fullPage: false })
  store[key].created = true
  fs.writeFileSync(file, JSON.stringify(store, null, 2), { mode: 0o600 })
}
const list = await apiGet(page, '/admin/users?limit=100')
const items = list.body.items ?? list.body.data ?? list.body
for (const it of Array.isArray(items) ? items : []) if (String(it.name ?? it.user?.name).startsWith('Audit') ) console.log(JSON.stringify(it).slice(0, 300))
console.log(log.join('\n'))
await browser.close()
