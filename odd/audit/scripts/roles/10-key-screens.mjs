// Per user (arg n|admin): visits key screens, lists the visible action buttons in the content area
// (outside the sidebar) and the first row's menu items. Read-only: menus are opened and closed.
import fs from 'node:fs'
import { launch, login, adminCreds, auditUser, shot, settle, BASE, TMP } from './lib.mjs'

const arg = process.argv[2]
const creds = arg === 'admin' ? adminCreds() : auditUser(arg)
const tag = arg === 'admin' ? 'admin' : 'u' + arg
const SCREENS = ['/pos/ventas', '/pos/products', '/pos/customers', '/pos/caja', '/pos/promociones', '/pos/reembolsos', '/pos/pedidos',
  '/pos/pedidos-reposicion', '/pos/rutas-de-entrega', '/pos/cotizaciones', '/admin/roles', '/admin/users', '/admin/colaboradores', '/procurement/suppliers']
const { browser, page } = await launch({ creds })
const apiErr = []
page.on('response', r => { if (r.url().includes(':3003') && [401, 403].includes(r.status())) apiErr.push(`${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').replace(/\?.*/, '')}`) })
await login(page, creds)
const out = {}
for (const s of SCREENS) {
  await page.goto(BASE + s)
  await settle(page, 2000)
  if (new URL(page.url()).pathname === '/403') continue
  const before = apiErr.length
  const buttons = await page.evaluate(() => [...document.querySelectorAll('button, a[href]')]
    .filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left > 260 && r.top > 60 && r.top < 900 })
    .map(b => (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ')).filter(t => t && t.length < 40))
  let rowMenu = null
  const menuBtn = page.locator('tbody tr').first().locator('td').last().locator('button')
  if (await menuBtn.count()) {
    await menuBtn.first().click().catch(() => {})
    await page.waitForTimeout(600)
    rowMenu = await page.locator('[role=menu]').innerText({ timeout: 1500 }).then(t => t.split('\n').filter(Boolean)).catch(() => null)
    await shot(page, `${tag}-screen${s.replace(/\//g, '_')}-menu`)
    await page.keyboard.press('Escape')
  }
  await shot(page, `${tag}-screen${s.replace(/\//g, '_')}`)
  out[s] = { buttons: [...new Set(buttons)], rowMenu, apiErr: apiErr.slice(before) }
  console.log(s.padEnd(26), JSON.stringify(out[s]))
}
fs.writeFileSync(`${TMP}/screens-${tag}.json`, JSON.stringify(out, null, 2))
await browser.close()
