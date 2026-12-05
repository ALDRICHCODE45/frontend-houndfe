import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text, controls }) => {
  const o = orderHelpers(page, settle)
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Audit Orden 3'); await settle(page, 1500)
  await page.getByRole('button', { name: /Acciones de la orden de Audit Proveedor 1/ }).first().click(); await settle(page, 600)
  console.log('[row menu draft]', await controls(page, '[role=menu]'))
  await shot(page, '21-row-menu-draft')
  await page.locator('[role=menu]').last().getByText(/Cancelar/).click(); await settle(page, 1200)
  await shot(page, '21-cancel-dialog')
  console.log('[cancel dlg]', (await text(page, '[role=alertdialog], [role=dialog] >> nth=-1')).replace(/\n/g, ' | '))
  console.log(await controls(page, '[role=alertdialog], [role=dialog] >> nth=-1'))
  await page.getByRole('button', { name: /Sí, cancelar/ }).click(); await settle(page, 2500)
  await shot(page, '21-cancelled', { fullPage: true })
  console.log('[after cancel]', (await text(page, 'body')).replace(/\n/g, ' | ').slice(-1500))
  // confirm D and then cancel it
}
