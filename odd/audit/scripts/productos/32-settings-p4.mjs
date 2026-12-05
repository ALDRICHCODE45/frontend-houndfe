import { withAdmin, go, shot, text, sleep, BASE } from './lib.mjs'
import fs from 'node:fs'

const p4 = fs.readFileSync('/tmp/houndfe-audit/productos/p4.txt', 'utf8').trim().split('/').pop()
await withAdmin(async ({ page }) => {
  await go(page, '/system/catalog-settings')
  await sleep(1000)
  const t = await text(page)
  const i = t.indexOf('ficha publicada')
  console.log('SETTING', t.slice(Math.max(0, i - 300), i + 200))
  await page.getByText('Mostrar solo productos con ficha publicada').first().scrollIntoViewIfNeeded().catch(() => {})
  await shot(page, '32-catalog-setting')
  await page.goto(`${BASE}/catalogo/centro/p/${p4}`); await page.waitForLoadState('networkidle'); await sleep(1500)
  await shot(page, '32-p4-catalog')
  const d = await text(page)
  console.log('P4', d.slice(d.indexOf('Audit Producto 4'), d.indexOf('Audit Producto 4') + 700))
})
