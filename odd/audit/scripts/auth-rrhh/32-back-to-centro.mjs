// From (Global) back to Sucursal Centro; records what /dashboard does in Global mode after reload.
import { session, shot, BASE, text, sleep, adminCreds } from './lib.mjs'
const S = await session('admin', adminCreds()); const { page, log } = S
await page.goto(`${BASE}/dashboard`); await page.waitForLoadState('networkidle'); await sleep(2000)
console.log('url', page.url()); await shot(page, 'dash-11-global-reload')
console.log((await text(page)).slice(0, 300))
const sel = page.locator('[aria-label^="Seleccionar sucursal"]').first()
if (await sel.count()) { await sel.click(); await sleep(600); await page.getByText('Sucursal Centro', { exact: true }).last().click(); await sleep(3000) }
else if (page.url().includes('select-tenant')) { await page.getByText('Sucursal Centro', { exact: true }).click(); await page.getByRole('button', { name: /Continuar/ }).click(); await sleep(3000) }
console.log('now', page.url(), await page.locator('[aria-label^="Seleccionar sucursal"]').first().getAttribute('aria-label').catch(() => '?'))
console.log(log.join('\n'))
await S.close()
