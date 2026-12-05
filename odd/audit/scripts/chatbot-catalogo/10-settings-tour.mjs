import { launch, adminCreds, text, shot, guardWhatsApp } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
const blocked = await guardWhatsApp(page) // PUT blocked here
await asLogin(adminCreds())
const t0 = Date.now()
await page.goto('http://localhost:4173/sistema/atencion-chatbot', { waitUntil: 'commit' })
await page.getByRole('tablist', { name: 'Secciones' }).waitFor()
console.log('visible ms', Date.now() - t0)
await page.waitForTimeout(1000)
const tabs = await page.getByRole('tab').allInnerTexts()
console.log('TABS', tabs)
for (let i = 0; i < tabs.length; i++) {
  await page.getByRole('tab').nth(i).click(); await page.waitForTimeout(600)
  const t = await text(page)
  console.log(`\n======= TAB ${tabs[i].replace(/\s+/g, ' ')} selected=${await page.getByRole('tab').nth(i).getAttribute('aria-selected')} url=${page.url()}\n` + t.slice(t.indexOf('Atención del chatbot')).replace(/\n{2,}/g, '\n').slice(0, 3500))
  await shot(page, `cb-10-settings-tab${i + 1}`)
}
console.log('BLOCKED', blocked)
console.log(log.join('\n'))
await browser.close()
