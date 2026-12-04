// Shared helpers for the POS sale UX audit. Credentials come only from env
// (source /tmp/houndfe-ux-audit.cred before running); never logged.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const require = createRequire(import.meta.url)
const { chromium } = require('@playwright/test')

export const BASE = 'http://127.0.0.1:4174'
export const SHOTS = path.resolve('odd/evidence/pos-sale-ux/shots')
export const STATE = '/tmp/houndfe-ux-audit-state.json' // outside the repo
fs.mkdirSync(SHOTS, { recursive: true })

export const VIEWPORTS = {
  '1366x768': { width: 1366, height: 768 },
  '1920x1080': { width: 1920, height: 1080 },
  '3440x1440': { width: 3440, height: 1440 },
  '390x844': { width: 390, height: 844 },
}

export async function launch() {
  return chromium.launch({ headless: true })
}

export async function login(browser, vp = VIEWPORTS['1366x768']) {
  const { HOUNDFE_UX_EMAIL: email, HOUNDFE_UX_PASSWORD: pass } = process.env
  if (!email || !pass) throw new Error('credentials env missing')
  if (fs.existsSync(STATE)) {
    const ctx = await browser.newContext({ viewport: vp, storageState: STATE, locale: 'es-MX' })
    const page = await ctx.newPage()
    await page.goto(BASE + '/pos/ventas/nueva')
    await page.waitForTimeout(2500)
    if (!page.url().includes('login') && !page.url().includes('select-tenant')) return { ctx, page }
    await ctx.close()
  }
  const ctx = await browser.newContext({ viewport: vp, locale: 'es-MX' })
  const page = await ctx.newPage()
  await page.goto(BASE + '/login')
  await page.locator('input[type="email"], input[name="email"]').first().fill(email)
  await page.locator('input[type="password"]').first().fill(pass)
  await page.locator('button[type="submit"]').first().click()
  await page.waitForTimeout(2500)
  if (page.url().includes('select-tenant')) {
    await page.getByText('Sucursal Centro').first().click()
    await page.waitForTimeout(2500)
  }
  await ctx.storageState({ path: STATE })
  return { ctx, page }
}

export async function shot(page, name, opts = {}) {
  const p = path.join(SHOTS, name + '.png')
  await page.screenshot({ path: p, ...opts })
  console.log('shot', path.relative(process.cwd(), p))
  return p
}
