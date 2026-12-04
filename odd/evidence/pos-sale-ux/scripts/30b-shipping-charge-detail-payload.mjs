// T6 read-only: capture the GET detail payload of S-000029 (decision + resolution) through the FE, to see
// why the resolution line shows no amount. Phones redacted; only the decision object is printed.
import { launch, login, BASE } from './lib.mjs'
const ID = process.argv[2] || 'd50d050f-8bd8-4b33-8093-1d2032a18c35'
const browser = await launch()
const { ctx, page } = await login(browser)
let body = null
page.on('response', async (r) => { if (r.url().endsWith('/chatbot-requests/' + ID)) body = await r.json().catch(() => null) })
await page.goto(BASE + '/chatbot/solicitudes/' + ID); await page.waitForTimeout(4000)
const req = body?.request ?? body
const pick = { status: req?.status, decisionKeys: req?.decision && Object.keys(req.decision), resolution: req?.decision?.resolution, requestResolution: req?.resolution }
console.log(JSON.stringify(pick, null, 2).replace(/\+?52\d{10}|\b\d{10}\b/g, '[phone]'))
console.log('topKeys', body && Object.keys(body), 'reqKeys', req && Object.keys(req))
await ctx.close(); await browser.close()
