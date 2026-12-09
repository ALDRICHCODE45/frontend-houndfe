// Long-lived audit driver (local only). POST {name, code, opts} to 127.0.0.1:9362/run.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const SHOTS = path.resolve('odd/audit/ux-transfers/shots')
fs.mkdirSync(SHOTS, { recursive: true })
const browser = await chromium.launch()
const pages = new Map()
const L = {
  SHOTS,
  async settle(page, ms = 800) { await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(ms) },
  async shot(page, id, opts = {}) { await page.screenshot({ path: path.join(SHOTS, id + '.png'), ...opts }); return 'shot ' + id },
  async text(page, sel = 'body', max = 5000) { const t = await page.locator(sel).first().innerText().catch(e => 'ERR ' + e.message); return t.replace(/\n{2,}/g, '\n').slice(0, max) },
  async controls(page, sel = 'body', max = 200) {
    return page.locator(sel).first().evaluate((root, max) => {
      const out = []
      root.querySelectorAll('button, a[href], input, select, textarea, [role=button], [role=tab], [role=combobox], [role=switch], [role=radio], [role=checkbox], [role=option], [role=menuitem]').forEach(el => {
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) return
        const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 50)
        out.push(`${el.tagName.toLowerCase()}${el.getAttribute('role') ? '[' + el.getAttribute('role') + ']' : ''}${el.type === 'checkbox' ? '[CHECKBOX]' : ''}${el.disabled ? '[disabled]' : ''} "${name}" ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`)
      })
      return out.slice(0, max).join('\n')
    }, max)
  },
  async theme(page, dark) { await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' }); await page.evaluate(d => { localStorage.setItem('vueuse-color-scheme', d ? 'dark' : 'light'); document.documentElement.classList.toggle('dark', d); document.documentElement.classList.toggle('light', !d) }, dark); await page.waitForTimeout(300) },
  async size(page, mobile) { await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }); await page.waitForTimeout(300) },
  async login(page, base) {
    await page.goto(base + '/login'); await L.settle(page, 500)
    if (!page.url().includes('/login')) return 'already'
    await page.locator('input[type=email]').fill('manager@houndfe.com')
    await page.locator('input[type=password]').first().fill('Manager123!')
    await page.locator('button[type=submit]').click()
    await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {})
    await L.settle(page); return page.url()
  },
  // tiny targets under 44px among visible interactive elements
  async small(page, sel = 'body') {
    return page.locator(sel).first().evaluate(root => {
      const out = []
      root.querySelectorAll('button, a[href], input:not([type=hidden]), [role=button], [role=tab], [role=switch], [role=radio], [role=option]').forEach(el => {
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) return
        if (r.height < 44 || r.width < 44) out.push(`${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.innerText || el.placeholder || '').trim().replace(/\s+/g,' ').slice(0,40)}" ${Math.round(r.width)}x${Math.round(r.height)}`)
      })
      return out.join('\n')
    })
  },
  async overflow(page) {
    return page.evaluate(() => {
      const out = []; const W = document.documentElement.clientWidth
      if (document.documentElement.scrollWidth > W + 1) out.push('DOC scrollWidth ' + document.documentElement.scrollWidth + ' > ' + W)
      document.querySelectorAll('body *').forEach(el => {
        const r = el.getBoundingClientRect(); if (!r.width) return
        const cs = getComputedStyle(el)
        if (r.right > W + 2 && cs.position !== 'fixed' && !el.closest('[style*="overflow"], .overflow-x-auto, .overflow-auto, .overflow-hidden')) out.push('past-right ' + el.tagName + '.' + String(el.className).slice(0, 60) + ' r=' + Math.round(r.right))
        if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis' && cs.overflow !== 'visible' && el.innerText) out.push('clipped "' + el.innerText.slice(0, 40) + '"')
      })
      return out.slice(0, 25).join('\n')
    })
  },
}
pages.L = L
const logs = []
async function getPage(name) {
  let p = pages.get(name)
  if (p && !p.isClosed()) return p
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-MX', timezoneId: 'America/Mexico_City' })
  p = await ctx.newPage()
  p.on('pageerror', e => logs.push('[pageerror] ' + e.message.slice(0, 200)))
  p.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text().slice(0, 200)) })
  p.on('request', q => { if (q.url().includes(':3003') && q.method() !== 'GET' && q.method() !== 'OPTIONS') { (pages.reqs ||= []).push(q.method() + ' ' + q.url().replace(/^.*:3003/, '') + ' ' + (q.postData() || '').slice(0, 1500)) } })
  p.on('response', r => { if (r.url().includes(':3003') && r.status() >= 400) { r.text().then(t => logs.push(`[http ${r.status()}] ${r.request().method()} ${r.url().replace(/^.*:3003/, '')} ${t.slice(0, 300)}`)).catch(() => logs.push(`[http ${r.status()}] ${r.request().method()} ${r.url()}`)) } })
  p.on('response', r => { if (r.url().includes(':3003') && r.request().method() !== 'GET' && r.request().method() !== 'OPTIONS') (pages.resps ||= []).push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^.*:3003/, '')) })
  p.on('dialog', d => { logs.push('[native dialog] ' + d.type() + ' ' + d.message()); d.dismiss().catch(() => {}) })
  pages.set(name, p)
  return p
}
http.createServer((req, res) => {
  let body = ''
  req.on('data', c => (body += c))
  req.on('end', async () => {
    const out = []
    logs.length = 0
    try {
      const { name, code } = JSON.parse(body)
      const page = await getPage(name)
      const fn = new Function('page', 'L', 'pages', `return (async () => { ${code} })()`)
      const r = await fn(page, L, pages)
      if (r !== undefined) out.push(typeof r === 'string' ? r : JSON.stringify(r, null, 1))
    } catch (e) { out.push('STEP ERROR: ' + String(e.message).split('\n').slice(0, 6).join('\n')) }
    if (logs.length) out.push('--- logs\n' + [...new Set(logs)].join('\n'))
    res.end(out.join('\n'))
  })
}).listen(9362, '127.0.0.1', () => console.log('driver up'))
