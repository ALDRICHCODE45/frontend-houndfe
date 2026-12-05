export default async ({ page, BASE, settle, shot, text, controls }) => {
  await page.goto(BASE + '/procurement/suppliers')
  await settle(page, 2000)
  await shot(page, '01-suppliers-list')
  console.log('URL', page.url())
  console.log(await text(page, 'main'))
  console.log('--- controls\n' + await controls(page, 'main'))
  await page.goto(BASE + '/procurement/purchase-orders')
  await settle(page, 2000)
  await shot(page, '01-orders-list')
  console.log(await text(page, 'main'))
  console.log('--- controls\n' + await controls(page, 'main'))
}
