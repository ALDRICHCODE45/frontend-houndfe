// Generic creator for the other promotion types (all limited to Audit Cliente Cotizaciones 1, 5–31 dic).
// usage: node 23-p-create.mjs ORDER_DISCOUNT|BUY_X_GET_Y|ADVANCED [create]
import { launch, ensureSession, adminCreds, shot, settle, BASE, scrollShots } from './lib.mjs'

const [TYPE0, MODE = 'explore'] = process.argv.slice(2)
const MANUAL = TYPE0.endsWith('_MANUAL')
const TYPE = TYPE0.replace('_MANUAL', '')
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/pos/promociones/crear/' + TYPE)
await settle(page, 2500)

async function pickTargets(buttonIndex, term, name) {
  await page.getByRole('button', { name: 'Agregar productos' }).nth(buttonIndex).click()
  await settle(page, 1500)
  const m = page.locator('[role=dialog]').last()
  await m.locator('input').first().fill(term)
  await settle(page, 1500)
  await m.getByText(name, { exact: true }).first().click()
  await settle(page, 500)
  await m.getByRole('button', { name: 'Agregar seleccionados' }).click()
  await settle(page, 1000)
}
async function conditions() {
  await page.getByText('Limitar su uso a ciertas fechas').click()
  await settle(page, 600)
  const cal = () => page.locator('[data-reka-popper-content-wrapper]').last()
  await page.getByText('Seleccionar fecha').first().click()
  await settle(page, 700)
  await cal().getByText('5', { exact: true }).first().click()
  await settle(page, 600)
  await page.getByText('Seleccionar fecha').first().click()
  await settle(page, 700)
  await cal().getByText('31', { exact: true }).first().click()
  await settle(page, 600)
  await page.getByText('Limitar a ciertos clientes').click()
  await settle(page, 600)
  await page.getByText('Específicos', { exact: true }).click()
  await settle(page, 600)
  await page.getByText('Buscar clientes…').click()
  await settle(page, 600)
  await page.keyboard.type('Audit Cliente')
  await settle(page, 1500)
  await page.getByRole('option', { name: /Audit Cliente Cotizaciones 1/ }).first().click()
  await settle(page, 600)
  await page.keyboard.press('Escape')
}
const title = {
  ORDER_DISCOUNT: 'Audit Promo Pedido $50 desde $300',
  BUY_X_GET_Y: 'Audit Promo 2x1 Hueso',
  ADVANCED: 'Audit Promo Avanzada Plato y Premios 50%',
  PRODUCT_DISCOUNT: 'Audit Promo Manual 10% Whiskas',
}[TYPE]
await page.locator('input[name=title]').fill(title)
if (TYPE === 'ORDER_DISCOUNT') {
  await page.getByText('Seleccionar...').first().click()
  await settle(page, 500)
  await page.getByRole('option', { name: /Monto fijo/ }).click()
  await settle(page, 400)
  const val = page.locator('input[name=discountValue]')
  console.log('value placeholder (fixed):', await val.getAttribute('placeholder'))
  await val.fill('50')
  await page.getByText('Añadir monto mínimo de compra').click()
  await settle(page, 800)
  const ins = await page.locator('input').evaluateAll(es => es.map(e => `${e.type} name=${e.name} ph=${e.placeholder} aria=${e.getAttribute('aria-label')} val=${e.value}`))
  console.log(ins.join('\n'))
  const min = page.locator('input[name=minPurchaseAmountCents], input[name=minPurchase], input[name=minPurchaseAmount]').first()
  if (await min.count()) { await min.fill('300'); await min.press('Tab'); console.log('min value', await min.inputValue()) }
}
if (TYPE === 'PRODUCT_DISCOUNT') {
  await page.getByText('Manualmente', { exact: true }).click()
  await page.getByText('Seleccionar...').first().click()
  await settle(page, 500)
  await page.getByRole('option', { name: /Porcentaje/ }).click()
  await page.locator('input[name=discountValue]').fill('10')
  await pickTargets(0, 'Sobre Whiskas', 'Sobre Whiskas Gato Adulto Atún 85 g')
}
if (TYPE === 'BUY_X_GET_Y') {
  await page.getByRole('button', { name: '2x1', exact: true }).click()
  await settle(page, 600)
  await pickTargets(0, 'Hueso de Nailon', 'Hueso de Nailon Sabor Pollo')
}
if (TYPE === 'ADVANCED') {
  const ins = await page.locator('input').evaluateAll(es => es.map(e => `${e.type} name=${e.name} ph=${e.placeholder} aria=${e.getAttribute('aria-label')} val=${e.value}`))
  console.log(ins.join('\n'))
  await pickTargets(0, 'Plato de acero', 'Plato de acero inoxidable antideslizante 1 L')
  await pickTargets(1, 'Mini Hígado', 'Premios de Entrenamiento Mini Hígado 200 g')
  // discount select: «50% OFF»
  const buyQ = page.locator('input[placeholder="2"]').first()
  const getQ = page.locator('input[placeholder="1"]').first()
  for (const [inp, v] of [[buyQ, '1'], [getQ, '1']]) { await inp.click(); await inp.fill(v); await inp.press('Tab') }
  await settle(page, 500)
  console.log('buy/get values', await buyQ.inputValue(), await getQ.inputValue())
  const sel = page.locator('select').first()
  console.log('select options', (await sel.locator('option').allInnerTexts()).join(','))
  await sel.selectOption({ label: '50% OFF' })
  await settle(page, 500)
}
await conditions()
await scrollShots(page, 'p-' + TYPE0 + '-filled', 5)
const b = await page.locator('body').innerText()
console.log('FORM:', b.slice(b.indexOf('Nombre de la promoción'), b.indexOf('Nombre de la promoción') + 1500).replace(/\n+/g, ' | '))
console.log('RESUMEN:', b.slice(b.lastIndexOf('Resumen'), b.lastIndexOf('Resumen') + 500).replace(/\n+/g, ' | '))
if (MODE === 'create') {
  await page.getByRole('button', { name: 'Crear promoción' }).click()
  await settle(page, 3000)
  console.log('URL after create', page.url())
  await shot(page, 'p-' + TYPE + '-after-create')
  const errs = (await page.locator('body').innerText()).split('\n').filter(l => /obligatori|requerid|debe|inválid|error/i.test(l))
  console.log('ERRS', errs.join(' || '))
}
await browser.close()
