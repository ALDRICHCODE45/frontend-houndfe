// Read-only: permissions of the seeded Cashier/Manager roles for the subjects of this area.
import { launch, ensureSession, adminCreds, apiGet } from './lib.mjs'
const { browser, context, page } = await launch({ state: 'admin', log: false })
await ensureSession(page, context, adminCreds(), 'admin')
const r = await apiGet(page, '/admin/roles')
for (const { role } of r.body) {
  if (!['Cashier', 'Manager'].includes(role.name)) continue
  console.log(role.name, role.permissions.filter(p => /Quotation|Promotion|Backorder|^Sale$|Customer/.test(p.subject)).map(p => p.action + ':' + p.subject).join(', '))
}
await browser.close()
