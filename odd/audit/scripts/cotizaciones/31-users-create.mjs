// Create the two permission-check users for this area (Cashier, Manager). Passwords stay in /tmp/houndfe-audit/cotizaciones.
import fs from 'node:fs'
import crypto from 'node:crypto'
import { launch, ensureSession, adminCreds, shot, settle, BASE, TMP } from './lib.mjs'

const file = TMP + '/users.json'
const users = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
const plan = [
  ['cashier', 'Audit Cajero Cotizaciones', 'nocheblanca92+audit-cotizaciones-2@gmail.com', 'Cashier'],
  ['manager', 'Audit Gerente Cotizaciones', 'nocheblanca92+audit-cotizaciones-3@gmail.com', 'Manager'],
]
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
for (const [key, name, email, role] of plan) {
  if (users[key]?.created) continue
  const password = users[key]?.password || 'Aud!t-' + crypto.randomBytes(6).toString('hex')
  users[key] = { name, email, password, role }
  fs.writeFileSync(file, JSON.stringify(users, null, 1), { mode: 0o600 })
  await page.goto(BASE + '/admin/users')
  await settle(page, 2000)
  await page.getByRole('button', { name: 'Crear usuario' }).first().click()
  await settle(page, 1000)
  const d = page.locator('[role=dialog]').last()
  await d.locator('input[name=name]').fill(name)
  await d.locator('input[name=email]').fill(email)
  await d.locator('input[name=password]').fill(password)
  await d.getByText('Selecciona un rol').click()
  await settle(page, 800)
  console.log('ROLE OPTIONS', (await page.locator('[role=listbox]').last().innerText()).replace(/\n+/g, ' | '))
  await page.getByRole('option', { name: role, exact: true }).click()
  await settle(page, 500)
  await d.getByRole('button', { name: 'Crear usuario' }).click()
  await settle(page, 2500)
  const ok = !(await page.locator('[role=dialog]').count())
  console.log(key, 'created?', ok)
  if (ok) { users[key].created = true; fs.writeFileSync(file, JSON.stringify(users, null, 1), { mode: 0o600 }) }
  else await shot(page, 'users-create-' + key + '-error')
}
await browser.close()
