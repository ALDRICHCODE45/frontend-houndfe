import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()

async function openDlg(page) {
  await page.getByRole('button', { name: 'Ajustar' }).first().click(); await sleep(700)
  return page.locator('[role=dialog]').last()
}
async function fillDlg(page, dlg, { mode, qty, reason, note }) {
  await dlg.getByRole('radio', { name: mode }).click()
  await dlg.locator('input[name=quantity]').fill(String(qty)).catch(async () => { await dlg.getByRole('spinbutton').fill(String(qty)) })
  if (reason) {
    await dlg.getByRole('combobox').click(); await sleep(300)
    await page.getByRole('option', { name: reason, exact: true }).click(); await sleep(200)
  }
  if (note) await dlg.locator('textarea[name=note]').fill(note)
}
async function apply(page, dlg, id) {
  const resp = page.waitForResponse((r) => r.url().includes('/inventory/adjustments'), { timeout: 8000 }).catch(() => null)
  await dlg.getByRole('button', { name: 'Aplicar ajuste' }).click()
  const r = await resp
  await sleep(1200)
  if (r) console.log(id, 'HTTP', r.status(), (await r.text().catch(() => '')).slice(0, 200))
  else console.log(id, 'no request sent')
  await shot(page, id)
  const open = await page.locator('[role=dialog]').count()
  if (open) console.log(id, 'DIALOG TEXT', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 600))
  return open
}

await withAdmin(async ({ page }) => {
  await page.goto(url); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Inventario', exact: true }).click(); await sleep(1500)

  // 1 no reason
  let dlg = await openDlg(page)
  await fillDlg(page, dlg, { mode: 'Sumar', qty: 5 })
  await apply(page, dlg, '11-a-no-reason')
  await page.keyboard.press('Escape'); await sleep(400)
  // 2 restar below zero
  dlg = await openDlg(page)
  await fillDlg(page, dlg, { mode: 'Restar', qty: 5, reason: 'Merma/daño' })
  await apply(page, dlg, '11-b-negative')
  await page.keyboard.press('Escape'); await sleep(400)
  // 3 Otro without note
  dlg = await openDlg(page)
  await fillDlg(page, dlg, { mode: 'Sumar', qty: 20, reason: 'Otro' })
  await apply(page, dlg, '11-c-otro-sin-nota')
  // add note and apply
  await dlg.locator('textarea[name=note]').fill('Auditoría: entrada inicial de prueba')
  let still = await apply(page, dlg, '11-d-otro-con-nota')
  if (still) { await page.keyboard.press('Escape'); await sleep(400) }
  // 4 conteo fisico to 18
  dlg = await openDlg(page)
  await dlg.getByRole('radio', { name: 'Conteo físico' }).click(); await sleep(300)
  console.log('CONTEO DLG', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 500))
  await fillDlg(page, dlg, { mode: 'Conteo físico', qty: 18, reason: 'Conteo físico' })
  await sleep(300)
  await shot(page, '11-e-conteo-preview')
  console.log('CONTEO PREVIEW', (await text(page, '[role=dialog]')).replace(/\n/g, ' | ').slice(0, 500))
  still = await apply(page, dlg, '11-e-conteo')
  if (still) { await page.keyboard.press('Escape'); await sleep(400) }
  // 5 restar 1 merma
  dlg = await openDlg(page)
  await fillDlg(page, dlg, { mode: 'Restar', qty: 1, reason: 'Merma/daño', note: 'Bolsa rota (auditoría)' })
  still = await apply(page, dlg, '11-f-merma')
  if (still) { await page.keyboard.press('Escape'); await sleep(400) }
  await sleep(1000)
  await shot(page, '11-g-kardex')
  const t = await text(page)
  console.log('KARDEX', t.slice(t.indexOf('Existencias\nTotal'), t.indexOf('Sin imagen')))
})
