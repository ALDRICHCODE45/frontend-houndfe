// Read-only: snapshot of the current shared settings (originals to restore) and lists.
import fs from 'node:fs'
import { launch, adminCreds, apiGet, SECRETS } from './lib.mjs'

const { browser, page, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
const tenantId = await page.evaluate(() => {
  for (const k of Object.keys(localStorage)) if (/tenant/i.test(k)) console.log(k)
  const raw = Object.entries(localStorage).filter(([k]) => /tenant/i.test(k))
  return raw
})
console.log('LS tenant keys', JSON.stringify(tenantId).slice(0, 600))
const tenants = await apiGet(page, '/admin/tenants?includeInactive=true')
console.log('tenants', JSON.stringify(tenants.body).slice(0, 1500))
const centro = (Array.isArray(tenants.body) ? tenants.body : tenants.body?.data ?? []).find((t) => /Centro/.test(t.name))
const out = { centroId: centro?.id, centroSlug: centro?.slug }
for (const p of ['/notification-config', `/tenants/${centro?.id}/catalog-settings`, `/tenants/${centro?.id}/pos-settings`, '/admin/payment-methods', '/admin/payment-details']) {
  const r = await apiGet(page, p)
  out[p] = r.body
  console.log('\n##', p, r.status, JSON.stringify(r.body).slice(0, 2500))
}
const users = await apiGet(page, '/admin/users?limit=100&page=1')
const items = users.body?.data ?? users.body?.items ?? users.body
console.log('\nusers status', users.status, Array.isArray(items) ? items.length : JSON.stringify(users.body).slice(0, 300))
for (const u of Array.isArray(items) ? items : []) if (!/^Audit/.test(u.name)) console.log(' ', u.id, u.name, u.email, u.isActive, JSON.stringify(u.roles ?? u.roleNames ?? '').slice(0, 100))
fs.writeFileSync(`${SECRETS}/originals.json`, JSON.stringify(out, null, 2), { mode: 0o600 })
await browser.close()
