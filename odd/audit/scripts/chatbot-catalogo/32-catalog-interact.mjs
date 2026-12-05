// Public catalog, anonymous: search, pagination, categories, sort, price context, header menus.
import { launch, shot } from './lib.mjs'
const { browser, page, log } = await launch()
const api = []
page.on('request', (r) => { if (r.url().includes(':3003/public/catalog/centro/products')) api.push(r.url().split('3003')[1]) })
const B = 'http://localhost:4173/catalogo/centro'
const summary = async () => {
  const t = await page.evaluate(() => document.body.innerText)
  const m = t.match(/Mostrando[^\n]*/)?.[0]
  const names = await page.locator('a[href*="/p/"] h3, a[href*="/p/"] [class*=name], a[href*="/p/"] [class*=title]').allInnerTexts().catch(() => [])
  return `${m ?? '(sin «Mostrando»)'} | url=${page.url().replace(B, '')} | first=${names.slice(0, 3).join(' / ')}`
}
const settle = async () => { await page.waitForTimeout(1500) }
await page.goto(B, { waitUntil: 'commit' }); await page.locator('a[href*="/p/"]').first().waitFor(); await settle()
if (!process.env.SKIP1) {
// pagination
await page.getByRole('button', { name: 'Siguiente' }).click(); await settle(); console.log('NEXT:', await summary())
await page.getByRole('button', { name: 'Página 5' }).click(); await settle(); console.log('PAGE5:', await summary(), 'nextDisabled=', await page.getByRole('button', { name: 'Siguiente' }).isDisabled())
await shot(page, 'cat-32-page5', { fullPage: false })
await page.goBack(); await settle(); console.log('BACK:', await summary())
await page.goto(B + '?page=99', { waitUntil: 'commit' }); await settle()
console.log('PAGE99:', (await page.evaluate(() => document.body.innerText)).match(/Nuestro catálogo[\s\S]{0,400}/)?.[0].replace(/\n+/g, ' | '))
await shot(page, 'cat-32-page99', { fullPage: false })
await page.goto(B + '?page=abc', { waitUntil: 'commit' }); await settle()
console.log('PAGEabc:', (await page.evaluate(() => document.body.innerText)).match(/Nuestro catálogo[\s\S]{0,300}/)?.[0].replace(/\n+/g, ' | '))
// search
await page.goto(B, { waitUntil: 'commit' }); await page.locator('a[href*="/p/"]').first().waitFor(); await settle()
for (const q of ['croqueta', 'Royal Canin', 'royal', 'CROQUETAS', 'croquetas perro adulto', 'xyzxyz', 'Pro Plan']) {
  api.length = 0
  const box = page.getByPlaceholder('Buscar productos o marcas')
  await box.fill(q); await page.waitForTimeout(700)
  const typedFetch = api.length
  await box.press('Enter'); await settle()
  console.log(`SEARCH «${q}» fetchWhileTyping=${typedFetch}:`, await summary())
  if (q === 'xyzxyz') { console.log('  empty text:', (await page.evaluate(() => document.body.innerText)).match(/Mostrando[\s\S]{0,10}|No [^\n]*|Sin [^\n]*resultado[^\n]*/g)); await shot(page, 'cat-32-search-empty', { fullPage: false }) }
}
// clear search
const clear = page.getByRole('button', { name: /Limpiar|Borrar|Quitar/ }).first()
console.log('clear buttons:', await page.getByRole('button', { name: /Limpiar|Borrar|Quitar/ }).allInnerTexts())
// categories
await page.goto(B, { waitUntil: 'commit' }); await page.locator('a[href*="/p/"]').first().waitFor(); await settle()
await page.getByRole('button', { name: /Categoría: Acuario/ }).click(); await settle(); console.log('CAT Acuario:', await summary())
await page.getByRole('button', { name: /Ver más/ }).click(); await page.waitForTimeout(400)
console.log('after Ver más:', await page.locator('button[aria-pressed]').allInnerTexts())
await page.getByRole('button', { name: /Categoría: Alimento para perro/ }).click(); await settle(); console.log('CAT +perro:', await summary(), 'pressed:', await page.locator('button[aria-pressed=true]').allInnerTexts())
await shot(page, 'cat-32-category', { fullPage: false })
// search + category combination
const box = page.getByPlaceholder('Buscar productos o marcas'); await box.fill('Royal'); await box.press('Enter'); await settle(); console.log('CAT+SEARCH:', await summary())
}
if (!process.env.SKIP2) {
// sort
await page.goto(B, { waitUntil: 'commit' }); await page.locator('a[href*="/p/"]').first().waitFor(); await settle()
await page.getByTestId('catalog-sort-menu').click(); await page.waitForTimeout(500)
const sortOpts = await page.getByRole('option').allInnerTexts(); console.log('SORT options', sortOpts)
if (sortOpts.length > 1) { await page.getByRole('option').filter({ hasText: /menor/i }).first().click().catch(() => page.getByRole('option').nth(1).click()); await settle(); console.log('SORTED:', await summary()); const prices = await page.locator('a[href*="/p/"]').evaluateAll((els) => els.map((e) => (e.innerText.match(/\$[\d,.]+/) ?? ['—'])[0])); console.log('  prices', prices.join(' ')) }
await shot(page, 'cat-32-sorted', { fullPage: false })
}
// price context
await page.locator('button', { hasText: 'Precios:' }).first().click(); await page.waitForTimeout(500)
console.log('PRICE menu:', (await page.locator('[role=menu], [role=listbox], [role=dialog]').allInnerTexts()).join(' || '))
await shot(page, 'cat-32-price-menu', { fullPage: false })
const items = page.locator('[role=menuitem], [role=option], [role=menuitemradio]')
console.log('price items', await items.allInnerTexts())
if (await items.count() > 1) { await items.nth(1).click(); await settle(); console.log('PRICE switched:', await summary()); const prices = await page.locator('a[href*="/p/"]').evaluateAll((els) => els.slice(0, 6).map((e) => (e.innerText.match(/\$[\d,.]+/) ?? ['—'])[0])); console.log('  prices', prices.join(' ')) ; await shot(page, 'cat-32-price-switched', { fullPage: false }) }
await page.keyboard.press('Escape')
// header Categorías + Sucursal
await page.getByRole('button', { name: 'Categorías' }).click(); await page.waitForTimeout(500)
console.log('CATEGORIAS menu:', (await page.locator('[role=menu], [role=dialog], [role=listbox]').allInnerTexts()).join(' || ').slice(0, 600))
await shot(page, 'cat-32-categorias-menu', { fullPage: false })
await page.keyboard.press('Escape')
await page.getByRole('button', { name: /Sucursal/ }).first().click(); await page.waitForTimeout(500)
console.log('SUCURSAL menu:', (await page.locator('[role=menu], [role=dialog], [role=listbox]').allInnerTexts()).join(' || ').slice(0, 600))
console.log(log.join('\n'))
await browser.close()
