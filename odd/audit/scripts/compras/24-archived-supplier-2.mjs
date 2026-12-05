import { orderHelpers } from './orderlib.mjs'
// Continuation of 23: delete attempt on a supplier with orders + order with archived supplier
export default async ({ page, BASE, settle, shot, text, controls }) => {
  const o = orderHelpers(page, settle)
  const flat = async (s) => (await text(page, s)).replace(/\n/g, ' | ')
  await page.goto(BASE + '/procurement/suppliers'); await settle(page, 1500)
  await page.getByPlaceholder('Buscar proveedor...').fill('Audit Proveedor 3'); await settle(page, 1200)
  await page.locator('main button', { hasText: 'Estado ·' }).click(); await settle(page, 500)
  await page.getByText('Todos', { exact: true }).last().click(); await settle(page, 1200)
  await page.keyboard.press('Escape'); await settle(page, 300)
  await page.getByRole('button', { name: 'Acciones de Audit Proveedor 3' }).click(); await settle(page, 500)
  await page.locator('[role=menu]').last().getByText('Eliminar').click(); await settle(page, 800)
  await shot(page, '23-delete-supplier-confirm')
  console.log('[delete dlg]', await flat('[role=dialog] >> nth=-1'))
  await page.locator('[role=dialog]').last().getByRole('button', { name: /eliminar/i }).last().click(); await settle(page, 1800)
  await shot(page, '23-delete-supplier-with-orders')
  console.log('[after delete attempt]', (await flat('body')).slice(-900))
  if (await page.locator('[role=dialog]').count()) { await page.keyboard.press('Escape'); await settle(page, 500) }
  // order 5 now
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Audit Orden 5'); await settle(page, 1500)
  await shot(page, '23-list-archived-supplier-order')
  console.log('[list]', await flat('main'))
  await page.locator('main').getByRole('button', { name: /Audit Proveedor 3/ }).first().click(); await settle(page, 1500)
  await shot(page, '23-order-archived-supplier', { fullPage: true })
  console.log('[order5 detail]', await flat('[role=dialog]'))
  console.log('confirm disabled?', await o.dlg().getByRole('button', { name: 'Confirmar orden' }).isDisabled().catch(() => 'n/a'))
  await o.dlg().getByRole('button', { name: 'Show popup' }).first().click(); await settle(page, 600)
  console.log('[supplier options]', (await page.locator('[role=option]').allInnerTexts()).join(' | '))
  await page.keyboard.press('Escape')
}
