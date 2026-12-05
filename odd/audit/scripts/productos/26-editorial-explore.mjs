import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
await withAdmin(async ({ page, log }) => {
  await page.goto(url + '/editorial'); await page.waitForLoadState('networkidle'); await sleep(1500)
  await shot(page, '26-editorial-initial')
  console.log((await text(page)).slice(150, 3000))
  const btns = await page.locator('button:visible').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 60)).filter(Boolean))
  console.log('BTNS', JSON.stringify(btns.slice(10)))
  if (btns.includes('Empezar ficha')) {
    await page.getByRole('button', { name: 'Empezar ficha' }).click(); await sleep(2500)
    await page.waitForLoadState('networkidle').catch(() => {})
  }
  await shot(page, '26-editorial-started')
  await shot(page, '26-editorial-started-full', { full: true })
  console.log('=====STARTED\n', (await text(page)).slice(150, 6000))
  const b2 = await page.locator('button:visible').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 60)).filter(Boolean))
  console.log('BTNS2', JSON.stringify(b2.slice(10)))
  const ins = await page.locator('input:visible, textarea:visible').evaluateAll((els) => els.map((e) => `${e.tagName}|${e.id}|${e.name}|${e.getAttribute('aria-label')}|${e.placeholder}`))
  console.log(ins.join('\n'))
})
