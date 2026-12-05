import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text }) => {
  const o = orderHelpers(page, settle)
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await o.newOrder()
  await o.supplier('Audit Proveedor 3')
  await o.meta({ note: 'Audit Orden 6 (producto con pedido por reposición)' })
  await o.addLine({ product: 'Alimento Gato Senior 7 kg (demo reposición)', qty: '10', cost: '350', tax: 'Incluye impuestos' })
  await o.save()
  await o.dlg().getByRole('button', { name: 'Confirmar orden' }).click(); await settle(page, 1000)
  await page.getByRole('button', { name: 'Sí, confirmar' }).click(); await settle(page, 2500)
  await shot(page, '30-order6-confirmed', { fullPage: true })
  console.log((await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 600))
}
