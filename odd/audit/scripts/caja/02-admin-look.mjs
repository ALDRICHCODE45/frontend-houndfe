import { launch, login, adminCreds, shot, text, BASE } from './lib.mjs'

const { browser, page, log } = await launch()
await login(page, adminCreds())
for (const [id, p] of [['x-admin-roles', '/admin/roles'], ['x-admin-users', '/admin/users']]) {
  await page.goto(BASE + p)
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1000)
  await shot(page, id, { fullPage: false })
  console.log('=====', p, '\n', (await text(page)).slice(0, 2500))
}
console.log(log.join('\n'))
await browser.close()
