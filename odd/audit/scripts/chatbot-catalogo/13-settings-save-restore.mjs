// Save/restore on the shared branch (Sucursal Centro). Only touches the window warning and one future
// closed date (no customer-facing effect); restores both and verifies against the original GET.
import { launch, adminCreds, text, shot, guardWhatsApp, apiGet } from './lib.mjs'
import fs from 'node:fs'
const { browser, page, log, asLogin } = await launch({ as: 'admin' })
const blocked = await guardWhatsApp(page, { allowSettingsPut: true })
await asLogin(adminCreds())
page.on('request', (r) => { if (r.url().includes('3003/chatbot-settings') && r.method() !== 'GET') console.log('  REQ', r.method(), r.url().split('3003')[1], (r.postData() ?? '').slice(0, 300)) })
page.on('response', async (r) => { if (r.url().includes('3003/chatbot-settings') && r.request().method() !== 'GET') console.log('  RESP', r.status(), (await r.text().catch(() => '')).slice(0, 200)) })
const strip = (b) => { const { version, updatedBy, updatedAt, ...rest } = b; return JSON.stringify(rest) }
const orig = (await (async () => { await page.goto('http://localhost:4173/dashboard'); return apiGet(page, '/chatbot-settings') })()).body
fs.writeFileSync('/tmp/houndfe-audit/chatbot-catalogo/settings-before-13.json', JSON.stringify(orig, null, 1))
console.log('orig version', orig.version, 'window', orig.windowWarningMinutes, 'closed', orig.closedDates)
const open = async (tab) => { await page.goto(`http://localhost:4173/sistema/atencion-chatbot?tab=${tab}`, { waitUntil: 'commit' }); await page.getByRole('tablist', { name: 'Secciones' }).waitFor(); await page.waitForTimeout(900) }
await open('ventana')
await page.locator('#cbs-window').fill('3'); await page.locator('#cbs-window').blur()
await page.getByRole('tab', { name: /Fechas cerradas/ }).click(); await page.waitForTimeout(300)
const segs = page.locator('[data-testid=dates-section] [role=spinbutton]')
await segs.first().focus(); await page.keyboard.type('24122026', { delay: 60 })
await page.getByRole('button', { name: 'Agregar fecha' }).click(); await page.waitForTimeout(400)
const reason = page.locator('[data-testid=dates-section] input').last()
await reason.fill('Audit Navidad'); await reason.blur()
console.log('tabs dirty:', await page.getByRole('tab').evaluateAll((els) => els.map((e) => e.innerText.trim() + (e.querySelector('[aria-label]') ? '•' : ''))))
let t = await text(page); console.log('bar:', t.slice(-260).replace(/\n+/g, ' | '))
await shot(page, 'cb-13-dirty', { fullPage: false })
await page.getByRole('button', { name: 'Guardar cambios' }).click()
await page.waitForTimeout(2500)
t = await text(page); console.log('after save:', t.slice(t.indexOf('Atención del chatbot\nHorario'), t.indexOf('Atención del chatbot\nHorario') + 250).replace(/\n+/g, ' | '), '\n tail:', t.slice(-200).replace(/\n+/g, ' | '))
const toasts = await page.locator('[data-sonner-toast], [role=status], [role=alert], li[data-state]').allInnerTexts(); console.log('toasts', toasts)
await shot(page, 'cb-13-saved', { fullPage: false })
await page.reload({ waitUntil: 'commit' }); await page.getByRole('tablist', { name: 'Secciones' }).waitFor(); await page.waitForTimeout(900)
const after = (await apiGet(page, '/chatbot-settings')).body
console.log('persisted version', after.version, 'window', after.windowWarningMinutes, 'closed', after.closedDates, after.closedDateReasons, 'updatedBy', after.updatedBy?.displayName)
await page.getByRole('tab', { name: /Horario/ }).click(); await page.waitForTimeout(300)
t = await text(page); const i = t.lastIndexOf('Resumen\n'); console.log('summary:', t.slice(i, i + 250).replace(/\n+/g, ' | '))
await shot(page, 'cb-13-summary-after-save', { fullPage: false })
// restore
await page.getByRole('tab', { name: /Ventana/ }).click(); await page.waitForTimeout(300)
await page.locator('#cbs-window').fill(String(orig.windowWarningMinutes / 60)); await page.locator('#cbs-window').blur()
await page.getByRole('tab', { name: /Fechas cerradas/ }).click(); await page.waitForTimeout(300)
const removeBtns = page.locator('[data-testid=dates-section] button').filter({ hasNot: page.getByText('Agregar fecha') })
console.log('date buttons', await page.locator('[data-testid=dates-section] button').evaluateAll((els) => els.map((e) => e.innerText.trim() || e.getAttribute('aria-label'))))
await page.locator('[data-testid=dates-section] button[aria-label*="Quitar"]').first().click(); await page.waitForTimeout(300)
await page.getByRole('button', { name: 'Guardar cambios' }).click(); await page.waitForTimeout(2500)
const restored = (await apiGet(page, '/chatbot-settings')).body
console.log('restored version', restored.version, 'equal to original (ignoring version/updatedBy/updatedAt):', strip(restored) === strip(orig))
if (strip(restored) !== strip(orig)) { console.log('DIFF orig', strip(orig).slice(0, 400)); console.log('DIFF now ', strip(restored).slice(0, 400)) }
fs.writeFileSync('/tmp/houndfe-audit/chatbot-catalogo/settings-after-13.json', JSON.stringify(restored, null, 1))
console.log('BLOCKED', blocked, log.join('\n'))
await browser.close()
