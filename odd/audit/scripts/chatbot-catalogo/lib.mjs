// Shared helpers for the chatbot-catalogo audit. Credentials are read at runtime; never printed.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

export const BASE = 'http://localhost:4173'
export const API = 'http://localhost:3003'
export const SHOTS = path.resolve('odd/audit/shots/chatbot-catalogo')
export const SECRETS = '/tmp/houndfe-audit/chatbot-catalogo'

export function adminCreds() {
  const [email, password] = fs.readFileSync('/tmp/houndfe-audit/admin.txt', 'utf8').split('\n').map((s) => s.trim())
  return { email, password }
}

export function userCreds(key) {
  const f = path.join(SECRETS, 'users.json')
  if (!fs.existsSync(f)) return null
  return JSON.parse(fs.readFileSync(f, 'utf8'))[key] ?? null
}

export async function launch({ width = 1440, height = 900, colorScheme = 'light', as = null } = {}) {
  const browser = await chromium.launch()
  const statePath = as ? path.join(SECRETS, `state-${as}.json`) : null
  const storageState = statePath && fs.existsSync(statePath) ? statePath : undefined
  const context = await browser.newContext({ viewport: { width, height }, colorScheme, locale: 'es-MX', timezoneId: 'America/Mexico_City', storageState })
  const page = await context.newPage()
  const log = []
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.push(`[console.${m.type()}] ${m.text()}`) })
  page.on('response', (r) => { if (r.url().startsWith(API) && r.status() >= 400) log.push(`[http ${r.status()}] ${r.request().method()} ${r.url().replace(API, '')}`) })
  page.on('pageerror', (e) => log.push(`[pageerror] ${e.message}`))
  const asLogin = async (creds, tenant) => {
    // Reuse a stored session when it is still valid (the shared admin hits the login rate limit).
    if (storageState) {
      await page.goto(`${BASE}/dashboard`)
      await page.waitForLoadState('networkidle').catch(() => {})
      if (!page.url().includes('/login') && !page.url().includes('/select-tenant')) return
    }
    await login(page, creds, tenant)
    await context.storageState({ path: statePath })
    fs.chmodSync(statePath, 0o600)
  }
  return { browser, context, page, log, asLogin }
}

export async function login(page, { email, password }, tenant = 'Sucursal Centro') {
  for (let attempt = 1; ; attempt++) {
    await page.goto(`${BASE}/login`)
    await page.getByLabel(/correo|email/i).first().fill(email)
    await page.getByLabel(/contraseña/i).first().fill(password)
    const resp = page.waitForResponse((r) => r.url().includes('/auth/') && r.request().method() === 'POST', { timeout: 20000 }).catch(() => null)
    await page.getByRole('button', { name: /iniciar sesión|entrar|ingresar/i }).first().click()
    const r = await resp
    if (r && r.status() === 429 && attempt < 6) { console.log('login 429, backoff', attempt); await page.waitForTimeout(15000 * attempt); continue }
    break
  }
  try {
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 })
  } catch (e) {
    console.log('LOGIN FAILED; page says:', (await page.locator('body').innerText()).slice(0, 400))
    throw e
  }
  if (page.url().includes('/select-tenant')) {
    await page.getByText(tenant, { exact: true }).click()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/select-tenant'), { timeout: 20000 })
  }
  await page.waitForLoadState('networkidle').catch(() => {})
}

export async function shot(page, id, opts = {}) {
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: path.join(SHOTS, `${id}.png`), fullPage: opts.fullPage ?? true })
}

/** Authenticated GET against the API using the token the app stored (read-only verification). */
export async function apiGet(page, p) {
  return page.evaluate(async ({ api, p }) => {
    let t = localStorage.getItem('hound.auth.accessToken') || ''
    try { t = JSON.parse(t) } catch {}
    const r = await fetch(api + p, { headers: { Authorization: `Bearer ${t}` } })
    let body = null
    try { body = await r.json() } catch {}
    return { status: r.status, body }
  }, { api: API, p })
}

export async function text(page) {
  return page.evaluate(() => (document.querySelector('main') ?? document.body).innerText)
}

/** Logs every non-GET request/response to the API (bodies truncated, tokens never included). */
export function traceWrites(page, filter = /3003\/(cash|sales)/) {
  page.on('request', (r) => { if (filter.test(r.url()) && r.method() !== 'GET') console.log('  REQ', r.method(), r.url().split('3003')[1], (r.postData() ?? '').slice(0, 500)) })
  page.on('response', async (r) => { if (filter.test(r.url()) && r.request().method() !== 'GET') console.log('  RESP', r.status(), r.url().split('3003')[1], (await r.text().catch(() => '')).slice(0, 600)) })
}

/**
 * WhatsApp safety net (BRIEF hard limit 2): abort every non-GET request to chatbot request,
 * live chat, media or backorder endpoints, and to the apply-to-all settings endpoint. Settings PUT
 * on the current branch is only allowed when `allowSettingsPut` is true.
 */
export async function guardWhatsApp(page, { allowSettingsPut = false } = {}) {
  const blocked = []
  await page.route((u) => u.href.startsWith(API), async (route) => {
    const req = route.request()
    const p = req.url().replace(API, '')
    const m = req.method()
    if (m !== 'GET' && m !== 'OPTIONS') {
      const deny = /^\/(chatbot-requests|chatbot-media|chatbot-conversations|backorders|human-decisions|chatbot-live)/.test(p) ||
        /apply-to-all/.test(p) ||
        (/^\/chatbot-settings/.test(p) && !allowSettingsPut)
      if (deny) { blocked.push(`${m} ${p}`); console.log('  !! BLOCKED', m, p); return route.abort('blockedbyclient') }
    }
    return route.continue()
  })
  return blocked
}
