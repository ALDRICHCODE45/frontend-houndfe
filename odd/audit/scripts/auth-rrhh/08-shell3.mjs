import { launch, shot, BASE, text, sleep, PRIV } from './lib.mjs'

const { browser, context, page, log } = await launch({ state: `${PRIV}/admin-centro-state.json` })
const out = (...a) => console.log(...a)
await page.goto(`${BASE}/dashboard`)
await page.waitForLoadState('networkidle'); await sleep(800)

// Notifications
await page.getByRole('button', { name: /^Notificaciones/ }).click(); await sleep(1500)
await shot(page, 'notif-01-open')
const dlgs = page.locator('[role=dialog], [data-state=open][role=menu], [data-reka-popper-content-wrapper]')
out('NOTIF PANEL:', (await dlgs.last().innerText().catch(() => '?')).slice(0, 1500))
await page.keyboard.press('Escape'); await sleep(400)

// Theme
await page.getByRole('button', { name: 'Cambiar a modo oscuro' }).click(); await sleep(800)
out('html class', await page.evaluate(() => document.documentElement.className))
await shot(page, 'theme-01-dark-dashboard', { full: true })
await page.reload(); await page.waitForLoadState('networkidle'); await sleep(800)
out('html class after reload', await page.evaluate(() => document.documentElement.className))
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(1200)
await shot(page, 'theme-02-dark-colaboradores')
await page.goto(`${BASE}/perfil`); await page.waitForLoadState('networkidle'); await sleep(1200)
await shot(page, 'theme-03-dark-perfil', { full: true })
await page.getByRole('button', { name: /Cambiar a modo claro/ }).click(); await sleep(500)
out('html class after toggle back', await page.evaluate(() => document.documentElement.className))

// Sidebar collapse
await page.goto(`${BASE}/dashboard`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.getByRole('button', { name: 'Colapsar barra lateral' }).first().click(); await sleep(800)
await shot(page, 'shell-02-collapsed')
await page.reload(); await page.waitForLoadState('networkidle'); await sleep(800)
await shot(page, 'shell-03-collapsed-after-reload')
out('expand present after reload', await page.getByRole('button', { name: 'Expandir barra lateral' }).count())
await page.getByRole('button', { name: 'Expandir barra lateral' }).first().click().catch(() => {}); await sleep(600)

// User menu
await page.getByRole('button', { name: 'Abrir menú de usuario' }).first().click(); await sleep(700)
await shot(page, 'shell-04-user-menu')
out('USER MENU:', (await page.getByRole('menu').innerText().catch(() => '?')))
await page.keyboard.press('Escape'); await sleep(300)
// Branch switcher
await page.getByRole('button', { name: /Seleccionar sucursal/ }).click(); await sleep(700)
await shot(page, 'shell-05-branch-menu')
out('BRANCH MENU:', (await page.getByRole('menu').innerText().catch(() => (page.locator('[role=listbox]').innerText().catch(() => '?')))))
await page.keyboard.press('Escape')
// Sidebar badges meaning
const pos = page.getByRole('button', { name: /^POS/ })
out('POS badge title', await pos.evaluate((b) => b.innerHTML.match(/title="[^"]*"|aria-label="[^"]*"/g)))
await pos.click(); await sleep(500)
await shot(page, 'shell-06-pos-group')
out('LOG', log.join('\n'))
await browser.close()
