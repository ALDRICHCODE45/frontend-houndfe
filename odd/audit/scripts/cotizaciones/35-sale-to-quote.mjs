// POS → «Pasar a cotización» as the given user (manager does it; cashier only checks the menu).
import fs from 'node:fs'
import { launch, ensureSession, shot, settle, BASE, TMP, apiGet, scrollShots } from './lib.mjs'

const [KEY = 'manager'] = process.argv.slice(2)
const u = JSON.parse(fs.readFileSync(TMP + '/users.json', 'utf8'))[KEY]
const { browser, context, page } = await launch({ state: KEY })
await ensureSession(page, context, { email: u.email, password: u.password }, KEY)
await page.goto(BASE + '/pos/ventas/nueva')
await settle(page, 3000)
const s = page.getByPlaceholder('Nombre, SKU o código').first()
async function addProduct(term, name) {
  await s.fill(term)
  await settle(page, 1500)
  const card = page.locator('article, li, div').filter({ hasText: name }).filter({ has: page.getByRole('button', { name: /Agregar/ }) }).last()
  await card.getByRole('button', { name: /Agregar/ }).first().click()
  await settle(page, 1500)
}
if (KEY === 'manager') {
  await addProduct('Fancy', 'Paté Fancy Feast para gato Salmón 85 g')
  await addProduct('Fancy', 'Paté Fancy Feast para gato Salmón 85 g')
  await addProduct('Pelota de Goma', 'Pelota de Goma Resistente')
  await s.fill('')
  await settle(page, 1500)
}
await page.getByRole('button', { name: 'Más opciones de la venta' }).click()
await settle(page, 800)
const menuTxt = await page.locator('[role=menu]').last().innerText().catch(() => 'no menu')
console.log(KEY, 'SALE MENU', menuTxt.replace(/\n+/g, ' | '))
await shot(page, `pos-menu-${KEY}`)
if (KEY === 'manager' && /cotizaci/i.test(menuTxt)) {
  await page.locator('[role=menu]').last().getByText(/cotizaci/i).first().click()
  await settle(page, 1000)
  const d = page.locator('[role=dialog]').last()
  console.log('DLG', (await d.innerText()).replace(/\n+/g, ' | '))
  await shot(page, 'pos-to-quote-dialog')
  await d.locator('textarea').first().fill('Audit nota desde POS')
  await d.getByRole('button', { name: /Pasar a cotización|Crear cotización|Confirmar/ }).last().click()
  await settle(page, 3000)
  console.log('DLG after', (await page.locator('[role=dialog]').last().innerText().catch(() => 'closed')).replace(/\n+/g, ' | '))
  await shot(page, 'pos-to-quote-summary')
  await page.getByRole('button', { name: 'Abrir cotización' }).click().catch(() => {})
  await settle(page, 3000)
  console.log('URL', page.url())
  await scrollShots(page, 'pos-to-quote-result', 2)
  const id = page.url().split('/').pop()
  const q = (await apiGet(page, '/quotations/' + id)).body
  console.log('Q', q.folio, q.status, 'sub', q.subtotalCents, 'disc', q.discountCents, 'total', q.totalCents, 'notes', q.customerNotes, 'seller', q.seller?.name)
  for (const it of q.items || []) console.log('  ', it.productName, 'x', it.quantity, 'unit', it.unitPriceCents, 'disc', it.discountAmountCents)
  fs.writeFileSync(TMP + '/q-from-sale.id', id)
}
await browser.close()
