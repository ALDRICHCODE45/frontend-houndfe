// Reads only: opens the move panel of each «Prueba Mover» customer, picks Norte and captures the preview.
import { open, BASE, shot, tag } from './lib.mjs'
const cases = [['C1', 'move'], ['C2', 'duplicate'], ['C3', 'use-linked']]
const out = {}
for (const [width, height] of [[1440, 900], [390, 844]]) {
  for (const theme of ['light', 'dark']) {
    const { browser, page, errors } = await open({ width, height, theme })
    for (const [key, name] of cases) {
      await page.goto(`${BASE}/pos/customers/${process.env[key]}`, { waitUntil: 'networkidle' })
      await page.getByRole('button', { name: /Más acciones del cliente/ }).click()
      await page.getByRole('menuitem', { name: 'Mover a otra sucursal…' }).click()
      const panel = page.getByTestId('customer-move-panel')
      await panel.waitFor()
      await page.getByRole('radio', { name: /Sucursal Norte/ }).click()
      await page.waitForResponse((r) => r.url().includes('/move/preview'), { timeout: 15000 }).catch(() => {})
      await page.waitForTimeout(600)
      await page.fill('#customer-move-reason', 'Prueba: se registró en Centro por error')
      await shot(page, `${name}-${tag(width, theme)}-top`)
      const primary = page.getByTestId('customer-move-primary')
      const state = { disabled: await primary.isDisabled(), label: (await primary.textContent())?.trim(), summary: (await page.getByTestId('customer-move-footer').textContent())?.replace(/\s+/g, ' ').trim() }
      await page.locator('[data-testid="customer-move-panel"]').evaluate((el) => el.closest('[data-slot="body"], .overflow-y-auto')?.scrollTo(0, 99999))
      await page.mouse.wheel(0, 4000)
      await shot(page, `${name}-${tag(width, theme)}-bottom`)
      out[`${name}-${tag(width, theme)}`] = { ...state, text: (await panel.textContent())?.replace(/\s+/g, ' ').slice(0, 1500) }
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
    out[`errors-${tag(width, theme)}`] = errors
    await browser.close()
  }
}
console.log(JSON.stringify(out, null, 1))
