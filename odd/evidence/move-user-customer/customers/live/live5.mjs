// Reads only: LINKED_CUSTOMER_ARCHIVED on a destination card, COPY_AND_LINK panel, and the Norte record
// of a moved customer (movedFrom; «Ventas en Centro» is phase 4).
import { open, BASE, shot, tag } from './lib.mjs'
const out = {}
for (const [width, height, theme] of [[1440, 900, 'light'], [390, 844, 'dark'], [1440, 900, 'dark'], [390, 844, 'light']]) {
  const { browser, page, errors } = await open({ width, height, theme })
  for (const [key, name] of [['C8', 'linked-archived'], ['C6', 'copy-and-link']]) {
    await page.goto(`${BASE}/pos/customers/${process.env[key]}`, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: /Más acciones del cliente/ }).click()
    await page.getByRole('menuitem', { name: 'Mover a otra sucursal…' }).click()
    await page.getByTestId('customer-move-panel').waitFor()
    await page.waitForTimeout(1200)
    const norte = page.getByRole('radio', { name: /Sucursal Norte/ })
    out[`${name}-${tag(width, theme)}`] = { norteDisabled: await norte.getAttribute('aria-disabled'), norteText: (await norte.textContent())?.replace(/\s+/g, ' ') }
    if (name === 'copy-and-link') await norte.click()
    await shot(page, `${name}-${tag(width, theme)}`)
    await page.keyboard.press('Escape')
  }
  out[`errors-${tag(width, theme)}`] = errors
  await browser.close()
}
for (const [width, height, theme] of [[1440, 900, 'light'], [390, 844, 'dark']]) {
  const { browser, page, errors } = await open({ width, height, theme, tenant: 'Sucursal Norte' })
  await page.goto(`${BASE}/pos/customers/${process.env.N1}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  await shot(page, `norte-moved-from-${tag(width, theme)}`)
  out[`norte-${tag(width, theme)}`] = { tenant: await page.evaluate(() => localStorage.getItem('hound.auth.currentTenant')), card: (await page.getByTestId('customer-linked-sales').textContent().catch(() => null))?.replace(/\s+/g, ' '), errors }
  await browser.close()
}
console.log(JSON.stringify(out, null, 1))
