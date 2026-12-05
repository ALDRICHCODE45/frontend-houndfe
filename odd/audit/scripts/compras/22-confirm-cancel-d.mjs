import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text, controls }) => {
  const o = orderHelpers(page, settle)
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Audit Orden 4'); await settle(page, 1500)
  // confirm from the row menu
  await page.getByRole('button', { name: /Acciones de la orden de Audit Proveedor 1/ }).first().click(); await settle(page, 600)
  await page.locator('[role=menu]').last().getByText('Confirmar…').click(); await settle(page, 1500)
  await shot(page, '22-confirm-from-row')
  await page.getByRole('button', { name: 'Sí, confirmar' }).click(); await settle(page, 2500)
  console.log('[confirmed D]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 600))
  await o.dlg().getByRole('button', { name: 'Más acciones de la orden' }).click(); await settle(page, 500)
  await page.locator('[role=menu]').last().getByText(/Cancelar orden/).click(); await settle(page, 1200)
  console.log('[cancel dlg]', (await text(page, '[role=alertdialog], [role=dialog] >> nth=-1')).replace(/\n/g, ' | '))
  await page.getByRole('button', { name: /Sí, cancelar/ }).click(); await settle(page, 2500)
  await shot(page, '22-confirmed-then-cancelled', { fullPage: true })
  console.log('[after cancel D]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
  await page.keyboard.press('Escape'); await settle(page, 800)
  console.log('[list]', (await text(page, 'main')).replace(/\n/g, ' | '))
}
