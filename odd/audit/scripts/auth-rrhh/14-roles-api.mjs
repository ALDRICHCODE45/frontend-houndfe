// Read-only: list roles of the current branch and their Analytics / Employee* permissions.
import { launch, adminCreds, loginFresh } from './lib.mjs'
const { browser, page } = await launch()
await loginFresh(page, adminCreds(), process.argv[2] || 'Sucursal Centro')
const list = await page.evaluate(async () => {
  const h = { Authorization: `Bearer ${localStorage.getItem('hound.auth.accessToken')}` }
  const r = await fetch('http://localhost:3003/admin/roles', { headers: h })
  return await r.json()
})
for (const it of list) {
  const r = it.role
  const perms = r.permissions.map((p) => p.code ?? (p.permission ? `${p.permission.action}:${p.permission.subject}` : `${p.action}:${p.subject}`))
  const rel = perms.filter((p) => /Analytics|Employee/.test(String(p)))
  console.log(`${r.name} id=${r.id} perms=${perms.length} users=${it.userCount} :: ${rel.join(',')}`)
}
console.log('sample perm', JSON.stringify(list[0].role.permissions[0]))
await browser.close()
