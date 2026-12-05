// Public catalog, anonymous: landing, branch list, first branch page.
import { launch, shot } from './lib.mjs'
const { browser, page, log } = await launch()
const api = []
page.on('request', (r) => { if (r.url().includes(':3003/')) api.push(r.method() + ' ' + r.url().split('3003')[1]) })
const body = () => page.evaluate(() => document.body.innerText)
let t0 = Date.now()
await page.goto('http://localhost:4173/catalogo', { waitUntil: 'commit' })
await page.waitForFunction(() => document.body.innerText.length > 200, null, { timeout: 20000 }).catch(() => {})
console.log('first content ms', Date.now() - t0)
await page.waitForTimeout(2500)
console.log('TITLE', await page.title(), '| meta desc', await page.locator('meta[name=description]').getAttribute('content').catch(() => null))
console.log('URL', page.url())
console.log((await body()).replace(/\n+/g, ' | ').slice(0, 2500))
console.log('LINKS', (await page.locator('a[href]').evaluateAll((els) => els.map((e) => `${e.innerText.trim().replace(/\s+/g, ' ').slice(0, 40)} -> ${e.getAttribute('href')}`))).slice(0, 40))
console.log('API', api.join(' ; '))
await shot(page, 'cat-30-landing')
console.log(log.join('\n'))
await browser.close()
