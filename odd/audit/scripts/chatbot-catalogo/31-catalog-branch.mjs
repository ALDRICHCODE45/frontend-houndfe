// Public catalog, anonymous: branch page browse, controls, API calls.
import { launch, shot } from './lib.mjs'
const { browser, page, log } = await launch()
const api = []
page.on('request', (r) => { if (r.url().includes(':3003/')) api.push(r.method() + ' ' + r.url().split('3003')[1]) })
const body = () => page.evaluate(() => document.body.innerText)
const t0 = Date.now()
await page.goto('http://localhost:4173/catalogo/centro', { waitUntil: 'commit' })
await page.locator('article, [data-testid*=product], a[href*="/p/"]').first().waitFor({ timeout: 20000 }).catch(() => {})
console.log('first product visible ms', Date.now() - t0)
await page.waitForTimeout(2500)
console.log('TITLE', await page.title())
console.log((await body()).replace(/\n+/g, ' | ').slice(0, 5000))
console.log('\nCONTROLS', await page.locator('button, input, select, [role=combobox], a[href]').evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => `${e.tagName}${e.getAttribute('role') ? '/' + e.getAttribute('role') : ''}:${(e.innerText || e.getAttribute('aria-label') || e.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 35)}${e.getAttribute('aria-pressed') ? '[p=' + e.getAttribute('aria-pressed') + ']' : ''}${e.getAttribute('href') ? '->' + e.getAttribute('href') : ''}`).slice(0, 120)))
console.log('\nAPI', api.join('\n'))
await shot(page, 'cat-31-branch', { fullPage: true })
await shot(page, 'cat-31-branch-fold', { fullPage: false })
console.log(log.join('\n'))
await browser.close()
