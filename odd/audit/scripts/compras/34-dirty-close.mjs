export default async ({ page, BASE, settle, shot, text, controls }) => {
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Audit Orden 5'); await settle(page, 1500)
  await page.locator('main').getByRole('button', { name: /Audit Proveedor/ }).first().click(); await settle(page, 1500)
  await page.locator('[role=dialog]').last().locator('textarea').fill('Audit Orden 5 (cambio sin guardar)')
  await page.locator('[role=dialog]').last().getByRole('button', { name: 'Cerrar' }).first().click(); await settle(page, 900)
  await shot(page, '34-order-dirty-close')
  console.log('dialogs', await page.locator('[role=dialog], [role=alertdialog]').count())
  console.log((await text(page, 'body')).replace(/\n/g, ' | ').slice(-600))
}
