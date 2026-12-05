// Emergency contact, salary, position, document, CV on one collaborator.
import { session, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page, log } = S
const out = (...a) => console.log(...a)
const ID = process.argv[2]
const step = process.argv[3] || 'all'
const panel = async () => (await page.locator('[role=tabpanel]').first().innerText()).replace(/\n{2,}/g, '\n')
const muts = []
page.on('response', (r) => { if (r.url().includes('/admin/employees') && r.request().method() !== 'GET') muts.push(`${r.request().method()} ${r.url().split('/admin/employees')[1]} ${r.status()}`) })
const lastDialog = () => page.getByRole('dialog').last()
async function pickDate(triggerText, iso, d = lastDialog()) {
  await d.getByText(triggerText).first().click(); await sleep(700)
  const pop = page.locator('[data-reka-popper-content-wrapper]').last()
  const dis = await pop.locator('[data-disabled][data-value]').evaluateAll((e) => e.map((x) => x.getAttribute('data-value')))
  out(`  [${triggerText}] disabled days in view: ${dis.length ? dis[0] + '…' + dis[dis.length - 1] : 'none'}`)
  await pop.locator(`[data-value="${iso}"]`).click(); await sleep(400)
  if (await pop.isVisible().catch(() => false)) { await d.locator('h2, h3, [data-slot=title]').first().click().catch(() => {}); await sleep(300) }
}

if (step === 'all' || step === 'contact') {
  await page.goto(`${BASE}/admin/colaboradores/${ID}?tab=personal`); await page.waitForLoadState('networkidle'); await sleep(1500)
  await page.getByRole('button', { name: 'Agregar' }).click(); await sleep(800)
  let d = lastDialog()
  await d.getByRole('button', { name: /Guardar|Agregar/ }).last().click(); await sleep(600)
  await shot(page, 'contact-01-empty-validation')
  out('CONTACT EMPTY:', (await d.innerText()).replace(/\n{2,}/g, '\n'))
  await d.getByPlaceholder('María García').fill('Audit Contacto Emergencia')
  await d.getByPlaceholder('Esposa, Padre, Hermano…').fill('Hermana')
  await d.getByPlaceholder('+5215598765432').fill('55 1234 5678')
  await d.getByPlaceholder('contacto@ejemplo.com').fill('nocheblanca92+audit-auth-rrhh-20@gmail.com')
  await d.getByRole('button', { name: /Guardar|Agregar/ }).last().click(); await sleep(2000)
  await shot(page, 'contact-02-after-save')
  out('CONTACT after save (dialogs', await page.getByRole('dialog').count(), '):', (await d.innerText().catch(() => 'closed')).replace(/\n{2,}/g, '\n').slice(0, 600))
  if (await page.getByRole('dialog').count()) {
    await d.getByPlaceholder('+5215598765432').fill('+5215512345678')
    await d.getByRole('button', { name: /Guardar|Agregar/ }).last().click(); await sleep(2000)
  }
  out('PERSONAL:', (await panel()).split('Contactos de emergencia')[1])
  out('muts', muts.splice(0))
  await shot(page, 'contact-03-list')
}

if (step === 'all' || step === 'comp') {
  await page.goto(`${BASE}/admin/colaboradores/${ID}?tab=compensacion`); await page.waitForLoadState('networkidle'); await sleep(1500)
  await page.getByRole('button', { name: 'Nuevo ajuste' }).click(); await sleep(800)
  let d = page.getByRole('dialog').filter({ hasText: 'Registrar ajuste de sueldo' }).first()
  await d.getByRole('button', { name: 'Registrar ajuste' }).click(); await sleep(600)
  await shot(page, 'comp-01-empty-validation')
  out('SALARY EMPTY:', (await d.innerText()).replace(/\n{2,}/g, '\n'))
  await d.getByPlaceholder('45000').fill('12500.50')
  await pickDate('Elegir fecha', '2026-12-05', d)
  await d.getByPlaceholder('Ej: Aumento anual por desempeño').fill('Sueldo inicial (Audit)')
  await shot(page, 'comp-02-filled')
  await d.getByRole('button', { name: 'Registrar ajuste' }).click(); await sleep(2000)
  out('after salary dialogs', await page.getByRole('dialog').count())
  out('COMP:', await panel())
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click(); await sleep(800)
  d = page.getByRole('dialog').filter({ hasText: 'Registrar cambio de posición' }).first()
  await d.getByPlaceholder('Ej: Gerente de finanzas').fill('Cajero')
  await d.getByPlaceholder('Ej: Finanzas (opcional)').fill('Tienda Centro')
  await pickDate('Elegir fecha', '2026-12-06', d)
  await d.getByPlaceholder('Ej: Promoción interna').fill('Cambio de puesto (Audit)')
  await d.getByRole('button', { name: 'Registrar cambio' }).click(); await sleep(2000)
  out('after position dialogs', await page.getByRole('dialog').count())
  await shot(page, 'comp-03-after', { full: true })
  out('COMP2:', await panel())
  await page.getByRole('tab', { name: 'Resumen' }).click(); await sleep(800)
  out('RESUMEN:', await panel())
  await page.getByRole('tab', { name: 'Laboral' }).click(); await sleep(800)
  out('LABORAL:', await panel())
  out('muts', muts.splice(0))
}

if (step === 'all' || step === 'docs') {
  await page.goto(`${BASE}/admin/colaboradores/${ID}?tab=documentos`); await page.waitForLoadState('networkidle'); await sleep(1500)
  await page.getByRole('button', { name: 'Subir' }).click(); await sleep(800)
  let d = page.getByRole('dialog').filter({ hasText: 'Subir documento' }).first()
  out('UPLOAD FORM:', (await d.innerText()).replace(/\n{2,}/g, '\n'))
  await d.locator('input[type=file]').setInputFiles('/tmp/houndfe-audit/auth-rrhh/audit-contrato.pdf')
  await sleep(500)
  await d.getByText('Selecciona una categoría').click(); await sleep(600)
  out('CATEGORIES', await page.getByRole('option').allInnerTexts())
  await page.getByRole('option').first().click(); await sleep(300)
  await pickDate('Elegir fecha de vencimiento', '2026-12-20', d)
  await d.getByPlaceholder('Ej: Contrato de trabajo 2026, firmado el 15/01').fill('Contrato Audit (vence 20/12)')
  await shot(page, 'docs-01-filled')
  await d.getByRole('button', { name: /Subir/ }).last().click(); await sleep(3000)
  out('after upload dialogs', await page.getByRole('dialog').count())
  await shot(page, 'docs-02-after', { full: true })
  out('DOCS:', await panel())
  out('muts', muts.splice(0))
}

if (step === 'all' || step === 'cv') {
  await page.goto(`${BASE}/admin/colaboradores/${ID}?tab=cv`); await page.waitForLoadState('networkidle'); await sleep(1500)
  const fc = page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null)
  await page.getByRole('button', { name: 'Subir CV' }).click()
  const chooser = await fc
  if (chooser) await chooser.setFiles('/tmp/houndfe-audit/auth-rrhh/audit-cv.pdf')
  else await page.locator('input[type=file]').last().setInputFiles('/tmp/houndfe-audit/auth-rrhh/audit-cv.pdf')
  await sleep(3000)
  await shot(page, 'cv-01-after')
  out('CV:', await panel())
  out('muts', muts.splice(0))
}
out('LOG', log.join('\n'))
await S.close()
