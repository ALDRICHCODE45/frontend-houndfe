// Detail checks (read-only; menus/dialogs opened then closed). arg: n
import { launch, login, auditUser, shot, settle, BASE } from './lib.mjs'

const n = process.argv[2]
const creds = auditUser(n)
const tag = 'u' + n
const { browser, page } = await launch({ creds })
const apiErr = []
page.on('response', r => { if (r.url().includes(':3003') && [401, 403].includes(r.status())) apiErr.push(`${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').replace(/\?.*/, '')}`) })
await login(page, creds)
const contentButtons = () => page.evaluate(() => [...document.querySelectorAll('button, a[href], [role=tab]')]
  .filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left > 260 && r.top > 60 && r.top < 900 })
  .map(b => { const t = (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' '); return b.disabled || b.getAttribute('aria-disabled') === 'true' ? `${t} [deshabilitado]` : t })
  .filter(t => t && t.length < 50))
const toasts = () => page.locator('[data-sonner-toast], li[role=status], [role=alert]').allInnerTexts().catch(() => [])

async function step(name, fn) {
  const b = apiErr.length
  try { await fn() } catch (e) { console.log(`  ! ${name}: ${e.message.split('\n')[0]}`) }
  const t = (await toasts()).map(s => s.replace(/\s+/g, ' ')).filter(Boolean)
  console.log(`  [${name}] api:${JSON.stringify(apiErr.slice(b))} toasts:${JSON.stringify(t)}`)
}

if (['1', '4', '5', '6', '2'].includes(n)) await step('producto detalle', async () => {
  await page.goto(BASE + '/pos/products'); await settle(page, 1500)
  await page.locator('tbody tr').first().locator('a').first().click()
  await settle(page, 2000)
  console.log('  url', new URL(page.url()).pathname)
  console.log('  botones:', JSON.stringify([...new Set(await contentButtons())]))
  const editable = await page.locator('main input:not([type=hidden]):not([readonly]):not([disabled]), main textarea:not([readonly]):not([disabled])').count()
  console.log('  campos editables en detalle:', editable)
  await shot(page, `${tag}-product-detail`)
})

if (['1', '4', '6', '2'].includes(n)) {
  await step('clientes acciones fila', async () => {
    await page.goto(BASE + '/pos/customers'); await settle(page, 1500)
    await page.getByRole('button', { name: /^Acciones de / }).first().click()
    await page.waitForTimeout(600)
    console.log('  menú fila cliente:', JSON.stringify((await page.locator('[role=menu]').innerText()).split('\n').filter(Boolean)))
    await shot(page, `${tag}-customers-row-menu`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(300)
    const sel = page.getByRole('checkbox').nth(1)
    if (await sel.count()) {
      await sel.click(); await page.waitForTimeout(600)
      console.log('  tras seleccionar 1 cliente:', JSON.stringify([...new Set(await contentButtons())].filter(t => !/^(Opciones de la columna|Seleccionar a|Acciones de)/.test(t)).slice(0, 25)))
      await shot(page, `${tag}-customers-bulk`)
      await sel.click()
    }
  })
  await step('venta detalle', async () => {
    await page.goto(BASE + '/pos/ventas'); await settle(page, 1500)
    await page.locator('tbody tr').first().locator('a, button').first().click()
    await settle(page, 2000)
    console.log('  url', new URL(page.url()).pathname)
    console.log('  botones:', JSON.stringify([...new Set(await contentButtons())].slice(0, 40)))
    await shot(page, `${tag}-sale-detail`)
  })
}

if (n === '2') await step('roles como manager', async () => {
  await page.goto(BASE + '/admin/roles'); await settle(page, 1500)
  await shot(page, `${tag}-roles-readonly`)
  const link = page.locator('tbody tr').first().locator('td').first().locator('a, button').first()
  console.log('  nombre de rol clicable:', await link.count())
  if (await link.count()) { await link.click(); await settle(page, 1000); console.log('  tras clic:', page.url(), await page.locator('[role=dialog]').count()) }
  console.log('  botones:', JSON.stringify([...new Set(await contentButtons())]))
})

if (n === '1') await step('caja cajero', async () => {
  await page.goto(BASE + '/pos/caja'); await settle(page, 1500)
  await page.getByRole('button', { name: 'Abrir un turno' }).click()
  await settle(page, 1000)
  const dlg = page.locator('[role=dialog]').last()
  console.log('  dialogo abrir turno:', JSON.stringify((await dlg.innerText().catch(() => '')).split('\n').filter(Boolean).slice(0, 25)))
  await shot(page, `${tag}-caja-abrir-turno`)
  await page.keyboard.press('Escape')
})
console.log('API 401/403 totales:', JSON.stringify(apiErr))
await browser.close()
