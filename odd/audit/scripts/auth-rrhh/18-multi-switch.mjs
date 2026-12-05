import { session, shot, BASE, text, sleep, userCreds } from './lib.mjs'

const S = await session('multi', userCreds('multi'), 'Sucursal Norte')
const { page, log } = S
const out = (...a) => console.log(...a)
await page.goto(`${BASE}/pos/ventas`); await page.waitForLoadState('networkidle'); await sleep(1000)
out('branch btn', await page.locator('[aria-label^="Seleccionar sucursal"]').first().getAttribute('aria-label'))
out('SIDEBAR:', (await page.locator('nav').first().innerText()).replace(/\n+/g, ' | '))
await page.locator('[aria-label^="Seleccionar sucursal"]').first().click(); await sleep(700)
out('BRANCH MENU:', await page.getByRole('menu').innerText().catch(() => '?'))
await shot(page, 'multi-05-branch-menu')
await page.getByRole('menuitem', { name: /Sucursal Centro/ }).click().catch((e) => out('no menuitem', e.message.slice(0, 80))); await sleep(2500)
out('after switch ->', page.url(), await page.locator('[aria-label^="Seleccionar sucursal"]').first().getAttribute('aria-label'))
await shot(page, 'multi-06-after-switch')
// keyboard shortcut S+1 from search palette
await page.keyboard.press('Control+k'); await sleep(800)
out('PALETTE (manager):', (await page.getByRole('dialog').last().innerText()).slice(0, 1200))
await shot(page, 'search-08-manager-palette')
await page.keyboard.press('Escape')
// colaboradores visible for Manager
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(1000)
out('colab url', page.url())
await page.goto(`${BASE}/admin/colaboradores/aprobaciones-pendientes`); await page.waitForLoadState('networkidle'); await sleep(1000)
out('aprob text', (await text(page)).split('Audit Multi').pop().slice(0, 600))
await shot(page, 'multi-07-aprobaciones')
// perfil + PIN
await page.goto(`${BASE}/perfil`); await page.waitForLoadState('networkidle'); await sleep(1000)
await shot(page, 'multi-08-perfil', { full: true })
out('PERFIL', (await text(page)).split('Mi perfil').slice(1).join(' ').slice(0, 900))
out('LOG', log.join('\n'))
await S.close()
