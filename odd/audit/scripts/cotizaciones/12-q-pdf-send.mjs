// Stage E: PDF preview, then «Enviar cotización» → «Enviar por email» (audit alias only).
import fs from 'node:fs'
import { launch, ensureSession, adminCreds, shot, settle, BASE, apiGet, TMP, SHOTS } from './lib.mjs'

const QID = '92d2ed36-379c-4623-b752-edeb215595d0'
const { browser, context, page } = await launch({ state: 'admin' })
await ensureSession(page, context, adminCreds(), 'admin')
page.on('response', async r => {
  if (r.url().includes('/pdf')) {
    console.log('[pdf]', r.status(), r.headers()['content-type'], r.headers()['content-disposition'])
    try { fs.writeFileSync(TMP + '/q1.pdf', await r.body()) } catch {}
  }
})
await page.goto(BASE + '/pos/cotizaciones/' + QID)
await settle(page, 2000)
await page.getByRole('button', { name: 'Previsualizar PDF' }).click()
await settle(page, 3000)
await shot(page, 'q-pdf-preview')
const d = page.locator('[role=dialog]').last()
console.log('PDF DLG', (await d.innerText().catch(() => 'none')).replace(/\n+/g, ' | ').slice(0, 500))
const dBtns = await d.locator('button, a').evaluateAll(bs => bs.map(b => (b.innerText || b.getAttribute('aria-label') || '').trim()).filter(Boolean))
console.log('PDF DLG BTNS', JSON.stringify(dBtns))
await page.keyboard.press('Escape')
await settle(page, 800)
// Send
const email = await apiGet(page, '/quotations/' + QID)
if (email.body.customer?.email !== 'nocheblanca92+audit-cotizaciones-1@gmail.com') throw new Error('unexpected recipient, abort')
await page.getByRole('button', { name: 'Enviar cotización' }).click()
await settle(page, 1000)
const sd = page.locator('[role=dialog]').last()
console.log('SEND DLG', (await sd.innerText()).replace(/\n+/g, ' | '))
await shot(page, 'q-send-dialog')
await sd.getByRole('button', { name: 'Enviar por email' }).click()
await settle(page, 5000)
await shot(page, 'q-after-send')
const toasts = await page.locator('[role=status], [data-sonner-toast], li[role=status], [aria-live]').allInnerTexts()
console.log('TOASTS', JSON.stringify(toasts).slice(0, 600))
const q = await apiGet(page, '/quotations/' + QID)
console.log('status', q.body.status, q.body.effectiveStatus)
const btns = await page.locator('button').evaluateAll(bs => bs.map(b => (b.innerText || b.getAttribute('aria-label') || '').trim()).filter(Boolean))
console.log('BTNS', JSON.stringify(btns))
await browser.close()
