// Shared helpers for the auth-rrhh audit scripts. Credentials are read at runtime, never printed.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

export const BASE = 'http://localhost:4173'
export const API = 'http://localhost:3003'
export const SHOTS = path.resolve('odd/audit/shots/auth-rrhh')
export const PRIV = '/tmp/houndfe-audit/auth-rrhh'
fs.mkdirSync(SHOTS, { recursive: true })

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
    if (m.type() === 'error' || m.type() === 'warning') log.push(`[${m.type()}] ${m.text().slice(0, 300)}`)
  })
  page.on('pageerror', (e) => log.push(`[pageerror] ${String(e).slice(0, 300)}`))
  page.on('response', (r) => {
    const u = r.url()
    if (u.startsWith(API) && r.status() >= 400) log.push(`[http ${r.status()}] ${r.request().method()} ${u.replace(API, '')}`)
  })
  return { browser, context, page, log }
}

export async function shot(page, id, opts = {}) {
  const p = path.join(SHOTS, `${id}.png`)
  await page.screenshot({ path: p, fullPage: opts.full ?? false })
  return `shots/auth-rrhh/${id}.png`
}

export async function login(page, { email, password }) {
  await page.goto(`${BASE}/login`)
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {})
  await page.waitForLoadState('networkidle').catch(() => {})
}

/** Fresh login (no stale refresh tokens) and optional branch pick on /select-tenant. */
export async function loginFresh(page, creds, branch = 'Sucursal Centro') {
  await login(page, creds)
  if (page.url().includes('/select-tenant')) {
    await page.getByText(branch, { exact: true }).click()
    await page.getByRole('button', { name: /Continuar/ }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/select-tenant'), { timeout: 20000 }).catch(() => {})
    await page.waitForLoadState('networkidle').catch(() => {})
  }
}

/**
 * Reuses a cached session per key (refresh tokens rotate, so the state is saved back on close)
 * and only logs in when the cached one no longer works — avoids the /auth/login rate limit.
 */
export async function session(key, creds, branch = 'Sucursal Centro', opts = {}) {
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

export async function text(page) {
  return (await page.locator('body').innerText()).replace(/\n{2,}/g, '\n')
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
