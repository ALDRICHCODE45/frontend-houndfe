// Clicks actions a read-only role is shown but should not be able to perform, to see the failure UX.
// arg: n. u5: edits the product name and tries to save. u4: picks a seller in «Asignar vendedor».
import { launch, login, auditUser, shot, settle, BASE } from './lib.mjs'

const n = process.argv[2]
const creds = auditUser(n)
const tag = 'u' + n
const { browser, page } = await launch({ creds })
const apiErr = []
page.on('response', r => { if (r.url().includes(':3003') && r.request().method() !== 'GET') apiErr.push(`${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').replace(/\?.*/, '')}`) })
await login(page, creds)
const toasts = async () => (await page.locator('[data-sonner-toast], li[role=status], [role=alert]').allInnerTexts().catch(() => [])).map(s => s.replace(/\s+/g, ' ')).filter(Boolean)

if (n === '5') {
  await page.goto(BASE + '/pos/products'); await settle(page, 1500)
  await page.locator('tbody tr').first().locator('td').first().click()
  await settle(page, 2000)
  const enabled = await page.locator('input:not([type=hidden]):not([disabled]):visible, textarea:not([disabled]):visible, [role=switch]:not([disabled]):visible').evaluateAll(els => els.map(e => `${e.tagName} name=${e.name || ''} ph=${e.placeholder || ''} aria=${e.getAttribute('aria-label') || ''} rect=${Math.round(e.getBoundingClientRect().left)}`))
  console.log('controles habilitados:', JSON.stringify(enabled))
  const target = page.locator('textarea:not([disabled]):visible').first()
  if (!(await target.count())) { console.log('sin campos editables'); await browser.close(); process.exit(0) }
  await target.fill('Audit prueba sin permiso')
  await page.waitForTimeout(800)
  const btns = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width && b.getBoundingClientRect().left > 260).map(b => (b.innerText || '').trim().replace(/\s+/g, ' ')).filter(Boolean))
  console.log('botones tras editar:', JSON.stringify([...new Set(btns)].filter(t => /guard|descart|cancel/i.test(t))))
  await shot(page, `${tag}-product-edit-attempt`)
  const save = page.getByRole('button', { name: /Guardar/ }).first()
  if (await save.count() && await save.isVisible()) {
    await save.click(); await page.waitForTimeout(2000)
    console.log('tras guardar api:', JSON.stringify(apiErr), 'toasts:', JSON.stringify(await toasts()))
    await shot(page, `${tag}-product-save-attempt`)
  }
}

if (n === '4') {
  await page.goto(BASE + '/pos/ventas'); await settle(page, 1500)
  await page.locator('tbody tr').first().locator('a, button').first().click()
  await settle(page, 2000)
  console.log('venta', new URL(page.url()).pathname)
  await page.getByRole('button', { name: 'Asignar vendedor' }).click()
  await settle(page, 1000)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.getByText('Audit Vendedor', { exact: true }).click()
  await page.waitForTimeout(500)
  const confirm = dlg.getByRole('button', { name: /Asignar|Guardar|Confirmar/ }).last()
  if (await confirm.count()) await confirm.click()
  await page.waitForTimeout(2000)
  console.log('tras asignar api:', JSON.stringify(apiErr), 'toasts:', JSON.stringify(await toasts()))
  await shot(page, `${tag}-sale-assign-attempt`)
}
await browser.close()
