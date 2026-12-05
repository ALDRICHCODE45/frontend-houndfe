export default async ({ page, BASE, settle, shot, text, controls }) => {
  await page.goto(BASE + '/procurement/suppliers')
  await settle(page, 1500)
  await page.getByRole('button', { name: 'Crear proveedor' }).click()
  await settle(page, 1000)
  await shot(page, '02-supplier-create-empty')
  const dlg = page.locator('[role=dialog]').last()
  const sel = (await dlg.count()) ? '[role=dialog]' : 'main'
  console.log(await text(page, sel))
  console.log('--- controls\n' + await controls(page, sel))
  // submit empty to see validation
  const save = page.locator(sel).getByRole('button', { name: /Guardar|Crear/ }).last()
  console.log('save disabled?', await save.isDisabled().catch(() => 'n/a'))
  await save.click({ trial: false }).catch(e => console.log('click err', e.message.slice(0, 100)))
  await settle(page, 800)
  await shot(page, '02-supplier-create-validation')
  console.log('--- after empty submit\n' + await text(page, sel))
}
