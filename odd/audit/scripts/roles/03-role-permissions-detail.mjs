// Expands every subject in the permissions slideover and records selected codes per role.
import fs from 'node:fs'
import { launch, login, adminCreds, shot, settle, BASE, TMP } from './lib.mjs'

const only = process.argv[2] // optional role name filter
const { browser, page } = await launch({ creds: adminCreds() })
await login(page, adminCreds())
await page.goto(BASE + '/admin/roles')
await settle(page, 2000)
const out = {}
const all = new Set()
const labels = {}
const rows = page.locator('tbody tr')
const n = await rows.count()
for (let i = 0; i < n; i++) {
  const row = rows.nth(i)
  const name = (await row.locator('td').first().innerText()).split('\n')[0].trim()
  if (only && name !== only) continue
  await row.locator('td').last().locator('button').click()
  await page.getByRole('menuitem', { name: /Permisos/ }).click()
  await settle(page, 1500)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.getByRole('button', { name: 'Expandir todo' }).click()
  await page.waitForTimeout(800)
  const opts = await dlg.locator('[role=option]').evaluateAll(els => els.map(e => ({
    code: e.querySelector('code')?.textContent?.trim(),
    label: e.querySelector('.roles-perm-option__label')?.textContent?.trim(),
    desc: e.querySelector('.hf-selectable-rows__desc')?.textContent?.trim(),
    sel: e.getAttribute('aria-selected') === 'true',
  })))
  out[name] = opts.filter(o => o.sel).map(o => o.code)
  for (const o of opts) { all.add(o.code); labels[o.code] = `${o.label} — ${o.desc}` }
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  await shot(page, `perm-${slug}-expanded`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(800)
}
fs.writeFileSync(TMP + '/role-perm-detail.json', JSON.stringify({ out, labels }, null, 2))
for (const [k, v] of Object.entries(out)) console.log(`== ${k} (${v.length}):`, v.join(', '))
console.log('total distinct codes', all.size)
await browser.close()
