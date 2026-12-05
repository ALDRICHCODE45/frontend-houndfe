// Shared helpers for the roles audit. Credentials are read at runtime, never printed.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

export const BASE = 'http://localhost:4173'
export const SHOTS = path.resolve('odd/audit/shots/roles')
export const TMP = '/tmp/houndfe-audit/roles'
export const TENANT = 'Sucursal Centro'

export function adminCreds() {
  const [email, password] = fs.readFileSync('/tmp/houndfe-audit/admin.txt', 'utf8').split('\n').map(s => s.trim())
  return { email, password, key: 'admin' }
}

export function auditUser(n) {
  const u = JSON.parse(fs.readFileSync(TMP + '/users.json', 'utf8'))[n]
  return { ...u, key: 'u' + n }
}

export async function settle(page, ms = 1200) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(ms)
}

/** Launches a browser; reuses a saved session for `creds.key` to avoid the login rate limit (429). */
export async function launch({ width = 1440, height = 900, dark = false, creds } = {}) {
  const browser = await chromium.launch()
  const statePath = creds ? `${TMP}/state-${creds.key}.json` : null
  const context = await browser.newContext({
    viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', locale: 'es-MX',
    ...(statePath && fs.existsSync(statePath) ? { storageState: statePath } : {}),
  })
  const page = await context.newPage()
  page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 200)))
  page.__statePath = statePath
  return { browser, context, page }
}

/** Real /login form; retries on 429; picks TENANT when asked; saves the session. */
export async function login(page, creds, tenant = TENANT) {
  // Reuse a saved session when it is still valid.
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
  const rows = page.getByText(tenant, { exact: true })
  const c = await rows.count()
  if (c > 1) {
    console.log(`[select-tenant] «${tenant}» aparece ${c} veces`)
    await page.screenshot({ path: path.join(SHOTS, `select-tenant-duplicated-${Date.now() % 100000}.png`) })
  }
  await rows.first().click()
  await page.getByRole('button', { name: /Continuar/ }).click()
  await page.waitForURL(u => !u.pathname.startsWith('/select-tenant'), { timeout: 20000 }).catch(() => {})
  await settle(page, 1500)
}

export async function shot(page, id, opts = {}) {
  await page.screenshot({ path: path.join(SHOTS, id + '.png'), fullPage: false, ...opts })
}
