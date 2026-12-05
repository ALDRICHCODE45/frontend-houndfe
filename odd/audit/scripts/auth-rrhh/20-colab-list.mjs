import { session, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page, log } = S
const out = (...a) => console.log(...a)
const body = async () => (await page.locator('.employees-visual').first().innerText().catch(() => text(page))).replace(/\n{2,}/g, '\n')
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(1200)
await shot(page, 'colab-01-list', { full: true })
out('LIST:', (await body()).slice(0, 2500))
// status filter
await page.getByText('Estado · Todos').click(); await sleep(600)
out('STATUS OPTS', await page.getByRole('option').allInnerTexts())
await page.getByRole('option').filter({ hasText: /Baja/ }).first().click(); await sleep(1200)
await shot(page, 'colab-02-filter-bajas')
out('BAJAS:', (await body()).slice(0, 900))
await page.getByText(/Estado ·/).first().click(); await sleep(500)
await page.getByRole('option').filter({ hasText: /Todos/ }).first().click(); await sleep(1000)
// search
await page.getByPlaceholder('Buscar colaborador…').or(page.getByPlaceholder('Buscar colaborador...')).first().fill('luis'); await sleep(1500)
out('SEARCH luis:', (await body()).slice(0, 600))
await page.getByPlaceholder(/Buscar colaborador/).first().fill('tienda'); await sleep(1500)
out('SEARCH tienda (dept):', (await body()).slice(0, 400))
await page.getByPlaceholder(/Buscar colaborador/).first().fill('zzzz'); await sleep(1500)
await shot(page, 'colab-03-search-empty')
out('SEARCH zzzz:', (await body()).slice(0, 400))
await page.getByPlaceholder(/Buscar colaborador/).first().fill(''); await sleep(1200)
await page.getByText(/Estado ·/).first().click(); await sleep(500)
await page.getByRole('option').filter({ hasText: /Activos/ }).first().click(); await sleep(1200)
out('ACTIVOS includes Licencia?', (await body()).includes('Licencia'), (await body()).match(/Mostrando[^\n]*/)?.[0])
await page.getByText(/Estado ·/).first().click(); await sleep(500)
await page.getByRole('option').filter({ hasText: /Todos/ }).first().click(); await sleep(1200)
// row menu
await page.locator('tbody tr').first().locator('button').last().click(); await sleep(600)
out('ROW MENU', await page.getByRole('menu').innerText().catch(() => '?'))
await page.keyboard.press('Escape')
// select a row: bulk bar
await page.locator('tbody tr').first().getByRole('checkbox').click().catch(() => {}); await sleep(600)
await shot(page, 'colab-04-bulk')
out('BULK:', (await body()).slice(0, 300))
await page.locator('tbody tr').first().getByRole('checkbox').click().catch(() => {})
// columns
await page.getByRole('button', { name: 'Columnas' }).click(); await sleep(500)
out('COLUMNS:', await page.getByRole('menu').innerText().catch(() => '?'))
await page.keyboard.press('Escape')
// pagination footer
out('FOOTER:', (await body()).slice(-400))
out('LOG', log.join('\n'))
await S.close()
