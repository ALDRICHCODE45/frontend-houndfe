import { session, userCreds, go, shot, text, sleep } from './lib.mjs'

const s = await session('gerente', userCreds('gerente'))
const { page, log } = s
try {
  await go(page, '/pos/ventas/nueva')
  await sleep(1000)
  await shot(page, '16-sale-start')
  const tabs = await page.locator('button:visible').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 50)).filter(Boolean))
  console.log('TABS', JSON.stringify(tabs.slice(0, 12)))
  const sInput = page.locator('input[placeholder="Nombre, SKU o código"]')
  await sInput.fill('AUDIT-PROD-1'); await sleep(2000)
  await page.getByRole('button', { name: /^Agregar$/ }).first().click(); await sleep(1500)
  await page.getByRole('button', { name: /^Audit Producto 1, 1 ×/ }).click(); await sleep(600)
  await page.getByRole('button', { name: 'Agregar uno' }).click(); await sleep(1500)
  await shot(page, '16-sale-cart')
  const t = await text(page)
  console.log('CART', t.slice(t.indexOf('Pedido'), t.indexOf('Pedido') + 400).replace(/\n/g, ' | '))
  await page.getByRole('button', { name: /^Cobrar/ }).first().click(); await sleep(1500)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.getByRole('button', { name: /^Efectivo/ }).first().click(); await sleep(800)
  await shot(page, '16-sale-pay')
  console.log('PAY', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 1500))
  const confirm = dlg.getByRole('button', { name: /^Confirmar cobro/ })
  console.log('confirm label', await confirm.innerText())
  await confirm.click(); await sleep(3500)
  await shot(page, '16-sale-done')
  console.log('DONE', page.url(), (await text(page)).slice(0, 600).replace(/\n/g, ' | '))
} catch (e) {
  console.log('ERROR', e.message.slice(0, 400)); await shot(page, '_error')
} finally {
  console.log(log.join('\n')); await s.close()
}
