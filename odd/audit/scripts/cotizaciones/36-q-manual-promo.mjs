// Quotation with the Audit customer: manual promo via «Agregar promoción», veto/unveto an automatic one, price list.
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP, scrollShots } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/cotizaciones/nueva')
await page.waitForURL(u => !u.pathname.endsWith('/nueva'), { timeout: 20000 }).catch(() => {})
await settle(page, 2000)
const QID = page.url().split('/').pop()
fs.writeFileSync(TMP + '/q6.id', QID)
await page.getByRole('button', { name: 'Cambiar cliente' }).click()
await settle(page, 1000)
const sh = page.locator('[role=dialog]').last()
await sh.locator('input').first().fill('Audit Cliente')
await settle(page, 1500)
await sh.getByText('Audit Cliente Cotizaciones 1').first().click()
await settle(page, 1500)
async function add(term, nameRe) {
  await page.getByRole('button', { name: 'Agregar producto' }).click()
  await settle(page, 1200)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.locator('input').first().fill(term)
  await settle(page, 1500)
  await dlg.getByText(nameRe).first().click()
  await settle(page, 1500)
}
await add('Whiskas Gato Adulto Atún', /Sobre Whiskas Gato Adulto Atún/)
await add('Peine Antipulgas', /Peine Antipulgas Metálico/)
await add('Plato de acero', /Plato de acero inoxidable/)
await add('Mini Hígado', /Premios de Entrenamiento Mini Hígado/)
await page.getByRole('button', { name: 'Incrementar' }).first().click()
await settle(page, 1500)
let q = (await apiGet(page, '/quotations/' + QID)).body
console.log('BEFORE manual', q.folio, 'sub', q.subtotalCents, 'disc', q.discountCents, 'total', q.totalCents)
for (const it of q.items) console.log('  ', it.productName, 'x', it.quantity, 'unit', it.unitPriceCents, 'disc', it.discountAmountCents, 'promo', it.promotionId?.slice(0, 8))
await page.getByText('Selecciona una promoción…').click()
await settle(page, 1000)
console.log('PROMO OPTIONS', (await page.locator('[role=listbox]').last().innerText()).replace(/\n+/g, ' | '))
await shot(page, 'q6-promo-options')
await page.getByRole('option', { name: /Audit Promo Manual 10% Whiskas/ }).click()
await settle(page, 2000)
q = (await apiGet(page, '/quotations/' + QID)).body
console.log('AFTER manual', 'sub', q.subtotalCents, 'disc', q.discountCents, 'total', q.totalCents, 'optedIn', JSON.stringify(q.optedInManualPromotionIds))
for (const it of q.items) console.log('  ', it.productName, 'x', it.quantity, 'unit', it.unitPriceCents, 'disc', it.discountAmountCents, 'promo', it.promotionId?.slice(0, 8))
await scrollShots(page, 'q6-with-manual', 3)
const t = await page.locator('body').innerText()
console.log('PROMO CARD', t.slice(t.indexOf('Promociones\n'), t.indexOf('Promociones\n') + 500).replace(/\n+/g, ' | '))
// veto the Peine automatic promo
const veto = page.getByRole('button', { name: /Vetar/ })
console.log('veto buttons', await veto.count())
if (await veto.count()) {
  await veto.first().click()
  await settle(page, 2000)
  q = (await apiGet(page, '/quotations/' + QID)).body
  console.log('AFTER veto', 'disc', q.discountCents, 'total', q.totalCents, 'vetoed', JSON.stringify(q.vetoedPromotionIds))
  const t2 = await page.locator('body').innerText()
  console.log('PROMO CARD after veto', t2.slice(t2.indexOf('Promociones\n'), t2.indexOf('Promociones\n') + 600).replace(/\n+/g, ' | '))
  await scrollShots(page, 'q6-after-veto', 3)
}
// price list options
await page.getByText('PUBLICO').first().click()
await settle(page, 800)
console.log('PRICE LISTS', (await page.locator('[role=listbox]').last().innerText().catch(() => 'none')).replace(/\n+/g, ' | '))
await page.keyboard.press('Escape')
await browser.close()
