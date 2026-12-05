// Read-only peek at the POS sale workspace: tabs, localStorage keys, screenshot.
import { launch, ensureSession, adminCreds, shot, settle, BASE } from './lib.mjs'
const [id = 'pos-peek'] = process.argv.slice(2)
const { browser, context, page } = await launch({ state: 'admin', log: false })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/ventas/nueva')
await settle(page, 3000)
console.log(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('pos')).map(k => k + '=' + localStorage.getItem(k).slice(0, 80)).join('\n')))
await shot(page, id)
const tabs = await page.locator('[role=tab], [role=tablist] *').allInnerTexts()
console.log('TABS', JSON.stringify(tabs).slice(0, 400))
await browser.close()
