import { launch, shot, BASE, text, sleep, adminCreds, loginFresh } from './lib.mjs'

const { browser, page, log } = await launch()
const out = (...a) => console.log(...a)
await loginFresh(page, adminCreds())
await page.goto(`${BASE}/perfil`); await page.waitForLoadState('networkidle'); await sleep(1200)
await shot(page, 'perfil-01-full', { full: true })
out('PERFIL:', (await text(page)).split('Mi perfil').slice(1).join('Mi perfil').slice(0, 3000))
const sw = page.getByRole('switch')
out('switch count', await sw.count())
for (let i = 0; i < await sw.count(); i++) {
  const s = sw.nth(i)
  out(i, await s.getAttribute('aria-label'), await s.getAttribute('aria-checked'), await s.isDisabled())
}
out('buttons', (await page.getByRole('button').allInnerTexts()).filter(Boolean).join(' | '))
out('LOG', log.join('\n'))
await browser.close()
