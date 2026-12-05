import { withAdmin, go, shot, text, sleep } from './lib.mjs'

const rows = async (page) => (await page.locator('tbody tr').allInnerTexts()).map((r) => r.replace(/\s+/g, ' ').trim().slice(0, 110))

await withAdmin(async ({ page }) => {
  await go(page, '/pos/products')
  const search = page.getByPlaceholder('Buscar productos...')
  for (const q of ['alimento gato', 'RC-CAC-3', 'rc-cac', 'Royal', '7501', 'zzzzqqq']) {
    await search.fill(q)
    await sleep(1500)
    await page.waitForLoadState('networkidle').catch(() => {})
    const r = await rows(page)
    const footer = (await text(page)).match(/Mostrando[^\n]*/)?.[0]
    console.log(`Q="${q}" -> ${r.length} rows; ${footer}\n  ${r.slice(0, 4).join('\n  ')}`)
    if (q === 'zzzzqqq') await shot(page, '02-search-empty')
  }
  console.log('URL', page.url())
  await search.fill('')
  await sleep(1200)
  // Tipo = Servicio
  await page.getByRole('button', { name: 'Tipo' }).click().catch(async () => page.getByText('Tipo · Todos').click())
  await sleep(400)
  await page.getByRole('option', { name: 'Servicio' }).click()
  await sleep(1500)
  console.log('SERVICIO', (await rows(page)).slice(0, 5), (await text(page)).match(/Mostrando[^\n]*/)?.[0], page.url())
  await shot(page, '02-tipo-servicio')
  await page.reload(); await page.waitForLoadState('networkidle'); await sleep(800)
  console.log('AFTER RELOAD filter text:', (await text(page)).match(/Tipo · \w+/)?.[0], page.url())
  // sorting by Precio
  await go(page, '/pos/products')
  await page.getByRole('button', { name: 'Opciones de la columna Precio' }).click()
  await sleep(400)
  console.log('PRECIO MENU', await page.locator('[role=menuitem]').allInnerTexts())
  await shot(page, '02-col-menu')
  const desc = page.locator('[role=menuitem]').filter({ hasText: /desc|mayor|Z/i }).first()
  if (await desc.count()) { await desc.click(); await sleep(1500) }
  console.log('SORTED', (await rows(page)).slice(0, 4))
  // page 2 + page size
  await page.getByRole('button', { name: 'Page 2' }).click()
  await sleep(1500)
  console.log('PAGE2', (await text(page)).match(/Mostrando[^\n]*/)?.[0], page.url())
  await page.getByRole('button', { name: '10 por página' }).click().catch(() => page.getByText('10 por página').click())
  await sleep(400)
  console.log('PAGESIZE OPTS', await page.locator('[role=option]').allInnerTexts())
  await page.keyboard.press('Escape')
})
