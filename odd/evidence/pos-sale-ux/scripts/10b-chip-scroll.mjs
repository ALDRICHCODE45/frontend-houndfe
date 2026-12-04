// S4: does the category chip row scroll by touch swipe / wheel? Control: same gesture on a synthetic scroller.
import fs from 'node:fs'
import { launch, login, shot, BASE, STATE } from './lib.mjs'
const browser = await launch()
if (!fs.existsSync(STATE)) { const { ctx } = await login(browser); await ctx.close() }
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: STATE, locale: 'es-MX' })
const page = await ctx.newPage()
await page.goto(BASE + '/pos/ventas/nueva'); await page.waitForTimeout(4000)
const row = page.locator('.sales-pos-categories').first()
const info = await row.evaluate((e) => {
  const chain = []; let n = e
  while (n && n !== document.body) { const cs = getComputedStyle(n); chain.push(`${n.className?.toString().slice(0, 40)} ox=${cs.overflowX} ta=${cs.touchAction} minw=${cs.minWidth} w=${Math.round(n.getBoundingClientRect().width)}`); n = n.parentElement }
  return chain.slice(0, 8)
})
const box = await row.boundingBox()
const cdp = await ctx.newCDPSession(page)
const swipe = async (x, y) => cdp.send('Input.synthesizeScrollGesture', { x, y, xDistance: -200, yDistance: 0, gestureSourceType: 'touch', speed: 600 })
await swipe(Math.round(box.x + 200), Math.round(box.y + box.height / 2)); await page.waitForTimeout(800)
const afterTouch = await row.evaluate((e) => e.scrollLeft)
// control element
await page.evaluate(() => { const d = document.createElement('div'); d.id = 'ctl'; d.style.cssText = 'position:fixed;top:400px;left:0;width:300px;height:60px;overflow-x:auto;z-index:99999;background:#fff'; d.innerHTML = '<div style="width:1200px;height:50px;background:linear-gradient(90deg,red,blue)"></div>'; document.body.appendChild(d) })
await swipe(150, 430); await page.waitForTimeout(800)
const ctl = await page.evaluate(() => document.getElementById('ctl').scrollLeft)
await page.evaluate(() => document.getElementById('ctl').remove())
await page.mouse.move(box.x + 100, box.y + 20); await page.mouse.wheel(300, 0); await page.waitForTimeout(500)
const afterWheel = await row.evaluate((e) => e.scrollLeft)
console.log(JSON.stringify({ box, afterTouch, controlAfterTouch: ctl, afterWheelX: afterWheel, chain: info }, null, 1))
await browser.close()
