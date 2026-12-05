// Creates «Audit Multi» (Manager) in Sucursal Centro through /admin/users and explores tenant members.
import crypto from 'node:crypto'
import { session, shot, BASE, text, sleep, adminCreds, saveUserCreds, userCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page, log } = S
const out = (...a) => console.log(...a)
let u = userCreds('multi')
if (!u) {
  u = { name: 'Audit Multi', email: 'nocheblanca92+audit-auth-rrhh-1@gmail.com', password: `Aud!${crypto.randomBytes(6).toString('hex')}` }
  saveUserCreds('multi', u)
}
await page.goto(`${BASE}/admin/users`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.getByRole('button', { name: 'Crear usuario' }).click(); await sleep(800)
const dlg = page.getByRole('dialog').last()
await sleep(700)
await dlg.locator('input[name=name]').fill(u.name)
await dlg.locator('input[name=email]').fill(u.email)
await dlg.locator('input[name=password]').fill(u.password)
await dlg.locator('[aria-haspopup=listbox]').first().click(); await sleep(900)
await page.getByRole('option').filter({ hasText: /^Manager$/ }).first().click(); await sleep(300)
await shot(page, 'users-04-create-filled')
await dlg.getByRole('button', { name: 'Crear usuario' }).click(); await sleep(2000)
out('AFTER CREATE:', (await text(page)).slice(-600))
await shot(page, 'users-05-after-create')

await page.goto(`${BASE}/admin/tenants`); await page.waitForLoadState('networkidle'); await sleep(1000)
await shot(page, 'tenants-01-list')
out('TENANTS:', (await text(page)).split('Sucursales').slice(1).join(' ').slice(0, 1500))
out('LOG', log.join('\n'))
await S.close()
