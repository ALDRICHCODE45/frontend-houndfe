import { session, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page, log } = S
const out = (...a) => console.log(...a)
const reqs = []
page.on('request', (r) => { if (r.url().includes('expiring')) reqs.push(r.url().replace('http://localhost:3003', '')) })
await page.goto(`${BASE}/admin/colaboradores/documentos-vencer`); await page.waitForLoadState('networkidle'); await sleep(1500)
await shot(page, 'docsv-01-default', { full: true })
const body = async () => (await page.locator('.employees-visual').first().innerText()).replace(/\n{2,}/g, '\n')
out('DEFAULT:', (await body()).slice(0, 400), '\n...', (await body()).slice(-200))
out('has Audit doc', (await body()).includes('Contrato Audit'))
await page.getByPlaceholder(/Buscar/).first().fill('Audit'); await sleep(1500)
out('SEARCH Audit:', (await body()).slice(0, 600))
await shot(page, 'docsv-02-search')
await page.getByPlaceholder(/Buscar/).first().fill(''); await sleep(1000)
await page.locator('button, [role=combobox]').filter({ hasText: 'Vencimiento' }).first().click(); await sleep(500)
out('THRESHOLD OPTS', await page.getByRole('option').allInnerTexts())
await page.getByRole('option').filter({ hasText: /90/ }).first().click(); await sleep(1500)
out('90 days footer:', (await body()).match(/Mostrando[^\n]*/)?.[0])
// sort by Colaborador
await page.getByRole('columnheader', { name: /Colaborador/ }).click().catch(() => {}); await sleep(1200)
out('reqs', reqs.slice(-3))
// row click → detail?
await page.locator('tbody tr').first().click(); await sleep(1200)
out('row click url', page.url())

// dashboard per branch
for (const b of ['Sucursal Norte', '(Global)', 'Sucursal Centro']) {
  await page.goto(`${BASE}/dashboard`); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.locator('[aria-label^="Seleccionar sucursal"]').first().click(); await sleep(600)
  await page.getByText(b, { exact: true }).last().click(); await sleep(3000)
  await page.waitForLoadState('networkidle')
  out(`BRANCH ${b}: url=${page.url()} btn=${await page.locator('[aria-label^="Seleccionar sucursal"]').first().getAttribute('aria-label').catch(() => '?')}`)
  out('  hero', await page.locator('.dashboard-hero-value').innerText().catch(() => 'n/a'), '| text:', (await text(page)).split('Resumen de ventas')[1]?.slice(0, 250)?.replace(/\n/g, ' '))
  await shot(page, `dash-10-branch-${b.replace(/\W+/g, '_')}`)
}
out('LOG', log.join('\n'))
await S.close()
