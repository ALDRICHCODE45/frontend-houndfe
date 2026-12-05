// Logs in as one audit user (arg: n | admin) and records landing, sidebar, command palette,
// and the result of opening every static route directly (403 / rendered / redirect) with main buttons.
import fs from 'node:fs'
import { launch, login, adminCreds, auditUser, shot, settle, BASE, TMP } from './lib.mjs'

const arg = process.argv[2]
const creds = arg === 'admin' ? adminCreds() : auditUser(arg)
const tag = arg === 'admin' ? 'admin' : 'u' + arg
const ROUTES = [
  '/dashboard', '/pos/ventas', '/pos/ventas/nueva', '/pos/pedidos', '/pos/reembolsos', '/pos/products', '/pos/products/new',
  '/pos/customers', '/pos/caja', '/pos/caja/recepciones', '/pos/promociones', '/pos/cotizaciones', '/pos/cotizaciones/nueva',
  '/pos/pedidos-reposicion', '/pos/rutas-de-entrega', '/chatbot/solicitudes', '/procurement/suppliers', '/procurement/purchase-orders',
  '/admin/colaboradores', '/admin/colaboradores/documentos-vencer', '/admin/colaboradores/aprobaciones-pendientes',
  '/admin/users', '/admin/roles', '/admin/tenants', '/admin/payment-details', '/admin/payment-methods',
  '/sistema/configuracion/notificaciones', '/system/catalog-settings', '/sistema/atencion-chatbot', '/sistema/punto-de-venta',
  '/sistema/envios', '/sistema/envios/validaciones', '/perfil',
]

// Fresh login (no saved session) so the landing page is the real one.
const { browser, page } = await launch({ creds: { ...creds, key: tag + '-fresh-' + Date.now() } })
const api403 = []
let current = 'login'
page.on('response', r => { if (r.url().includes(':3003') && [401, 403].includes(r.status())) api403.push({ at: current, status: r.status(), url: r.url().replace(/^https?:\/\/[^/]+/, '').replace(/\?.*/, '') }) })
await login(page, creds)
const result = { user: creds.name ?? 'admin', role: creds.role ?? 'Super Admin', landing: new URL(page.url()).pathname }
await shot(page, `${tag}-landing`)

// Sidebar: open every collapsed group, then read links.
const aside = page.locator('.hf-shell-nav').first()
const groupBtns = aside.locator('button[aria-expanded=false]')
for (let k = 0; k < 10 && await groupBtns.count(); k++) { await groupBtns.first().click().catch(() => {}); await page.waitForTimeout(200) }
result.sidebar = await aside.locator('a[href]').evaluateAll(els => els.map(e => `${e.textContent.trim().replace(/\s+/g, ' ')} → ${e.getAttribute('href')}`))
result.sidebarGroups = await aside.evaluate(el => [...el.querySelectorAll('button')].map(b => b.textContent.trim().replace(/\s+/g, ' ')).filter(Boolean))
await shot(page, `${tag}-sidebar`)

// Command palette.
await page.keyboard.press('Control+k')
await page.waitForTimeout(800)
const pal = page.locator('[role=dialog]').last()
result.palette = (await pal.isVisible().catch(() => false)) ? (await pal.innerText()).split('\n').map(s => s.trim()).filter(Boolean) : ['(no abrió)']
await shot(page, `${tag}-palette`)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// Direct URLs.
result.routes = {}
for (const r of ROUTES) {
  current = r
  const before = api403.length
  const toasts = []
  await page.goto(BASE + r)
  await settle(page, 1800)
  const finalPath = new URL(page.url()).pathname
  const main = page.locator('main').first()
  const hasMain = await main.count()
  const h1 = await page.locator('h1').first().innerText({ timeout: 1500 }).catch(() => '')
  const buttons = hasMain ? (await main.locator('button:visible, a[role=button]:visible').allInnerTexts()).map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean) : []
  toasts.push(...(await page.locator('[data-sonner-toast], li[role=status], [role=alert]').allInnerTexts().catch(() => [])).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean))
  const bodyText = (await page.locator('body').innerText()).slice(0, 4000)
  const errorish = /(sin permiso|no tienes permiso|no autorizado|forbidden|403|error|no se pudo)/i.exec(bodyText)?.[0] ?? ''
  result.routes[r] = { finalPath, h1, buttons: [...new Set(buttons)].slice(0, 25), toasts, api403: api403.slice(before).map(a => `${a.status} ${a.url}`), errorish }
  const slug = r.replace(/\//g, '_').replace(/^_/, '')
  await shot(page, `${tag}-route-${slug}`)
}
fs.writeFileSync(`${TMP}/matrix-${tag}.json`, JSON.stringify(result, null, 2))
console.log(JSON.stringify({ landing: result.landing, sidebar: result.sidebar, palette: result.palette }, null, 1))
for (const [r, v] of Object.entries(result.routes)) console.log(r.padEnd(46), '→', v.finalPath.padEnd(30), '|', v.h1, '|', v.api403.length ? 'API:' + v.api403.join(',') : '', v.toasts.length ? 'TOAST:' + v.toasts.join(' / ') : '')
await browser.close()
