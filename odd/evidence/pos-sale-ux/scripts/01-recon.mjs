import { launch, login, shot, BASE } from './lib.mjs'
const browser = await launch()
const { ctx, page } = await login(browser)
console.log('url', page.url())
await page.goto(BASE + '/pos/ventas/nueva')
await page.waitForTimeout(3000)
console.log('url', page.url())
await shot(page, 'recon-1366x768')
// dump interactive structure
const info = await page.evaluate(() => {
  const out = []
  for (const el of document.querySelectorAll('button, input, select, [role="tab"], [role="button"], a')) {
    const r = el.getBoundingClientRect()
    if (!r.width) continue
    out.push(`${el.tagName.toLowerCase()} [${el.getAttribute('aria-label') || ''}] "${(el.innerText || el.placeholder || '').trim().slice(0, 40).replace(/\n/g, ' ')}" ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`)
  }
  return { lang: document.documentElement.lang, title: document.title, out }
})
console.log(info.lang, info.title)
console.log(info.out.join('\n'))
await browser.close()
