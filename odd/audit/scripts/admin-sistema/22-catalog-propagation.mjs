// Does a catalog setting reach /catalogo/centro? Set stock mode HIDDEN, poll the public page + its API for 3 min, RESTORE.
import { launch, adminCreds, BASE, apiGet, shot } from './lib.mjs'

const { browser, page, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
const tid = JSON.parse(await page.evaluate(() => localStorage.getItem('hound.auth.currentTenant'))).id
const original = (await apiGet(page, `/tenants/${tid}/catalog-settings`)).body
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const pp = await ctx.newPage()
const apiCalls = []
pp.on('response', async (r) => { if (r.url().includes(':3003')) apiCalls.push(`${r.status()} ${r.url().replace(/^.*:3003/, '')} cache-control=${r.headers()['cache-control'] ?? '-'} age=${r.headers()['age'] ?? '-'}`) })
const look = async (tag) => {
  apiCalls.length = 0
  await pp.goto(`${BASE}/catalogo/centro?nocache=${Date.now()}`); await pp.waitForLoadState('networkidle'); await pp.waitForTimeout(2000)
  const t = (await pp.locator('body').innerText()).replace(/\s+/g, ' ')
  const i = t.indexOf('Acondicionador de Agua')
  console.log(`[${tag}] near: «${t.slice(Math.max(0, i - 30), i)}»`)
  return t
}
await look('before')
console.log('public API calls:\n  ' + apiCalls.join('\n  '))
const listCall = apiCalls.map((c) => c.split(' ')[1]).find((u) => /catalog|products/i.test(u))
try {
  // change via the UI
  await page.goto(BASE + '/system/catalog-settings'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1000)
  await page.getByText('No mostrar stock', { exact: true }).click(); await page.getByRole('button', { name: 'Guardar' }).last().click(); await page.waitForTimeout(2000)
  console.log('saved mode', (await apiGet(page, `/tenants/${tid}/catalog-settings`)).body.stockPresentationDefault)
  const t0 = Date.now()
  for (let k = 0; k < 7; k++) {
    const t = await look(`+${Math.round((Date.now() - t0) / 1000)}s`)
    if (listCall) {
      const raw = await pp.evaluate(async (u) => { const r = await fetch('http://localhost:3003' + u, { cache: 'no-store' }); return (await r.text()) }, listCall)
      const j = raw.indexOf('Acondicionador de Agua')
      console.log(`   api ${listCall.slice(0, 80)} → «${raw.slice(j, j + 400).replace(/\s+/g, ' ')}»`)
    }
    if (!t.includes('Pocas piezas Tetra Acondicionador')) { console.log('   → change visible'); break }
    await pp.waitForTimeout(25000)
  }
  await shot(pp, 'c-propagation-hidden', { fullPage: false })
} finally {
  await page.goto(BASE + '/system/catalog-settings'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1000)
  await page.getByText('Estado detallado', { exact: true }).click(); await page.waitForTimeout(300)
  if (await page.getByRole('button', { name: 'Guardar' }).last().isEnabled()) { await page.getByRole('button', { name: 'Guardar' }).last().click(); await page.waitForTimeout(2000) }
  const after = (await apiGet(page, `/tenants/${tid}/catalog-settings`)).body
  console.log('RESTORED mode →', JSON.stringify(after.stockPresentationDefault), JSON.stringify(after.stockPresentationDefault) === JSON.stringify(original.stockPresentationDefault) ? 'OK' : 'MISMATCH')
}
await browser.close()
