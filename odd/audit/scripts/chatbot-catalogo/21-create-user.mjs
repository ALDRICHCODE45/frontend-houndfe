// node 21-create-user.mjs <key> "<Name>" <n> "<Role>" — creates a user in Sucursal Centro via /admin/users.
// The generated password stays in /tmp/houndfe-audit/chatbot-catalogo/users.json (0600), never printed.
import crypto from 'node:crypto'
import fs from 'node:fs'
import { launch, adminCreds, shot } from './lib.mjs'
const [key, name, n, role] = process.argv.slice(2)
const f = '/tmp/houndfe-audit/chatbot-catalogo/users.json'
const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}
let u = all[key]
if (!u) {
  u = { name, email: `nocheblanca92+audit-chatbot-${n}@gmail.com`, password: `Aud!${crypto.randomBytes(6).toString('hex')}` }
  all[key] = u
  fs.writeFileSync(f, JSON.stringify(all, null, 1))
  fs.chmodSync(f, 0o600)
}
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
await page.goto('http://localhost:4173/admin/users'); await page.waitForTimeout(2500)
await page.getByRole('button', { name: 'Crear usuario' }).click(); await page.waitForTimeout(1200)
const dlg = page.getByRole('dialog').last()
await dlg.locator('input[name=name]').fill(u.name)
await dlg.locator('input[name=email]').fill(u.email)
await dlg.locator('input[name=password]').fill(u.password)
await dlg.locator('[aria-haspopup=listbox]').first().click(); await page.waitForTimeout(900)
await page.getByRole('option').filter({ hasText: new RegExp(`^${role}$`) }).first().click(); await page.waitForTimeout(300)
const resp = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes(':3003/'), { timeout: 15000 }).catch(() => null)
await dlg.getByRole('button', { name: 'Crear usuario' }).click()
const r = await resp
console.log('POST', r?.status(), r?.url().split('3003')[1])
await page.waitForTimeout(1500)
await shot(page, `cb-21-user-${key}`)
console.log('dialogs open after create:', await page.getByRole('dialog').count(), log.join('\n'))
await browser.close()
