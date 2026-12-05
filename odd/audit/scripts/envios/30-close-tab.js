// Close the POS tab whose label is globalThis.__tab (only tabs created by this audit)
await page.goto(L.BASE + '/pos/ventas/nueva'); await L.settle(page, 2500)
const before = (await page.locator('header').first().innerText()).replace(/\n+/g, ' | ')
const btn = page.getByRole('button', { name: 'Cerrar ' + globalThis.__tab, exact: true })
console.log('before: ' + before + ' | close buttons=' + (await btn.count()))
if (await btn.count() === 1) {
  await btn.click(); await L.settle(page, 1000)
  const dlg = page.getByRole('dialog').or(page.getByRole('alertdialog'))
  if (await dlg.count()) { console.log('confirm: ' + (await dlg.last().innerText()).replace(/\n+/g, ' | ')); await dlg.last().getByRole('button').filter({ hasText: /Descartar|Cerrar|Eliminar|Sí/ }).last().click(); await L.settle(page, 1500) }
}
console.log('after: ' + (await page.locator('header').first().innerText()).replace(/\n+/g, ' | '))
