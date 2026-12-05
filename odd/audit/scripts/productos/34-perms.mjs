import { session, userCreds, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
for (const key of ['vendedor', 'gerente']) {
  const s = await session(key, userCreds(key))
  const { page, log } = s
  try {
    await go(page, '/pos/products'); await sleep(800)
    await shot(page, `34-${key}-list`)
    const t = await text(page)
    console.log(`== ${key} LIST url=${page.url()}`, t.includes('Nuevo producto') ? 'has Nuevo' : 'no Nuevo', t.slice(t.indexOf('Productos'), t.indexOf('Productos') + 200).replace(/\n/g, ' | '))
    const rm = page.locator('tbody tr').first().locator('button').last()
    if (await rm.count()) { await rm.click(); await sleep(400); console.log('row menu', await page.locator('[role=menuitem]').allInnerTexts()); await page.keyboard.press('Escape') }
    await page.goto(url); await page.waitForLoadState('networkidle'); await sleep(1200)
    await shot(page, `34-${key}-detail`)
    const d = await text(page)
    console.log(`${key} DETAIL url=${page.url()}`, d.slice(d.indexOf('Audit Producto 1') - 60, d.indexOf('Audit Producto 1') + 300).replace(/\n/g, ' | '))
    const tabs = await page.locator('button:visible').evaluateAll((els) => els.map((e) => e.innerText.trim()).filter((x) => ['Identidad', 'Presentaciones', 'Contenido', 'Inventario', 'Guardar', 'Guardar cambios'].includes(x)))
    console.log('tabs', tabs, 'name disabled?', await page.locator('#product-name').isDisabled().catch(() => 'n/a'))
    if (tabs.includes('Inventario')) {
      await page.getByRole('button', { name: 'Inventario', exact: true }).click(); await sleep(1500)
      await shot(page, `34-${key}-inventario`)
      console.log('Ajustar visible', await page.getByRole('button', { name: 'Ajustar' }).count())
    }
    if (tabs.includes('Contenido')) {
      await page.getByRole('button', { name: 'Contenido', exact: true }).click(); await sleep(1500)
      await shot(page, `34-${key}-contenido`)
      const c = await text(page)
      console.log('CONTENIDO', c.slice(c.indexOf('Contenido\n', c.indexOf('Inventario')), c.indexOf('Contenido\n', c.indexOf('Inventario')) + 300).replace(/\n/g, ' | '))
    }
    await page.goto(url + '/editorial'); await page.waitForLoadState('networkidle'); await sleep(1500)
    await shot(page, `34-${key}-editorial`)
    console.log('EDITORIAL url', page.url(), (await text(page)).slice(-500).replace(/\n/g, ' | '))
  } catch (e) { console.log('ERROR', e.message.slice(0, 300)); await shot(page, '_error') } finally { console.log(log.slice(0, 15).join('\n')); await s.close() }
}
