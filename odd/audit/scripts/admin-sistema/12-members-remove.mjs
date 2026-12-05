// Remove Audit Admin Cajero from Sucursal Norte (restores the user to Centro only).
import { launch, adminCreds, shot, BASE, apiGet, traceWrites } from './lib.mjs'

const { browser, page, log, asLogin } = await launch({ as: 'admin' })
traceWrites(page, /3003\/admin\/tenants/)
await asLogin(adminCreds())
const norte = (await apiGet(page, '/admin/tenants')).body.find((t) => t.slug === 'norte')
await page.goto(`${BASE}/admin/tenants/${norte.id}/members`); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1200)
console.log('row now:', (await page.locator('tbody tr', { hasText: 'Audit Admin Cajero' }).innerText()).replace(/\s+/g, ' '))
await page.locator('tbody tr', { hasText: 'Audit Admin Cajero' }).first().getByRole('button').last().click()
await page.getByRole('menuitem', { name: /Eliminar miembro/ }).click(); await page.waitForTimeout(600)
const c = page.locator('[role="dialog"], [role="alertdialog"]').last()
console.log('CONFIRM:', (await c.innerText()).replace(/\s+/g, ' '))
await shot(page, 't-members-remove-confirm', { fullPage: false })
await c.getByRole('button', { name: 'Eliminar' }).click(); await page.waitForTimeout(2500)
console.log('still there?', await page.locator('tbody tr', { hasText: 'Audit Admin Cajero' }).count(), await page.locator('[data-sonner-toast], li[role="status"]').allInnerTexts())
// mobile 390 of the members list
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(800)
await shot(page, 'm390-members', { fullPage: false })
await page.goto(BASE + '/admin/tenants'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1000)
await shot(page, 'm390-tenants', { fullPage: false })
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
