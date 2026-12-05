// Catálogo online: change stock mode / default list / publication on Centro, check /catalogo/centro, RESTORE (finally).
import { launch, adminCreds, shot, BASE, apiGet, traceWrites } from './lib.mjs'

const { browser, page, log, asLogin } = await launch({ as: 'admin' })
traceWrites(page, /3003\/tenants\/[^/]+\/catalog-settings/)
await asLogin(adminCreds())
const tid = JSON.parse(await page.evaluate(() => localStorage.getItem('hound.auth.currentTenant'))).id
const original = (await apiGet(page, `/tenants/${tid}/catalog-settings`)).body
console.log('ORIGINAL', JSON.stringify(original))
const pub = (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-MX' })); const pp = await pub.newPage()
const go = async () => { await page.goto(BASE + '/system/catalog-settings'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1200) }
const bodyT = async (p = page) => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const save = async (tag) => {
  const b = page.getByRole('button', { name: 'Guardar' }).last()
  console.log(`  [${tag}] bar before save:`, (await bodyT()).match(/(Sin cambios para guardar|Cambios sin guardar)[^]{0,80}/)?.[0])
  await b.click(); await page.waitForTimeout(800)
  const modal = page.locator('[role="dialog"], [role="alertdialog"]')
  if (await modal.count()) { console.log(`  [${tag}] CONFIRM:`, (await modal.last().innerText()).replace(/\s+/g, ' ')); await shot(page, `c-confirm-${tag}`, { fullPage: false }); await modal.last().getByRole('button').last().click(); await page.waitForTimeout(800) }
  await page.waitForTimeout(1500)
  console.log(`  [${tag}] bar after save:`, (await bodyT()).match(/(Guardado|Sin cambios para guardar|Cambios sin guardar|No se pudo)[^]{0,80}/)?.[0])
}
const publicCheck = async (tag) => {
  await pp.goto(`${BASE}/catalogo/centro`); await pp.waitForLoadState('networkidle'); await pp.waitForTimeout(2500)
  const t = await bodyT(pp)
  const i = t.indexOf('Acondicionador de Agua')
  console.log(`  [${tag}] public: header «${t.match(/Precios: \S+/)?.[0]}» | near Acondicionador: «${t.slice(Math.max(0, i - 60), i + 80)}» | unpublished? ${t.includes('aún no publica')} | Hill's gato: «${t.match(/.{0,40}Alimento Esterilizado para Gato.{0,40}/)?.[0]}»`)
  await shot(pp, `c-public-${tag}`, { fullPage: false })
}
try {
  await go()
  await publicCheck('0-original')
  // 1. Solo disponibilidad
  await page.getByText('Solo disponibilidad', { exact: true }).click(); await page.waitForTimeout(400)
  await save('solo-disp'); await publicCheck('1-solo-disponibilidad')
  // 2. Cantidad fija
  await page.getByText('Mostrar cantidad fija', { exact: true }).click(); await page.waitForTimeout(500)
  const qty = page.getByLabel(/Cantidad a mostrar/)
  console.log('qty field visible', await qty.count())
  await qty.fill('0'); await page.waitForTimeout(300)
  console.log('  qty 0 → bar', (await bodyT()).match(/(Cambios sin guardar|Sin cambios para guardar)[^]{0,60}/)?.[0], (await bodyT()).match(/Vista previa: [^.]{0,30}/g)?.slice(2, 3))
  await qty.fill('-3'); await page.waitForTimeout(300)
  console.log('  qty -3 → value', await qty.inputValue(), 'save enabled', await page.getByRole('button', { name: 'Guardar' }).last().isEnabled())
  await qty.fill('5')
  await shot(page, 'c-fixed-qty', { fullPage: false })
  await save('fixed5'); await publicCheck('2-cantidad-fija-5')
  // 3. No mostrar stock
  await page.getByText('No mostrar stock', { exact: true }).click(); await page.waitForTimeout(400)
  await save('none'); await publicCheck('3-sin-stock')
  // 4. default list Mayoreo
  const mayoreo = page.locator('div,li,label', { hasText: /^Mayoreo/ }).filter({ has: page.getByRole('radio') }).last()
  await mayoreo.getByRole('radio').first().click().catch(async () => { await page.getByRole('radio', { name: /Mayoreo/ }).click() })
  await page.waitForTimeout(400)
  await shot(page, 'c-default-mayoreo', { fullPage: false })
  await save('mayoreo'); await publicCheck('4-predeterminada-mayoreo')
  // 5. unpublish
  await page.getByText('Catálogo publicado', { exact: true }).click(); await page.waitForTimeout(400)
  console.log('  status line:', (await bodyT()).match(/(Visible para el público|No visible)[^.]*\./)?.[0])
  await save('unpublish'); await publicCheck('5-no-publicado')
  // leave guard
  await page.getByText('Solo disponibilidad', { exact: true }).click(); await page.waitForTimeout(300)
  await page.goto(BASE + '/sistema/punto-de-venta').catch(() => {}); await page.waitForTimeout(1000)
  console.log('  left with unsaved change → url', page.url())
} finally {
  await go()
  const cur = (await apiGet(page, `/tenants/${tid}/catalog-settings`)).body
  if (cur.catalogPublished !== original.catalogPublished) await page.getByText('Catálogo publicado', { exact: true }).click()
  const modeLabel = { SYSTEM_STATUS: 'Estado detallado', ABSTRACT_STATUS: 'Solo disponibilidad', CUSTOM_QUANTITY: 'Mostrar cantidad fija', HIDDEN: 'No mostrar stock' }[original.stockPresentationDefault.mode]
  await page.getByText(modeLabel, { exact: true }).click()
  const defName = original.priceContexts.find((c) => c.isCatalogDefault)?.name
  const defRow = page.locator('div,li,label', { hasText: new RegExp('^' + defName) }).filter({ has: page.getByRole('radio') }).last()
  await defRow.getByRole('radio').first().click().catch(() => {})
  await page.waitForTimeout(400)
  if (await page.getByRole('button', { name: 'Guardar' }).last().isEnabled()) await save('restore')
  const after = (await apiGet(page, `/tenants/${tid}/catalog-settings`)).body
  const norm = (o) => JSON.stringify({ p: o.catalogPublished, e: o.catalogRequiresPublishedEditorial, c: o.priceContexts.map((x) => `${x.name}:${x.isCatalogDefault}`).sort(), s: o.stockPresentationDefault })
  console.log('RESTORED →', norm(after), norm(after) === norm(original) ? 'OK' : `MISMATCH! was ${norm(original)}`)
  await publicCheck('9-restaurado')
}
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
