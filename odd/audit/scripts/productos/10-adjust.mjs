import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
const url2 = fs.readFileSync('/tmp/houndfe-audit/productos/p2.txt', 'utf8').trim()
await withAdmin(async ({ page }) => {
  await page.goto(url2); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Inventario', exact: true }).click(); await sleep(1500)
  await shot(page, '10-p2-kardex-initial')
  const t2 = await text(page)
  console.log('P2 KARDEX', t2.slice(t2.indexOf('Movimientos'), t2.indexOf('Movimientos') + 400))

  await page.goto(url); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Inventario', exact: true }).click(); await sleep(1500)
  await page.getByRole('button', { name: 'Ajustar' }).first().click(); await sleep(800)
  await shot(page, '10-adjust-dialog')
  const dlg = page.locator('[role=dialog]').last()
  console.log('DIALOG', await text(page, '[role=dialog]'))
  const ctrls = await dlg.evaluate((d) => [...d.querySelectorAll('button,input,textarea,[role=radio],[role=combobox]')].map((e) => `${e.tagName}|${e.getAttribute('role')}|${e.getAttribute('aria-label')}|${e.name}|${(e.innerText || '').slice(0, 30)}`))
  console.log(ctrls.join('\n'))
})
