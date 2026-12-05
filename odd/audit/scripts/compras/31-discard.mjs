import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text, controls }) => {
  const o = orderHelpers(page, settle)
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await o.newOrder()
  await o.meta({ note: 'Audit Orden 7 (para descartar)' })
  await o.save()
  await o.dlg().getByRole('button', { name: 'Más acciones de la orden' }).click(); await settle(page, 500)
  console.log('[more menu draft]', await controls(page, '[role=menu]'))
  await page.locator('[role=menu]').last().getByText(/Descartar/).click(); await settle(page, 800)
  await shot(page, '31-discard-dialog')
  console.log('[discard dlg]', (await text(page, '[role=alertdialog], [role=dialog] >> nth=-1')).replace(/\n/g, ' | '))
  console.log(await controls(page, '[role=alertdialog], [role=dialog] >> nth=-1'))
  await page.locator('[role=alertdialog], [role=dialog]').last().getByRole('button', { name: /descartar/i }).last().click(); await settle(page, 2000)
  console.log('[after]', (await text(page, 'main')).replace(/\n/g, ' | ').slice(0, 300))
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Audit Orden 7'); await settle(page, 1500)
  console.log('[search 7]', (await text(page, 'main')).replace(/\n/g, ' | ').slice(0, 300))
}
