// Transcript media: do «Cargando imagen…» placeholders resolve? (read-only; «Reintentar» only re-downloads)
import { launch, adminCreds, shot, guardWhatsApp } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
const blocked = await guardWhatsApp(page)
await asLogin(adminCreds())
const media = []
page.on('request', (r) => { if (r.url().includes('chatbot-media')) media.push(r.url().split('3003')[1]) })
await page.goto('http://localhost:4173/chatbot/solicitudes/b074f222-0c97-432f-ab31-bee66cc66432', { waitUntil: 'commit' })
await page.getByText('Conversación').first().waitFor()
for (const s of [1, 4, 10]) {
  await page.waitForTimeout(s === 1 ? 1000 : (s === 4 ? 3000 : 6000))
  const t = await page.evaluate(() => document.body.innerText)
  console.log(`t+${s}s: «Cargando imagen…»=${(t.match(/Cargando imagen/g) ?? []).length} «No encontramos»=${(t.match(/No encontramos este archivo/g) ?? []).length} media requests=${media.length}`)
}
const conv = page.locator('text=Cargando imagen…').first()
if (await conv.count()) {
  await page.evaluate(() => { const el = [...document.querySelectorAll('*')].find((e) => e.innerText?.startsWith('Cargando imagen') && e.children.length < 3); let p = el; while (p && !(p.scrollHeight > p.clientHeight + 10 && getComputedStyle(p).overflowY !== 'visible')) p = p.parentElement; if (p) { p.scrollTop = 0 } el?.scrollIntoView({ block: 'center' }) }); await page.waitForTimeout(500); await shot(page, 'cb-07-media-loading', { fullPage: false })
  await page.waitForTimeout(5000)
  const t = await page.evaluate(() => document.body.innerText)
  console.log(`after scrolling into view +5s: «Cargando imagen…»=${(t.match(/Cargando imagen/g) ?? []).length} «No encontramos»=${(t.match(/No encontramos este archivo/g) ?? []).length} media requests=${media.length}`)
  await shot(page, 'cb-07-media-after-scroll', { fullPage: false })
}
console.log('media', media, 'BLOCKED', blocked, log.join('\n'))
await browser.close()
