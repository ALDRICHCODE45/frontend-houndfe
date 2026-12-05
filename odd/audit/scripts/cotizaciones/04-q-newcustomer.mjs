import { launch, ensureSession, adminCreds, shot, settle, BASE } from './lib.mjs'

const QID = '92d2ed36-379c-4623-b752-edeb215595d0'
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/cotizaciones/' + QID)
await settle(page, 2000)
await page.getByRole('button', { name: 'Cambiar cliente' }).click()
await settle(page, 1000)
await page.getByRole('button', { name: 'Nuevo cliente' }).first().click()
await settle(page, 1200)
await shot(page, 'q-newcustomer-form')
const dlg = page.locator('[role=dialog]').last()
console.log((await dlg.innerText()).slice(0, 2500))
const inputs = await dlg.locator('input, textarea, select').evaluateAll(es => es.map(e => `${e.tagName} name=${e.name} type=${e.type} ph=${e.placeholder} id=${e.id} aria=${e.getAttribute('aria-label')}`))
console.log(inputs.join('\n'))
await browser.close()
