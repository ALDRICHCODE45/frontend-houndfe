export default async ({ page, BASE, settle, shot, text, controls }) => {
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByRole('button', { name: 'Nueva orden' }).click(); await settle(page, 1200)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.getByRole('button', { name: 'Agregar renglón' }).click(); await settle(page, 800)
  await dlg.getByRole('button', { name: 'Show popup' }).nth(1).click(); await settle(page, 800)
  await page.getByPlaceholder('Buscar producto...').fill('Acondicionador'); await settle(page, 1200)
  await page.getByRole('option', { name: /Acondicionador de Agua 250 ml/ }).first().click(); await settle(page, 1200)
  await shot(page, '12-line-fields', { fullPage: true })
  console.log(await text(page, '[role=dialog]'))
  console.log('--- controls\n' + await controls(page, '[role=dialog]'))
}
