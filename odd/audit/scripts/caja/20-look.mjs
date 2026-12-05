// node 20-look.mjs <userKey|admin> <path> <shotId> [width] [height] [dark]
import { launch, adminCreds, userCreds, shot, text, BASE } from './lib.mjs'
const [who, p, id, w = '1440', h = '900', scheme = 'light'] = process.argv.slice(2)
const creds = who === 'admin' ? adminCreds() : userCreds(who)
const { browser, page, log, asLogin } = await launch({ as: who, width: +w, height: +h, colorScheme: scheme })
await asLogin(creds)
await page.goto(BASE + p)
await page.waitForLoadState('networkidle')
await page.waitForTimeout(1500)
await shot(page, id)
console.log(page.url())
console.log(await text(page))
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
