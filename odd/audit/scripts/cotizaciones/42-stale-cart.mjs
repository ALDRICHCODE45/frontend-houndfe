// Manager's own draft: Audit customer + Peine (P1 applies). Step "after": reload after P1 was rescheduled → screenshot.
import fs from 'node:fs'
import { launch, ensureSession, shot, settle, BASE, TMP, apiGet } from './lib.mjs'

const [STEP = 'setup'] = process.argv.slice(2)
const DRAFT = '64d2433e-80f8-4ba7-9771-4d8be806a9d8'
const u = JSON.parse(fs.readFileSync(TMP + '/users.json', 'utf8')).manager
const { browser, context, page } = await launch({ state: 'manager', log: false })
await ensureSession(page, context, { email: u.email, password: u.password }, 'manager')
await page.evaluate((id) => localStorage.setItem('pos:active-tab', id), DRAFT)
await page.goto(BASE + '/pos/ventas/nueva')
await settle(page, 3000)
if (STEP === 'setup') {
  await page.getByText('Asignar cliente', { exact: false }).first().click()
  await settle(page, 1200)
  const sheet = page.locator('[role=dialog]').last()
  await sheet.locator('input').first().fill('Audit Cliente')
  await settle(page, 1500)
  await sheet.getByText('Audit Cliente Cotizaciones 1').first().click()
  await settle(page, 2000)
  await page.keyboard.press('Escape')
  const s = page.getByPlaceholder('Nombre, SKU o código').first()
  await s.fill('Peine Antipulgas')
  await settle(page, 1500)
  const card = page.locator('article, li, div').filter({ hasText: 'Peine Antipulgas Metálico' }).filter({ has: page.getByRole('button', { name: /Agregar/ }) }).last()
  await card.getByRole('button', { name: /Agregar/ }).first().click()
  await settle(page, 2000)
  await s.fill('')
}
await settle(page, 1500)
await shot(page, 'stale-cart-' + STEP)
const drafts = (await apiGet(page, '/sales/drafts')).body
const sale = (Array.isArray(drafts) ? drafts : drafts.data || []).find(x => x.id === DRAFT)
const p1 = (await apiGet(page, '/promotions/1ac3a0ef-4896-4437-b745-fe8bf4fc5e85')).body
console.log(STEP, 'P1 status', p1.status, '| sale total', sale.totalCents, 'discount', sale.discountCents)
for (const it of sale.items) console.log('  ', it.productName, 'x', it.quantity, 'unit', it.unitPriceCents, 'promo', it.promotionId?.slice(0, 8))
await browser.close()
