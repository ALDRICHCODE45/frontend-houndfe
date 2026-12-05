import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text, controls }) => {
  const o = orderHelpers(page, settle)
  const note = process.env.NOTE || 'Audit Orden 1'
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill(note); await settle(page, 1500)
  await page.locator('main').getByRole('button', { name: /Sin proveedor|Audit Proveedor/ }).first().click(); await settle(page, 1500)
  await o.dlg().getByRole('button', { name: 'Confirmar orden' }).click(); await settle(page, 1000)
  await page.getByRole('button', { name: 'Sí, confirmar' }).click(); await settle(page, 2500)
  await shot(page, `20-confirmed-${note.replace(/\s+/g, '-')}`, { fullPage: true })
  console.log('[after confirm]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
  console.log(await controls(page, '[role=dialog]'))
  await o.dlg().getByRole('button', { name: 'Más acciones de la orden' }).click().catch(() => {}); await settle(page, 500)
  console.log('[more menu]', await controls(page, '[role=menu]'))
  await page.keyboard.press('Escape'); await settle(page, 300)
  await page.keyboard.press('Escape'); await settle(page, 800)
  console.log('[list]', (await text(page, 'main')).replace(/\n/g, ' | ').slice(0, 800))
  await shot(page, `20-list-after-confirm`)
}
