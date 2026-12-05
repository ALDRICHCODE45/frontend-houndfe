import { launch, ensureSession, adminCreds, shot, mainText } from './lib.mjs'
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
console.log('URL', page.url())
await shot(page, 'session')
console.log((await mainText(page, 800)))
await browser.close()
