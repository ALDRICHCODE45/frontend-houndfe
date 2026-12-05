import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
await withAdmin(async ({ page, log }) => {
  await page.goto(url + '/editorial'); await page.waitForLoadState('networkidle'); await sleep(1500)
  await page.getByRole('button', { name: 'Historial' }).click(); await sleep(1200)
  await shot(page, '29-historial')
  console.log('HISTORIAL', (await text(page)).slice(150, 2000))
  await page.keyboard.press('Escape'); await sleep(500)
  await page.getByRole('button', { name: 'Acciones de Producto' }).click(); await sleep(500)
  console.log('ACCIONES', await page.locator('[role=menuitem]').allInnerTexts())
  await page.keyboard.press('Escape'); await sleep(300)
  // publish
  await page.getByRole('button', { name: 'Publicar', exact: true }).click(); await sleep(1000)
  await shot(page, '29-publish-confirm')
  console.log('CONFIRM', (await text(page, '[role=dialog], [role=alertdialog]').catch(async () => (await text(page)).slice(-800))).replace(/\n/g, ' | ').slice(0, 800))
  const resp = page.waitForResponse((r) => r.url().includes('/editorial/draft/publish'), { timeout: 10000 }).catch(() => null)
  const btn = page.locator('[role=dialog] button, [role=alertdialog] button').filter({ hasText: /Publicar/ }).last()
  if (await btn.count()) await btn.click()
  else {
    const all = page.getByRole('button', { name: /Publicar|Sí, publicar|Confirmar/ })
    console.log('publish buttons', await all.allInnerTexts())
    await all.last().click()
  }
  const r = await resp
  if (r) console.log('PUBLISH', r.status(), (await r.text()).slice(0, 300))
  await sleep(2500)
  await shot(page, '29-after-publish')
  console.log('=====AFTER PUBLISH\n', (await text(page)).slice(150, 1500))
})
