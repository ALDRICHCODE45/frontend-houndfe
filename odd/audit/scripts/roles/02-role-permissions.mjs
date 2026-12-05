// Opens the permissions slideover of every role and dumps its text.
import fs from 'node:fs'
import { launch, login, adminCreds, shot, settle, BASE, TMP } from './lib.mjs'

const { browser, page } = await launch({ creds: adminCreds() })
await login(page, adminCreds())
await page.goto(BASE + '/admin/roles')
await settle(page, 2000)
const names = await page.locator('tbody tr td:first-child a, tbody tr td:first-child button, tbody tr td:first-child .hf-row-primary').allInnerTexts()
console.log('roles:', names)
const out = {}
const rows = page.locator('tbody tr')
const n = await rows.count()
for (let i = 0; i < n; i++) {
  const row = rows.nth(i)
  const name = (await row.locator('td').first().innerText()).split('\n')[0].trim()
  await row.locator('td').last().locator('button').click()
  await page.waitForTimeout(500)
  const menu = await page.locator('[role=menu]').innerText().catch(() => '')
  console.log(`== ${name} menu:`, menu.replace(/\n/g, ' | '))
  await page.getByRole('menuitem', { name: /Permisos/ }).click()
  await settle(page, 1500)
  const dlg = page.locator('[role=dialog]').last()
  const txt = await dlg.innerText()
  out[name] = txt
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  await shot(page, `perm-${slug}`)
  // scroll the dialog body to capture more
  await dlg.evaluate(el => { const s = [...el.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== 'visible'); if (s) s.scrollTop = s.scrollHeight / 2 })
  await page.waitForTimeout(400)
  await shot(page, `perm-${slug}-mid`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(800)
}
fs.writeFileSync(TMP + '/role-permissions.json', JSON.stringify(out, null, 2))
await browser.close()
