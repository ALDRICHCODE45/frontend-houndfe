export default async ({ page, BASE, settle, shot, text }) => {
  const flat = async (s) => (await text(page, s)).replace(/\n/g, ' | ')
  await page.goto(BASE + '/procurement/suppliers'); await settle(page, 1500)
  await page.getByPlaceholder('Buscar proveedor...').fill('Audit Proveedor 1'); await settle(page, 1200)
  await page.getByRole('button', { name: 'Audit Proveedor 1' }).first().click(); await settle(page, 800)
  await page.locator('[role=dialog]').last().locator('input[name=displayName]').fill('Audit Proveedor 1 Renombrado')
  await page.locator('[role=dialog]').last().getByRole('button', { name: 'Guardar cambios' }).click(); await settle(page, 1500)
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Audit Orden'); await settle(page, 1500)
  await shot(page, '26-list-after-rename')
  console.log('[list]', await flat('main'))
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Renombrado'); await settle(page, 1500)
  console.log('[search new name]', await flat('main'))
}
