// 390×844 screenshots of the main screens + dark spot-checks at 1440.
import { launch, ensureSession, adminCreds, shot, settle, BASE, overflowX, scrollShots } from './lib.mjs'

const screens = [
  ['m-q-list', '/pos/cotizaciones'],
  ['m-q-detail-draft', '/pos/cotizaciones/1a0d8808-ef00-4bad-9ab3-048f2b481fa7'],
  ['m-q-detail-sent', '/pos/cotizaciones/92d2ed36-379c-4623-b752-edeb215595d0'],
  ['m-p-list', '/pos/promociones'],
  ['m-p-create-product', '/pos/promociones/crear/PRODUCT_DISCOUNT'],
  ['m-b-list', '/pos/pedidos-reposicion'],
  ['m-b-detail', '/pos/pedidos-reposicion/f31fdae2-8377-49df-b649-134cbd451829'],
]
{
  const { browser, context, page } = await launch({ state: 'admin', log: false, width: 390, height: 844 })
  await ensureSession(page, context, adminCreds(), 'admin')
  for (const [id, p] of screens) {
    await page.goto(BASE + p)
    await settle(page, 2500)
    console.log(id, 'overflowX', await overflowX(page))
    await scrollShots(page, id, 3)
  }
  await browser.close()
}
{
  const { browser, context, page } = await launch({ state: 'admin', log: false, dark: true })
  await ensureSession(page, context, adminCreds(), 'admin')
  // the app theme toggle may not follow colorScheme; use the header toggle if still light
  for (const [id, p] of [['d-q-detail-draft', screens[1][1]], ['d-p-list', '/pos/promociones'], ['d-b-list', '/pos/pedidos-reposicion']]) {
    await page.goto(BASE + p)
    await settle(page, 2000)
    const toggle = page.getByRole('button', { name: 'Cambiar a modo oscuro' })
    if (await toggle.count()) { await toggle.click(); await settle(page, 800) }
    await shot(page, id)
  }
  // restore light
  const back = page.getByRole('button', { name: /modo claro/ })
  if (await back.count()) await back.click()
  await browser.close()
}
