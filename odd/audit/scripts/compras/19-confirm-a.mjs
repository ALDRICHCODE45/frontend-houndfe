import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text, controls }) => {
  const o = orderHelpers(page, settle)
  const openOrder = async (note) => {
    await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
    await page.getByPlaceholder('Buscar por proveedor o nota...').fill(note); await settle(page, 1500)
    await page.locator('main').getByRole('button', { name: /Sin proveedor|Audit Proveedor/ }).first().click(); await settle(page, 1500)
  }
  // finish B
  await openOrder('Audit Orden 2')
  await o.dlg().getByRole('button', { name: /Editar renglón 1/ }).click(); await settle(page, 700)
  if (!(await o.dlg().getByPlaceholder('0.00').count())) { await o.dlg().getByRole('button', { name: /Editar renglón 1/ }).click(); await settle(page, 700) }
  const inputs = o.dlg().locator('input[type=text]'); const n = await inputs.count()
  await inputs.nth(n - 2).fill('4')
  await o.dlg().getByRole('button', { name: 'Listo' }).last().click(); await settle(page, 400)
  await o.save()
  console.log('[B]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 400))
  // Confirm A
  await openOrder('Audit Orden 1')
  // unsaved change -> is confirm blocked?
  await o.meta({ location: 'Bodega trasera (cambio sin guardar)' }); await settle(page, 400)
  console.log('[confirm with unsaved] disabled?', await o.dlg().getByRole('button', { name: 'Confirmar orden' }).isDisabled(), 'title', await o.dlg().getByRole('button', { name: 'Confirmar orden' }).getAttribute('title'))
  await shot(page, '19-confirm-unsaved')
  await o.meta({ location: 'Bodega trasera' }); await settle(page, 400)
  console.log('[confirm after revert] disabled?', await o.dlg().getByRole('button', { name: 'Confirmar orden' }).isDisabled())
  await o.dlg().getByRole('button', { name: 'Confirmar orden' }).click(); await settle(page, 1000)
  await shot(page, '19-confirm-dialog')
  const dlgs = page.locator('[role=dialog], [role=alertdialog]')
  console.log('[confirm dialog]', (await text(page, '[role=alertdialog], [role=dialog] >> nth=-1')).replace(/\n/g, ' | '))
  console.log(await controls(page, '[role=alertdialog], [role=dialog] >> nth=-1'))
}
