// Shared helpers for the clientes audit. Credentials are read at runtime, never printed.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

export const BASE = 'http://localhost:4173'
export const API = 'http://localhost:3003'
export const SHOTS = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../shots/clientes')
export const TMP = '/tmp/houndfe-audit/clientes'
fs.mkdirSync(TMP, { recursive: true })
fs.mkdirSync(SHOTS, { recursive: true })

export function adminCreds() {
  const [email, password] = fs.readFileSync('/tmp/houndfe-audit/admin.txt', 'utf8').split('\n').map(s => s.trim())
  return { email, password }
}
export function userCreds(key) {
  return JSON.parse(fs.readFileSync(path.join(TMP, "users.json"), "utf8"))[key]
}
export function sellerCreds() {
  const [email, password] = fs.readFileSync(path.join(TMP, 'seller.txt'), 'utf8').split('\n').map(s => s.trim())
  return { email, password }
}

/** Connect to the long-lived browser (server.mjs). Each named page lives in its own context. */
export async function connect() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
  return browser
}

const registryFile = path.join(TMP, 'pages.json')
function readReg() { try { return JSON.parse(fs.readFileSync(registryFile, 'utf8')) } catch { return {} } }

/**
 * Get (or create) a page tagged with `name`. Pages are found by a window.name marker.
 */
export async function getPage(browser, name, { width = 1440, height = 900, dark = false } = {}) {
  for (const ctx of browser.contexts()) {
    for (const p of ctx.pages()) {
      const n = await p.evaluate(() => window.__auditName || sessionStorage.getItem('__auditName')).catch(() => null)
      if (n === name) { await p.setViewportSize({ width, height }); attach(p); return p }
    }
  }
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', locale: 'es-MX', timezoneId: 'America/Mexico_City' })
  const p = await ctx.newPage()
  await p.goto(BASE + '/login')
  await p.evaluate(n => sessionStorage.setItem('__auditName', n), name)
  attach(p)
  return p
}

const attached = new WeakSet()
export function attach(page) {
  if (attached.has(page)) return
  attached.add(page)
  page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 200)) })
  page.on('response', async r => {
    const u = r.url()
    if (!u.startsWith(API)) return
    const m = r.request().method()
    if (m !== "GET" || /\/customers|\/sales|drafts|collections|cash/.test(u)) {
      let body = ''
      try { body = (await r.text()).slice(0, 4000) } catch {}
      // strip anything token-like
      body = body.replace(/"(accessToken|refreshToken|token|pin|password)":"[^"]*"/g, '"$1":"***"')
      fs.appendFileSync(path.join(TMP, 'net.log'), `${new Date().toISOString()} ${m} ${r.status()} ${u.replace(API, '')}\n${body}\n\n`)
    }
  })
}

export async function login(page, { email, password }) {
  await page.goto(BASE + '/login')
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[name=password], input[type=password]').first().fill(password)
  await page.locator('button[type=submit]').click()
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {})
  if (page.url().includes('/select-tenant')) {
    await page.getByText('Sucursal Centro', { exact: true }).click()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.waitForURL(u => !u.pathname.startsWith('/select-tenant'), { timeout: 20000 })
  }
  await settle(page)
}

export async function shot(page, id, opts = {}) {
  await page.screenshot({ path: path.join(SHOTS, id + '.png'), fullPage: false, ...opts })
  console.log('shot', id)
}

export async function settle(page, ms = 1000) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(ms)
}

/** Visible text of a locator (default main), compacted. */
export async function text(page, sel = 'body', max = 6000) {
  const t = await page.locator(sel).first().innerText().catch(e => 'ERR ' + e.message)
  return t.replace(/\n{2,}/g, '\n').slice(0, max)
}

/** List interactive elements (buttons/links/inputs) with their accessible names. */
export async function controls(page, sel = 'body') {
  return page.locator(sel).first().evaluate(root => {
    const out = []
    root.querySelectorAll('button, a[href], input, select, textarea, [role=button], [role=tab], [role=combobox], [role=switch]').forEach(el => {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return
      const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 60)
      out.push(`${el.tagName.toLowerCase()}${el.disabled ? '[disabled]' : ''} "${name}" @${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    })
    return out.join('\n')
  })
}

/** Run an action script: node run.mjs <file> where file exports default async ({browser, page...}) */

/** Authenticated read-only GET against the API with the app's stored token. */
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
