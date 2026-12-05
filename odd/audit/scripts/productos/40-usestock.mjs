import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
await withAdmin(async ({ page }) => {
  await page.goto(url); await page.waitForLoadState('networkidle'); await sleep(1000)
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(600)
  const sw = page.getByRole('switch').filter({ hasText: 'Controlar inventario' })
  const sw2 = (await sw.count()) ? sw : page.locator('[role=switch]').nth(1)
  await page.getByText('Controlar inventario').first().scrollIntoViewIfNeeded()
  await shot(page, '40-usestock')
  const t = await text(page)
  console.log(t.slice(t.indexOf('Controlar inventario'), t.indexOf('Controlar inventario') + 250).replace(/\n/g, ' | '))
  const sws = await page.locator('[role=switch]').evaluateAll((els) => els.map((e) => `${(e.innerText || e.closest('div')?.innerText || '').slice(0, 40).replace(/\n/g, ' ')}|disabled=${e.disabled}|${e.getAttribute('aria-checked')}`))
  console.log(sws)
  // Servicio type switch with stock
  await page.getByRole('button', { name: 'Identidad', exact: true }).click(); await sleep(400)
  await page.getByRole('radio', { name: 'Servicio' }).click(); await sleep(800)
  await shot(page, '40-to-service')
  console.log('SERVICE', (await text(page)).match(/(servicio|inventario|existencias)[^\n]*/gi)?.slice(0, 8))
})
