// As Cashier (read:Promotion only): press «Guardar cambios» on the Audit promo edit form, unchanged.
import fs from 'node:fs'
import { launch, ensureSession, shot, settle, BASE, TMP } from './lib.mjs'

const u = JSON.parse(fs.readFileSync(TMP + '/users.json', 'utf8')).cashier
const { browser, context, page } = await launch({ state: 'cashier' })
await ensureSession(page, context, { email: u.email, password: u.password }, 'cashier')
await page.goto(BASE + '/pos/promociones/1ac3a0ef-4896-4437-b745-fe8bf4fc5e85')
await settle(page, 2500)
await page.getByRole('button', { name: 'Guardar cambios' }).click()
await settle(page, 2500)
await shot(page, 'perm-cashier-promo-save')
console.log('URL', page.url())
const toasts = await page.locator('[role=status], li[role=status], [data-sonner-toast]').allInnerTexts()
console.log('TOASTS', JSON.stringify(toasts))
await browser.close()
