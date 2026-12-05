// Edits «Audit Multirol» to hold two roles (Vendedor + repartidor) if the UI allows it.
import { launch, login, adminCreds, shot, settle, BASE } from './lib.mjs'

const { browser, page } = await launch({ creds: adminCreds() })
await login(page, adminCreds())
await page.goto(BASE + '/admin/users')
await settle(page, 2000)
const row = page.locator('tbody tr', { hasText: 'audit-roles-6' })
await row.locator('td').last().locator('button').click()
await page.waitForTimeout(500)
console.log('row menu:', (await page.locator('[role=menu]').innerText()).replace(/\n/g, ' | '))
await page.getByRole('menuitem', { name: 'Editar' }).click()
await settle(page, 1500)
const dlg = page.locator('[role=dialog]').last()
console.log('--- edit dialog ---\n' + await dlg.innerText())
await shot(page, 'user-edit-form')
const roleBtn = dlg.locator('button', { hasText: 'Vendedor' }).first()
for (let k = 0; k < 3; k++) {
  await roleBtn.click()
  if (await page.locator('[role=option]').first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false)) break
}
await page.locator('[role=option]', { hasText: /^repartidor$/ }).first().click()
await page.waitForTimeout(500)
await page.keyboard.press('Escape').catch(() => {})
await page.waitForTimeout(300)
const d2 = page.locator('[role=dialog]').last()
console.log('--- after selecting 2nd role ---\n' + await d2.innerText())
await shot(page, 'user-edit-multirole')
await d2.locator('button[type=submit]').click()
await page.waitForTimeout(1500)
await shot(page, 'user-edit-multirole-saved')
await settle(page, 1000)
console.log((await page.locator('tbody tr', { hasText: 'audit-roles-6' }).innerText()).replace(/\s+/g, ' '))
await browser.close()
