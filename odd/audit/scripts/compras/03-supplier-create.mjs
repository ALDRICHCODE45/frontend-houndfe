// Validation cases + create Audit Proveedor 1/2 + duplicate name
export default async ({ page, BASE, settle, shot, text }) => {
  await page.goto(BASE + '/procurement/suppliers')
  await settle(page, 1500)
  const open = async () => { await page.getByRole('button', { name: 'Crear proveedor' }).first().click(); await settle(page, 600) }
  const dlg = () => page.locator('[role=dialog]').last()
  const submit = async () => { await dlg().getByRole('button', { name: 'Crear proveedor' }).click(); await settle(page, 1200) }

  await open()
  // whitespace only
  await dlg().locator('input[name=displayName]').fill('     ')
  await submit()
  console.log('[spaces]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
  console.log('aria-invalid', await dlg().locator('input[name=displayName]').getAttribute('aria-invalid'), 'focused', await page.evaluate(() => document.activeElement?.getAttribute('name')))
  await shot(page, '03-supplier-spaces')
  // 201 chars
  await dlg().locator('input[name=displayName]').fill('Audit ' + 'x'.repeat(195))
  console.log('len in input', (await dlg().locator('input[name=displayName]').inputValue()).length, 'maxlength', await dlg().locator('input[name=displayName]').getAttribute('maxlength'))
  await submit()
  console.log('[201]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 400))
  await shot(page, '03-supplier-201')
  // long terms
  console.log('terms maxlength', await dlg().locator('textarea').getAttribute('maxlength'))
  // valid
  await dlg().locator('input[name=displayName]').fill('Audit Proveedor 1')
  await dlg().locator('textarea').fill('Contacto: nocheblanca92+audit-compras-1@gmail.com. Pago a 30 días.')
  await submit()
  await shot(page, '03-supplier-created-1')
  console.log('[after create]', (await text(page, 'body')).replace(/\n/g, ' | ').slice(0, 1500))

  // duplicate
  if (await page.locator('[role=dialog]').count()) { await page.keyboard.press('Escape'); await settle(page, 500) }
  await open()
  await dlg().locator('input[name=displayName]').fill('Audit Proveedor 1')
  await submit()
  console.log('[duplicate]', (await text(page, 'body')).replace(/\n/g, ' | ').slice(0, 1500))
  await shot(page, '03-supplier-duplicate')
}
