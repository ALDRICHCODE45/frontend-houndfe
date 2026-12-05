// As Audit Gerente Cotizaciones: try to add an out-of-stock product to his own open draft; is a backorder offered?
import fs from 'node:fs'
import { launch, ensureSession, shot, settle, BASE, TMP } from './lib.mjs'

const u = JSON.parse(fs.readFileSync(TMP + '/users.json', 'utf8')).manager
const { browser, context, page } = await launch({ state: 'manager' })
await ensureSession(page, context, { email: u.email, password: u.password }, 'manager')
await page.evaluate(() => localStorage.setItem('pos:active-tab', '64d2433e-80f8-4ba7-9771-4d8be806a9d8'))
await page.goto(BASE + '/pos/ventas/nueva')
await settle(page, 3000)
const s = page.getByPlaceholder('Nombre, SKU o código').first()
await s.fill('Felix')
await settle(page, 1500)
await shot(page, 'oos-card')
const card = page.locator('article, li, div').filter({ hasText: 'Croqueta Felix para gato Carne 1.3 kg' }).filter({ has: page.getByRole('button') }).last()
console.log('CARD', (await card.innerText()).replace(/\n+/g, ' | '))
const add = card.getByRole('button', { name: /Agregar/ }).first()
console.log('add enabled', await add.isEnabled().catch(() => 'none'))
if (await add.isEnabled().catch(() => false)) {
  await add.click()
  await settle(page, 2000)
  const toasts = await page.locator('li[role=status], [role=status], [role=alert]').allInnerTexts()
  console.log('TOASTS', JSON.stringify(toasts).slice(0, 500))
  await shot(page, 'oos-after-add')
}
await browser.close()
