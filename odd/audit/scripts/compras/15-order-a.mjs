import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text, controls }) => {
  const o = orderHelpers(page, settle)
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await o.newOrder()
  await o.supplier('Audit Proveedor 1')
  await o.meta({ location: 'Bodega trasera', note: 'Audit Orden 1 (para confirmar)' })
  await o.addLine({ product: 'Acondicionador de Agua 250 ml', qty: '10', cost: '70.50', tax: 'No incluye impuestos' })
  await o.addLine({ product: 'Peine Antipulgas Metálico', qty: '3', cost: '28.3333', tax: 'No incluye impuestos' })
  await shot(page, '15-order-a-before-save', { fullPage: true })
  console.log('[before save]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
  await o.save()
  await shot(page, '15-order-a-saved', { fullPage: true })
  console.log('[after save]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
  console.log(await controls(page, '[role=dialog]'))
}
