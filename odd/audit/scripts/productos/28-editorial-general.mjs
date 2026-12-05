import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
await withAdmin(async ({ page, log }) => {
  await page.goto(url + '/editorial'); await page.waitForLoadState('networkidle'); await sleep(1500)
  await page.getByRole('button', { name: 'Familia' }).click(); await sleep(500)
  await page.getByRole('option', { name: 'Starter: General' }).click(); await sleep(1500)
  await page.locator('#editorial-title').fill('Audit Producto 1 · Croqueta de prueba')
  await page.locator('#editorial-description').fill('Ficha creada por la auditoría del sistema. Texto editado para verificar el catálogo.')
  await sleep(500)
  await shot(page, '28-general-filled')
  console.log('=====GENERAL\n', (await text(page)).slice(150, 3000))
  const resp = page.waitForResponse((r) => r.url().includes('/editorial/draft') && r.request().method() === 'PUT', { timeout: 10000 }).catch(() => null)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  const r = await resp
  if (r) console.log('SAVE', r.status(), (await r.text()).slice(0, 300))
  await sleep(2500)
  await shot(page, '28-after-save')
  console.log('=====AFTER SAVE\n', (await text(page)).slice(150, 3000))
})
