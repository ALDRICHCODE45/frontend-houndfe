// WRITES on dev: moves one «Prueba …» customer (ID) to Norte through the panel; prints the preview text.
import { open, BASE, shot } from './lib.mjs'
const { browser, page, errors } = await open()
await page.goto(`${BASE}/pos/customers/${process.env.ID}`, { waitUntil: 'networkidle' })
await page.getByRole('button', { name: /Más acciones del cliente/ }).click()
await page.getByRole('menuitem', { name: 'Mover a otra sucursal…' }).click()
await page.getByRole('radio', { name: /Sucursal Norte/ }).click()
await page.waitForTimeout(1500)
const preview = (await page.getByTestId('customer-move-panel').textContent())?.replace(/\s+/g, ' ')
await page.fill('#customer-move-reason', 'Prueba: se registró en Centro por error')
await shot(page, `${process.env.NAME}-before-move`)
const moved = page.waitForResponse((r) => r.request().method() === 'POST' && /\/move$/.test(new URL(r.url()).pathname), { timeout: 20000 })
await page.getByTestId('customer-move-primary').click()
const res = await moved
const body = await res.text()
await page.waitForTimeout(1500)
await shot(page, `${process.env.NAME}-after-move`)
console.log(JSON.stringify({ status: res.status(), body: body.slice(0, 500), preview: preview?.slice(0, 1200), errors: errors.filter((e) => !e.includes('401')) }, null, 1))
await browser.close()
