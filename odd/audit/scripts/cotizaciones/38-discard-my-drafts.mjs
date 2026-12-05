// Close ONLY the two admin sale drafts this audit created (Q2 conversion + promo cart), then view Q2.
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, TMP, scrollShots, apiGet } from './lib.mjs'

const MINE = ['31eaa992-55b8-4fa4-ba1d-e2e8515cacd7', fs.readFileSync(TMP + '/pos-draft.id', 'utf8').trim()]
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/ventas/nueva')
await settle(page, 3000)
for (const id of MINE) {
  const btn = page.getByTestId('close-tab-' + id)
  if (!(await btn.count())) { console.log('tab not found', id); continue }
  await btn.click()
  await settle(page, 1000)
  const d = page.locator('[role=dialog], [role=alertdialog]').last()
  const txt = await d.innerText().catch(() => '')
  console.log('CLOSE DLG', id.slice(0, 8), txt.replace(/\n+/g, ' | '))
  if (txt) {
    await shot(page, 'pos-close-tab-dialog')
    await d.getByRole('button', { name: /Descartar|Cerrar|Eliminar|Sí/ }).last().click()
    await settle(page, 2000)
  }
}
const q2 = fs.readFileSync(TMP + '/q2.id', 'utf8').trim()
const q = (await apiGet(page, '/quotations/' + q2)).body
console.log('Q2', q.status, 'saleId', q.saleId, 'saleStatus', q.saleStatus)
await page.goto(BASE + '/pos/cotizaciones/' + q2)
await settle(page, 2500)
await scrollShots(page, 'q2-after-discard', 2)
const t = await page.locator('body').innerText()
console.log(t.match(/Venta descartada[\s\S]{0,200}|Convertida en venta el[\s\S]{0,100}/)?.[0])
await browser.close()
