// Evidence shots: multi-word search, a catalog-enabled product with variants that is missing, page titles.
import { launch, shot } from './lib.mjs'
const { browser, page } = await launch()
const B = 'http://localhost:4173/catalogo/centro'
for (const [q, id] of [['croquetas perro adulto', 'multiword'], ['croqueta perro', 'twowords'], ['Arnés Acolchado', 'missing-arnes'], ['Kit de pecera', 'missing-kit']]) {
  await page.goto(`${B}?q=${encodeURIComponent(q)}`, { waitUntil: 'commit' }); await page.waitForTimeout(2500)
  const t = await page.evaluate(() => document.body.innerText)
  console.log(`«${q}»:`, t.match(/Mostrando[^\n]*|No encontramos[^\n]*/)?.[0])
  await page.locator('#catalogo, main').first().scrollIntoViewIfNeeded().catch(() => {})
  await shot(page, `cat-38-search-${id}`, { fullPage: false })
}
for (const p of ['/catalogo', '/catalogo/centro', '/catalogo/centro/p/44ee9118-4073-45f6-8122-0c816b72eb53', '/catalogo/norte']) {
  await page.goto(`http://localhost:4173${p}`, { waitUntil: 'commit' }); await page.waitForTimeout(2000)
  console.log('TITLE', p, '→', await page.title(), '| description:', await page.locator('meta[name="description"]').getAttribute('content').catch(() => null), '| og:title:', await page.locator('meta[property="og:title"]').getAttribute('content').catch(() => null), '| lang:', await page.evaluate(() => document.documentElement.lang))
}
await browser.close()
