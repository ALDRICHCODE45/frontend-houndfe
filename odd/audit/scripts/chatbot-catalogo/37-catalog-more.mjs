// Public catalog, anonymous: unpublished/unknown branch, WhatsApp link (branch number injected in THIS browser
// only by rewriting the public branches response; no data is changed), share, zoom, 390 px.
import { launch, shot } from './lib.mjs'
const B = 'http://localhost:4173/catalogo'
const body = (p) => p.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '))
{
  const { browser, page, log } = await launch()
  for (const slug of ['norte', 'sur', 'no-existe']) {
    await page.goto(`${B}/${slug}`, { waitUntil: 'commit' }); await page.waitForTimeout(3000)
    console.log(`\n[${slug}] url=${page.url()} title=${await page.title()}\n`, (await body(page)).slice(0, 700))
    await shot(page, `cat-37-branch-${slug}`, { fullPage: false })
  }
  await page.goto(`${B}/norte/p/44ee9118-4073-45f6-8122-0c816b72eb53`, { waitUntil: 'commit' }); await page.waitForTimeout(3000)
  console.log('\n[norte product of centro]', (await body(page)).slice(0, 500))
  await page.goto(`${B}/centro/p/00000000-0000-0000-0000-000000000000`, { waitUntil: 'commit' }); await page.waitForTimeout(3000)
  console.log('\n[unknown product]', (await body(page)).slice(0, 400))
  console.log(log.join('\n'))
  await browser.close()
}
{
  const { browser, context, page, log } = await launch()
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:4173' })
  // Inject a FAKE WhatsApp number only into this browser's copy of the public branches answer.
  await page.route('http://localhost:3003/public/catalog/branches', async (route) => {
    const r = await route.fetch(); const j = await r.json()
    for (const b of j) b.whatsappNumber = '+52 55 0000 0000'
    await route.fulfill({ response: r, json: j })
  })
  await page.route('http://localhost:3003/public/catalog/centro/branch', async (route) => {
    const r = await route.fetch(); const j = await r.json(); j.whatsappNumber = '+52 55 0000 0000'; await route.fulfill({ response: r, json: j })
  })
  page.on('popup', (p) => { console.log('POPUP opened (should not happen):', p.url()); p.close() })
  await page.goto(`${B}/centro`, { waitUntil: 'commit' }); await page.locator('a[href*="/p/"]').first().waitFor(); await page.waitForTimeout(1500)
  const cardWa = await page.locator('a[href*="wa.me"]').evaluateAll((els) => els.slice(0, 20).map((e) => `${e.innerText.trim()} | ${e.getAttribute('aria-label')} | target=${e.target} | ${decodeURIComponent(e.getAttribute('href'))}`))
  console.log('\nCARD WA links (first 20):\n' + cardWa.join('\n'))
  await shot(page, 'cat-37-wa-cards', { fullPage: false })
  for (const id of ['44ee9118-4073-45f6-8122-0c816b72eb53', '48276603-ec6c-4289-8582-e2c03d2f21ff', '879424f7-82e9-4949-9deb-c36cf4b8d761', '7a069d3b-09e3-4ec2-b46b-c9ec5b1ed0bc']) {
    await page.goto(`${B}/centro/p/${id}`, { waitUntil: 'commit' }); await page.locator('h1').first().waitFor(); await page.waitForTimeout(1500)
    const wa = await page.locator('a[href*="wa.me"]').evaluateAll((els) => els.map((e) => `${e.innerText.trim()} | ${decodeURIComponent(e.getAttribute('href'))}`))
    console.log(`\nDETAIL ${id.slice(0, 8)} «${await page.locator('h1').first().innerText()}» WA:\n  ${wa.join('\n  ')}`)
    await shot(page, `cat-37-wa-detail-${id.slice(0, 8)}`, { fullPage: false })
  }
  // share + zoom on Audit Producto 1
  await page.goto(`${B}/centro/p/44ee9118-4073-45f6-8122-0c816b72eb53`, { waitUntil: 'commit' }); await page.locator('h1').first().waitFor(); await page.waitForTimeout(1200)
  await page.evaluate(() => { delete navigator.share })
  await page.getByRole('button', { name: /Compartir/ }).click(); await page.waitForTimeout(800)
  console.log('\nSHARE: clipboard=', await page.evaluate(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e.message)), '| toasts', await page.locator('[role=status], [aria-live]').allInnerTexts())
  await shot(page, 'cat-37-share', { fullPage: false })
  await page.getByRole('button', { name: /Ampliar imagen/ }).first().click(); await page.waitForTimeout(800)
  console.log('ZOOM dialog:', (await page.locator('[role=dialog]').allInnerTexts()).map((x) => x.replace(/\n+/g, ' | ')))
  await shot(page, 'cat-37-zoom', { fullPage: false })
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  console.log('after Escape dialogs', await page.locator('[role=dialog]').count(), 'focus on', await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName))
  console.log(log.join('\n'))
  await browser.close()
}
{
  const { browser, page, log } = await launch({ width: 390, height: 844 })
  const t0 = Date.now()
  await page.goto(`${B}/centro`, { waitUntil: 'commit' }); await page.locator('a[href*="/p/"]').first().waitFor(); console.log('\n390 first product ms', Date.now() - t0)
  await page.waitForTimeout(1200)
  console.log('390 scrollWidth', await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]))
  await shot(page, 'cat-37-390-list', { fullPage: false })
  await page.getByRole('link', { name: /Explorar productos/ }).click().catch(() => {}); await page.waitForTimeout(800)
  await shot(page, 'cat-37-390-list-scrolled', { fullPage: false })
  const filterBtn = page.getByRole('button', { name: /Filtrar|Filtros/ }).first()
  console.log('390 filter button', await filterBtn.count(), await filterBtn.innerText().catch(() => ''))
  if (await filterBtn.count()) { await filterBtn.click(); await page.waitForTimeout(700); await shot(page, 'cat-37-390-filters', { fullPage: false }); console.log('filters panel', (await page.locator('[role=dialog]').allInnerTexts()).map((x) => x.replace(/\n+/g, ' | ').slice(0, 500))); await page.keyboard.press('Escape') }
  await page.goto(`${B}/centro/p/44ee9118-4073-45f6-8122-0c816b72eb53`, { waitUntil: 'commit' }); await page.locator('h1').first().waitFor(); await page.waitForTimeout(1200)
  console.log('390 detail scrollWidth', await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]))
  await shot(page, 'cat-37-390-detail', { fullPage: true })
  console.log(log.join('\n'))
  await browser.close()
}
