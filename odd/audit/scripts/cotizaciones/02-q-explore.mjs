import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, mainText, BASE, apiGet, TMP } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
const list = await apiGet(page, '/quotations?limit=50')
console.log('list status', list.status, 'keys', Object.keys(list.body || {}))
const items = list.body.items || list.body.data || []
fs.writeFileSync(TMP + '/quotations.json', JSON.stringify(list.body, null, 1))
for (const q of items) console.log(q.folio, q.id, q.status, q.effectiveStatus, q.expiresAt, q.totalCents, q.customer?.firstName ?? q.customerId)
const draft = items.find(q => q.folio === 'C-202611-000004')
await page.goto(BASE + '/pos/cotizaciones/' + draft.id)
await settle(page, 2000)
await shot(page, 'q-draft-past-expiry')
console.log(await mainText(page, 4000))
const btns = await page.locator('main button').evaluateAll(bs => bs.map(b => (b.innerText || b.getAttribute('aria-label') || '').trim()).filter(Boolean))
console.log('BUTTONS', JSON.stringify(btns))
await browser.close()
