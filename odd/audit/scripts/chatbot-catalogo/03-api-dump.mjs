import { launch, adminCreds, guardWhatsApp, apiGet } from './lib.mjs'
import fs from 'node:fs'
const { browser, page, asLogin } = await launch({ as: 'admin' })
await guardWhatsApp(page)
await asLogin(adminCreds())
const out = {}
for (const p of ['/chatbot-requests/groups?status=scheduled&limit=25', '/chatbot-requests/groups?status=open&limit=25', '/chatbot-requests/history?limit=25', '/chatbot-settings', '/auth/me']) {
  const r = await apiGet(page, p); out[p] = r
}
fs.writeFileSync('/tmp/houndfe-audit/chatbot-catalogo/api-dump.json', JSON.stringify(out, null, 1))
for (const g of out['/chatbot-requests/groups?status=scheduled&limit=25'].body.items) for (const r of g.requests) console.log(r.folio, r.status, r.displayStatus, 'sched', r.scheduledFor, 'resched', r.needsReschedule, r.needsRescheduleReason, 'paused', r.slaPaused, r.slaResumesAt, 'win', r.whatsappWindowClosesAt, 'tpl', r.requiresTemplateAtStart, r.allowedActions)
for (const g of out['/chatbot-requests/groups?status=open&limit=25'].body.items) for (const r of g.requests) console.log('OPEN', r.folio, r.kind, r.subtype, r.displayStatus, r.slaLevel, 'paused', r.slaPaused, r.slaResumesAt, 'live', JSON.stringify(r.liveSession), 'unread', r.unreadCustomerMessages, r.id)
console.log('history keys', Object.keys(out['/chatbot-requests/history?limit=25'].body), out['/chatbot-requests/history?limit=25'].body.items?.length, JSON.stringify(out['/chatbot-requests/history?limit=25'].body).slice(-300))
console.log('settings', JSON.stringify(out['/chatbot-settings'].body).slice(0, 3000))
await browser.close()
