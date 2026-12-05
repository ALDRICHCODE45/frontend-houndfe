// Promotions: type selector and each create form (read-only exploration, nothing saved).
import { launch, ensureSession, adminCreds, shot, settle, BASE, scrollShots } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/promociones')
await settle(page, 2000)
await page.getByRole('button', { name: 'Nueva promoción' }).click()
await settle(page, 1200)
await shot(page, 'p-type-selector')
console.log('SELECTOR', (await page.locator('[role=dialog]').last().innerText().catch(() => page.url())).replace(/\n+/g, ' | '))
await page.keyboard.press('Escape')
for (const t of ['PRODUCT_DISCOUNT', 'ORDER_DISCOUNT', 'BUY_X_GET_Y', 'ADVANCED']) {
  await page.goto(BASE + '/pos/promociones/crear/' + t)
  await settle(page, 2500)
  await scrollShots(page, 'p-create-' + t, 4)
  const txt = await page.locator('body').innerText()
  const i = txt.indexOf('Promociones\n')
  console.log('=====', t, '\n' + txt.slice(txt.lastIndexOf('Super Admin') + 12, txt.lastIndexOf('Super Admin') + 2500).replace(/\n+/g, ' | '))
  const inputs = await page.locator('main input, main textarea, main [role=switch], main [role=combobox]').evaluateAll(es => es.map(e => `${e.tagName}/${e.getAttribute('role') || e.type} name=${e.name || ''} ph=${e.placeholder || ''} aria=${e.getAttribute('aria-label') || ''}`))
  console.log(inputs.join('\n'))
}
await page.goto(BASE + '/pos/promociones/crear/FOO')
await settle(page, 2000)
await shot(page, 'p-create-invalid-type')
console.log('INVALID TYPE ->', page.url(), (await page.locator('body').innerText()).slice(-400).replace(/\n+/g, ' | '))
await browser.close()
