import { launch, adminCreds, text, shot, guardWhatsApp, apiGet } from './lib.mjs'
import fs from 'node:fs'
const dump = JSON.parse(fs.readFileSync('/tmp/houndfe-audit/chatbot-catalogo/api-dump.json', 'utf8'))
const ids = {}
for (const k of Object.keys(dump)) for (const g of dump[k].body?.items ?? []) for (const r of (g.requests ?? [g])) ids[r.folio] = r.id
const want = (process.argv[2] ?? 'S-000008,S-000009,S-000016,S-000017,S-000005,S-000020,S-000022,S-000028,S-000001,S-000002').split(',')
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await guardWhatsApp(page)
await asLogin(adminCreds())
const reqs = []
page.on('request', (r) => { if (r.url().includes(':3003/')) reqs.push(r.method() + ' ' + r.url().split('3003')[1]) })
for (const f of want) {
  reqs.length = 0
  const t0 = Date.now()
  await page.goto(`http://localhost:4173/chatbot/solicitudes/${ids[f]}`)
  await page.getByText('Historial de la solicitud').first().waitFor({ timeout: 15000 }).catch(() => {}); await page.waitForTimeout(1500)
  const t = await text(page)
  console.log(`\n######## ${f} (${Date.now() - t0} ms)\nREQ: ${reqs.filter((x) => !x.includes('realtime')).join(' ; ')}\n` + t.split('Super Admin').slice(1).join('Super Admin').replace(/\n{2,}/g, '\n').slice(0, 3500))
  const btns = await page.locator('main button, main a[href]').evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => `[${(e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 50)}${e.disabled ? ' (disabled)' : ''}]`))
  console.log('BUTTONS', btns.join(' '))
  await shot(page, `cb-04-detail-${f}`)
}
console.log(log.join('\n'))
await browser.close()
