// WRITES on dev (only «Prueba Mover …» customers created for this check): one move per case through the UI.
import { open, BASE, shot } from './lib.mjs'
const { browser, page, errors } = await open({ width: 1440, height: 900, theme: 'light' })
const posts = []
page.on('request', (r) => { if (r.method() === 'POST' && /\/customers\/[^/]+\/move$/.test(new URL(r.url()).pathname)) posts.push({ url: r.url(), key: r.headers()['idempotency-key'], body: r.postData() }) })
const result = {}
async function openPanel(id) {
  await page.goto(`${BASE}/pos/customers/${id}`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Más acciones del cliente/ }).click()
  await page.getByRole('menuitem', { name: 'Mover a otra sucursal…' }).click()
  await page.getByTestId('customer-move-panel').waitFor()
  await page.getByRole('radio', { name: /Sucursal Norte/ }).click()
  await page.waitForTimeout(1200)
}
async function moveCase(name, id, choose) {
  const before = posts.length
  await openPanel(id)
  await page.fill('#customer-move-reason', 'Prueba: se registró en Centro por error')
  if (choose) await page.getByRole('radio', { name: choose }).click()
  await shot(page, `${name}-before-move`)
  const primary = page.getByTestId('customer-move-primary')
  await primary.dblclick()
  await page.waitForResponse((r) => /\/move$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(2500)
  await shot(page, `${name}-after-move`)
  result[name] = {
    posts: posts.length - before,
    body: posts.at(-1)?.body,
    key: posts.at(-1)?.key?.slice(0, 20),
    banner: (await page.getByTestId('customer-moved-banner').textContent().catch(() => null))?.replace(/\s+/g, ' '),
    toast: (await page.locator('[data-sonner-toast], li[role="status"], [role="region"] li').allTextContents()).join(' | ').replace(/\s+/g, ' ').slice(0, 300),
    menu: await (async () => { await page.getByRole('button', { name: /Más acciones del cliente/ }).click().catch(() => {}); const items = await page.getByRole('menuitem').allTextContents(); await page.keyboard.press('Escape'); return items })(),
    newSale: await page.getByTestId('customer-detail-new-sale').count(),
  }
}
await moveCase('move-c1', process.env.C1, null)
await moveCase('move-c2-link-existing', process.env.C2, /Usar «Prueba Mover Duplicado Norte» de Norte/)
await moveCase('move-c4-create-new', process.env.C4, /Crear uno nuevo en Norte/)
await moveCase('move-c3-use-linked', process.env.C3, null)
// COPY_AND_LINK: the panel, then the doc 76 copy with Norte chosen.
await openPanel(process.env.C6)
await shot(page, 'copy-and-link-c6-panel')
result.copyPanel = (await page.getByTestId('customer-move-panel').textContent())?.replace(/\s+/g, ' ').slice(0, 700)
await page.getByTestId('customer-move-primary').click()
await page.waitForTimeout(1500)
await shot(page, 'copy-and-link-c6-copy-dialog')
result.copyDialogSelected = await page.locator('[role="option"][aria-selected="true"]').allTextContents()
result.errors = errors
console.log(JSON.stringify(result, null, 1))
await browser.close()
