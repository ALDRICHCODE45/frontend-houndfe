// Reads only: the Norte record of a moved customer after the fix, 4 variants.
import { open, BASE, shot, tag } from './lib.mjs'
const out = {}
for (const [width, height] of [[1440, 900], [390, 844]]) {
  for (const theme of ['light', 'dark']) {
    const { browser, page, errors } = await open({ width, height, theme, tenant: 'Sucursal Norte' })
    await page.goto(`${BASE}/pos/customers/${process.env.N1}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(1200)
    await page.getByTestId('customer-linked-sales').scrollIntoViewIfNeeded()
    out[tag(width, theme) + '-moreButton'] = await page.getByTestId('customer-linked-sales-more').count()
    await shot(page, `${process.env.NAME ?? 'norte-moved-from-fixed'}-${tag(width, theme)}`)
    out[tag(width, theme)] = { card: (await page.getByTestId('customer-linked-sales').textContent())?.replace(/\s+/g, ' '), overflow: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), errors: errors.filter((e) => !e.includes('404')) }
    await browser.close()
  }
}
console.log(JSON.stringify(out, null, 1))
