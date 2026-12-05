// Public catalog, anonymous: header menus and product detail pages (images, variants, stock, price, WhatsApp link).
import { launch, shot } from './lib.mjs'
const { browser, page, log } = await launch()
const B = 'http://localhost:4173/catalogo/centro'
await page.goto(B, { waitUntil: 'commit' }); await page.locator('a[href*="/p/"]').first().waitFor(); await page.waitForTimeout(1200)
await page.locator('button', { hasText: 'Categorías' }).first().click(); await page.waitForTimeout(700)
await shot(page, 'cat-33-header-categorias', { fullPage: false })
console.log('after Categorías click: url', page.url(), 'expanded', await page.locator('button', { hasText: 'Categorías' }).first().getAttribute('aria-expanded'), '| popups', (await page.locator('[data-state=open], [role=menu], [role=dialog]').allInnerTexts()).map((x) => x.replace(/\n+/g, ' | ').slice(0, 300)))
await page.keyboard.press('Escape'); await page.waitForTimeout(300)
await page.locator('button', { hasText: 'Centro' }).first().click(); await page.waitForTimeout(700)
await shot(page, 'cat-33-header-sucursal', { fullPage: false })
console.log('after Sucursal click: popups', (await page.locator('[data-state=open], [role=menu], [role=dialog], [role=listbox]').allInnerTexts()).map((x) => x.replace(/\n+/g, ' | ').slice(0, 300)))
await page.keyboard.press('Escape')
const ids = {
  audit1: '44ee9118-4073-45f6-8122-0c816b72eb53',
  audit4variants: '879424f7-82e9-4949-9deb-c36cf4b8d761',
  agotado: '48276603-ec6c-4289-8582-e2c03d2f21ff',
  pocas: 'f9171d9d-fe41-4506-8184-f4c9aeb53066',
  consultar: '7a069d3b-09e3-4ec2-b46b-c9ec5b1ed0bc',
  pecera: '582fc7c6-bc42-4a83-9053-661843878bcc',
}
for (const [k, id] of Object.entries(ids)) {
  const t0 = Date.now()
  await page.goto(`${B}/p/${id}`, { waitUntil: 'commit' })
  await page.locator('h1').first().waitFor({ timeout: 15000 }).catch(() => {})
  const ms = Date.now() - t0
  await page.waitForTimeout(1500)
  const t = await page.evaluate(() => document.querySelector('main')?.innerText ?? document.body.innerText)
  const wa = await page.locator('a[href*="wa.me"], a[href*="whatsapp"]').evaluateAll((els) => els.map((e) => `${e.innerText.trim()} -> ${decodeURIComponent(e.getAttribute('href'))}`))
  const waBtns = await page.locator('button, a').filter({ hasText: /WhatsApp/ }).evaluateAll((els) => els.map((e) => `${e.tagName}:${e.innerText.trim()}:disabled=${e.disabled ?? ''}:${e.getAttribute('href') ?? ''}:${e.getAttribute('aria-disabled') ?? ''}`))
  const imgs = await page.locator('main img').evaluateAll((els) => els.map((e) => `${e.alt}|${e.naturalWidth}x${e.naturalHeight}`))
  console.log(`\n##### ${k} (${ms} ms) title=«${await page.title()}» url=${page.url().replace(B, '')}\n${t.replace(/\n+/g, ' | ').slice(0, 1600)}\n WA links: ${JSON.stringify(wa)}\n WA buttons: ${JSON.stringify(waBtns)}\n imgs: ${imgs.join(' ; ')}`)
  await shot(page, `cat-33-detail-${k}`, { fullPage: true })
}
console.log(log.join('\n'))
await browser.close()
