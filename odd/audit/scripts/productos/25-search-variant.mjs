import { withAdmin, go, shot, text, sleep } from './lib.mjs'

await withAdmin(async ({ page }) => {
  for (const q of ['AUDIT-PROD-4-CH', 'Audit Producto 4', '7509990000011']) {
    await go(page, `/pos/products?q=${encodeURIComponent(q)}`)
    await sleep(1200)
    console.log(q, '->', (await page.locator('tbody tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')))
  }
  await shot(page, '25-search-variant-sku')
  await go(page, '/pos/products?q=AUDIT-PROD-4-CH')
  await sleep(1200)
  await shot(page, '25-search-variant-sku')
})
