// Read-only: public catalog of Centro and of the new Audit Sucursal (unpublished), plus catalog settings screen controls.
import { launch, shot, BASE } from './lib.mjs'

const { browser, page, log } = await launch({})
for (const slug of ['centro', 'audit-sucursal', 'norte']) {
  await page.goto(`${BASE}/catalogo/${slug}`); await page.waitForLoadState('networkidle'); await page.waitForTimeout(2500)
  const t = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  console.log(`\n## /catalogo/${slug}:`, t.slice(0, 1500))
  await shot(page, `c-public-${slug}`, { fullPage: false })
}
await page.goto(`${BASE}/catalogo/centro`); await page.waitForLoadState('networkidle'); await page.waitForTimeout(2000)
const s = page.getByPlaceholder(/Buscar/).first()
if (await s.count()) { await s.fill('Acondicionador'); await page.waitForTimeout(2000) }
console.log('\nSEARCH Acondicionador:', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 1200))
await shot(page, 'c-public-centro-acond', { fullPage: false })
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
