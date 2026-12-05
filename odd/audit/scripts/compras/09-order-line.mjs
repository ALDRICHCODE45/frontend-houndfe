export default async ({ page, BASE, settle, shot, text, controls }) => {
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByRole('button', { name: 'Nueva orden' }).click(); await settle(page, 1200)
  const dlg = page.locator('[role=dialog]').last()
  // supplier select options
  await dlg.getByRole('combobox').first().click().catch(async () => dlg.getByText('Sin proveedor').first().click())
  await settle(page, 800)
  await shot(page, '09-supplier-picker')
  console.log('[supplier options]', (await page.locator('[role=option]').allInnerTexts()).join(' | '))
  await page.keyboard.press('Escape'); await settle(page, 300)
  await dlg.getByRole('button', { name: 'Agregar renglón' }).click(); await settle(page, 1200)
  await shot(page, '09-line-added')
  console.log(await text(page, '[role=dialog]'))
  console.log('--- controls\n' + await controls(page, '[role=dialog]'))
  console.log('dialogs', await page.locator('[role=dialog]').count())
}
