import { withAdmin, go, shot, text, sleep } from './lib.mjs'

await withAdmin(async ({ page }) => {
  await go(page, '/pos/ventas/nueva')
  await sleep(1000)
  // tab already active
  await page.getByRole('button', { name: 'Audit Producto 1, 1 × $199.90, total $199.90' }).click(); await sleep(800)
  await shot(page, '13-line-open')
  const btns = await page.locator('button:visible').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 50)).filter(Boolean))
  console.log(JSON.stringify(btns.slice(-25)))
  const rm = page.getByRole('button', { name: /Quitar Audit Producto 1|Eliminar|Quitar producto/ }).first()
  if (await rm.count()) {
    await rm.click(); await sleep(1500)
    const c = page.getByRole('button', { name: /Confirmar|Quitar/ }).last()
    await shot(page, '13-after-remove')
  }
  const btns2 = await page.locator('button:visible').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 50)).filter(Boolean))
  console.log('AFTER', JSON.stringify(btns2.filter((b) => /Audit/.test(b))))
})
