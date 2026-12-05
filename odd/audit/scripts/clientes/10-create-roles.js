// Step for do.mjs (page "admin"): creates the clientes audit roles through /admin/roles and assigns permissions.
const ROLES = {
  'Audit Rol Vendedor Clientes': {
    desc: 'Auditoría clientes: vende y cobra, ve clientes, sin exportar ni borrar clientes',
    perms: 'sale:create sale:read sale:update product:read customer:read customer:create customer:update brand:read category:read globalpricelist:read promotion:read cashsession:create cashsession:read cashregister:read',
  },
  'Audit Rol Clientes Sin Ventas': {
    desc: 'Auditoría clientes: administra clientes sin ver ventas',
    perms: 'customer:read customer:create customer:update customer:delete globalpricelist:read',
  },
}
const existing = (await L.apiGet(page, '/admin/roles')).body.map((x) => x.role.name)
for (const [name, { desc, perms }] of Object.entries(ROLES)) {
  await page.goto(L.BASE + '/admin/roles'); await L.settle(page, 800)
  if (!existing.includes(name)) {
    await page.getByRole('button', { name: 'Crear rol' }).first().click()
    const dlg = page.locator('[role="dialog"]').last()
    await dlg.getByLabel('Nombre').fill(name)
    await dlg.getByLabel('Descripción').fill(desc)
    await dlg.getByRole('button', { name: 'Crear rol' }).click()
    await page.waitForTimeout(1500)
  }
  await page.goto(L.BASE + '/admin/roles'); await L.settle(page, 800)
  const row = page.locator('tr', { hasText: name }).first()
  await row.locator('button').last().click()
  await page.getByRole('menuitem', { name: 'Permisos' }).click()
  const dlg = page.locator('[role="dialog"]').last()
  await dlg.getByRole('button', { name: 'Expandir todo' }).click()
  await page.waitForTimeout(800)
  for (const code of perms.split(' ')) {
    const c = dlg.locator('code', { hasText: new RegExp(`^${code}$`) }).first()
    await c.scrollIntoViewIfNeeded()
    await c.click()
  }
  await dlg.getByRole('button', { name: 'Guardar permisos' }).click()
  await page.waitForTimeout(2000)
}
const after = (await L.apiGet(page, '/admin/roles')).body
for (const { role } of after) if (role.name.includes('Clientes') && role.name.startsWith('Audit')) console.log(role.name, role.id, role.permissions.map((p) => `${p.subject}:${p.action}`).join(' '))
