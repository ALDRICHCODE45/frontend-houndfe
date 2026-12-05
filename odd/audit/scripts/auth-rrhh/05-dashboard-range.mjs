import { launch, shot, BASE, text, sleep, PRIV } from './lib.mjs'

const { browser, page, log } = await launch({ state: `${PRIV}/admin-centro-state.json` })
const out = (...a) => console.log(...a)
const reqs = []
page.on('request', (r) => { if (r.url().includes('/analytics/')) reqs.push(r.url().replace('http://localhost:3003', '')) })
await page.goto(`${BASE}/dashboard`)
await page.waitForLoadState('networkidle'); await sleep(800)
await page.getByRole('button', { name: 'Personalizar periodo' }).click()
await sleep(500)
// open the "Hasta" calendar
await page.getByTestId('branch-summary-to').locator('[data-segment="day"]').click()
await sleep(500)
const cal = page.getByTestId('branch-summary-to-calendar')
out('to-cal visible', await cal.isVisible().catch(() => false))
reqs.length = 0
await cal.getByRole('button', { name: /^1$/ }).first().click().catch(async () => {
  await cal.locator('[data-reka-calendar-cell-trigger]', { hasText: /^1$/ }).first().click()
})
await sleep(1500)
await shot(page, 'dash-08-to-equals-from')
out('reqs', reqs)
out('validation', await page.getByTestId('branch-summary-validation').innerText().catch(() => 'none'))
out('meta', await page.locator('.dashboard-period-meta').innerText())
out('hero', await page.locator('.dashboard-hero-value').innerText().catch(() => '?'))
await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
await sleep(300)
await shot(page, 'dash-09-after-invalid-closed')
out('BODY', (await text(page)).slice(0, 700))

// Single-day custom: from 4 dic to 5 dic (exclusive) -> should show only 4 dic
await page.getByRole('button', { name: 'Este mes', exact: true }).click()
await page.waitForLoadState('networkidle'); await sleep(500)
await page.reload(); await page.waitForLoadState('networkidle'); await sleep(800)
out('after reload preset active:', await page.locator('[aria-pressed="true"]').allInnerTexts())
out('LOG', log.join('\n'))
await browser.close()
