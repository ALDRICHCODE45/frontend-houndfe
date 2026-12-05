// Read-only tour of every screen of the area as Super Admin: text dump + screenshot.
import { launch, adminCreds, shot, BASE, text } from './lib.mjs'

const ROUTES = [
  ['users', '/admin/users'],
  ['roles', '/admin/roles'],
  ['tenants', '/admin/tenants'],
  ['payment-details', '/admin/payment-details'],
  ['payment-methods', '/admin/payment-methods'],
  ['notifications', '/sistema/configuracion/notificaciones'],
  ['catalog-settings', '/system/catalog-settings'],
  ['pos-settings', '/sistema/punto-de-venta'],
]
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
for (const [id, r] of ROUTES) {
  await page.goto(BASE + r)
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(1200)
  console.log(`\n===== ${id} ${page.url()}\n` + (await text(page)).slice(0, 3500))
  await shot(page, `e-${id}`)
}
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
