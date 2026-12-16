// Reads only: C-202612-000017 (cancelled by a customer move) shows its cancelNote; the archived moved
// customer offers no store-credit writes. 4 variants.
import { open, BASE, shot, tag } from './lib.mjs'
const out = {}
for (const [width, height] of [[1440, 900], [390, 844]]) {
  for (const theme of ['light', 'dark']) {
    const { browser, page, errors } = await open({ width, height, theme })
    const res = page.waitForResponse((r) => r.url().includes(`/quotations/${process.env.Q}`) && r.request().method() === 'GET', { timeout: 15000 })
    await page.goto(`${BASE}/pos/cotizaciones/${process.env.Q}`, { waitUntil: 'networkidle' })
    const body = await (await res).json()
    await page.waitForTimeout(800)
    await page.getByTestId('cancel-reason-banner').scrollIntoViewIfNeeded().catch(() => {})
    await shot(page, `cancel-note-${tag(width, theme)}`)
    await page.goto(`${BASE}/pos/customers/${process.env.C}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    out[tag(width, theme)] = {
      apiCancelNote: body.cancelNote,
      banner: (await page.context().pages()[0].title()) && null,
      storeCreditAdjust: await page.getByTestId('customer-store-credit-adjust').count(),
      storeCreditCompact: await page.getByTestId('customer-store-credit-compact').count(),
      errors: errors.filter((e) => !e.includes('401')),
    }
    // Re-read the banner text from the quotation page captured above.
    await page.goto(`${BASE}/pos/cotizaciones/${process.env.Q}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(600)
    out[tag(width, theme)].banner = (await page.getByTestId('cancel-reason-banner').textContent().catch(() => null))?.replace(/\s+/g, ' ').trim()
    out[tag(width, theme)].overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    await browser.close()
  }
}
console.log(JSON.stringify(out, null, 1))
