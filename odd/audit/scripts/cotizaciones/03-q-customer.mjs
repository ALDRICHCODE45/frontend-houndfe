import { launch, ensureSession, adminCreds, shot, settle, mainText, BASE } from './lib.mjs'

const QID = '92d2ed36-379c-4623-b752-edeb215595d0' // C-202612-000001 (created by visiting /nueva)
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/cotizaciones/' + QID)
await settle(page, 2000)
await shot(page, 'q-empty-draft', { fullPage: true })
console.log(await mainText(page, 3000))
const btns = await page.locator('main button').evaluateAll(bs => bs.map(b => (b.innerText || b.getAttribute('aria-label') || '').trim()).filter(Boolean))
console.log('BUTTONS', JSON.stringify(btns))
// Customer sheet
await page.getByRole('button', { name: /cliente/i }).first().click()
await settle(page, 1200)
await shot(page, 'q-customer-sheet')
console.log('SHEET', (await page.locator('[role=dialog]').last().innerText()).slice(0, 1500))
await browser.close()
