// T6 live check: SHIPPING_CHARGE inbox against the dev backend.
// MODE=recon (default) only reads; MODE=run performs the full flow incl. one APPROVE on S-000029.
// Credentials come only from env (source /tmp/houndfe-ux-audit.cred). Phone numbers are redacted in logs.
import fs from 'node:fs'
import { launch, login, shot, BASE, VIEWPORTS } from './lib.mjs'

const MODE = process.env.MODE || 'recon'
const CODE = 'S-000029'
const redact = (s) => (typeof s === 'string' ? s.replace(/\+?\d[\d\s-]{8,}\d/g, '[phone]') : s)
const out = { mode: MODE, steps: {} }
const net = []
const step = async (n, fn) => {
  try { await fn(); out.steps[n] = out.steps[n] ?? 'ok' } catch (e) { out.steps[n] = 'ERR: ' + e.message.split('\n')[0] }
}

function wireNet(page) {
  page.on('response', async (res) => {
    const url = res.url()
    if (!/:3000\//.test(url) || !/chatbot|settings/.test(url)) return
    const req = res.request()
    const entry = { method: req.method(), url: url.replace(/^https?:\/\/[^/]+/, ''), status: res.status() }
    if (req.method() !== 'GET') entry.reqBody = redact(req.postData() || '')
    try {
      const body = await res.text()
      if (/chatbot-requests\/groups/.test(url)) entry.hasCode = body.includes(CODE), entry.size = body.length
      if (req.method() !== 'GET' || res.status() >= 400) entry.resBody = redact(body).slice(0, 1500)
    } catch {}
    net.push(entry)
  })
}

const bodyText = async (page) => redact((await page.locator('body').innerText()).replace(/\n+/g, ' | '))

const browser = await launch()
const { ctx, page } = await login(browser, VIEWPORTS['1366x768'])
wireNet(page)

await step('list', async () => {
  await page.goto(BASE + '/chatbot/solicitudes'); await page.waitForTimeout(4000)
  out.url = page.url()
  out.listText = (await bodyText(page)).slice(0, 2500)
  out.visibleInList = await page.getByText(CODE).count()
  await shot(page, 'T6-01-list-1366x768')
})

if (MODE === 'recon') {
  out.testids = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-testid]')].map((e) => e.dataset.testid))])
}

if (MODE === 'run') {
  await step('mobileList', async () => {
    const m = await browser.newContext({ viewport: VIEWPORTS['390x844'], storageState: '/tmp/houndfe-ux-audit-state.json', locale: 'es-MX' })
    const mp = await m.newPage()
    await mp.goto(BASE + '/chatbot/solicitudes'); await mp.waitForTimeout(4000)
    const r = mp.getByText(CODE).first()
    if (await r.count()) await r.scrollIntoViewIfNeeded()
    await shot(mp, 'T6-01m-list-390x844')
    await m.close()
  })
  await step('openDetail', async () => {
    const row = page.getByText(CODE).first()
    if (await row.count()) { await row.scrollIntoViewIfNeeded(); await shot(page, 'T6-01b-list-row-1366x768') }
    if (!(await page.getByText(CODE).count())) {
      // groups may be collapsed: expand all toggles
      for (const t of await page.locator('[data-testid="group-toggle"]').all()) { await t.click().catch(() => {}); await page.waitForTimeout(300) }
    }
    await page.getByText(CODE).first().click(); await page.waitForTimeout(3500)
    out.detailUrl = page.url()
    out.detailText = (await bodyText(page)).slice(0, 3000)
    out.decision = redact(await page.locator('[data-testid="decision-variant"], [data-testid="decision-place"]').first().innerText().catch(() => 'n/a'))
    await shot(page, 'T6-02-detail-1366x768')
  })
  await step('openResolve', async () => {
    await page.locator('[data-testid="action-RESOLVE"]').first().click(); await page.waitForTimeout(1500)
    out.resolveText = redact(await page.locator('[data-testid="resolve-form"]').innerText()).replace(/\n+/g, ' | ')
    out.prefill = await page.locator('[data-testid="shipping-charge-amount"] input, input[data-testid="shipping-charge-amount"]').first().inputValue().catch(() => 'n/a')
    await shot(page, 'T6-03-resolve-1366x768')
  })
  const amount = page.locator('[data-testid="shipping-charge-amount"] input, input[data-testid="shipping-charge-amount"]').first()
  await step('over', async () => {
    await amount.fill('70')
    await page.locator('[data-testid="command-submit"]').click(); await page.waitForTimeout(1000)
    out.overText = redact(await page.locator('[data-testid="resolve-form"]').innerText()).replace(/\n+/g, ' | ')
    out.approveSentOn70 = net.some((n) => n.method !== 'GET' && /chatbot-requests/.test(n.url))
    await shot(page, 'T6-04-over-cost-error-1366x768')
  })
  await step('approve', async () => {
    const value = out.prefill && out.prefill !== 'n/a' && out.prefill !== '' ? out.prefill : '40'
    out.approveAmount = value
    await amount.fill(value)
    await page.locator('[data-testid="command-submit"]').click(); await page.waitForTimeout(4000)
    out.toasts = await page.locator('li[data-sonner-toast]').allInnerTexts()
    out.afterApproveText = (await bodyText(page)).slice(0, 3000)
    out.resolution = redact(await page.locator('[data-testid="decision-resolution"], [data-testid="closed-line"]').allInnerTexts().catch(() => []))
    await shot(page, 'T6-05-approved-1366x768')
  })
  await step('resolvedTab', async () => {
    await page.goto(BASE + '/chatbot/solicitudes'); await page.waitForTimeout(3000)
    out.openTabHasCode = await page.getByText(CODE).count()
    const tab = page.getByRole('tab', { name: /resueltas|cerradas/i }).first()
    if (await tab.count()) { await tab.click() } else { await page.getByText(/resueltas|cerradas/i).first().click() }
    await page.waitForTimeout(3000)
    out.resolvedTabHasCode = await page.getByText(CODE).count()
    await shot(page, 'T6-06-resolved-list-1366x768')
  })
  // mobile: list + detail of the (now resolved) request
  await step('mobile', async () => {
    const m = await browser.newContext({ viewport: VIEWPORTS['390x844'], storageState: '/tmp/houndfe-ux-audit-state.json', locale: 'es-MX' })
    const mp = await m.newPage()
    await mp.goto(out.detailUrl || BASE + '/chatbot/solicitudes'); await mp.waitForTimeout(4000)
    await shot(mp, 'T6-07-detail-390x844', { fullPage: true })
    await mp.goto(BASE + '/sistema/atencion-chatbot'); await mp.waitForTimeout(4000)
    await shot(mp, 'T6-09-settings-390x844')
    await m.close()
  })
  await step('settings', async () => {
    await page.goto(BASE + '/sistema/atencion-chatbot'); await page.waitForTimeout(4000)
    out.settingsUrl = page.url()
    const t = await bodyText(page)
    out.settingsHasLabel = t.includes('Revisión de cobro de envío')
    out.settingsError = /error|no se pudo/i.test(t) ? t.match(/.{0,80}(error|no se pudo).{0,80}/i)?.[0] : null
    const row = page.getByText('Revisión de cobro de envío').first()
    if (await row.count()) await row.scrollIntoViewIfNeeded()
    out.slaRow = redact(await row.locator('xpath=ancestor::tr[1] | ancestor::*[@role="row"][1]').first().innerText().catch(() => 'n/a'))
    await shot(page, 'T6-08-settings-sla-1366x768')
  })
}

out.net = net
fs.writeFileSync('/tmp/t6-out.json', JSON.stringify(out, null, 2))
console.log(JSON.stringify(out, null, 2))
await ctx.close(); await browser.close()
