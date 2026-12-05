export default async ({ page, BASE, settle, shot, text, controls }) => {
  console.log('landing', page.url())
  await shot(page, '08-total-landing')
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByRole('button', { name: 'Nueva orden' }).click(); await settle(page, 1500)
  console.log('url', page.url())
  await shot(page, '08-order-new', { fullPage: true })
  console.log(await text(page, 'main'))
  console.log('--- controls\n' + await controls(page, 'main'))
  console.log('dialogs', await page.locator('[role=dialog]').count())
  if (await page.locator('[role=dialog]').count()) { console.log(await text(page, '[role=dialog]')); console.log(await controls(page, '[role=dialog]')) }
}
