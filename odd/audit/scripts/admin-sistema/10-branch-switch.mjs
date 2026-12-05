// Switch Super Admin to «Audit Sucursal» from the sidebar and look at what a brand-new branch has.
// Storage state is NOT saved here, so the shared admin session stays on Sucursal Centro.
import { launch, adminCreds, shot, BASE, apiGet, traceWrites } from './lib.mjs'

const { browser, page, log, asLogin } = await launch({ as: 'admin' })
traceWrites(page, /3003\/admin\/roles/)
await asLogin(adminCreds())
await page.goto(BASE + '/dashboard'); await page.waitForLoadState('networkidle')
await page.getByRole('button', { name: /Sucursal Centro/ }).first().click()
await page.waitForTimeout(800)
console.log('SWITCHER:', (await page.locator('[role="menu"], [role="listbox"], [role="dialog"]').last().innerText()).replace(/\s+/g, ' '))
await shot(page, 's-switcher-open', { fullPage: false })
await page.getByText('Audit Sucursal', { exact: true }).first().click()
await page.waitForTimeout(3000)
await page.waitForLoadState('networkidle')
console.log('after switch url', page.url(), 'LS', await page.evaluate(() => localStorage.getItem('hound.auth.currentTenant')))
await shot(page, 's-after-switch', { fullPage: false })
for (const [id, r] of [['dashboard', '/dashboard'], ['roles', '/admin/roles'], ['users', '/admin/users'], ['pm', '/admin/payment-methods'], ['pd', '/admin/payment-details'], ['pos', '/sistema/punto-de-venta'], ['catalog', '/system/catalog-settings'], ['notif', '/sistema/configuracion/notificaciones'], ['products', '/pos/products'], ['nueva', '/pos/ventas/nueva']]) {
  await page.goto(BASE + r); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1500)
  const t = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  console.log(`\n## ${id}:`, t.slice(t.indexOf('Super Admin') + 11, t.indexOf('Super Admin') + 900))
  await shot(page, `s-audit-${id}`, { fullPage: false })
}
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
