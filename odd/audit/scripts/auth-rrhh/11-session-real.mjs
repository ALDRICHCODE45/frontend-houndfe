// (a) access token with a broken signature but same claims -> should refresh silently.
// (b) idle > 15 min (real access-token expiry) then navigate -> should refresh silently.
import { launch, shot, BASE, sleep, adminCreds, loginFresh } from './lib.mjs'
const idle = process.argv[2] === 'idle'
const { browser, page, log } = await launch()
const out = (...a) => console.log(new Date().toISOString(), ...a)
await loginFresh(page, adminCreds())
const calls = []
page.on('response', (r) => { if (r.url().includes('/auth/')) calls.push(`${r.request().method()} ${r.url().replace('http://localhost:3003', '')} ${r.status()}`) })
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(800)
if (!idle) {
  await page.evaluate(() => { const t = localStorage.getItem('hound.auth.accessToken'); localStorage.setItem('hound.auth.accessToken', t.slice(0, -4) + (t.endsWith('AAAA') ? 'BBBB' : 'AAAA')) })
  await page.reload(); await page.waitForLoadState('networkidle'); await sleep(2500)
  out('(a) after broken signature ->', page.url(), calls)
  await shot(page, 'session-04-broken-signature')
} else {
  out('idling 16.5 min')
  await sleep(990000)
  await page.getByRole('link', { name: /Resumen/ }).first().click().catch(() => page.goto(`${BASE}/dashboard`))
  await page.waitForLoadState('networkidle'); await sleep(3000)
  out('(b) after idle ->', page.url(), calls)
  await shot(page, 'session-05-after-idle')
}
out('LOG', log.slice(0, 20).join('\n'))
await browser.close()
