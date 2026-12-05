import { launch, shot, BASE, text, sleep, PRIV } from './lib.mjs'

const { browser, context, page, log } = await launch({ state: `${PRIV}/admin-centro-state.json` })
const out = (...a) => console.log(...a)

// last-route memory
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.goto(`${BASE}/`); await page.waitForLoadState('networkidle'); await sleep(1200)
out('/ after colaboradores ->', page.url())
await page.goto(`${BASE}/pos/ventas`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.reload(); await page.waitForLoadState('networkidle'); await sleep(800)
out('reload /pos/ventas ->', page.url())
await page.goto(`${BASE}/`); await page.waitForLoadState('networkidle'); await sleep(1200)
out('/ after ventas ->', page.url())
await page.goto(`${BASE}/admin/colaboradores/aprobaciones-pendientes`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.goto(`${BASE}/`); await page.waitForLoadState('networkidle'); await sleep(1200)
out('/ after aprobaciones ->', page.url())
out('memory keys', await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('hound.auth'))))

// 404
await page.goto(`${BASE}/esta-ruta-no-existe`); await page.waitForLoadState('networkidle'); await sleep(800)
out('404 url', page.url())
out('404 text', (await text(page)).slice(0, 400))
await shot(page, 'err-01-404')
const home = page.getByRole('button', { name: /inicio|volver/i }).or(page.getByRole('link', { name: /inicio|volver/i })).first()
out('home btn', await home.innerText().catch(() => 'none'))
await home.click().catch(() => {}); await sleep(1200)
out('after home ->', page.url())
// unknown detail id
await page.goto(`${BASE}/admin/colaboradores/00000000-0000-0000-0000-000000000000`); await page.waitForLoadState('networkidle'); await sleep(1500)
await shot(page, 'err-02-employee-missing')
out('missing employee text', (await text(page)).split('Super Admin').pop().slice(0, 500))
await page.goto(`${BASE}/admin/colaboradores/no-es-uuid`); await page.waitForLoadState('networkidle'); await sleep(1500)
await shot(page, 'err-03-employee-bad-id')
out('bad-id employee text', (await text(page)).split('Super Admin').pop().slice(0, 500))
// 403 page direct
await page.goto(`${BASE}/403`); await page.waitForLoadState('networkidle'); await sleep(800)
await shot(page, 'err-04-403-direct')
out('403 text', (await text(page)).slice(0, 400))

// session: broken access token -> refresh?
await page.goto(`${BASE}/dashboard`); await page.waitForLoadState('networkidle'); await sleep(500)
const refreshCalls = []
page.on('request', (r) => { if (r.url().includes('/auth/refresh')) refreshCalls.push(r.method()) })
await page.evaluate(() => localStorage.setItem('hound.auth.accessToken', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalid'))
await page.reload(); await page.waitForLoadState('networkidle'); await sleep(2500)
out('after bad access token ->', page.url(), 'refresh calls', refreshCalls)
await shot(page, 'session-01-bad-access')
// both broken
await page.evaluate(() => { localStorage.setItem('hound.auth.accessToken', 'x.y.z'); localStorage.setItem('hound.auth.refreshToken', 'bad') })
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(2500)
out('after both broken ->', page.url())
out('text', (await text(page)).slice(0, 400))
await shot(page, 'session-02-expired')
out('LOG', log.join('\n'))
await browser.close()
