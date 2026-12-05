import { session, userCreds, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const s = await session('gerente', userCreds('gerente'))
const { page, log } = s
try {
  await go(page, '/pos/ventas/nueva'); await sleep(1000)
  console.log('cart empty?', (await text(page)).includes('Tu venta está vacía'))
  await page.locator('input[placeholder="Nombre, SKU o código"]').fill('AUDIT-PROD-2'); await sleep(2000)
  await page.getByRole('button', { name: /^Agregar$/ }).first().click(); await sleep(1500)
  await page.getByRole('button', { name: /^Cobrar/ }).first().click(); await sleep(1500)
  const dlg = page.locator('[role=dialog]').last()
  await dlg.getByRole('button', { name: /^Efectivo/ }).first().click(); await sleep(800)
  await dlg.getByRole('button', { name: /^Confirmar cobro/ }).click(); await sleep(3500)
  const t = await text(page)
  const folio = t.match(/A-\d{6}-\d+/)?.[0]
  console.log('FOLIO', folio, t.match(/Total\n\$[\d.,]+/)?.[0])
  fs.writeFileSync('/tmp/houndfe-audit/productos/sale-p2.txt', folio || '')
  await shot(page, '36-sale-p2')
} catch (e) { console.log('ERROR', e.message.slice(0, 300)); await shot(page, '_error') } finally { console.log(log.join('\n')); await s.close() }
