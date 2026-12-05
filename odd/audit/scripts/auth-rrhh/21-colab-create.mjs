// «Nuevo colaborador»: validation, then create «Audit Colaborador 1».
import { session, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page, log } = S
const out = (...a) => console.log(...a)
const N = process.argv[2] || '1'
await page.goto(`${BASE}/admin/colaboradores`); await page.waitForLoadState('networkidle'); await sleep(1000)
await page.getByRole('button', { name: 'Nuevo colaborador' }).click(); await sleep(1000)
const dlg = page.getByRole('dialog').filter({ hasText: 'Identificación' }).first()
await shot(page, `colab-c${N}-01-form`)
out('FORM:', await dlg.innerText())
await dlg.getByRole('button', { name: 'Crear colaborador' }).click(); await sleep(800)
await shot(page, `colab-c${N}-02-empty-validation`)
out('EMPTY:', await dlg.innerText())
// invalid email / phone / negative vacation days
await dlg.locator('input[name=email], input[type=email]').first().fill('correo-malo')
await dlg.getByPlaceholder('+52 55 1234 5678').fill('abc')
await dlg.getByPlaceholder('Ej: 12').fill('-5')
await dlg.getByRole('button', { name: 'Crear colaborador' }).click(); await sleep(800)
await shot(page, `colab-c${N}-03-invalid-values`)
out('INVALID:', await dlg.innerText())
// fill properly
await dlg.getByPlaceholder('Ej: EMP-001').fill(`AUD-RRHH-${N}`)
await dlg.getByPlaceholder('Ej: Juan').fill('Audit Colaborador')
await dlg.getByPlaceholder('Ej: García').fill(N)
await dlg.locator('input[name=email], input[type=email]').first().fill(`nocheblanca92+audit-auth-rrhh-${10 + Number(N)}@gmail.com`)
await dlg.getByPlaceholder('+52 55 1234 5678').fill('+52 55 1234 5678')
await dlg.getByPlaceholder('Ej: 12').fill('12')
await dlg.getByPlaceholder('Ej: Analista de RR.HH.').fill('Auxiliar de mostrador')
await dlg.getByPlaceholder('Ej: Recursos humanos').fill('Tienda Centro')
// hire date
await dlg.getByText('Elegir fecha de ingreso').click(); await sleep(700)
await shot(page, `colab-c${N}-04-date-popover`)
const pop = page.locator('[data-reka-popper-content-wrapper]').last()
out('disabled past days', await pop.locator('[data-disabled][data-value^="2026-12"]').evaluateAll((e) => e.map((x) => x.getAttribute('data-value'))))
await page.keyboard.press('PageUp').catch(() => {})
await pop.locator('[data-value="2026-12-05"]').click()
await sleep(400)
await dlg.getByText('Datos de empleo').click(); await sleep(400)
await sleep(500)
// selects: contract type & modality
const selects = dlg.locator('[aria-haspopup=listbox]')
out('select count', await selects.count())
for (let i = 0; i < await selects.count(); i++) {
  const sl = selects.nth(i)
  const txt = await sl.innerText()
  if (!/Seleccionar$/.test(txt.trim()) && !/Seleccionar/.test(txt)) continue
  await sl.click(); await sleep(600)
  const opts = await page.getByRole('option').allInnerTexts()
  out(`select ${i} (${txt.trim()}) opts`, opts)
  if (/jefe/i.test(txt)) { await page.keyboard.type('Jorge'); await sleep(900); out('mgr opts', await page.getByRole('option').allInnerTexts()) }
  await page.getByRole('option').first().click(); await sleep(400)
}
await shot(page, `colab-c${N}-05-filled`)
out('FILLED:', await dlg.innerText())
await dlg.getByRole('button', { name: 'Crear colaborador' }).click(); await sleep(2500)
out('after create url', page.url())
await shot(page, `colab-c${N}-06-after-create`)
out('AFTER:', (await text(page)).slice(-900))
out('LOG', log.join('\n'))
await S.close()
