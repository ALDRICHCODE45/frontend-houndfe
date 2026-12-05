// Creates «Audit Rol Cajero Caja» and «Audit Rol Supervisor Caja» through /admin/roles (UI) and assigns permissions.
import { launch, login, adminCreds, shot, BASE, apiGet } from './lib.mjs'

const ROLES = {
  'Audit Rol Cajero Caja': {
    desc: 'Auditoría caja: cajero sin verificación ni recepción',
    perms: 'sale:create sale:read sale:update product:read customer:read brand:read category:read globalpricelist:read promotion:read cashsession:create cashsession:read cashcount:create cashin:create cashout:create cashhandover:create cashregister:read',
  },
  'Audit Rol Supervisor Caja': {
    desc: 'Auditoría caja: supervisor que verifica, recibe y cierra',
    perms: 'sale:read product:read cashregister:create cashregister:read cashregister:update cashsession:create cashsession:read cashsessionaudit:read cashverification:create cashhandover:create cashhandover:read cashhandover:update cashclosing:create cashclosing:read cashcount:create cashin:create cashout:create',
  },
}

const { browser, page, log } = await launch()
await login(page, adminCreds())
const existing = (await apiGet(page, '/admin/roles')).body.map((x) => x.role.name)
for (const [name, { desc, perms }] of Object.entries(ROLES)) {
  await page.goto(BASE + '/admin/roles')
  await page.waitForLoadState('networkidle')
  if (!existing.includes(name)) {
    await page.getByRole('button', { name: 'Crear rol' }).first().click()
    const dlg = page.locator('[role="dialog"]').last()
    await dlg.getByLabel('Nombre').fill(name)
    await dlg.getByLabel('Descripción').fill(desc)
    await dlg.getByRole('button', { name: 'Crear rol' }).click()
    await page.waitForTimeout(1500)
    await shot(page, `x-role-created-${name.split(' ').pop()}`, { fullPage: false })
  }
  await page.goto(BASE + '/admin/roles')
  await page.waitForLoadState('networkidle')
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
  await shot(page, `x-role-perms-set-${name.split(' ').pop()}`, { fullPage: false })
  await dlg.getByRole('button', { name: 'Guardar permisos' }).click()
  await page.waitForTimeout(2000)
}
const after = (await apiGet(page, '/admin/roles')).body
for (const { role } of after) if (role.name.includes('Caja') && role.name.startsWith('Audit')) console.log(role.name, role.id, role.permissions.map((p) => `${p.subject}:${p.action}`).join(' '))
console.log(log.join('\n'))
await browser.close()
