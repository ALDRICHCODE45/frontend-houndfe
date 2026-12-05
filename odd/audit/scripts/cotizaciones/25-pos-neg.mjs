// POS negatives on the Audit draft: capacity (Peine ×5, cap 3) and promo scope (remove the customer).
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP } from './lib.mjs'

const DRAFT = fs.readFileSync(TMP + '/pos-draft.id', 'utf8').trim()
const STEP = process.argv[2] || 'cap'
const { browser, context, page } = await launch({ state: 'admin', log: false })
await ensureSession(page, context, adminCreds(), 'admin')
page.on('response', async r => {
  if (r.url().includes(':3003') && (r.status() >= 400 || (r.request().method() !== 'GET' && r.url().includes(DRAFT)))) {
    const b = await r.text().catch(() => '')
    console.log('[api]', r.request().method(), r.url().replace('http://localhost:3003', '').replace(DRAFT, 'DRAFT'), r.status(), r.status() >= 400 ? b.slice(0, 300) : '')
  }
})
await page.evaluate((id) => localStorage.setItem('pos:active-tab', id), DRAFT)
await page.goto(BASE + '/pos/ventas/nueva')
await settle(page, 3000)
async function dump(tag) {
  const drafts = (await apiGet(page, '/sales/drafts')).body
  const arr = Array.isArray(drafts) ? drafts : drafts.data || drafts.items || []
  const sale = arr.find(s => s.id === DRAFT)
  console.log(`[${tag}] customer=${sale.customer?.firstName ?? null} subtotal=${sale.subtotalCents} discount=${sale.discountCents} total=${sale.totalCents} order=${sale.appliedOrderPromotion?.discountTitle ?? null}`)
  for (const it of sale.items || []) console.log('   ', it.productName, 'x', it.quantity, 'unit', it.unitPriceCents, 'disc', it.discountAmountCents, 'promo', it.promotionId?.slice(0, 8), 'sub', it.subtotalCents)
  return sale
}
await dump('start')
if (STEP === 'cap') {
  const s = page.getByPlaceholder('Nombre, SKU o código').first()
  await s.fill('Peine Antipulgas')
  await settle(page, 1500)
  const card = page.locator('article, li, div').filter({ hasText: 'Peine Antipulgas Metálico' }).filter({ has: page.getByRole('button', { name: /Agregar/ }) }).last()
  for (let i = 0; i < 4; i++) { await card.getByRole('button', { name: /Agregar/ }).first().click(); await settle(page, 1500) }
  await s.fill('')
  await settle(page, 1500)
  await shot(page, 'pos-cap-peine-x5')
  await dump('peine x5 (cap 3)')
  const promo = (await apiGet(page, '/promotions/1ac3a0ef-4896-4437-b745-fe8bf4fc5e85')).body
  console.log('P1 cap', promo.maxProductUnits, 'consumed', promo.consumedProductUnits, 'remaining', promo.remainingProductUnits)
}
if (STEP === 'qty3') {
  const row = page.locator('text=Peine Antipulgas Metálico').first()
  const qtyBtn = page.getByRole('button', { name: /cantidad.*Peine|Peine.*cantidad/i }).first()
  console.log('qty buttons', JSON.stringify(await page.locator('button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label')).filter(a => a && /antidad|Peine/.test(a)))))
  await page.getByRole('button', { name: /^Peine Antipulgas Metálico, 5/ }).click()
  await settle(page, 1000)
  await shot(page, 'pos-qty-editor')
  const inp = page.getByLabel('Cantidad de Peine Antipulgas Metálico')
  console.log('qty inputs', await page.locator('input[type=number], input[inputmode=numeric]').count())
  await inp.fill('3')
  await inp.press('Enter')
  await settle(page, 2500)
  await dump('peine x3 (cap 3)')
}
if (STEP === 'readd') {
  await page.getByText('Asignar cliente', { exact: false }).first().click()
  await settle(page, 1200)
  const sheet = page.locator('[role=dialog]').last()
  await sheet.locator('input').first().fill('Audit Cliente')
  await settle(page, 1500)
  await sheet.getByText('Audit Cliente Cotizaciones 1').first().click()
  await settle(page, 2000)
  await page.keyboard.press('Escape')
  await settle(page, 1500)
  await shot(page, 'pos-readd-' + (process.argv[3] || 'x'))
  await dump('customer re-added ' + (process.argv[3] || ''))
}
if (STEP === 'nocustomer') {
  await page.getByRole('button', { name: /Quitar cliente/ }).first().click().catch(e => console.log('no quitar btn', e.message.slice(0, 80)))
  await settle(page, 2500)
  await shot(page, 'pos-no-customer')
  await dump('without customer')
}
await browser.close()
