// Helpers to drive the purchase-order slideover.
export function orderHelpers(page, settle) {
  const dlg = () => page.locator('[role=dialog]').last()
  return {
    dlg,
    async newOrder() { await page.getByRole('button', { name: 'Nueva orden' }).click(); await settle(page, 1200) },
    async supplier(name) {
      await dlg().getByRole('button', { name: 'Show popup' }).first().click(); await settle(page, 600)
      await page.getByRole('option', { name, exact: true }).click(); await settle(page, 500)
    },
    async meta({ location, note }) {
      if (location != null) await dlg().locator('input[type=text]').first().fill(location)
      if (note != null) await dlg().locator('textarea').first().fill(note)
    },
    async addLine({ product, qty, cost, tax }) {
      await dlg().getByRole('button', { name: 'Agregar renglón' }).click(); await settle(page, 700)
      if (product) {
        await dlg().getByRole('button', { name: 'Show popup' }).last().click(); await settle(page, 600)
        await page.getByPlaceholder('Buscar producto...').fill(product); await settle(page, 1200)
        await page.getByRole('option', { name: product }).first().click(); await settle(page, 900)
      } else {
        await dlg().getByRole('button', { name: 'Agregar sin producto' }).click(); await settle(page, 700)
      }
      const ed = dlg().locator('.order-line-editor, [data-line-editor]').last()
      const inputs = dlg().locator('input[type=text]')
      const n = await inputs.count()
      // last two text inputs = quantity, cost (editor open for the new line)
      if (qty != null) await inputs.nth(n - 2).fill(String(qty))
      if (cost != null) await inputs.nth(n - 1).fill(String(cost))
      if (tax) {
        await dlg().getByRole('button', { name: 'Impuestos' }).last().click(); await settle(page, 500)
        await page.getByRole('option', { name: tax }).first().click(); await settle(page, 400)
      }
      await dlg().getByRole('button', { name: 'Listo' }).last().click(); await settle(page, 500)
    },
    async save() { await dlg().getByRole('button', { name: 'Guardar borrador' }).click(); await settle(page, 1800) },
  }
}
