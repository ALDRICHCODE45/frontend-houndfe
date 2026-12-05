// node 22-readonly-tour.mjs <lector|lectorcfg> — what a read-only user sees in the chatbot screens.
import fs from 'node:fs'
import { launch, text, shot, guardWhatsApp, userCreds, apiGet } from './lib.mjs'
const key = process.argv[2]
const dump = JSON.parse(fs.readFileSync('/tmp/houndfe-audit/chatbot-catalogo/api-dump.json', 'utf8'))
const ids = {}
for (const k of Object.keys(dump)) for (const g of dump[k].body?.items ?? []) for (const r of (g.requests ?? [g])) ids[r.folio] = r.id
const { browser, page, log, asLogin } = await launch({ as: key })
await guardWhatsApp(page)
await asLogin(userCreds(key))
const side = await page.locator('aside, nav').first().innerText().catch(() => '')
console.log('SIDEBAR:', side.replace(/\n+/g, ' | ').slice(0, 400), '\nlanded at', page.url())
const visit = async (path, id, waitText) => {
  await page.goto(`http://localhost:4173${path}`, { waitUntil: 'commit' })
  if (waitText) await page.getByText(waitText).first().waitFor({ timeout: 12000 }).catch(() => {})
  await page.waitForTimeout(2000)
  const t = await text(page)
  const btns = await page.locator('main button').evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => `[${(e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40)}${e.disabled ? ' (disabled)' : ''}]`))
  console.log(`\n===== ${path}\n url=${page.url()}\n${t.replace(/\n+/g, ' | ').slice(0, 2200)}\n BUTTONS ${btns.join(' ')}`)
  await shot(page, `cb-22-${key}-${id}`, { fullPage: false })
}
await visit('/chatbot/solicitudes', 'inbox', 'cargad')
await visit(`/chatbot/solicitudes/${ids['S-000005']}`, 'detail-S-000005', 'Historial de la solicitud')
await visit(`/chatbot/solicitudes/${ids['S-000016']}`, 'detail-S-000016', 'Historial de la solicitud')
await visit('/sistema/atencion-chatbot', 'settings', 'Horario')
await visit('/pos/decisiones-pendientes', 'old-redirect', null)
for (const p of ['/chatbot-requests/counts', `/chatbot-requests/${ids['S-000005']}/conversation?limit=5`, '/chatbot-settings']) {
  const r = await apiGet(page, p); console.log('API', p, r.status, JSON.stringify(r.body).slice(0, 160))
}
console.log(log.join('\n'))
await browser.close()
