// Role editor details (edit form, delete confirm copy — cancelled), mobile 390 and dark spot-check.
import { launch, login, adminCreds, shot, settle, BASE } from './lib.mjs'

{
  const { browser, page } = await launch({ creds: adminCreds() })
  await login(page, adminCreds())
  await page.goto(BASE + '/admin/roles'); await settle(page, 1500)
  const row = page.locator('tbody tr', { hasText: 'Audit Rol Mínimo' })
  await row.locator('td').last().locator('button').click()
  await page.getByRole('menuitem', { name: 'Editar' }).click()
  await settle(page, 800)
  console.log('editar rol:', JSON.stringify((await page.locator('[role=dialog]').last().innerText()).split('\n')))
  await shot(page, 'role-edit-form')
  await page.keyboard.press('Escape'); await page.waitForTimeout(600)
  await row.locator('td').last().locator('button').click()
  await page.getByRole('menuitem', { name: /Eliminar/ }).click()
  await settle(page, 800)
  console.log('confirmar eliminar:', JSON.stringify((await page.locator('[role=dialog], [role=alertdialog]').last().innerText()).split('\n')))
  await shot(page, 'role-delete-confirm')
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await page.waitForTimeout(500)
  // users edit: does the role selector list explain anything about what each role can do?
  await page.goto(BASE + '/admin/users'); await settle(page, 1500)
  await page.getByRole('button', { name: /Crear usuario/ }).first().click(); await settle(page, 800)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.locator('button:has-text("Selecciona un rol")').first().click()
  await page.waitForTimeout(800)
  await shot(page, 'user-create-role-options')
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
  await browser.close()
}
{
  const { browser, page } = await launch({ creds: adminCreds(), dark: true })
  await login(page, adminCreds())
  // force dark via the theme toggle if colorScheme is not honored
  await page.goto(BASE + '/admin/roles'); await settle(page, 1500)
  const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
  if (!isDark) { await page.getByRole('button', { name: /modo oscuro/ }).click().catch(() => {}); await page.waitForTimeout(600) }
  await shot(page, 'dark-roles-list')
  const row = page.locator('tbody tr', { hasText: 'Cashier' })
  await row.locator('td').last().locator('button').click()
  await page.getByRole('menuitem', { name: /Permisos/ }).click(); await settle(page, 1000)
  await page.locator('[role=dialog]').last().getByRole('button', { name: 'Expandir todo' }).click(); await page.waitForTimeout(500)
  await shot(page, 'dark-role-permissions')
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  await page.getByRole('button', { name: /modo claro/ }).click().catch(() => {}) // restore light for this session
  await browser.close()
}
{
  const { browser, page } = await launch({ creds: adminCreds(), width: 390, height: 844 })
  await login(page, adminCreds())
  await page.goto(BASE + '/admin/roles'); await settle(page, 1800)
  await shot(page, 'm390-roles-list', { fullPage: true })
  const menuBtn = page.getByRole('button', { name: /Acciones|Más acciones|opciones/i }).first()
  console.log('mobile roles text:', (await page.locator('body').innerText()).slice(0, 600).replace(/\n/g, ' | '))
  const kebab = page.locator('button:has(.i-lucide-ellipsis-vertical), button:has([class*="ellipsis"])').first()
  const target = (await kebab.count()) ? kebab : menuBtn
  await target.click().catch(e => console.log('no kebab', e.message.split('\n')[0]))
  await page.waitForTimeout(600)
  const perm = page.getByRole('menuitem', { name: /Permisos/ })
  if (await perm.count()) {
    await perm.click(); await settle(page, 1000)
    await shot(page, 'm390-role-permissions')
    await page.locator('[role=dialog]').last().getByRole('button', { name: 'Expandir todo' }).click(); await page.waitForTimeout(500)
    await shot(page, 'm390-role-permissions-expanded')
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  }
  await page.goto(BASE + '/admin/users'); await settle(page, 1800)
  await shot(page, 'm390-users-list', { fullPage: true })
  await page.getByRole('button', { name: /Crear usuario/ }).first().click().catch(() => {}); await settle(page, 800)
  await shot(page, 'm390-user-create')
  await browser.close()
}
