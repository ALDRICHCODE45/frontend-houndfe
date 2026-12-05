import { orderHelpers } from './orderlib.mjs'
export default async ({ page, context, BASE, settle, shot, text, controls }) => {
  const open = async (p, note) => {
    await p.goto(BASE + '/procurement/purchase-orders'); await settle(p, 1500)
    await p.getByPlaceholder('Buscar por proveedor o nota...').fill(note); await settle(p, 1500)
    await p.locator('main').getByRole('button', { name: /Sin proveedor|Audit Proveedor/ }).first().click(); await settle(p, 1500)
  }
  const p2 = await context.newPage()
  await open(page, 'Audit Orden 2')
  await open(p2, 'Audit Orden 2')
  const o = orderHelpers(page, settle), o2 = orderHelpers(p2, settle)
  console.log('[opened]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 300))
  // tab1: set supplier + fix line
  await o.supplier('Audit Proveedor 1')
  await o.dlg().getByRole('button', { name: /Editar renglón 1/ }).click(); await settle(page, 700)
  console.log(await controls(page, '[role=dialog]'))
  await shot(page, '17-edit-line-open', { fullPage: true })
  // change product on the line
  const cp = o.dlg().getByRole('button', { name: /Cambiar producto|Seleccionar producto|Show popup/ }).last()
  await cp.click(); await settle(page, 700)
  if (await page.getByPlaceholder('Buscar producto...').count()) {
    await page.getByPlaceholder('Buscar producto...').fill('Peine'); await settle(page, 1200)
    await page.getByRole('option', { name: /Peine Antipulgas/ }).first().click(); await settle(page, 800)
  }
  const inputs = o.dlg().locator('input[type=text]'); const n = await inputs.count()
  await inputs.nth(n - 1).fill('29.90')
  await o.dlg().getByRole('button', { name: 'Impuestos' }).last().click(); await settle(page, 400)
  await page.getByRole('option', { name: 'No incluye impuestos' }).click(); await settle(page, 300)
  await o.dlg().getByRole('button', { name: 'Listo' }).last().click(); await settle(page, 400)
  await o.save()
  await shot(page, '17-order-b-edited', { fullPage: true })
  console.log('[B edited]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
  // tab2: stale edit
  await o2.meta({ note: 'Audit Orden 2 (edición desde otra pestaña)' })
  await o2.save()
  await shot(p2, '17-order-b-conflict', { fullPage: true })
  console.log('[tab2 conflict]', (await text(p2, '[role=dialog]')).replace(/\n/g, ' | '))
  console.log(await controls(p2, '[role=dialog]'))
}
