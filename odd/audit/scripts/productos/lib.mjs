// Shared helpers for the productos audit scripts. Credentials are read at runtime, never printed.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

export const BASE = 'http://localhost:4173'
export const API = 'http://localhost:3003'
export const SHOTS = path.resolve('odd/audit/shots/productos')
export const PRIV = '/tmp/houndfe-audit/productos'
fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync(PRIV, { recursive: true })

export function adminCreds() {
  const [email, password] = fs.readFileSync('/tmp/houndfe-audit/admin.txt', 'utf8').split('\n')
  return { email: email.trim(), password: password.trim() }
}

export function userCreds(key) {
  const f = path.join(PRIV, 'users.json')
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}
  return all[key]
}
export function saveUserCreds(key, val) {
  const f = path.join(PRIV, 'users.json')
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}
  all[key] = val
  fs.writeFileSync(f, JSON.stringify(all, null, 2), { mode: 0o600 })
}

export async function launch({ width = 1440, height = 900, dark = false, state } = {}) {
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: dark ? 'dark' : 'light',
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
    storageState: state && fs.existsSync(state) ? state : undefined,
  })
  const page = await context.newPage()
  const log = []
  page.on('console', (m) => {
    if (m.type() === 'error') log.push(`[${m.type()}] ${m.text().slice(0, 300)}`)
  })
  page.on('pageerror', (e) => log.push(`[pageerror] ${String(e).slice(0, 300)}`))
  page.on('response', async (r) => {
    const u = r.url()
    if (u.startsWith(API) && r.status() >= 400) {
      let body = ''
      try { body = (await r.text()).slice(0, 300) } catch {}
      log.push(`[http ${r.status()}] ${r.request().method()} ${u.replace(API, '')} ${body}`)
    }
  })
  return { browser, context, page, log }
}

export async function shot(page, id, opts = {}) {
  const p = path.join(SHOTS, `${id}.png`)
  await page.screenshot({ path: p, fullPage: opts.full ?? false })
  return `shots/productos/${id}.png`
}

export async function login(page, { email, password }) {
  await page.goto(`${BASE}/login`)
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {})
  await page.waitForLoadState('networkidle').catch(() => {})
}

export async function loginFresh(page, creds, branch = 'Sucursal Centro') {
  await login(page, creds)
  if (page.url().includes('/select-tenant')) {
    await page.getByText(branch, { exact: true }).click()
    await page.getByRole('button', { name: /Continuar/ }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/select-tenant'), { timeout: 20000 }).catch(() => {})
    await page.waitForLoadState('networkidle').catch(() => {})
  }
}

/** Reuses a cached session per key; logs in only when the cached one stopped working. */
export async function session(key, creds = adminCreds(), branch = 'Sucursal Centro', opts = {}) {
  const state = path.join(PRIV, `state-${key}.json`)
  const s = await launch({ ...opts, state })
  await s.page.goto(`${BASE}/perfil`)
  await s.page.waitForLoadState('networkidle').catch(() => {})
  await sleep(800)
  if (s.page.url().includes('/login') || s.page.url().includes('/select-tenant')) {
    if (s.page.url().includes('/select-tenant')) await s.context.clearCookies()
    await loginFresh(s.page, creds, branch)
    if (s.page.url().includes('/login')) throw new Error(`login failed for ${key}`)
  }
  s.close = async () => {
    await s.context.storageState({ path: state }).catch(() => {})
    await s.browser.close()
  }
  return s
}

export async function go(page, p) {
  await page.goto(`${BASE}${p}`)
  await page.waitForLoadState('networkidle').catch(() => {})
  await sleep(600)
}

export async function text(page, sel = 'body') {
  return (await page.locator(sel).first().innerText()).replace(/\n{2,}/g, '\n')
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Runs fn with an admin session and always closes it (saving state). */
export async function withAdmin(fn, opts = {}) {
  const s = await session('admin', adminCreds(), 'Sucursal Centro', opts)
  try {
    return await fn(s)
  } catch (e) {
    console.log('ERROR', e.message.slice(0, 500))
    await shot(s.page, '_error').catch(() => {})
  } finally {
    if (s.log.length) console.log('LOG\n' + s.log.slice(0, 40).join('\n'))
    await s.close()
  }
}
