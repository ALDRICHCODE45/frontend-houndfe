import { launch, adminCreds, text, shot, guardWhatsApp, apiGet } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await guardWhatsApp(page)
await asLogin(adminCreds())
const t0 = Date.now()
await page.goto('http://localhost:4173/chatbot/solicitudes')
await page.waitForLoadState('networkidle')
console.log('load ms', Date.now() - t0, page.url())
console.log((await text(page)).slice(0, 4000))
await shot(page, 'cb-01-inbox')
const btns = await page.locator('main button, main a[href], main [role=tab]').evaluateAll((els) => els.map((e) => `${e.tagName}|${e.getAttribute('role') ?? ''}|${(e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60)}|${e.getAttribute('href') ?? ''}`))
console.log(btns.join('\n'))
for (const p of ['/chatbot-requests/counts', '/chatbot-requests/groups?limit=5']) {
  const r = await apiGet(page, p); console.log(p, r.status, JSON.stringify(r.body).slice(0, 1500))
}
console.log(log.join('\n'))
await browser.close()
