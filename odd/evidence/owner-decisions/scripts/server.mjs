// Long-lived smoke driver (owner-decisions smoke). Named pages, each in its own context. Local only, port 9345.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const API = 'http://localhost:3003'
const BASE = 'http://127.0.0.1:4173'
const browser = await chromium.launch()
const pages = new Map()
const errors = [] // console/page errors
const scrub = s => s.replace(/"(accessToken|refreshToken|token|pin|password|newPassword|currentPassword)"\s*:\s*"[^"]*"/g, '"$1":"***"').replace(/token=[A-Za-z0-9._-]+/g, 'token=***')

function attach(name, p) {
  p.on('pageerror', e => errors.push({ t: new Date().toISOString(), page: name, kind: 'pageerror', url: p.url(), msg: scrub(e.message.slice(0, 300)) }))
  p.on('console', m => { if (m.type() === 'error') errors.push({ t: new Date().toISOString(), page: name, kind: 'console', url: scrub(p.url()), msg: scrub(m.text().slice(0, 300)) }) })
  p.on('response', async r => {
    const u = r.url(); if (!u.startsWith(API)) return
    const m = r.request().method()
    let body = ''
    if (m !== 'GET' || r.status() >= 400) { try { body = (await r.text()).slice(0, 1500) } catch {} }
    let req = ''
    if (m !== 'GET') { try { req = (r.request().postData() || '').slice(0, 800) } catch {} }
    fs.appendFileSync(path.join(ROOT, 'net.log'), scrub(`${new Date().toISOString()} [${name}] ${m} ${r.status()} ${u.replace(API, '')}${req ? '\n> ' + req : ''}${body ? '\n< ' + body : ''}\n`))
  })
}

async function getPage(name, { width = 1440, height = 900, state } = {}) {
  let p = pages.get(name)
  if (p && !p.isClosed()) {
    const v = p.viewportSize()
    if (v.width !== width || v.height !== height) await p.setViewportSize({ width, height })
    return p
  }
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: 'light', locale: 'es-MX', timezoneId: 'America/Mexico_City', ...(state ? { storageState: state } : {}) })
  p = await ctx.newPage()
  attach(name, p)
  pages.set(name, p)
  return p
}

const H = {
  BASE, API, ROOT, errors,
  async shot(page, id, opts = {}) { const f = path.join(ROOT, 'shots', id + '.png'); await page.screenshot({ path: f, ...opts }); return 'shot ' + id },
  async settle(page, ms = 800) { await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(ms) },
  async text(page, sel = 'body', max = 5000) { return (await page.locator(sel).first().innerText().catch(e => 'ERR ' + e.message)).replace(/\n{2,}/g, '\n').slice(0, max) },
  creds(file, key) {
    if (file === 'admin') { const [email, password] = fs.readFileSync('/tmp/houndfe-audit/admin.txt', 'utf8').split('\n').map(s => s.trim()); return { email, password } }
    if (file.endsWith('.txt')) { const [email, password] = fs.readFileSync(file, 'utf8').split('\n').map(s => s.trim()); return { email, password } }
    const u = JSON.parse(fs.readFileSync(file, 'utf8'))[key]; return { email: u.email, password: u.password }
  },
  async login(page, c) {
    await page.goto(BASE + '/login')
    await page.locator('input[type=email]').fill(c.email)
    await page.locator('input[type=password]').first().fill(c.password)
    await page.locator('button[type=submit]').click()
    await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {})
    await H.settle(page)
    return page.url()
  },
  async controls(page, sel = 'body') {
    return page.locator(sel).first().evaluate(root => {
      const out = []
      root.querySelectorAll('button, a[href], input, select, textarea, [role=button], [role=tab], [role=combobox], [role=switch], [role=menuitem], [role=option]').forEach(el => {
        const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) return
        const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 60)
        out.push(`${el.tagName.toLowerCase()}${el.disabled ? '[disabled]' : ''}${el.getAttribute('href') ? '(' + el.getAttribute('href') + ')' : ''} "${name}" @${Math.round(r.x)},${Math.round(r.y)}`)
      })
      return out.join('\n')
    })
  },
  async api(page, method, url, body) {
    return page.evaluate(async ([method, url, body, API]) => {
      const tok = localStorage.getItem('hound.auth.accessToken'); const ten = localStorage.getItem('hound.auth.currentTenant')
      let tid = ''; try { const t = JSON.parse(ten); tid = t?.id || t?.tenantId || t } catch { tid = ten }
      const r = await fetch(API + url, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + JSON.parse(tok ?? '""'), 'x-tenant-id': tid }, body: body ? JSON.stringify(body) : undefined })
      const t = await r.text(); return { status: r.status, body: t.slice(0, 6000) }
    }, [method, url, body, API])
  },
}

http.createServer((req, res) => {
  let body = ''
  req.on('data', c => (body += c))
  req.on('end', async () => {
    const logs = []
    const log = (...a) => logs.push(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '))
    try {
      const { name, code, opts } = JSON.parse(body)
      const page = await getPage(name, opts || {})
      const fn = new Function('page', 'H', 'log', 'pages', 'browser', `return (async () => { ${code} })()`)
      const r = await fn(page, H, log, pages, browser)
      if (r !== undefined) logs.push(typeof r === 'string' ? r : JSON.stringify(r, null, 1))
    } catch (e) { logs.push('STEP ERROR: ' + String(e.message).split('\n').slice(0, 6).join('\n')) }
    fs.writeFileSync(path.join(ROOT, 'console-errors.json'), JSON.stringify(errors, null, 1))
    res.end(scrub(logs.join('\n')))
  })
}).listen(9345, '127.0.0.1', () => console.log('driver up'))
