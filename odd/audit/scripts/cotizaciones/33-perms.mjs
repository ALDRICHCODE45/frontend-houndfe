// Permission check as Cashier / Manager on every screen of the area.
import fs from 'node:fs'
import { launch, ensureSession, shot, settle, BASE, TMP } from './lib.mjs'

const [KEY = 'cashier'] = process.argv.slice(2)
const u = JSON.parse(fs.readFileSync(TMP + '/users.json', 'utf8'))[KEY]
const { browser, context, page, api } = await launch({ state: KEY })
await ensureSession(page, context, { email: u.email, password: u.password }, KEY)
console.log('landing', page.url())
// menu
await page.goto(BASE + '/')
await settle(page, 2000)
const pos = page.getByRole('button', { name: /^POS/ }).first()
await pos.click().catch(() => {})
await settle(page, 800)
const nav = await page.locator('nav, aside').first().innerText().catch(() => '')
console.log('MENU', nav.replace(/\n+/g, ' | ').slice(0, 800))
await shot(page, `perm-${KEY}-menu`)
const urls = [
  ['q-list', '/pos/cotizaciones'],
  ['q-detail', '/pos/cotizaciones/92d2ed36-379c-4623-b752-edeb215595d0'],
  ['p-list', '/pos/promociones'],
  ['p-detail', '/pos/promociones/1ac3a0ef-4896-4437-b745-fe8bf4fc5e85'],
  ['p-create', '/pos/promociones/crear/PRODUCT_DISCOUNT'],
  ['b-list', '/pos/pedidos-reposicion'],
  ['b-detail', '/pos/pedidos-reposicion/f31fdae2-8377-49df-b649-134cbd451829'],
]
if (KEY !== 'cashier') urls.splice(2, 0, ['q-new-skip', null])
for (const [id, p] of urls) {
  if (!p) continue
  await page.goto(BASE + p)
  await settle(page, 2500)
  const t = await page.locator('body').innerText()
  const btns = await page.locator('button').evaluateAll(bs => bs.map(b => (b.innerText || '').trim()).filter(s => s && s.length < 40))
  const interesting = btns.filter(b => /Nueva|Crear|Guardar|Cancelar pedido|Convertir|Enviar|Editar|Finalizar|Eliminar|Previsualizar/.test(b))
  console.log(`${id} → ${page.url().replace(BASE, '')} | buttons: ${JSON.stringify(interesting)} | text: ${t.slice(t.lastIndexOf('SA') > 0 ? 0 : 0).replace(/\n+/g, ' ').slice(-260)}`)
  await shot(page, `perm-${KEY}-${id}`)
}
// promotions row menu
await page.goto(BASE + '/pos/promociones')
await settle(page, 2000)
const rowBtn = page.locator('tbody tr').first().locator('button').last()
if (await rowBtn.count()) { await rowBtn.click(); await settle(page, 600); console.log('P ROW MENU', (await page.locator('[role=menu]').last().innerText().catch(() => 'none')).replace(/\n+/g, ' | ')); await page.keyboard.press('Escape') }
// POS: is «Pasar a cotización» offered?
await page.goto(BASE + '/pos/ventas/nueva')
await settle(page, 3000)
const more = page.getByRole('button', { name: /Más acciones|Acciones de la venta|más/i }).first()
const posBtns = await page.locator('button').evaluateAll(bs => bs.map(b => (b.innerText || b.getAttribute('aria-label') || '').trim()).filter(s => /cotiz|Pedido/i.test(s)))
console.log('POS quotation buttons:', JSON.stringify(posBtns))
console.log('403s:', api.filter(a => a.status === 403).map(a => a.method + ' ' + a.url).join(' | '))
await browser.close()
