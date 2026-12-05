// Creates one «Audit <Rol>» user per role through /admin/users. Passwords stay in /tmp/houndfe-audit/roles/users.json.
import fs from 'node:fs'
import crypto from 'node:crypto'
import { launch, login, adminCreds, shot, settle, BASE, TMP } from './lib.mjs'

const file = TMP + '/users.json'
const users = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
const plan = [
  { n: 1, name: 'Audit Cashier', role: 'Cashier' },
  { n: 2, name: 'Audit Manager', role: 'Manager' },
  { n: 3, name: 'Audit Repartidor', role: 'repartidor' },
  { n: 4, name: 'Audit Vendedor', role: 'Vendedor' },
  { n: 5, name: 'Audit Rol Mínimo', role: 'Audit Rol Mínimo' },
  { n: 6, name: 'Audit Multirol', role: 'Vendedor' },
]
const { browser, page } = await launch({ creds: adminCreds() })
await login(page, adminCreds())
await page.goto(BASE + '/admin/users')
await settle(page, 2000)
for (const p of plan) {
  if (users[p.n]?.created) continue
  const email = `nocheblanca92+audit-roles-${p.n}@gmail.com`
  const password = users[p.n]?.password ?? ('Au' + crypto.randomBytes(6).toString('hex') + '!9')
  await page.getByRole('button', { name: /Crear usuario/ }).first().click()
  await settle(page, 800)
  const dlg = page.locator('[role=dialog]').last()
  if (p.n === 1) { // validation check on empty submit
    await dlg.locator('button[type=submit]').click()
    await page.waitForTimeout(700)
    console.log('empty submit errors:', (await dlg.innerText()).replace(/\n/g, ' | '))
    await shot(page, 'user-create-empty-submit')
  }
  await dlg.locator('input[name=name]').fill(p.name)
  await dlg.locator('input[name=email]').fill(email)
  await dlg.locator('input[name=password]').fill(password)
  const sel = dlg.locator('button:has-text("Selecciona un rol")').first()
  for (let k = 0; k < 3; k++) {
    await sel.click()
    if (await page.locator('[role=option]').first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false)) break
  }
  const opts = await page.locator('[role=option]').allInnerTexts()
  if (p.n === 1) console.log('role options:', opts)
  await page.locator('[role=option]', { hasText: new RegExp(`^${p.role}$`) }).first().click()
  await page.waitForTimeout(300)
  await dlg.locator('button[type=submit]').click()
  await page.waitForTimeout(1500)
  const stillOpen = await dlg.isVisible().catch(() => false)
  const toast = await page.locator('[data-sonner-toast], [role=status], li[role=alert], [data-state=open][role=alert]').allInnerTexts().catch(() => [])
  console.log(p.name, 'stillOpen:', stillOpen, 'toast:', toast.join(' / '))
  if (stillOpen) { console.log('dialog text:', (await dlg.innerText()).replace(/\n/g, ' | ')); await shot(page, `user-create-fail-${p.n}`); await page.keyboard.press('Escape'); await page.waitForTimeout(500) }
  users[p.n] = { ...p, email, password, created: !stillOpen }
  fs.writeFileSync(file, JSON.stringify(users, null, 2))
  await settle(page, 800)
}
await shot(page, 'users-after-create', { fullPage: true })
await browser.close()
