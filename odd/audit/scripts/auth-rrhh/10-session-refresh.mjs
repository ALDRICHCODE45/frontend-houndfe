import { launch, shot, BASE, text, sleep, adminCreds, loginFresh } from './lib.mjs'

const { browser, page, log } = await launch()
const out = (...a) => console.log(...a)
await loginFresh(page, adminCreds())
out('landed', page.url())
const calls = []
page.on('response', (r) => { if (r.url().includes('/auth/')) calls.push(`${r.request().method()} ${r.url().replace('http://localhost:3003', '')} ${r.status()}`) })
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(800)
// corrupt only the access token
await page.evaluate(() => localStorage.setItem('hound.auth.accessToken', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalid'))
await page.reload(); await page.waitForLoadState('networkidle'); await sleep(2500)
out('after bad access token ->', page.url())
out('auth calls', calls)
await shot(page, 'session-01-bad-access')
// remove tokens (expired session simulation) and navigate
await page.evaluate(() => { localStorage.setItem('hound.auth.accessToken', 'x.y.z'); localStorage.setItem('hound.auth.refreshToken', 'bad') })
await page.getByRole('button', { name: 'Notificaciones', exact: false }).first().click().catch(() => {})
await sleep(2500)
out('after in-app action with expired session ->', page.url())
await shot(page, 'session-02-expired')
out('login text', (await text(page)).slice(0, 300))
// Logout flow
await loginFresh(page, adminCreds())
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.getByRole('button', { name: 'Abrir menú de usuario' }).first().click(); await sleep(500)
await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click(); await sleep(2000)
out('after logout ->', page.url())
out('ls after logout', await page.evaluate(() => Object.keys(localStorage)))
await shot(page, 'session-03-after-logout')
await page.goBack(); await sleep(1500)
out('after back ->', page.url())
out('LOG', log.join('\n'))
await browser.close()
