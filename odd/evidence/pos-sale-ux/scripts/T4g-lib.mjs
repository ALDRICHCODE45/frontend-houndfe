// T4g live-check helpers (pos-sale-ux-redesign). Local preview on :4176 against the dev API.
// Credentials only from env (source /tmp/houndfe-ux-audit.cred); never logged or written.
// Session state lives outside the repo. Never presses «Cobrar», never buys labels,
// never changes promotions.
import fs from 'node:fs'
import { launch, shot as baseShot, VIEWPORTS } from './lib.mjs'

export const BASE = process.env.T4G_BASE ?? 'http://127.0.0.1:4176'
const STATE = '/tmp/t4g-preview-state.json'
export { launch, VIEWPORTS }

export async function shot(page, name, opts) {
  return baseShot(page, `T4g-${name}`, opts)
}

export async function login(browser, vp, extra = {}) {
  const { HOUNDFE_UX_EMAIL: email, HOUNDFE_UX_PASSWORD: pass } = process.env
  if (!email || !pass) throw new Error('credentials env missing')
  if (fs.existsSync(STATE)) {
    const ctx = await browser.newContext({ viewport: vp, storageState: STATE, locale: 'es-MX', ...extra })
    const page = await ctx.newPage()
    await page.goto(BASE + '/pos/ventas/nueva')
    await page.waitForTimeout(3000)
    if (!page.url().includes('login') && !page.url().includes('select-tenant')) return { ctx, page }
    await ctx.close()
  }
  const ctx = await browser.newContext({ viewport: vp, locale: 'es-MX', ...extra })
  const page = await ctx.newPage()
  await page.goto(BASE + '/login')
  await page.locator('input[type="email"], input[name="email"]').first().fill(email)
  await page.locator('input[type="password"]').first().fill(pass)
  await page.locator('button[type="submit"]').first().click()
  await page.waitForTimeout(3000)
  if (page.url().includes('select-tenant')) {
    await page.getByText('Sucursal Centro').first().click()
    await page.waitForTimeout(3000)
  }
  await ctx.storageState({ path: STATE })
  await page.goto(BASE + '/pos/ventas/nueva')
  await page.waitForTimeout(3000)
  return { ctx, page }
}

/** Lines fully visible in the visible cart body (desktop panel or phone sheet). */
export async function measureCart(page) {
  return page.evaluate(() => {
    const visible = (el) => el && el.getClientRects().length > 0
    const bodies = [...document.querySelectorAll('[data-testid="cart-body"]')].filter(visible)
    const body = bodies[bodies.length - 1]
    if (!body) return null
    const br = body.getBoundingClientRect()
    const cards = [...body.querySelectorAll('[data-testid="sale-item-card"]')]
    const fully = cards.filter((c) => {
      const r = c.getBoundingClientRect()
      return r.height > 0 && r.top >= br.top - 1 && r.bottom <= br.bottom + 1
    }).length
    const panel = body.closest('.sales-pos-cart-panel')
    const h = (sel) => {
      const el = panel?.querySelector(sel)
      return el ? Math.round(el.getBoundingClientRect().height) : null
    }
    const drawer = document.querySelector('[data-testid="mobile-drawer-content"]')
    return {
      vw: innerWidth,
      vh: innerHeight,
      lines: cards.length,
      fullyVisibleLines: fully,
      lineH: cards.length ? Math.round(cards[0].getBoundingClientRect().height) : 0,
      cartBodyH: Math.round(br.height),
      headerH: h('[data-testid="cart-header"]'),
      footerH: h('[data-testid="cart-footer"]'),
      drawerTop: drawer ? Math.round(drawer.getBoundingClientRect().top) : null,
      drawerChromeH: drawer ? Math.round(br.top - drawer.getBoundingClientRect().top - (h('[data-testid="cart-header"]') ?? 0)) : null,
    }
  })
}

export async function toasts(page) {
  return page.locator('li[data-sonner-toast], [data-slot="toast"], [role="status"][data-state="open"]').allInnerTexts().catch(() => [])
}

export const sleep = (page, ms) => page.waitForTimeout(ms)
