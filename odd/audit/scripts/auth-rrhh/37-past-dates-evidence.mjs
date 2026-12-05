// Evidence only: calendars of «Solicitar ausencia» and «Registrar ajuste de sueldo» with past days disabled. Cancels, saves nothing.
import { session, shot, BASE, sleep, adminCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page } = S
const ID = 'baed6292-eb30-4cb6-8e55-f991fe0559bc'
await page.goto(`${BASE}/admin/colaboradores/${ID}?tab=ausencias`); await page.waitForLoadState('networkidle'); await sleep(1500)
await page.getByRole('button', { name: 'Solicitar ausencia' }).click(); await sleep(800)
let d = page.getByRole('dialog').filter({ hasText: 'Fecha inicio' }).first()
await d.getByLabel('Tipo', { exact: true }).first().click(); await sleep(500)
await page.getByRole('option', { name: 'Enfermedad' }).click(); await sleep(300)
await d.getByText('Elegir fecha inicio').click(); await sleep(800)
await shot(page, 'past-01-ausencia-enfermedad-calendar')
await page.keyboard.press('Escape'); await sleep(300); await page.keyboard.press('Escape'); await sleep(500)
await page.goto(`${BASE}/admin/colaboradores/${ID}?tab=compensacion`); await page.waitForLoadState('networkidle'); await sleep(1500)
await page.getByRole('button', { name: 'Nuevo ajuste' }).click(); await sleep(800)
d = page.getByRole('dialog').filter({ hasText: 'Registrar ajuste de sueldo' }).first()
await d.getByText('Elegir fecha').click(); await sleep(800)
await shot(page, 'past-02-sueldo-calendar')
await S.close()
