// Helpers for the integration smoke audit. The PIN is never written to logs.
import fs from 'node:fs'
import path from 'node:path'

export const BASE = 'http://127.0.0.1:4178'
export const API = 'http://localhost:3003'
export const SHOTS = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../shots')
export const TMP = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../logs')
fs.mkdirSync(TMP, { recursive: true })
fs.mkdirSync(SHOTS, { recursive: true })
export const NET = path.join(TMP, 'net.log')
export const LEAKS = path.join(TMP, 'pin-leaks.log')

// The secret is passed through the env, never stored in the repo.
const SECRET = process.env.AUDIT_PIN || ''

function redact(s) {
  if (!s) return s
  let out = s.replace(/"(accessToken|refreshToken|token|pin|password|newPin|currentPin)"\s*:\s*"[^"]*"/g, '"$1":"***"')
  if (SECRET) out = out.split(SECRET).join('[PIN?]')
  return out
}

const attached = new WeakSet()
export function attach(page) {
  if (attached.has(page)) return
  attached.add(page)
  page.on('pageerror', e => fs.appendFileSync(path.join(TMP, 'console.log'), `[pageerror] ${page.url()} ${e.message.slice(0, 300)}\n`))
  page.on('console', m => { if (m.type() === 'error') fs.appendFileSync(path.join(TMP, 'console.log'), `[console.error] ${page.url()} ${m.text().slice(0, 300)}\n`) })
  page.on('response', async r => {
    const u = r.url()
    if (!u.startsWith(API)) return
    const req = r.request()
    const m = req.method()
    let reqBody = req.postData() || ''
    let body = ''
    try { body = await r.text() } catch {}
    if (SECRET && body.includes(SECRET)) fs.appendFileSync(LEAKS, `RESPONSE ${m} ${u}\n`)
    if (m === 'GET' && !/presentations|bulk|stock|movements|pos-catalog|search|products\/[0-9a-f-]{36}$|quotations|drafts/.test(u)) return
    fs.appendFileSync(NET, `${new Date().toISOString()} ${m} ${r.status()} ${u.replace(API, '')}\n` +
      (reqBody ? `>> ${redact(reqBody).slice(0, 3000)}\n` : '') + `<< ${redact(body).slice(0, 3000)}\n\n`)
  })
}

export async function login(page) {
  await page.goto(BASE + '/login')
  await page.locator('input[type=email]').fill('manager@houndfe.com')
  await page.locator('input[name=password], input[type=password]').first().fill(process.env.AUDIT_PASS || '')
  await page.locator('button[type=submit]').click()
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {})
  await settle(page)
}

export async function shot(page, id, opts = {}) {
  await page.screenshot({ path: path.join(SHOTS, id + '.png'), fullPage: false, ...opts })
  return 'shot ' + id
}

export async function settle(page, ms = 800) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(ms)
}

export async function text(page, sel = 'body', max = 6000) {
  const t = await page.locator(sel).first().innerText().catch(e => 'ERR ' + e.message)
  return t.replace(/\n{2,}/g, '\n').slice(0, max)
}

export async function controls(page, sel = 'body') {
  return page.locator(sel).first().evaluate(root => {
    const out = []
    root.querySelectorAll('button, a[href], input, select, textarea, [role=button], [role=tab], [role=combobox], [role=switch], [role=radio]').forEach(el => {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return
      const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 60)
      const st = el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed') ?? ''
      out.push(`${el.tagName.toLowerCase()}${el.disabled ? '[disabled]' : ''}${st ? '[' + st + ']' : ''} "${name}" @${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    })
    return out.join('\n')
  })
}

async function token(page) {
  return page.evaluate(() => { let t = localStorage.getItem('hound.auth.accessToken') || ''; try { t = JSON.parse(t) } catch {} return t })
}

/** Authenticated API call with the app token (read-mostly; used for verification and cleanup). */
export async function api(page, method, p, body) {
  const t = await token(page)
  const r = await page.evaluate(async ({ api, p, t, method, body }) => {
    const r = await fetch(api + p, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    let b = null
    try { b = await r.json() } catch {}
    return { status: r.status, body: b }
  }, { api: API, p, t, method, body })
  return r
}

export function netTail(n = 40) {
  try { return fs.readFileSync(NET, 'utf8').split('\n').slice(-n).join('\n') } catch { return '' }
}
