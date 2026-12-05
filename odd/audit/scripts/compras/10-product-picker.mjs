export default async ({ page, BASE, settle, shot, text, controls }) => {
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByRole('button', { name: 'Nueva orden' }).click(); await settle(page, 1200)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.getByRole('button', { name: 'Agregar renglón' }).click(); await settle(page, 800)
  await dlg.getByRole('button', { name: 'Show popup' }).nth(1).click(); await settle(page, 1200)
  await shot(page, '10-product-picker')
  console.log('[options]', (await page.locator('[role=option]').allInnerTexts()).slice(0, 40).join(' || '))
  console.log(await controls(page, 'body').then(s => s.split('\n').filter(l => /input|option/.test(l)).slice(0, 15).join('\n')))
}
