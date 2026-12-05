import { launch, adminCreds, text, shot } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
console.log('url', page.url())
console.log((await text(page)).slice(0, 300))
console.log(log.join('\n'))
await browser.close()
