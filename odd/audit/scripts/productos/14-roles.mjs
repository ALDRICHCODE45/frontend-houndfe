import { withAdmin, go, shot, text, sleep } from './lib.mjs'

await withAdmin(async ({ page }) => {
  await go(page, '/admin/roles')
  const t = await text(page)
  console.log(t.slice(t.indexOf('Roles'), t.indexOf('Roles') + 2500))
  await go(page, '/admin/users')
  await page.getByRole('button', { name: 'Crear usuario' }).first().click(); await sleep(800)
  const dlg = page.locator('[role="dialog"]').last()
  await dlg.getByText('Selecciona un rol').click(); await sleep(500)
  console.log('ROLE OPTIONS', await page.getByRole('option').allInnerTexts())
})
