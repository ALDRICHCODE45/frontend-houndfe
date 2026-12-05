import { orderHelpers } from './orderlib.mjs'
export default async ({ page, BASE, settle, shot, text, controls }) => {
  const o = orderHelpers(page, settle)
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await o.newOrder()
  await o.dlg().getByRole('button', { name: 'Agregar renglón' }).click(); await settle(page, 700)
  await o.dlg().getByRole('button', { name: 'Show popup' }).last().click(); await settle(page, 600)
  await page.getByPlaceholder('Buscar producto...').fill('Peine'); await settle(page, 1200)
  await page.getByRole('option', { name: /Peine Antipulgas/ }).first().click(); await settle(page, 900)
  await o.dlg().getByRole('button', { name: 'Impuestos' }).last().click(); await settle(page, 600)
  console.log('[tax options]', (await page.locator('[role=option]').allInnerTexts()).join(' | '))
  await shot(page, '13-tax-options')
  await page.keyboard.press('Escape'); await settle(page, 300)
  const inputs = o.dlg().locator('input[type=text]'); const n = await inputs.count()
  // quantity validation probes
  for (const v of ['-3', '0', '2.5', 'abc', '1e3']) {
    await inputs.nth(n - 2).fill(v); await page.keyboard.press('Tab'); await settle(page, 300)
    console.log(`[qty ${v}] value=${await inputs.nth(n - 2).inputValue()} msg=`, (await text(page, '[role=dialog]')).split('\n').filter(l => /cantidad|entero|mayor|válid|inválid/i.test(l)).join(' / '))
  }
  for (const v of ['-10', '12.345', '1,000.50', 'abc']) {
    await inputs.nth(n - 1).fill(v); await page.keyboard.press('Tab'); await settle(page, 300)
    console.log(`[cost ${v}] value=${await inputs.nth(n - 1).inputValue()} msg=`, (await text(page, '[role=dialog]')).split('\n').filter(l => /costo|monto|mayor|válid|inválid|decimal/i.test(l)).join(' / '))
  }
  await shot(page, '13-invalid-values')
}
