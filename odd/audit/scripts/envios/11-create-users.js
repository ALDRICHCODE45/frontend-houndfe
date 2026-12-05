const fs = await import('node:fs')
const out = []
const users = [
  { name: 'Audit Repartidor Envios', file: 'driver.txt', role: 'repartidor' },
  { name: 'Audit Gerente Envios', file: 'manager.txt', role: 'Manager' },
]
for (const u of users) {
  const [email, pw] = fs.readFileSync('/tmp/houndfe-audit/envios/' + u.file, 'utf8').split('\n')
  if (!(await page.getByRole('dialog').isVisible().catch(() => false))) {
    await page.getByRole('button', { name: 'Crear usuario' }).click(); await L.settle(page, 800)
  }
  const d = page.getByRole('dialog')
  await d.getByPlaceholder('Ej: Rodrigo').fill(u.name)
  await d.getByPlaceholder('rodrigo@empresa.com').fill(email)
  await d.locator('input[type=password]').fill(pw)
  if (!(await page.locator('[role=option]').first().isVisible().catch(() => false))) { await d.getByRole('button', { name: 'Show popup' }).click(); await L.settle(page, 500) }
  { const opts = page.locator('[role=option]'); const texts = (await opts.allInnerTexts()).map(t => t.trim()); await opts.nth(texts.indexOf(u.role)).click() }; await L.settle(page, 400)
  await d.getByRole('button', { name: 'Crear usuario' }).click(); await L.settle(page, 2000)
  out.push(u.name + ': ' + (await L.text(page, '[role=status], .toast, [data-sonner-toast]', 300)) + ' dialogOpen=' + (await d.isVisible().catch(() => false)))
}
return out.join('\n')
