export default async ({ page, BASE, settle, shot, text, controls }) => {
  await page.goto(BASE + '/procurement/suppliers')
  await settle(page, 1500)
  if (process.env.SKIP_SEARCH) { await page.getByPlaceholder('Buscar proveedor...').fill('Audit Proveedor'); await settle(page, 1200) } else {
  // search
  const search = page.getByPlaceholder('Buscar proveedor...')
  await search.fill('audit proveedor')
  await settle(page, 1200)
  console.log('[search audit proveedor]', (await text(page, 'main')).replace(/\n/g, ' | ').slice(0, 600))
  await search.fill('zapopan')
  await settle(page, 1200)
  console.log('[search zapopan]', (await text(page, 'main')).replace(/\n/g, ' | ').slice(0, 400))
  await search.fill('30 días')
  await settle(page, 1200)
  console.log('[search terms "30 días"]', (await text(page, 'main')).replace(/\n/g, ' | ').slice(0, 600))
  await search.fill('zzzz-no-existe')
  await settle(page, 1200)
  await shot(page, '04-supplier-search-empty')
  console.log('[search none]', (await text(page, 'main')).replace(/\n/g, ' | ').slice(0, 400))
  await search.fill('Audit Proveedor')
  await settle(page, 1200)
  }
  // Status filter options
  await page.locator('main button', { hasText: 'Estado ·' }).click()
  await settle(page, 600)
  await shot(page, '04-supplier-status-filter')
  console.log('[status filter]', (await text(page, 'body')).split('\n').slice(-20).join(' | '))
  await page.keyboard.press('Escape')
  // open detail by clicking name
  await page.getByRole('button', { name: 'Audit Proveedor 1' }).first().click()
  await settle(page, 1000)
  await shot(page, '04-supplier-detail')
  console.log('[detail]', (await text(page, '[role=dialog]')).replace(/\n/g, ' | '))
  console.log(await controls(page, '[role=dialog]'))
}
