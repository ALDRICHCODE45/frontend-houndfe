// Read-only: December quotations with seller and creation time (to list what this audit created).
import { launch, ensureSession, adminCreds, apiGet } from './lib.mjs'
const { browser, context, page } = await launch({ state: 'admin', log: false })
await ensureSession(page, context, adminCreds(), 'admin')
const r = await apiGet(page, '/quotations?limit=50&search=C-202612')
for (const q of r.body.data) console.log(q.folio, q.id, q.status, q.seller?.name, q.createdAt, q.totalCents, q.customer?.firstName ?? '')
await browser.close()
