import { launch, login, adminCreds, shot, settle, BASE } from './lib.mjs'

const { browser, page } = await launch({ creds: adminCreds() })
await login(page, adminCreds())
console.log('landing:', page.url())
await shot(page, 'admin-landing')
await page.goto(BASE + '/admin/roles')
await settle(page, 2000)
await shot(page, 'roles-list', { fullPage: true })
console.log((await page.locator('body').innerText()).slice(0, 4000))
await browser.close()
