import { launch, login, adminCreds, apiGet } from './lib.mjs'
const { browser, page } = await launch()
await login(page, adminCreds())
const roles = await apiGet(page, '/admin/roles')
for (const { role: r } of roles.body) {
  if (!['Cashier'].includes(r.name) && !r.name.startsWith('Audit')) continue
  console.log(r.name, r.id, r.permissions.length, r.permissions.map((p) => `${p.subject}:${p.action}`).join(' '))
}
await browser.close()
