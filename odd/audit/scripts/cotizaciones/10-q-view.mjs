// Read-only: screenshot a quotation detail in scroll steps and dump its text.
import { launch, ensureSession, adminCreds, settle, BASE, scrollShots, overflowX } from './lib.mjs'

const [QID, id = 'q-view', w = '1440', h = '900', dark = ''] = process.argv.slice(2)
const { browser, context, page } = await launch({ state: 'admin', log: false, width: +w, height: +h, dark: !!dark })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + (QID.startsWith('/') ? QID : '/pos/cotizaciones/' + QID))
await settle(page, 2500)
console.log('overflowX', await overflowX(page))
await scrollShots(page, id, 6)
const txt = await page.locator('body').innerText()
console.log(txt.slice(txt.indexOf('Cotización') > 0 ? 0 : 0, 6000))
await browser.close()
