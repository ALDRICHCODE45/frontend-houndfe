// Cleanup: close every audit sale tab (confirming discard), record the close-tab confirmation and what remains.
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'
const browser = await launch()
const { page } = await login(browser, VIEWPORTS['1920x1080'])
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(3500)
const out = { before: await page.locator('[data-testid^="tab-"]').allInnerTexts(), steps: [] }
for (let k = 0; k < 6; k++) {
  if (await page.getByRole('button', { name: 'Volver a venta' }).count()) { await page.getByRole('button', { name: 'Volver a venta' }).click(); await page.waitForTimeout(1500) }
  const closes = page.locator('[data-testid^="close-tab-"]')
  const n = await closes.count()
  const tabs = await page.locator('[data-testid^="tab-"]').allInnerTexts()
  if (!n) break
  if (n === 1 && /^\s*Venta \d+\s*$/.test(tabs[0])) break // single empty tab: nothing left of ours to discard
  await closes.first().click(); await page.waitForTimeout(1200)
  const dlg = page.locator('[role="dialog"], [role="alertdialog"]')
  if (await dlg.count()) {
    const txt = (await dlg.last().innerText()).replace(/\n+/g, ' | ')
    out.steps.push('confirm: ' + txt.slice(0, 300))
    if (k === 0) await shot(page, 'A-close-tab-confirm-1920x1080')
    const btns = await dlg.last().getByRole('button').allInnerTexts()
    out.steps.push('buttons: ' + btns.join(' / '))
    const b = dlg.last().getByRole('button').filter({ hasText: /Descartar|Eliminar|Cerrar venta|Cerrar|Confirmar|S[ií]/ }).last()
    await b.click(); await page.waitForTimeout(2000)
  } else out.steps.push('closed without confirmation: ' + tabs[0].replace(/\n/g, ' '))
}
out.after = await page.locator('[data-testid^="tab-"]').allInnerTexts()
out.afterCart = (await page.locator('[data-testid="cart-body"]').innerText().catch(() => '')).replace(/\n+/g, ' | ').slice(0, 200)
await shot(page, 'Z-after-cleanup-1920x1080')
console.log(JSON.stringify(out, null, 1))
await browser.close()
