// Inactive user: row menu, login attempt. Seller report drawer for a seller with sales.
import fs from 'node:fs'
import { launch, adminCreds, shot, BASE, SECRETS, apiGet } from './lib.mjs'

const store = JSON.parse(fs.readFileSync(`${SECRETS}/users.json`, 'utf8'))
// 1) deactivated user tries to log in
{
  const b = await launch({})
  await b.page.goto(BASE + '/login')
  await b.page.getByLabel(/correo|email/i).first().fill(store.borrar.email)
  await b.page.getByLabel(/contraseña/i).first().fill(store.borrar.password)
  const resp = b.page.waitForResponse((x) => x.url().includes('/auth/') && x.request().method() === 'POST')
  await b.page.getByRole('button', { name: /iniciar sesión|entrar|ingresar/i }).first().click()
  const r = await resp
  console.log('inactive login →', r.status(), (await r.text()).slice(0, 200))
  await b.page.waitForTimeout(2000)
  console.log('page says:', (await b.page.locator('form').first().innerText()).replace(/\s+/g, ' ').slice(0, 300))
  await shot(b.page, 'u-inactive-login', { fullPage: false })
  await b.browser.close()
}
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
await page.goto(BASE + '/admin/users')
await page.waitForLoadState('networkidle')
const search = page.getByPlaceholder(/Buscar/).first()
await search.fill('audit-admin-3'); await page.waitForTimeout(1500)
await page.locator('tbody tr').first().getByRole('button').last().click()
console.log('INACTIVE ROW MENU:', await page.getByRole('menuitem').allInnerTexts())
await page.keyboard.press('Escape')
await page.getByRole('menuitem', { name: 'Editar' }).click().catch(() => {})
// 2) seller report: find sellers with sales this month
const sales = await apiGet(page, '/sales?limit=100&page=1&status=CONFIRMED')
const rows = sales.body?.data ?? sales.body?.items ?? []
const bySeller = {}
for (const s of rows) { const n = s.seller?.name ?? s.sellerName ?? s.seller?.id ?? '—'; bySeller[n] = (bySeller[n] ?? 0) + 1 }
console.log('sales sample keys', rows[0] ? Object.keys(rows[0]).join(',') : JSON.stringify(sales.body).slice(0, 300))
console.log('by seller (first 100 confirmed):', JSON.stringify(bySeller))
await page.goto(BASE + '/admin/users'); await page.waitForLoadState('networkidle')
await search.fill('admin@houndfe'); await page.waitForTimeout(1500)
await page.locator('tbody tr').first().getByRole('button').last().click()
await page.getByRole('menuitem', { name: 'Ver reporte de ventas' }).click()
await page.waitForTimeout(3000)
const dr = page.locator('[role="dialog"]').last()
console.log('REPORT:', (await dr.innerText()).replace(/\s+/g, ' ').slice(0, 3000))
await shot(page, 'u-report-default', { fullPage: false })
for (const preset of ['Hoy', 'Últimos 7 días', 'Este mes', 'Mes anterior']) {
  const b = dr.getByRole('button', { name: preset })
  if (!(await b.count())) { console.log('no preset', preset); continue }
  await b.first().click(); await page.waitForTimeout(2500)
  console.log(`\nPRESET ${preset}:`, (await dr.innerText()).replace(/\s+/g, ' ').slice(0, 900))
  await shot(page, `u-report-${preset.replace(/\W+/g, '_')}`, { fullPage: false })
}
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
