// Creates «Audit Rol Gerente Envios» via /admin/roles UI (admin page) and assigns the shipping-related permissions.
const name = 'Audit Rol Gerente Envios'
const desc = 'Auditoría envíos: vende, pasa a pedido, guías, rutas y configuración de envíos'
const perms = 'sale:create sale:read sale:update product:read customer:read customer:create customer:update brand:read category:read globalpricelist:read promotion:read cashsession:create cashsession:read cashregister:read cashin:create cashcount:create paymentmethod:read salecomment:read salecomment:create salerefund:read shipment:create shipment:read shipment:delete shippingcharge:update shippingsettings:read shippingsettings:update shippingsupport:read shippingsupport:manage deliveryzone:read deliveryzone:manage deliveryzone:validate deliveryroute:create deliveryroute:read deliveryroute:update deliveryroute:delete tenantmembership:read user:read order:read'
await page.goto(L.BASE + '/admin/roles'); await L.settle(page, 1500)
const existing = (await L.api(page, 'GET', '/admin/roles')).body.map((x) => x.role.name)
if (!existing.includes(name)) {
  await page.getByRole('button', { name: 'Crear rol' }).first().click(); await L.settle(page, 600)
  const dlg = page.locator('[role="dialog"]').last()
  await dlg.getByLabel('Nombre').fill(name)
  await dlg.getByLabel('Descripción').fill(desc)
  await dlg.getByRole('button', { name: 'Crear rol' }).click()
  await L.settle(page, 1500)
}
await page.goto(L.BASE + '/admin/roles'); await L.settle(page, 1500)
const row = page.locator('tr', { hasText: name }).first()
await row.locator('button').last().click()
await page.getByRole('menuitem', { name: 'Permisos' }).click()
const dlg = page.locator('[role="dialog"]').last()
await dlg.getByRole('button', { name: 'Expandir todo' }).click()
await page.waitForTimeout(800)
const missing = []
for (const code of perms.split(' ')) {
  const c = dlg.locator('code', { hasText: new RegExp(`^${code}$`) }).first()
  if (!(await c.count())) { missing.push(code); continue }
  await c.scrollIntoViewIfNeeded()
  await c.click()
}
console.log('missing codes', missing.join(' '))
await L.shot(page, '90-rol-permisos')
await dlg.getByRole('button', { name: 'Guardar permisos' }).click()
await L.settle(page, 2000)
const after = (await L.api(page, 'GET', '/admin/roles')).body.find((r) => r.role.name === name)
console.log(after.role.id, after.role.permissions.map((p) => `${p.subject}:${p.action}`).join(' '))
