import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
await withAdmin(async ({ page, log }) => {
  await page.goto(url + '/editorial'); await page.waitForLoadState('networkidle'); await sleep(1500)
  await page.getByRole('button', { name: 'Familia' }).click(); await sleep(500)
  console.log('FAMILIAS', await page.getByRole('option').allInnerTexts())
  await shot(page, '27-familias')
  await page.getByRole('option', { name: /Alimento/i }).first().click(); await sleep(1500)
  await shot(page, '27-family-food')
  console.log('=====FOOD\n', (await text(page)).slice(150, 5000))
  const b2 = await page.locator('button:visible').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 60)).filter(Boolean))
  console.log('BTNS', JSON.stringify(b2.slice(5)))
})
