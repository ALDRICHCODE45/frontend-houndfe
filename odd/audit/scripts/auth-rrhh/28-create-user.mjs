// node 28-create-user.mjs <key> "<Name>" <emailN> "<Role>"  — creates a user in Sucursal Centro.
import crypto from 'node:crypto'
import { session, shot, BASE, sleep, adminCreds, saveUserCreds, userCreds } from './lib.mjs'

const [key, name, n, role] = process.argv.slice(2)
const S = await session('admin', adminCreds())
const { page, log } = S
let u = userCreds(key)
if (!u) {
  u = { name, email: `nocheblanca92+audit-auth-rrhh-${n}@gmail.com`, password: `Aud!${crypto.randomBytes(6).toString('hex')}` }
  saveUserCreds(key, u)
}
await page.goto(`${BASE}/admin/users`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.getByRole('button', { name: 'Crear usuario' }).click(); await sleep(1200)
const dlg = page.getByRole('dialog').last()
await dlg.locator('input[name=name]').fill(u.name)
await dlg.locator('input[name=email]').fill(u.email)
await dlg.locator('input[name=password]').fill(u.password)
await dlg.locator('[aria-haspopup=listbox]').first().click(); await sleep(900)
await page.getByRole('option').filter({ hasText: new RegExp(`^${role}$`) }).first().click(); await sleep(300)
await dlg.getByRole('button', { name: 'Crear usuario' }).click(); await sleep(2000)
await shot(page, `users-created-${key}`)
console.log('dialogs open after create:', await page.getByRole('dialog').count(), log.join('\n'))
await S.close()
