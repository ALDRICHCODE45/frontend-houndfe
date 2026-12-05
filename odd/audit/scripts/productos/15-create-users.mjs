// Creates audit users through /admin/users (UI). Passwords stay in /tmp/houndfe-audit/productos/users.json.
import crypto from 'node:crypto'
import { withAdmin, go, shot, text, sleep, userCreds, saveUserCreds } from './lib.mjs'

const USERS = {
  gerente: { name: 'Audit Gerente Productos', email: 'nocheblanca92+audit-productos-1@gmail.com', role: 'Manager' },
  vendedor: { name: 'Audit Vendedor Productos', email: 'nocheblanca92+audit-productos-2@gmail.com', role: 'Vendedor' },
}

await withAdmin(async ({ page }) => {
  for (const [key, u] of Object.entries(USERS)) {
    if (userCreds(key)?.created) continue
    const password = userCreds(key)?.password ?? `Aud!t-${crypto.randomBytes(6).toString('hex')}`
    saveUserCreds(key, { ...u, password })
    await go(page, '/admin/users')
    await page.getByRole('button', { name: 'Crear usuario' }).first().click(); await sleep(600)
    const dlg = page.locator('[role="dialog"]').last()
    await dlg.getByLabel('Nombre').fill(u.name)
    await dlg.getByLabel('Correo electrónico').fill(u.email)
    await dlg.getByLabel('Contraseña').fill(password)
    await dlg.getByText('Selecciona un rol').click(); await sleep(300)
    await page.getByRole('option', { name: u.role, exact: true }).click()
    await dlg.getByRole('button', { name: 'Crear usuario' }).click()
    await sleep(2500)
    await shot(page, `15-user-${key}`)
    console.log(key, (await text(page)).match(/(creado|error|ya existe)[^\n]*/gi))
    saveUserCreds(key, { ...u, password, created: true })
  }
})
