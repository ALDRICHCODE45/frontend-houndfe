import { session, shot, BASE, sleep, adminCreds } from './lib.mjs'
const S = await session('admin', adminCreds()); const { page } = S
await page.goto(`${BASE}/admin/users`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.getByRole('button', { name: 'Crear usuario' }).click(); await sleep(1500)
const dlg = page.getByRole('dialog').last()
const t = dlg.locator('[aria-haspopup=listbox]').first()
await t.click(); await sleep(1200)
console.log('expanded', await t.getAttribute('aria-expanded'), 'opts', await page.getByRole('option').allInnerTexts())
await shot(page, 'dbg2')
await S.close()
