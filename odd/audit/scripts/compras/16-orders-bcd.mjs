import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text, controls }) => {
  const o = orderHelpers(page, settle)
  const close = async () => { await o.dlg().getByRole('button', { name: 'Cerrar' }).first().click(); await settle(page, 800) }
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  // B: incomplete
  await o.newOrder()
  await o.meta({ note: 'Audit Orden 2 (borrador incompleto)' })
  await o.addLine({ product: null, qty: '4' })
  await o.save()
  await shot(page, '16-order-b-saved', { fullPage: true })
  console.log('[B]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
  await close()
  // C: to cancel
  await o.newOrder()
  await o.supplier('Audit Proveedor 1')
  await o.meta({ note: 'Audit Orden 3 (para cancelar)' })
  await o.addLine({ product: 'Peine Antipulgas Metálico', qty: '5', cost: '30', tax: 'Incluye impuestos' })
  await o.save()
  console.log('[C]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 300))
  await close()
  // D: mixed tax basis
  await o.newOrder()
  await o.supplier('Audit Proveedor 1')
  await o.meta({ note: 'Audit Orden 4 (impuestos mixtos)' })
  await o.addLine({ product: 'Peine Antipulgas Metálico', qty: '2', cost: '100', tax: 'Incluye impuestos' })
  await o.addLine({ product: 'Acondicionador de Agua 250 ml', qty: '1', cost: '50', tax: 'No incluye impuestos' })
  await o.save()
  await shot(page, '16-order-d-saved', { fullPage: true })
  console.log('[D]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
  await close()
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Audit Orden'); await settle(page, 1500)
  await shot(page, '16-list-audit-orders')
  console.log('[list]', (await text(page, 'main')).replace(/\n/g, ' | '))
}
