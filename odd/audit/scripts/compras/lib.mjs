// Shared helpers for the compras audit. Credentials are read at runtime, never printed.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

export const BASE = 'http://localhost:4173'
export const API = 'http://localhost:3003'
export const SHOTS = path.resolve('odd/audit/shots/compras')
export const TMP = '/tmp/houndfe-audit/compras'
export const TENANT = 'Sucursal Centro'
fs.mkdirSync(TMP, { recursive: true })
fs.mkdirSync(SHOTS, { recursive: true })

export function adminCreds() {
  const [email, password] = fs.readFileSync('/tmp/houndfe-audit/admin.txt', 'utf8').split('\n').map(s => s.trim())
  return { email, password, key: 'admin' }
}
/** users.json in TMP: { key: { email, password, name } } */
export function auditUser(key) {
  const u = JSON.parse(fs.readFileSync(TMP + '/users.json', 'utf8'))[key]
  return { ...u, key }
}

export async function settle(page, ms = 1200) {
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(ms)
}

export async function launch({ width = 1440, height = 900, dark = false, creds } = {}) {
  const browser = await chromium.launch()
  const statePath = creds ? `${TMP}/state-${creds.key}.json` : null
  const context = await browser.newContext({
    viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', locale: 'es-MX', timezoneId: 'America/Mexico_City',
    ...(statePath && fs.existsSync(statePath) ? { storageState: statePath } : {}),
  })
  const page = await context.newPage()
  page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 200)) })
  page.on('response', async r => {
    const u = r.url()
    if (!u.startsWith(API) || /\/auth\//.test(u)) return
    const m = r.request().method()
    if (m !== 'GET' || /procurement|kardex|movement|inventory|backorder/.test(u)) {
      let body = ''
      try { body = (await r.text()).slice(0, 3000) } catch {}
      body = body.replace(/"(accessToken|refreshToken|token|pin|password)":"[^"]*"/g, '"$1":"***"')
      let req = ''
      try { req = (r.request().postData() || '').slice(0, 1500).replace(/"password":"[^"]*"/g, '"password":"***"') } catch {}
      fs.appendFileSync(path.join(TMP, 'net.log'), `${new Date().toISOString()} ${m} ${r.status()} ${u.replace(API, '')}\nREQ ${req}\nRES ${body}\n\n`)
    }
  })
  page.__statePath = statePath
  return { browser, context, page }
}

export async function login(page, creds, tenant = TENANT) {
  if (page.__statePath && fs.existsSync(page.__statePath)) {
    await page.goto(BASE + '/perfil')
    await settle(page, 1500)
    if (!page.url().includes('/login')) {
      if (page.url().includes('/select-tenant')) await pickTenant(page, tenant)
      return { reused: true }
    }
  }
  for (let attempt = 0; attempt < 8; attempt++) {
    await page.goto(BASE + '/login')
    await page.locator('input[type=email]').fill(creds.email)
    await page.locator('input[type=password]').first().fill(creds.password)
    const resp = page.waitForResponse(r => r.url().includes('/auth/login'), { timeout: 20000 }).catch(() => null)
    await page.locator('button[type=submit]').click()
    const r = await resp
    if (r && r.status() === 429) { console.log('[login] 429, waiting', 20 * (attempt + 1), 's'); await page.waitForTimeout(20000 * (attempt + 1)); continue }
    await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {})
    break
  }
  await settle(page, 1200)
  if (page.url().includes('/select-tenant')) await pickTenant(page, tenant)
  if (page.__statePath && !page.url().includes('/login')) await page.context().storageState({ path: page.__statePath })
  return { reused: false }
}

async function pickTenant(page, tenant) {
  await page.getByText(tenant, { exact: true }).first().click()
  await page.getByRole('button', { name: /Continuar/ }).click()
  await page.waitForURL(u => !u.pathname.startsWith('/select-tenant'), { timeout: 20000 }).catch(() => {})
  await settle(page, 1500)
}

export async function shot(page, id, opts = {}) {
  await page.screenshot({ path: path.join(SHOTS, id + '.png'), fullPage: false, ...opts })
  console.log('shot', id)
}

export async function text(page, sel = 'body', max = 6000) {
  const t = await page.locator(sel).first().innerText().catch(e => 'ERR ' + e.message)
  return t.replace(/\n{2,}/g, '\n').slice(0, max)
}

export async function controls(page, sel = 'body') {
  return page.locator(sel).first().evaluate(root => {
    const out = []
    root.querySelectorAll('button, a[href], input, select, textarea, [role=button], [role=tab], [role=combobox], [role=switch], [role=option], [role=menuitem]').forEach(el => {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return
      const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 70)
      out.push(`${el.tagName.toLowerCase()}${el.disabled ? '[disabled]' : ''}${el.type ? '(' + el.type + ')' : ''} "${name}" val="${(el.value ?? '').toString().slice(0, 30)}" @${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    })
    return out.join('\n')
  })
}

/**
 * Generic step runner: node run.mjs <user-key> <steps.mjs> [w h dark]
 * steps.mjs exports default async ({ page, shot, text, controls, settle }).
 */
