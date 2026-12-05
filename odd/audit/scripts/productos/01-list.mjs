import { withAdmin, go, shot, text, sleep } from './lib.mjs'

await withAdmin(async ({ page }) => {
  await go(page, '/pos/products')
  await shot(page, '01-list-full', { full: true })
  const t = await text(page)
  console.log(t.slice(-1500))
  // toolbar controls
  const btns = await page.locator('button:visible').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim()).filter(Boolean))
  console.log('BUTTONS', JSON.stringify(btns))
  console.log('checkboxes', await page.locator('input[type=checkbox], [role=checkbox]').count())
  // Tipo filter
  await page.getByText('Tipo · Todos').click()
  await sleep(500)
  await shot(page, '01-tipo-open')
  console.log('TIPO OPTIONS', await page.locator('[role=option], [role=menuitem], [role=listbox] *').allInnerTexts())
  await page.keyboard.press('Escape')
  // Columns
  await page.getByRole('button', { name: 'Columnas' }).click()
  await sleep(500)
  await shot(page, '01-columnas-open')
  console.log('COLS', (await text(page, '[role=menu], [role=dialog], [data-reka-popper-content-wrapper]')).slice(0, 800))
  await page.keyboard.press('Escape')
  // Row menu
  await page.locator('tbody tr').first().locator('button').last().click()
  await sleep(500)
  await shot(page, '01-row-menu')
  console.log('ROWMENU', await page.locator('[role=menuitem]').allInnerTexts())
  await page.keyboard.press('Escape')
})
