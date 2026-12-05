// Shared helpers for the cotizaciones audit. Credentials are read at runtime, never printed.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

export const BASE = 'http://localhost:4173'
export const API = 'http://localhost:3003'
export const SHOTS = path.resolve('odd/audit/shots/cotizaciones')
export const TMP = '/tmp/houndfe-audit/cotizaciones'
let lastBearer = null
fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync(TMP, { recursive: true })

export function adminCreds() {
  const [email, password] = fs.readFileSync('/tmp/houndfe-audit/admin.txt', 'utf8').split('\n').map(s => s.trim())
  return { email, password }
}

export async function launch({ width = 1440, height = 900, dark = false, log = true, state = null } = {}) {
  const browser = await chromium.launch()
  const statePath = state ? path.join(TMP, state + '.json') : null
  const context = await browser.newContext({
    viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', locale: 'es-MX', timezoneId: 'America/Mexico_City',
    ...(statePath && fs.existsSync(statePath) ? { storageState: statePath } : {}),
  })
  const page = await context.newPage()
  const api = []
  page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 200)) })
  page.on('request', r => {
    const a = r.headers()['authorization']
    if (r.url().startsWith(API) && a && a.startsWith('Bearer ')) lastBearer = a.slice(7)
  })
  page.on('response', async r => {
    const u = r.url()
    if (!u.startsWith(API)) return
    const entry = { method: r.request().method(), url: u.replace(API, ''), status: r.status() }
    if (log && (r.status() >= 400 || r.request().method() !== 'GET')) {
      let body = ''
      try { body = (await r.text()).slice(0, 600) } catch {}
      if (/auth|token|password/i.test(u)) body = '[redacted auth body]'
      body = body.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[jwt]')
      entry.body = body
      console.log('[api]', entry.method, entry.url, entry.status, body.slice(0, 300))
    }
    api.push(entry)
  })
  return { browser, context, page, api }
}

// Reuse a saved session (avoids the login rate limit); log in only when the saved one is gone.
export async function ensureSession(page, context, creds, stateName, tenant = 'Sucursal Centro') {
  await page.goto(BASE + '/pos/cotizaciones')
  await settle(page, 1500)
  if (page.url().includes('/login') || page.url().includes('/select-tenant')) {
    for (let i = 0; i < 6; i++) {
      await login(page, creds, tenant)
      if (!page.url().includes('/login')) break
      console.log('[login] retry in 30s (rate limit?)')
      await page.waitForTimeout(30000)
    }
  }
  await context.storageState({ path: path.join(TMP, stateName + '.json') })
}

export async function login(page, { email, password }, tenant = 'Sucursal Centro') {
  await page.goto(BASE + '/login')
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[name=password], input[type=password]').first().fill(password)
  await page.locator('button[type=submit]').click()
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {})
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(1200)
  if (page.url().includes('/select-tenant') && tenant) {
    await page.getByText(tenant, { exact: true }).click()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.waitForURL(u => !u.pathname.startsWith('/select-tenant'), { timeout: 20000 }).catch(() => {})
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.waitForTimeout(1200)
  }
}

export async function shot(page, id, opts = {}) {
  await page.screenshot({ path: path.join(SHOTS, id + '.png'), fullPage: false, ...opts })
}

export async function settle(page, ms = 1200) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(ms)
}

export async function mainText(page, max = 5000) {
  const t = await page.locator('main').first().innerText().catch(() => page.locator('body').innerText())
  return t.slice(0, max)
}

// Read the bearer token the app stores, to make read-only API checks with the same session.
export async function token(page) {
  return page.evaluate(() => {
    for (const store of [localStorage, sessionStorage]) {
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i)
        const v = store.getItem(k) || ''
        if (/token/i.test(k) && v.split('.').length === 3) return v
        try {
          const o = JSON.parse(v)
          const cand = o?.accessToken || o?.token || o?.state?.accessToken
          if (typeof cand === 'string' && cand.split('.').length === 3) return cand
        } catch {}
      }
    }
    return null
  })
}

// Read-only GET against the API with the page's own session token.
export async function apiGet(page, p) {
  const t = lastBearer || (await token(page))
  return page.evaluate(async ([url, t]) => {
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + t } })
    let body = null
    try { body = await r.json() } catch {}
    return { status: r.status, body }
  }, [API + p, t])
}

// Screenshot the whole page by scrolling the app's inner scroll container in steps.
export async function scrollShots(page, id, steps = 4) {
  for (let i = 0; i < steps; i++) {
    const moved = await page.evaluate((i) => {
      const els = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 20 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY))
      els.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)
      const el = els[0] || document.scrollingElement
      const before = el.scrollTop
      el.scrollTop = i * el.clientHeight * 0.85
      return i === 0 || el.scrollTop !== before
    }, i)
    if (!moved) break
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(SHOTS, `${id}-${i}.png`) })
  }
}

export async function overflowX(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
}
