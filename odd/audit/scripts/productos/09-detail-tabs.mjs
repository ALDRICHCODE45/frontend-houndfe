import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
await withAdmin(async ({ page }) => {
  await page.goto(url); await page.waitForLoadState('networkidle'); await sleep(800)
  for (const tab of ['Identidad', 'Presentaciones', 'Contenido', 'Inventario']) {
    await page.getByRole('button', { name: tab, exact: true }).click()
    await sleep(1500)
    await page.waitForLoadState('networkidle').catch(() => {})
    await shot(page, `09-p1-${tab.toLowerCase()}`)
    const t = await text(page)
    const i = t.indexOf('Inventario\n') // skip nav
    console.log(`===== ${tab}\n`, t.slice(t.indexOf(tab + '\nPresentaciones') > 0 ? 0 : 0).split('Inventario').slice(1).join('Inventario').slice(0, 3500))
  }
})
