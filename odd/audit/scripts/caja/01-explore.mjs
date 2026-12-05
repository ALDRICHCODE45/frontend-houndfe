import { launch, login, adminCreds, shot, text, BASE, apiGet } from './lib.mjs'

const { browser, page, log } = await launch()
await login(page, adminCreds())
console.log('after login', page.url())
await page.goto(`${BASE}/pos/caja`)
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1500)
await shot(page, 'x-caja-admin-landing')
console.log((await text(page)).slice(0, 3000))
const regs = await apiGet(page, '/cash-registers')
console.log('registers', regs.status, JSON.stringify(regs.body).slice(0, 1500))
console.log(log.join('\n'))
await browser.close()
