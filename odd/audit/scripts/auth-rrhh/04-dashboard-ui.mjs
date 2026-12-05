import { launch, shot, BASE, text, sleep, PRIV } from './lib.mjs'

const { browser, page, log } = await launch({ state: `${PRIV}/admin-centro-state.json` })
const out = (...a) => console.log(...a)
const reqs = []
page.on('request', (r) => { if (r.url().includes('/analytics/')) reqs.push(r.url().replace('http://localhost:3003', '')) })

await page.goto(`${BASE}/dashboard`)
await page.waitForLoadState('networkidle')
await sleep(1000)
await shot(page, 'dash-01-full', { full: true })

for (const p of ['Hoy', 'Últimos 7 días', 'Mes anterior']) {
  reqs.length = 0
  await page.getByRole('button', { name: p, exact: true }).click()
  await page.waitForLoadState('networkidle')
  await sleep(800)
  const hero = await page.locator('.dashboard-hero-value').innerText().catch(() => '?')
  const meta = await page.locator('.dashboard-period-meta').innerText().catch(() => '?')
  out(`PRESET ${p}: hero=${hero.replace(/\n/g, ' ')} meta=${meta} reqs=${reqs.join(' | ')}`)
  await shot(page, `dash-02-preset-${p.replace(/\W+/g, '_')}`)
}
out('HOY text:', '')
await page.getByRole('button', { name: 'Hoy', exact: true }).click()
await page.waitForLoadState('networkidle'); await sleep(800)
out((await page.locator('body').innerText()).slice(0, 1200))
await shot(page, 'dash-03-hoy-empty', { full: true })

// custom range popover
await page.getByRole('button', { name: 'Este mes', exact: true }).click()
await page.waitForLoadState('networkidle'); await sleep(500)
await page.getByRole('button', { name: 'Personalizar periodo' }).click()
await sleep(600)
await shot(page, 'dash-04-custom-popover')
out('POPOVER:', await page.locator('.dashboard-range-fields').innerText().catch(() => '?'))

// set "Hasta" equal to "Desde" via typing segments: focus to-field day segment
const toField = page.getByTestId('branch-summary-to')
const segs = toField.locator('[data-segment]')
out('to segments', await segs.count(), await segs.allInnerTexts())
// Type day = 01 (same as from) -> invalid range
const daySeg = toField.locator('[data-segment="day"]')
await daySeg.click()
await page.keyboard.type('01')
await sleep(1200)
await shot(page, 'dash-05-invalid-range')
out('AFTER invalid:', (await page.locator('body').innerText()).slice(0, 900))
await page.keyboard.press('Escape')
await sleep(300)

// metric switch + table
await page.getByRole('button', { name: 'Este mes', exact: true }).click()
await page.waitForLoadState('networkidle'); await sleep(800)
const trend = page.locator('[aria-label="Métrica de la tendencia"]')
out('trend metric buttons', await trend.locator('button, [role=radio], [role=tab]').allInnerTexts())
await trend.getByText('Cantidad de ventas').click()
await sleep(600)
await page.getByText('Ver datos en tabla').click()
await sleep(500)
await page.getByText('Ver datos en tabla').scrollIntoViewIfNeeded()
await shot(page, 'dash-06-table')
out('TABLE:', await page.locator('table').first().innerText().catch(() => '?'))
// operational panels
await page.getByText('Ventas recientes').scrollIntoViewIfNeeded()
await shot(page, 'dash-07-panels')
out('PANELS:', (await page.locator('body').innerText()).split('Ventas recientes')[1]?.slice(0, 1500))
// are rows clickable?
const row = page.getByText('Folio A-202612-000010').first()
await row.click().catch(() => {})
await sleep(800)
out('after row click URL', page.url())
out('LOG', log.join('\n'))
await browser.close()
