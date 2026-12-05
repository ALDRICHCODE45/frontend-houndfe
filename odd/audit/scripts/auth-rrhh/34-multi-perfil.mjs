// «Audit Multi» /perfil: approval PIN (wrong password, mismatch, ok) and «Avisos por correo» persistence.
import { session, shot, BASE, text, sleep, userCreds } from './lib.mjs'

const u = userCreds('multi')
const S = await session('multi', u, 'Sucursal Centro')
const { page, log } = S
const out = (...a) => console.log(...a)
const muts = []
page.on('response', async (r) => { if (r.request().method() !== 'GET' && r.url().includes('3003')) muts.push(`${r.request().method()} ${r.url().replace('http://localhost:3003', '')} ${r.status()} ${r.status() >= 400 ? (await r.text().catch(() => '')).slice(0, 160) : ''}`) })
await page.goto(`${BASE}/perfil`); await page.waitForLoadState('networkidle'); await sleep(1200)
const sec = () => page.locator('section, div').filter({ has: page.getByText('PIN de autorización', { exact: true }) }).last()
await page.getByRole('button', { name: 'Crear PIN' }).click(); await sleep(700)
await shot(page, 'pin-01-form')
out('PIN FORM:', (await text(page)).split('PIN de autorización')[1].split('Notificaciones')[0])
const saveBtn = page.getByRole('button', { name: 'Guardar PIN' })
async function saveTry() { await sleep(300); const dis = await saveBtn.isDisabled(); out('  save disabled?', dis); if (!dis) await saveBtn.click() }
const pw = page.getByLabel('Tu contraseña de acceso')
const pin = page.getByLabel('PIN', { exact: true })
const pin2 = page.getByLabel('Repite el PIN')
// mismatch
await pw.fill(u.password); await pin.fill('1234'); await pin2.fill('4321')
await saveTry(); await sleep(1200)
out('MISMATCH:', (await text(page)).split('PIN de autorización')[1].split('Notificaciones')[0])
await shot(page, 'pin-02-mismatch')
// letters / too short
await pin.fill('12'); await pin2.fill('12')
await saveTry(); await sleep(1200)
out('SHORT:', (await text(page)).split('PIN de autorización')[1].split('Notificaciones')[0])
// wrong password
await pw.fill('ContraseñaMala1!'); await pin.fill('2580'); await pin2.fill('2580')
await saveTry(); await sleep(1800)
out('WRONG PW:', (await text(page)).split('PIN de autorización')[1].split('Notificaciones')[0])
await shot(page, 'pin-03-wrong-password')
// ok
await pw.fill(u.password); await pin.fill('2580'); await pin2.fill('2580')
await saveTry(); await sleep(1800)
out('OK:', (await text(page)).split('PIN de autorización')[1].split('Notificaciones')[0])
await shot(page, 'pin-04-saved')
// email notifications toggle persistence
const sw = page.getByRole('switch').first()
const before = await sw.getAttribute('aria-checked')
await sw.click(); await sleep(1500)
const after = await sw.getAttribute('aria-checked')
await page.reload(); await page.waitForLoadState('networkidle'); await sleep(1200)
const reloaded = await page.getByRole('switch').first().getAttribute('aria-checked')
out(`EMAIL switch before=${before} after=${after} reloaded=${reloaded}`)
out('switch labels', await page.getByRole('switch').evaluateAll((els) => els.map((e) => `${e.getAttribute('aria-label')}|${e.getAttribute('aria-labelledby')}|${e.getAttribute('aria-describedby')}`)))
await shot(page, 'pin-05-perfil-after', { full: true })
await page.getByRole('switch').first().click(); await sleep(1200) // restore
out('muts', muts)
out('LOG', log.join('\n'))
await S.close()
