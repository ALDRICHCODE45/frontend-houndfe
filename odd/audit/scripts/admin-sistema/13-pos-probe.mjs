// Audit Admin Cajero opens /pos/ventas/nueva, adds one product and opens «Cobrar» to list the payment methods.
import fs from 'node:fs'
import { launch, shot, BASE, SECRETS } from './lib.mjs'

export async function openPaymentModal(page, tag) {
  await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(2500)
  const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  // add a product if the cart is empty
  const cobrar = page.getByRole('button', { name: /^Cobrar/ }).first()
  if (!(await cobrar.isEnabled().catch(() => false))) {
    const add = page.getByRole('button', { name: /^Agregar/ }).first()
    await add.click(); await page.waitForTimeout(2000)
  }
  await shot(page, `${tag}-cart`, { fullPage: false })
  await page.getByRole('button', { name: /^Cobrar/ }).first().click(); await page.waitForTimeout(2000)
  const dlg = page.locator('[role="dialog"]').last()
  const t = (await dlg.innerText().catch(() => body())).replace(/\s+/g, ' ')
  await shot(page, `${tag}-modal`, { fullPage: false })
  return { dlg, t }
}

if (process.argv[1].endsWith('13-pos-probe.mjs')) {
  const store = JSON.parse(fs.readFileSync(`${SECRETS}/users.json`, 'utf8'))
  const { browser, page, log, asLogin } = await launch({ as: 'cajero' })
  await asLogin({ email: store.cajero.email, password: store.cajero.password })
  await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(2500)
  console.log('NUEVA:', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 2500))
  await shot(page, 'p-nueva-initial', { fullPage: false })
  const { t } = await openPaymentModal(page, 'p-probe')
  console.log('\nMODAL:', t.slice(0, 2500))
  console.log('\n--- LOG\n' + log.join('\n'))
  await browser.close()
}
