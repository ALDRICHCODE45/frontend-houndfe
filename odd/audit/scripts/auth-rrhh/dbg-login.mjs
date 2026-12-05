// Captures what the login form shows when the backend answers 429 (rate limit).
import { launch, shot, BASE, text, sleep, adminCreds, login } from './lib.mjs'
const { browser, page, log } = await launch()
await login(page, adminCreds())
await sleep(1500)
console.log(page.url()); await shot(page, 'login-08-rate-limited')
console.log((await text(page)).slice(0, 300)); console.log(log.join('\n'))
await browser.close()
