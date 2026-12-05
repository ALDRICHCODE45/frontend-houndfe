// Folio date in /pos/ventas vs palette; full-name search on seeded employee; focus ring on login.
import { session, launch, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const out = (...a) => console.log(...a)
const S = await session('admin', adminCreds())
const { page } = S
await page.goto(`${BASE}/pos/ventas`); await page.waitForLoadState('networkidle'); await sleep(1500)
const t = await text(page)
const i = t.indexOf('A-202612-000007')
out('VENTAS row 000007:', t.slice(i - 20, i + 200).replace(/\n/g, ' | '))
await page.keyboard.press('Control+k'); await sleep(800)
await page.keyboard.type('A-202612-000007'); await sleep(1800)
out('PALETTE 000007:', (await page.getByRole('dialog').last().innerText()).split('Coincidencia exacta')[1]?.slice(0, 200).replace(/\n/g, ' | '))
await shot(page, 'search-09-folio-000007')
await page.keyboard.press('Escape')
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(1200)
for (const q of ['Luis Andrade', 'Andrade', 'luis andrade', 'Luis']) {
  await page.getByPlaceholder(/Buscar colaborador/).fill(q); await sleep(1500)
  out(`search "${q}":`, ((await page.locator('.employees-visual').first().innerText()).match(/Mostrando[^\n]*|Ningún resultado[^\n]*/) || ['?'])[0])
}
await shot(page, 'colab-07-search-full-seeded')
await S.close()
const { browser, page: p2 } = await launch()
await p2.goto(`${BASE}/login`); await p2.waitForLoadState('networkidle')
await p2.keyboard.press('Tab'); await p2.keyboard.press('Tab'); await p2.keyboard.press('Tab'); await sleep(300)
out('focused', await p2.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)))
await shot(p2, 'login-09-focus-visible')
await browser.close()
