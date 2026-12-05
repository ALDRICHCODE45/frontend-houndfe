// node 20-create-role.mjs "<Role name>" "<description>" code1,code2  — creates a role via /admin/roles and grants codes.
import { launch, adminCreds, text, shot } from './lib.mjs'
const [name, desc, codes] = process.argv.slice(2)
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
const sleep = (ms) => page.waitForTimeout(ms)
await page.goto('http://localhost:4173/admin/roles'); await sleep(2500)
if (!(await page.locator('tbody tr').filter({ hasText: name }).count())) {
  await page.getByRole('button', { name: /Crear rol|Nuevo rol/ }).click(); await sleep(1200)
  const d = page.getByRole('dialog').last()
  await d.locator('input').first().fill(name)
  await d.locator('textarea, input').nth(1).fill(desc)
  await d.getByRole('button', { name: 'Crear rol' }).click(); await sleep(2000)
  await page.goto('http://localhost:4173/admin/roles'); await sleep(2500)
}
const row = page.locator('tbody tr').filter({ hasText: name })
await row.locator('button').last().click(); await sleep(600)
await page.getByRole('menuitem', { name: /ermisos/ }).first().click(); await sleep(1500)
const d = page.getByRole('dialog').last()
// codes are «Group label=code»; expand the group and click the code text
for (const pair of codes.split(',')) {
  const [group, code] = pair.split('=')
  await d.getByText(group, { exact: true }).first().click(); await sleep(500)
  const inner = (await d.innerText()); const gi = inner.indexOf(group)
  console.log('group content:', inner.slice(gi, gi + 300).replace(/\n+/g, ' | '))
  const el = d.getByText(code, { exact: true }).first()
  await el.scrollIntoViewIfNeeded(); await el.click(); await sleep(250)
}
console.log('footer', await d.getByText(/permisos seleccionados/).innerText())
const t = (await d.innerText()).replace(/\n{2,}/g, '\n'); const i = t.toLowerCase().indexOf('chatbot'); console.log('chatbot area:', t.slice(Math.max(0, i - 200), i + 1500).replace(/\n/g, ' | '))
await shot(page, `cb-20-role-${name.replace(/\W+/g, '-')}`)
await d.getByRole('button', { name: 'Guardar permisos' }).click(); await sleep(2000)
console.log('after save', (await text(page)).match(new RegExp(name + '[^\\n]*\\n[^\\n]*\\n[^\\n]*'))?.[0])
console.log(log.join('\n'))
await browser.close()
