const fs = await import('node:fs')
const [email, password] = fs.readFileSync(L.TMP + '/' + globalThis.__who + '.txt', 'utf8').split('\n').map(s => s.trim())
await L.login(page, { email, password })
if (page.url().includes('select-tenant')) { await page.getByText('Sucursal Centro').click(); await page.getByRole('button', { name: 'Continuar' }).click(); await L.settle(page, 2000) }
await page.context().storageState({ path: L.TMP + '/' + globalThis.__who + '-state.json' })
console.log(page.url())
console.log((await L.text(page, 'body', 800)).replace(/\n+/g, ' | '))
