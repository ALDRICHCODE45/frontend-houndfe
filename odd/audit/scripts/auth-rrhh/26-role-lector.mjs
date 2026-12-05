// Creates role «Audit Rol RRHH Lector» (read-only RR.HH. + Analytics) through /admin/roles.
import { session, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page, log } = S
const out = (...a) => console.log(...a)
await page.goto(`${BASE}/admin/roles`); await page.waitForLoadState('networkidle'); await sleep(1200)
await page.getByRole('button', { name: /Crear rol|Nuevo rol/ }).click(); await sleep(1200)
const d = page.getByRole('dialog').last()
await shot(page, 'role-01-form')
out('FORM:', (await d.innerText()).replace(/\n{2,}/g, '\n').slice(0, 3000))
await d.locator('input').first().fill('Audit Rol RRHH Lector')
await d.locator('textarea, input').nth(1).fill('Solo lectura de RR.HH. + tablero (auditoría auth-rrhh)')
await d.getByRole('button', { name: 'Crear rol' }).click(); await sleep(2000)
out('after create url', page.url())
await shot(page, 'role-02-after-create', { full: true })
out('AFTER:', (await text(page)).replace(/\n{2,}/g, '\n').slice(-2500))
out('LOG', log.join('\n'))
await S.close()
