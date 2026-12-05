// Read-only users: does the sale detail show actions they cannot perform, and what happens on click?
// arg: n. Opens «Más acciones de la venta» and «Asignar vendedor»; never confirms a change.
import { launch, login, auditUser, shot, settle, BASE } from './lib.mjs'

const n = process.argv[2]
const creds = auditUser(n)
const tag = 'u' + n
const { browser, page } = await launch({ creds })
const apiErr = []
page.on('response', r => { if (r.url().includes(':3003') && r.status() >= 400) apiErr.push(`${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').replace(/\?.*/, '')}`) })
await login(page, creds)
const toasts = async () => (await page.locator('[data-sonner-toast], li[role=status], [role=alert]').allInnerTexts().catch(() => [])).map(s => s.replace(/\s+/g, ' ')).filter(Boolean)

// Product detail
await page.goto(BASE + '/pos/products'); await settle(page, 1500)
await page.locator('tbody tr').first().locator('td').first().click()
await settle(page, 2000)
console.log('producto url', new URL(page.url()).pathname)
const prodBtns = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && r.left > 260 }).map(b => (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ') + (b.disabled ? ' [deshab]' : '')).filter(Boolean))
console.log('producto botones', JSON.stringify([...new Set(prodBtns)].slice(0, 40)))
const editable = await page.locator('input:not([type=hidden]):not([readonly]):not([disabled]):visible, textarea:not([readonly]):not([disabled]):visible').count()
console.log('producto campos editables visibles:', editable)
await shot(page, `${tag}-product-detail`)

if (n !== '5') {
  await page.goto(BASE + '/pos/ventas'); await settle(page, 1500)
  await page.locator('tbody tr').first().locator('a, button').first().click()
  await settle(page, 2000)
  await page.getByRole('button', { name: 'Más acciones de la venta' }).click()
  await page.waitForTimeout(600)
  console.log('más acciones:', JSON.stringify((await page.locator('[role=menu]').innerText().catch(() => '')).split('\n').filter(Boolean)))
  await shot(page, `${tag}-sale-more-actions`)
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  const b = apiErr.length
  await page.getByRole('button', { name: 'Asignar vendedor' }).click()
  await settle(page, 1200)
  const dlg = page.locator('[role=dialog], [role=listbox], [data-state=open]').last()
  console.log('asignar vendedor abre:', JSON.stringify((await dlg.innerText().catch(() => '')).split('\n').filter(Boolean).slice(0, 15)))
  console.log('api tras abrir:', JSON.stringify(apiErr.slice(b)), 'toasts:', JSON.stringify(await toasts()))
  await shot(page, `${tag}-sale-assign-seller`)
}
await browser.close()
