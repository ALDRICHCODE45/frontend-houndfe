// Stage B: add products to C-202612-000001 via «Agregar producto».
import { launch, ensureSession, adminCreds, shot, settle, BASE } from './lib.mjs'

const QID = '92d2ed36-379c-4623-b752-edeb215595d0'
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/cotizaciones/' + QID)
await settle(page, 2000)
await page.getByRole('button', { name: 'Agregar producto' }).click()
await settle(page, 1500)
await shot(page, 'q-product-sheet')
const dlg = page.locator('[role=dialog]').last()
console.log((await dlg.innerText()).slice(0, 1500).replace(/\n+/g, ' | '))
const inputs = await dlg.locator('input').evaluateAll(es => es.map(e => `${e.type} ph=${e.placeholder} aria=${e.getAttribute('aria-label')}`))
console.log(inputs.join('\n'))
async function add(term, nameRe) {
  const search = dlg.locator('input').first()
  await search.fill(term)
  await settle(page, 1500)
  const row = dlg.getByText(nameRe).first()
  await row.click()
  await settle(page, 1500)
}
await add('Fancy', /Paté Fancy Feast/)
await shot(page, 'q-product-after-add1')
console.log('AFTER ADD1', (await dlg.innerText().catch(() => 'closed')).slice(0, 600).replace(/\n+/g, ' | '))
await browser.close()
