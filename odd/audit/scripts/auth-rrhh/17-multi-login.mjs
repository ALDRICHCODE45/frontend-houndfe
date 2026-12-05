// «Audit Multi» (Manager in Centro + Norte): OTP?, branch selection, landing, 403 on dashboard, branch switch.
import { launch, shot, BASE, text, sleep, userCreds, login, PRIV } from './lib.mjs'

const u = userCreds('multi')
const { browser, context, page, log } = await launch()
const out = (...a) => console.log(...a)
await login(page, u)
await sleep(1500)
out('after password ->', page.url())
await shot(page, 'multi-01-after-password')
out('TEXT:', (await text(page)).slice(0, 600))
if (page.url().includes('/select-tenant')) {
  await page.mouse.move(5, 5)
  await shot(page, 'multi-02-select-tenant')
  await page.getByText('Sucursal Norte', { exact: true }).click()
  await page.getByRole('button', { name: /Continuar/ }).click()
  await page.waitForURL((x) => !x.pathname.startsWith('/select-tenant'), { timeout: 20000 }).catch(() => {})
  await page.waitForLoadState('networkidle'); await sleep(1500)
  out('landing ->', page.url())
  await shot(page, 'multi-03-landing')
  await page.goto(`${BASE}/dashboard`); await page.waitForLoadState('networkidle'); await sleep(1200)
  out('/dashboard ->', page.url())
  await shot(page, 'multi-04-dashboard-403')
  out('403 TEXT:', (await text(page)).split('Audit Multi').pop().slice(0, 300))
  // branch switch
  await page.getByRole('button', { name: /Seleccionar sucursal/ }).click(); await sleep(700)
  out('BRANCH MENU:', await page.getByRole('menu').innerText().catch(() => '?'))
  await shot(page, 'multi-05-branch-menu')
  await page.getByRole('menuitem', { name: /Sucursal Centro/ }).click().catch(() => {}); await sleep(2500)
  out('after switch ->', page.url(), await page.getByRole('button', { name: /Seleccionar sucursal/ }).getAttribute('aria-label'))
  await shot(page, 'multi-06-after-switch')
  await page.goto(`${BASE}/`); await page.waitForLoadState('networkidle'); await sleep(1200)
  out('/ ->', page.url())
  // sidebar groups visible
  out('SIDEBAR:', (await page.locator('nav').first().innerText()).replace(/\n+/g, ' | '))
}
await context.storageState({ path: `${PRIV}/state-multi.json` })
out('LOG', log.join('\n'))
await browser.close()
