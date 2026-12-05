// Read-only verification through the API with a stored session: node 42-api-check.mjs <who> <path> [path...]
import { launch, userCreds, adminCreds, apiGet } from './lib.mjs'
const [who, ...paths] = process.argv.slice(2)
const { browser, page, asLogin } = await launch({ as: who })
await asLogin(who === 'admin' ? adminCreds() : userCreds(who))
await page.goto('http://localhost:4173/pos/caja'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1000)
for (const p of paths) { const r = await apiGet(page, p); console.log('##', p, r.status, JSON.stringify(r.body, null, 0).slice(0, +(process.env.MAX ?? 4000))) }
await browser.close()
