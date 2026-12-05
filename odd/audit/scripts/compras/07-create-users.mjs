// Creates audit users via /admin/users. Passwords stay in /tmp/houndfe-audit/compras/users.json.
import fs from 'node:fs'
import crypto from 'node:crypto'
export default async ({ page, BASE, settle, shot, TMP }) => {
  const file = TMP + '/users.json'
  const users = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  const plan = [
    { key: 'total', n: 8, name: 'Audit Compras Total', role: 'Audit Rol Compras Total' },
    { key: 'comprador', n: 9, name: 'Audit Comprador', role: 'Audit Rol Comprador' },
  ]
  await page.goto(BASE + '/admin/users'); await settle(page, 2000)
  for (const p of plan) {
    if (users[p.key]?.created) continue
    const email = `nocheblanca92+audit-compras-${p.n}@gmail.com`
    const password = users[p.key]?.password ?? ('Au' + crypto.randomBytes(6).toString('hex') + '!9')
    await page.getByRole('button', { name: /Crear usuario/ }).first().click(); await settle(page, 800)
    const dlg = page.locator('[role=dialog]').last()
    await dlg.locator('input[name=name]').fill(p.name)
    await dlg.locator('input[name=email]').fill(email)
    await dlg.locator('input[name=password]').fill(password)
    const sel = dlg.locator('button:has-text("Selecciona un rol")').first()
    for (let k = 0; k < 3; k++) {
      await sel.click()
      if (await page.locator('[role=option]').first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false)) break
    }
    await page.locator('[role=option]', { hasText: new RegExp(`^${p.role}$`) }).first().click()
    await page.waitForTimeout(300)
    await dlg.locator('button[type=submit]').click(); await page.waitForTimeout(1500)
    const stillOpen = await dlg.isVisible().catch(() => false)
    console.log(p.name, 'stillOpen:', stillOpen)
    if (stillOpen) { console.log((await dlg.innerText()).replace(/\n/g, ' | ')); await shot(page, `07-user-fail-${p.n}`); await page.keyboard.press('Escape') }
    users[p.key] = { name: p.name, email, password, created: !stillOpen }
    fs.writeFileSync(file, JSON.stringify(users, null, 2))
    await settle(page, 800)
  }
}
