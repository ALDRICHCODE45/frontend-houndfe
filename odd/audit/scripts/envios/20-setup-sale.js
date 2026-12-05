// Assign customer globalThis.__c (exact name) + pick its first address, add products globalThis.__p ([search, qty]) in the CURRENT tab.
await page.getByRole('button', { name: /Asignar cliente/ }).click(); await L.settle(page, 1200)
if (!(await page.getByPlaceholder('Buscar por nombre, email o teléfono').isVisible().catch(() => false))) { await page.getByRole('button', { name: /Asignar cliente/ }).click(); await L.settle(page, 1200) }
await page.getByPlaceholder('Buscar por nombre, email o teléfono').fill(globalThis.__c); await L.settle(page, 1200)
await page.getByText(globalThis.__c, { exact: true }).first().click(); await L.settle(page, 1200)
const addr = page.locator('div').filter({ hasText: /^.*CP \d{5}|#\d+/ })
if (await page.getByRole('button', { name: '+ Nueva dirección' }).isVisible().catch(() => false)) {
  const opts = page.locator('[role=option], [role=dialog] div[tabindex], div').filter({ hasText: /#\d+/ })
  await page.getByText(/#\d+.*,/).first().click(); await L.settle(page, 1200)
}
for (const [q, n] of globalThis.__p) {
  await page.getByLabel('Buscar producto').fill(q); await L.settle(page, 1500)
  for (let i = 0; i < n; i++) { await page.getByRole('button', { name: 'Agregar' }).first().click(); await L.settle(page, 700) }
}
await page.getByLabel('Buscar producto').fill(''); await L.settle(page, 500)
console.log((await L.controls(page, 'body')).split('\n').filter(l => { const m = l.match(/@(\d+),(\d+)/); return m && +m[1] > 1000 && +m[2] > 60 && +m[2] < 900 }).join('\n'))
