// T4 live harness (dev only): Vite :5199 → API :3003. Login through the real form; the password comes
// from LIVE_PASSWORD (never written here). Session state lives in /tmp, never in the repo.
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const HERE = dirname(fileURLToPath(import.meta.url))
export const BASE = process.env.LIVE_BASE ?? 'http://127.0.0.1:5199'
export const SHOTS = join(HERE, 'shots')
const STATE_DIR = '/tmp/cmlive/auth'

export async function open({ width = 1440, height = 900, theme = 'light', tenant = 'Sucursal Centro' } = {}) {
  mkdirSync(SHOTS, { recursive: true })
  mkdirSync(STATE_DIR, { recursive: true })
  const state = join(STATE_DIR, `${tenant.replace(/\s+/g, '-')}.json`)
  const browser = await chromium.launch({ headless: true })
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'es-MX', storageState: existsSync(state) ? state : undefined })
  await ctx.addInitScript((t) => localStorage.setItem('vueuse-color-scheme', t), theme)
  // The dev-only Vue DevTools pill is not part of the app: hidden so it never covers a control.
  await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style')
    style.textContent = '#__vue-devtools-container__{display:none!important}'
    document.head.appendChild(style)
  }))
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('pageerror', (err) => errors.push(String(err)))
  await page.goto(`${BASE}/pos/customers`, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
  if (new URL(page.url()).pathname === '/login') {
    await page.fill('#email', 'manager@houndfe.com')
    await page.fill('#password', process.env.LIVE_PASSWORD ?? '')
    await page.click('button[type=submit]')
    await page.waitForURL((u) => u.pathname !== '/login', { timeout: 30000 })
    if (new URL(page.url()).pathname === '/select-tenant') {
      await page.getByText(tenant, { exact: false }).first().click()
      await page.getByRole('button', { name: /continuar/i }).click()
      await page.waitForURL((u) => u.pathname !== '/select-tenant', { timeout: 30000 })
    }
    await ctx.storageState({ path: state })
  }
  // Keep the stored session fresh (tokens rotate in the browser).
  const close = async () => { await ctx.storageState({ path: state }).catch(() => {}); await browser.close() }
  return { browser: { close }, ctx, page, errors }
}

export const tag = (width, theme) => `${width}-${theme}`
export async function shot(page, name) {
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: false })
}
