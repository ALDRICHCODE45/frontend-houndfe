import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text, controls }) => {
  const o = orderHelpers(page, settle)
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Audit Orden 2'); await settle(page, 1500)
  await page.locator('main').getByRole('button', { name: /Sin proveedor|Audit Proveedor/ }).first().click(); await settle(page, 1500)
  await o.dlg().getByRole('button', { name: 'Más acciones del renglón 1' }).click(); await settle(page, 600)
  console.log('[line menu]', await controls(page, '[role=menu]'))
  await shot(page, '18-line-menu')
  const item = page.locator('[role=menu]').last().getByText(/producto/i).first()
  await item.click(); await settle(page, 800)
  await o.dlg().getByRole('button', { name: 'Show popup' }).last().click(); await settle(page, 800)
  await page.getByPlaceholder('Buscar producto...').fill('Peine'); await settle(page, 1200)
  await page.getByRole('option', { name: /Peine Antipulgas/ }).first().click(); await settle(page, 800)
  // open line editor
  await o.dlg().getByRole('button', { name: /Editar renglón 1/ }).click(); await settle(page, 700)
  console.log(await controls(page, '[role=dialog]'))
  if (!(await o.dlg().getByPlaceholder('0.00').count())) { await o.dlg().getByRole('button', { name: /Editar renglón 1/ }).click(); await settle(page, 700) }
  const cost = o.dlg().getByPlaceholder('0.00').last()
  await cost.fill('29.90')
  await o.dlg().getByRole('button', { name: 'Impuestos' }).last().click(); await settle(page, 400)
  await page.getByRole('option', { name: 'No incluye impuestos' }).click(); await settle(page, 300)
  await o.dlg().getByRole('button', { name: 'Listo' }).last().click(); await settle(page, 400)
  await o.save()
  await shot(page, '18-order-b-fixed', { fullPage: true })
  console.log('[B fixed]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
}
