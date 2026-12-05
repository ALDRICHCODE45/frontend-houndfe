// 390×844 pass over the main screens of the area (admin, Sucursal Centro).
import { session, launch, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const out = (...a) => console.log(...a)
// login page (no session)
{
  const { browser, page } = await launch({ width: 390, height: 844 })
  await page.goto(`${BASE}/login`); await page.waitForLoadState('networkidle'); await sleep(600)
  await shot(page, 'm-01-login')
  await browser.close()
}
const S = await session('admin', adminCreds(), 'Sucursal Centro', { width: 390, height: 844 })
const { page, log } = S
const overflow = async () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
for (const [id, path, full] of [
  ['m-02-dashboard', '/dashboard', true],
  ['m-03-colaboradores', '/admin/colaboradores', true],
  ['m-04-detalle', '/admin/colaboradores/baed6292-eb30-4cb6-8e55-f991fe0559bc', false],
  ['m-05-ausencias', '/admin/colaboradores/baed6292-eb30-4cb6-8e55-f991fe0559bc?tab=ausencias', true],
  ['m-06-docs-vencer', '/admin/colaboradores/documentos-vencer', true],
  ['m-07-aprobaciones', '/admin/colaboradores/aprobaciones-pendientes', true],
  ['m-08-perfil', '/perfil', true],
  ['m-09-404', '/no-existe-esta-ruta', false],
]) {
  await page.goto(`${BASE}${path}`); await page.waitForLoadState('networkidle'); await sleep(1500)
  out(id, 'overflow px:', await overflow())
  await shot(page, id, { full })
}
// mobile nav drawer
await page.goto(`${BASE}/dashboard`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.getByRole('button', { name: 'Abrir barra lateral' }).first().click().catch(() => {}); await sleep(800)
await shot(page, 'm-10-drawer')
await page.keyboard.press('Escape'); await sleep(400)
// palette on mobile
await page.getByRole('button', { name: 'Buscar' }).first().click().catch(() => {}); await sleep(900)
await shot(page, 'm-11-palette')
await page.keyboard.press('Escape'); await sleep(300)
// notifications
await page.getByRole('button', { name: /^Notificaciones/ }).click().catch(() => {}); await sleep(1200)
await shot(page, 'm-12-notifications')
await page.keyboard.press('Escape')
// new collaborator slideover
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(1000)
await page.getByRole('button', { name: /Nuevo colaborador/ }).first().click().catch(() => {}); await sleep(1000)
await shot(page, 'm-13-nuevo-colaborador')
out('LOG', log.join('\n'))
await S.close()
