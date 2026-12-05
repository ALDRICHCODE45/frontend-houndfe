export default async ({ page, BASE, settle, shot }) => {
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 2000)
  const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
  console.log('dark class', isDark)
  if (!isDark) { await page.getByRole('button', { name: /tema|theme|oscuro/i }).first().click().catch(() => console.log('no theme btn')); await settle(page, 800) }
  await shot(page, '33-dark-orders')
  await page.getByPlaceholder(/Buscar por proveedor/).fill('Audit Orden 5'); await settle(page, 1500)
  await page.locator('main').getByRole('button', { name: /Audit Proveedor/ }).first().click(); await settle(page, 1500)
  await shot(page, '33-dark-order-draft')
  await page.locator('[role=dialog]').last().getByRole('button', { name: 'Confirmar orden' }).click(); await settle(page, 1000)
  await shot(page, '33-dark-confirm-dialog')
  await page.getByRole('button', { name: 'Volver' }).click(); await settle(page, 500)
  await page.goto(BASE + '/procurement/suppliers'); await settle(page, 2000)
  await shot(page, '33-dark-suppliers')
}
