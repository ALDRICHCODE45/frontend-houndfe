// A: empty state, search, chips overflow, Ctrl K at four viewports.
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const results = {}
for (const [name, vp] of Object.entries(VIEWPORTS)) {
  const { ctx, page } = await login(browser, vp)
  await page.goto(BASE + '/pos/ventas/nueva')
  await page.waitForTimeout(3000)
  const tabs = await page.locator('[data-testid^="tab-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') + ':' + e.innerText.trim()))
  await shot(page, `A-empty-${name}`)
  // chips
  const chips = await page.evaluate(() => {
    const input = document.querySelector('input[aria-label="Buscar producto"]')
    const btns = [...document.querySelectorAll('button')].filter((b) => /^(Todo|Alimento para perro|Accesorios|Alimento para gato|Higiene|Acuario|Salud|Servicios)/.test(b.innerText.trim()))
    const parent = btns[0]?.parentElement
    const cs = parent ? getComputedStyle(parent) : null
    return {
      inputW: input?.getBoundingClientRect().width,
      count: btns.length,
      visible: btns.map((b) => { const r = b.getBoundingClientRect(); return { t: b.innerText.trim().replace(/\s+/g, ' '), x: Math.round(r.x), r: Math.round(r.right), y: Math.round(r.y), h: Math.round(r.height), pressed: b.getAttribute('aria-pressed') } }),
      parent: parent ? { overflowX: cs.overflowX, flexWrap: cs.flexWrap, sw: parent.scrollWidth, cw: parent.clientWidth, right: Math.round(parent.getBoundingClientRect().right), role: parent.getAttribute('role'), label: parent.getAttribute('aria-label') } : null,
      vw: innerWidth,
      docSW: document.documentElement.scrollWidth,
    }
  })
  // can the chip row be scrolled by wheel horizontally / touch?
  results[name] = { tabs, chips }
  // Ctrl K
  await page.locator('body').click({ position: { x: 5, y: vp.height - 5 } }).catch(() => {})
  await page.keyboard.press('Escape')
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('Control+k')
  await page.waitForTimeout(800)
  const afterK = await page.evaluate(() => ({
    active: document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('aria-label') || document.activeElement?.getAttribute('placeholder') || ''),
    dialogs: [...document.querySelectorAll('[role="dialog"]')].map((d) => d.innerText.slice(0, 80).replace(/\n/g, ' | ')),
  }))
  results[name].ctrlK = afterK
  await shot(page, `A-ctrlk-${name}`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  const afterEsc = await page.evaluate(() => document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('aria-label') || ''))
  results[name].afterEsc = afterEsc
  await ctx.close()
}
console.log(JSON.stringify(results, null, 1))
await browser.close()
