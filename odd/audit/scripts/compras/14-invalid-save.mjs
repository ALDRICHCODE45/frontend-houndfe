import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text }) => {
  const o = orderHelpers(page, settle)
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await o.newOrder()
  await o.supplier('Audit Proveedor 1')
  await o.meta({ note: 'Audit Orden inválida (prueba de validación)' })
  await o.addLine({ product: 'Peine Antipulgas Metálico', qty: '-3', cost: 'abc' })
  await o.addLine({ product: 'Acondicionador de Agua 250 ml', qty: '2.5', cost: '-10' })
  await shot(page, '14-invalid-before-save')
  await o.save()
  await shot(page, '14-invalid-after-save', { fullPage: true })
  console.log((await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
}
