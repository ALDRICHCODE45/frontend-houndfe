// 1) list «Restaurar» of a moved customer (the server refuses; nothing changes), 2) archived origin
// read only in 4 variants, 3) probe of the POS tabs (reads only).
import { open, BASE, shot, tag } from './lib.mjs'
const out = {}
{
  const { browser, page, errors } = await open()
  await page.goto(`${BASE}/pos/customers?archived=only&q=${encodeURIComponent('Prueba Mover Uno')}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  out.listUrl = page.url()
  out.listRows = (await page.locator('tbody tr').allTextContents()).map((t) => t.replace(/\s+/g, ' ').slice(0, 120))
  const menu = page.getByRole('button', { name: /Prueba Mover Uno/ }).filter({ hasText: '' })
  const btn = page.locator('tbody tr', { hasText: 'Prueba Mover Uno' }).getByRole('button', { name: /acciones/i }).first()
  if (await btn.count()) {
    await btn.click()
    out.listMenu = await page.getByRole('menuitem').allTextContents()
    const restore = page.getByRole('menuitem', { name: 'Restaurar' })
    if (await restore.count()) {
      const resp = page.waitForResponse((r) => r.url().includes('/restore'), { timeout: 10000 }).catch(() => null)
      await restore.click()
      const r = await resp
      out.restoreStatus = r?.status()
      await page.waitForTimeout(800)
      await shot(page, 'restore-moved-refused-1440-light')
      out.restoreToast = (await page.locator('li[role="status"], [data-state="open"][role="status"], ol li').allTextContents()).join(' | ').replace(/\s+/g, ' ').slice(-300)
    }
  }
  await page.goto(`${BASE}/pos/ventas/nueva`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  await shot(page, 'pos-probe')
  out.posTabs = (await page.locator('[role="tab"]').allTextContents()).map((t) => t.replace(/\s+/g, ' '))
  out.posButtons = (await page.getByRole('button').allTextContents()).map((t) => t.trim()).filter(Boolean).slice(0, 60)
  out.errors1 = errors
  await browser.close()
}
for (const [width, height] of [[1440, 900], [390, 844]]) {
  for (const theme of ['light', 'dark']) {
    const { browser, page, errors } = await open({ width, height, theme })
    await page.goto(`${BASE}/pos/customers/${process.env.C1}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await shot(page, `archived-origin-${tag(width, theme)}`)
    out[`origin-${tag(width, theme)}`] = { banner: (await page.getByTestId('customer-moved-banner').textContent())?.replace(/\s+/g, ' '), newSale: await page.getByTestId('customer-detail-new-sale').count(), restore: await page.getByTestId('customer-detail-restore').count(), overflow: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), errors }
    await browser.close()
  }
}
console.log(JSON.stringify(out, null, 1))
