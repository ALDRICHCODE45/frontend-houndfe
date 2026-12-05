import { withAdmin, go, shot, text, sleep } from './lib.mjs'

await withAdmin(async ({ page }) => {
  await go(page, '/pos/products')
  await shot(page, '03-list-390')
  const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  console.log('overflow', ov)
  await shot(page, '03-list-390-full', { full: true })
  await page.getByText('10 por página').scrollIntoViewIfNeeded().catch(() => {})
  await shot(page, '03-list-390-bottom')
}, { width: 390, height: 844 })

await withAdmin(async ({ page }) => {
  await go(page, '/pos/products')
  await shot(page, '03-list-dark')
}, { dark: true })
