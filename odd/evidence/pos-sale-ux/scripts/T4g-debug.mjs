// T4g debug helper: inspect the screen around one step (read-only unless T4G_CLOSE_TAB is set,
// which closes that EMPTY tab created by an earlier T4g run).
import { BASE, launch, login, sleep, shot, VIEWPORTS } from './T4g-lib.mjs'

const browser = await launch()
const out = {}
try {
  const { ctx, page } = await login(browser, VIEWPORTS['1366x768'])
  await page.waitForSelector('[data-testid="draft-tabs"]', { timeout: 15000 })
  out.tabs = await page.locator('[data-testid="draft-tabs"] [data-testid^="tab-"][data-sales-pos-state]').evaluateAll((els) =>
    els.map((e) => `${e.getAttribute('data-testid')}=${e.innerText.replace(/\s+/g, ' ').trim()}`),
  )
  out.dialogs = await page.locator('[role="dialog"]:visible').count()
  out.searchInputs = await page.locator('input').evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => `${e.type}|${e.placeholder}|${e.getAttribute('aria-label')}`))
  out.agregar = await page.getByRole('button', { name: 'Agregar', exact: true }).count()
  out.agregarLike = await page.locator('button').evaluateAll((els) => [...new Set(els.filter((e) => /Agregar/.test(e.textContent)).map((e) => `${e.textContent.trim()}|${e.getAttribute('aria-label')}`))].slice(0, 5))
  const roles = (sel) =>
    page.locator(sel).first().evaluate((root) =>
      [...root.querySelectorAll('button, input, [role]')].map((e) => `${e.tagName}|role=${e.getAttribute('role')}|${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30)}`).slice(0, 15),
    )
  out.filterBar = await roles('[data-testid="catalog-filters-desktop"]').catch((e) => String(e))
  out.priceList = await roles('[data-testid="price-list-selector"]').catch((e) => String(e))
  await page.locator('[data-testid="price-list-menu"]').first().click().catch(() => {})
  await sleep(page, 700)
  out.priceListOpen = await page.locator('[role="menu"], [role="listbox"]').evaluateAll((els) => els.map((m) => `${m.getAttribute('role')}: ` + [...m.querySelectorAll('[role]')].map((e) => `${e.getAttribute('role')}=${e.textContent.trim().slice(0, 25)}`).join(' ; ')))
  await shot(page, 'debug-pricelist-open-1366x768')
  await page.keyboard.press('Escape')
  const id = process.env.T4G_CLOSE_TAB
  if (id) {
    await page.keyboard.press('Escape')
    const lines = await page.locator(`[data-testid="tab-${id}"]`).innerText()
    out.closeTarget = lines.replace(/\s+/g, ' ')
    if (/vacía/.test(lines)) {
      await page.locator(`[data-testid="close-tab-${id}"]`).click()
      await sleep(page, 2000)
      out.closed = (await page.locator(`[data-testid="tab-${id}"]`).count()) === 0
    }
  }
  if (process.env.T4G_READ_PERCENT) {
    await page.goto(BASE + '/sistema/punto-de-venta')
    await sleep(page, 2500)
    out.percent = await page.locator('[data-testid="pos-threshold-input"]').inputValue()
    out.percentText = await page.locator('[data-testid="pos-threshold-current"]').innerText()
  }
  await ctx.close()
} finally {
  await browser.close()
  console.log(JSON.stringify(out, null, 2))
}
