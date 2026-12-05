// Tour of every tab of «Audit Colaborador 1» (read only).
import { session, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page, log } = S
const out = (...a) => console.log(...a)
const who = process.argv[2] || 'Audit Colaborador 1'
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(1000)
await page.getByPlaceholder(/Buscar colaborador/).fill(who); await sleep(1500); await shot(page, 'colab-05-search-fullname'); out('SEARCH FULL:', (await page.locator('.employees-visual').first().innerText()).slice(0, 300)); await page.getByPlaceholder(/Buscar colaborador/).fill(who.split(' ').slice(0, 2).join(' ')); await sleep(1500)
await page.getByText(who, { exact: true }).first().click(); await sleep(2000)
out('DETAIL URL', page.url())
const tabs = page.getByRole('tab')
const names = await tabs.allInnerTexts()
out('TABS', names)
const slug = who.replace(/\W+/g, '-').toLowerCase()
await shot(page, `det-${slug}-00-header`)
out('HEADER:', (await page.locator('.employees-detail').first().innerText()).slice(0, 600))
for (let i = 0; i < names.length; i++) {
  await tabs.nth(i).click(); await sleep(1300)
  await shot(page, `det-${slug}-${String(i + 1).padStart(2, '0')}-${names[i].replace(/\W+/g, '_')}`, { full: true })
  const panel = await page.locator('[role=tabpanel]').first().innerText().catch(async () => (await text(page)).slice(-1500))
  out(`\n=== TAB ${names[i]} (url ${page.url().split('?')[1] || ''})\n${panel.replace(/\n{2,}/g, '\n').slice(0, 1500)}`)
}
// header menu
const menuBtn = page.getByRole('button', { name: /Más acciones|Acciones|⋮/ }).first()
await menuBtn.click().catch(() => {}); await sleep(500)
out('HEADER MENU', await page.getByRole('menu').innerText().catch(() => 'n/a'))
await page.keyboard.press('Escape')
out('LOG', log.join('\n'))
await S.close()
