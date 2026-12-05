// Step for do.mjs (page "admin"): creates the clientes audit users through /admin/users.
// Passwords are generated here and kept only in /tmp/houndfe-audit/clientes/users.json (0600).
const fs = await import('node:fs')
const crypto = await import('node:crypto')
const USERS = {
  vendedor: { name: 'Audit Vendedor Clientes', email: 'nocheblanca92+audit-clientes-10@gmail.com', role: 'Audit Rol Vendedor Clientes' },
  sinventas: { name: 'Audit Clientes Sin Ventas', email: 'nocheblanca92+audit-clientes-11@gmail.com', role: 'Audit Rol Clientes Sin Ventas' },
}
const file = L.TMP + '/users.json'
const store = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
for (const [key, u] of Object.entries(USERS)) {
  if (store[key]?.created) continue
  const password = store[key]?.password ?? `Aud!t-${crypto.randomBytes(6).toString('hex')}`
  store[key] = { ...u, password }
  fs.writeFileSync(file, JSON.stringify(store, null, 2), { mode: 0o600 })
  await page.goto(L.BASE + '/admin/users'); await L.settle(page, 800)
  await page.getByRole('button', { name: 'Crear usuario' }).first().click()
  const dlg = page.locator('[role="dialog"]').last()
  await dlg.getByLabel('Nombre').fill(u.name)
  await dlg.getByLabel('Correo electrónico').fill(u.email)
  await dlg.getByLabel('Contraseña').fill(password)
  await dlg.getByText('Selecciona un rol').click()
  await page.getByRole('option', { name: u.role }).click()
  await dlg.getByRole('button', { name: 'Crear usuario' }).click()
  await page.waitForTimeout(2500)
  await L.shot(page, 'x-user-created-' + key)
  console.log('created?', key, (await L.text(page, 'body', 20000)).includes(u.email))
  store[key].created = true
  fs.writeFileSync(file, JSON.stringify(store, null, 2), { mode: 0o600 })
}
