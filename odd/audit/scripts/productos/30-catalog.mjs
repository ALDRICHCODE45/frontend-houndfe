import { launch, shot, text, sleep, BASE } from './lib.mjs'

const { browser, page, log } = await launch()
try {
  await page.goto(`${BASE}/catalogo/centro`); await page.waitForLoadState('networkidle'); await sleep(1500)
  console.log('URL', page.url())
  await shot(page, '30-catalog-home')
  const t = await text(page)
  console.log(t.slice(0, 1200))
  const s = page.locator('input[type=search], input[placeholder*="Busca" i]').first()
  if (await s.count()) { await s.fill('Audit'); await sleep(2000); await page.waitForLoadState('networkidle').catch(() => {}) }
  await shot(page, '30-catalog-search')
  const t2 = await text(page)
  const i = t2.indexOf('Audit')
  console.log('SEARCH', i, t2.slice(Math.max(0, i - 200), i + 800))
} catch (e) { console.log('ERROR', e.message.slice(0, 300)); await shot(page, '_error') } finally { console.log(log.join('\n')); await browser.close() }
