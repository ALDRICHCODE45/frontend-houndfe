// «Ausencias»: request vacation + sick leave, check the tray, approve one / reject one.
import { session, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page, log } = S
const out = (...a) => console.log(...a)
const ID = process.argv[2]
const step = process.argv[3] || 'request'
const panel = async () => (await page.locator('[role=tabpanel]').first().innerText()).replace(/\n{2,}/g, '\n')
const muts = []
page.on('response', async (r) => {
  if ((r.url().includes('/admin/employees') || r.url().includes('time-off')) && r.request().method() !== 'GET') {
    let b = ''
    if (r.status() >= 400) b = (await r.text().catch(() => '')).slice(0, 200)
    muts.push(`${r.request().method()} ${r.url().replace('http://localhost:3003', '')} ${r.status()} ${b}`)
  }
})
async function pickDate(d, triggerText, iso) {
  await d.getByText(triggerText).first().click(); await sleep(700)
  const pop = page.locator('[data-reka-popper-content-wrapper]').last()
  const dis = await pop.locator('[data-disabled][data-value]').evaluateAll((e) => e.map((x) => x.getAttribute('data-value')))
  out(`  [${triggerText}] disabled: ${dis.length ? dis[0] + '…' + dis[dis.length - 1] : 'none'}`)
  await pop.locator(`[data-value="${iso}"]`).click(); await sleep(400)
  if (await pop.isVisible().catch(() => false)) { await d.locator('h2, h3, [data-slot=title]').first().click().catch(() => {}); await sleep(300) }
}
async function request(type, from, to, reason) {
  await page.getByRole('button', { name: 'Solicitar ausencia' }).click(); await sleep(800)
  const d = page.getByRole('dialog').filter({ hasText: 'Fecha inicio' }).first()
  await d.getByLabel('Tipo', { exact: true }).first().click(); await sleep(600)
  out('TYPES', await page.getByRole('option').allInnerTexts())
  await page.getByRole('option', { name: type }).click(); await sleep(300)
  await pickDate(d, 'Elegir fecha inicio', from)
  await pickDate(d, 'Elegir fecha fin', to)
  if (reason) await d.getByPlaceholder('Motivo de la ausencia...').fill(reason)
  await shot(page, `timeoff-req-${String(type).replace(/\W+/g, '_')}`)
  out('REQ FORM:', (await d.innerText()).replace(/\n{2,}/g, '\n'))
  await d.getByRole('button', { name: /Solicitar|Enviar|Guardar/ }).last().click(); await sleep(2000)
  out('dialogs after', await page.getByRole('dialog').count())
}

await page.goto(`${BASE}/admin/colaboradores/${ID}?tab=ausencias`); await page.waitForLoadState('networkidle'); await sleep(1500)
if (step === 'request') {
  // empty submit
  await page.getByRole('button', { name: 'Solicitar ausencia' }).click(); await sleep(800)
  const d0 = page.getByRole('dialog').filter({ hasText: 'Fecha inicio' }).first()
  await d0.getByRole('button', { name: /Solicitar|Enviar|Guardar/ }).last().click(); await sleep(600)
  await shot(page, 'timeoff-00-empty')
  out('EMPTY:', (await d0.innerText()).replace(/\n{2,}/g, '\n'))
  await d0.getByRole('button', { name: /Cancelar/ }).click().catch(() => page.keyboard.press('Escape')); await sleep(500)
  await request('Vacaciones', '2026-12-07', '2026-12-09', 'Audit vacaciones')
  await request(/Enfermedad|Incapacidad|Médic/i, '2026-12-10', '2026-12-10', 'Audit motivo médico confidencial')
  await request('Vacaciones', '2026-12-14', '2026-12-25', 'Audit vacaciones largas (excede saldo?)')
  out('PANEL:', await panel())
  await shot(page, 'timeoff-01-list', { full: true })
}
if (step === 'request2') {
  await request(/Enfermedad/, '2026-12-10', '2026-12-10', 'Audit motivo médico confidencial')
  await request('Vacaciones', '2026-12-14', '2026-12-25', 'Audit vacaciones largas (excede saldo?)')
  out('PANEL:', await panel())
  await shot(page, 'timeoff-01-list', { full: true })
}
if (step === 'tray') {
  await page.goto(`${BASE}/admin/colaboradores/aprobaciones-pendientes`); await page.waitForLoadState('networkidle'); await sleep(1500)
  await shot(page, 'approvals-01-tray', { full: true })
  out('TRAY:', (await page.locator('.employees-visual').first().innerText()).replace(/\n{2,}/g, '\n').slice(0, 1500))
}
if (step === 'review') {
  // approve the first pending one through the tray, reject one from the detail
  await page.goto(`${BASE}/admin/colaboradores/aprobaciones-pendientes`); await page.waitForLoadState('networkidle'); await sleep(1500)
  await page.getByPlaceholder(/Buscar colaborador/).fill('Audit'); await sleep(1200)
  out('TRAY search Audit:', (await page.locator('.employees-visual').first().innerText()).replace(/\n{2,}/g, '\n').slice(0, 800))
  await shot(page, 'approvals-01b-search-audit')
  const row = page.locator('tbody tr').filter({ hasText: '7 dic' }).first()
  await row.locator('button').last().click(); await sleep(600)
  out('ROW MENU', await page.getByRole('menu').innerText().catch(() => '?'))
  await page.getByRole('menuitem', { name: /Aprobar/ }).click(); await sleep(800)
  const d = page.getByRole('dialog').last()
  await shot(page, 'approvals-02-approve-dialog')
  out('APPROVE DIALOG:', (await d.innerText()).replace(/\n{2,}/g, '\n'))
  await d.getByRole('button', { name: /Aprobar|Confirmar/ }).last().click(); await sleep(2000)
  await shot(page, 'approvals-03-after-approve', { full: true })
  out('TRAY after approve:', (await page.locator('.employees-visual').first().innerText()).replace(/\n{2,}/g, '\n').slice(0, 1200))
  await page.goto(`${BASE}/admin/colaboradores/${ID}?tab=ausencias`); await page.waitForLoadState('networkidle'); await sleep(1500)
  const pend = page.locator('[role=tabpanel] li, [role=tabpanel] article, [role=tabpanel] [data-testid*=time-off]').filter({ hasText: 'Pendiente' }).first()
  await pend.locator('button').last().click(); await sleep(600)
  out('ITEM MENU', await page.getByRole('menu').innerText().catch(() => '?'))
  await page.getByRole('menuitem', { name: /Revisar/ }).click(); await sleep(800)
  const r = page.getByRole('dialog').filter({ hasText: 'Revisar solicitud' }).first()
  out('REVIEW DIALOG:', (await r.innerText()).replace(/\n{2,}/g, '\n'))
  await r.getByText(/Rechazar/).first().click().catch(() => {}); await sleep(300)
  await r.getByPlaceholder('Notas para el colaborador...').fill('Audit: rechazo de prueba')
  await shot(page, 'approvals-04-reject-dialog')
  await r.getByRole('button', { name: /Confirmar|Guardar|Enviar|Rechazar/ }).last().click(); await sleep(2000)
  out('PANEL after reject:', await panel())
  await shot(page, 'approvals-05-after-reject', { full: true })
}
out('muts', muts)
out('LOG', log.join('\n'))
await S.close()
