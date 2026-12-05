import { launch, shot, BASE, text, sleep, PRIV } from './lib.mjs'
const { browser, context, page, log } = await launch({ state: `${PRIV}/admin-centro-state.json` })
const out = (...a) => console.log(...a)
await page.goto(`${BASE}/dashboard`)
await page.waitForLoadState('networkidle'); await sleep(800)
const names = await page.evaluate(() => [...document.querySelectorAll('button, [role=button]')].filter(b => { const r = b.getBoundingClientRect(); return r.y < 80 || r.x < 260 }).map((b) => { const r = b.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)}|${b.getAttribute('aria-label') || ''}|${b.getAttribute('title') || ''}|${b.innerText.trim().slice(0, 30).replace(/\n/g,' ')}` }))
out(names.join('\n'))
await browser.close()
