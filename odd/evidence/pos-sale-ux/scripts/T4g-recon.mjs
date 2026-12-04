// T4g recon: what is on screen before the live walk (tabs, header, catalog filters). Read-only.
import { launch, login, shot, VIEWPORTS } from './T4g-lib.mjs'

const browser = await launch()
const out = {}
try {
  const { ctx, page } = await login(browser, VIEWPORTS['1366x768'])
  await page.waitForSelector('[data-testid="draft-tabs"]', { timeout: 15000 })
  out.url = page.url()
  out.tabs = await page.locator('[data-testid="draft-tabs"] [data-testid^="tab-"][data-sales-pos-state]').evaluateAll((els) =>
    els.map((e) => `${e.getAttribute('data-testid')}=${e.innerText.replace(/\s+/g, ' ').trim()}`),
  )
  out.header = await page.locator('[data-testid="cart-header"]').first().innerText().catch(() => null)
  out.filters = await page.locator('[data-testid="catalog-filters-desktop"]').innerText().catch(() => null)
  out.resultsHead = await page.locator('.sales-pos-catalog-shell').first().innerText().then((t) => t.slice(0, 300)).catch(() => null)
  await shot(page, 'recon-1366x768')
  await ctx.close()
} finally {
  await browser.close()
  console.log(JSON.stringify(out, null, 2))
}
