// Read-only: compare current shared settings against the originals captured by 02-probe-state.mjs.
import fs from 'node:fs'
import { launch, adminCreds, apiGet, SECRETS } from './lib.mjs'

const orig = JSON.parse(fs.readFileSync(`${SECRETS}/originals.json`, 'utf8'))
const { browser, page, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
const strip = (o) => { const c = structuredClone(o ?? {}); delete c.updatedAt; return JSON.stringify(c) }
for (const p of ['/notification-config', `/tenants/${orig.centroId}/catalog-settings`, `/tenants/${orig.centroId}/pos-settings`]) {
  const now = (await apiGet(page, p)).body
  console.log(strip(now) === strip(orig[p]) ? 'SAME ' : 'DIFF ', p, strip(now) === strip(orig[p]) ? '' : `\n  now ${strip(now)}\n  was ${strip(orig[p])}`)
}
await browser.close()
