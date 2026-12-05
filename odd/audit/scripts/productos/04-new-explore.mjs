import { withAdmin, go, shot, text, sleep } from './lib.mjs'

await withAdmin(async ({ page }) => {
  await go(page, '/pos/products')
  await page.getByRole('button', { name: 'Nuevo producto' }).click()
  await sleep(1200)
  console.log('URL after Nuevo producto', page.url())
  await shot(page, '04-new-entry')
  console.log((await text(page)).slice(300, 2500))
  await go(page, '/pos/products/new')
  await shot(page, '04-new-full', { full: true })
  console.log('=====NEW PAGE\n', (await text(page)).slice(250, 6000))
  const labels = await page.locator('label').allInnerTexts()
  console.log('LABELS', JSON.stringify(labels))
})
