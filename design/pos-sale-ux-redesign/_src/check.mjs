// Review helper (not part of the artboards): node _src/check.mjs <file.html> [clipIndex|full] [yOffset] [height]
// Prints page height, per-frame overflow checks, and writes ONE preview image to _src/_preview.png (overwritten each run).
import { createRequire } from 'node:module'
import path from 'node:path'
const require = createRequire(path.resolve('../../package.json'))
const { chromium } = require('@playwright/test')
const [file, mode = 'full', y0 = '0', h0 = '1400'] = process.argv.slice(2)
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1446, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) errors.push('EXTERNAL ' + r.url()) })
await page.goto('file://' + path.resolve(file))
if (process.env.DARK) await page.evaluate(() => document.documentElement.classList.add('dark'))
const info = await page.evaluate(() => {
  const out = { height: document.documentElement.scrollHeight, frames: [] }
  document.querySelectorAll('.frame').forEach((f, k) => {
    const fr = f.getBoundingClientRect()
    const lines = f.querySelector('.lines')
    let vis = null
    if (lines) {
      const lr = lines.getBoundingClientRect()
      vis = [...lines.querySelectorAll(':scope > .ln, :scope > .lnx')].filter((l) => { const r = l.getBoundingClientRect(); return r.top >= lr.top - 1 && r.bottom <= lr.bottom + 1 }).length
      vis = `${vis} lines fully visible, lines box ${Math.round(lr.height)}px`
    }
    // elements overflowing horizontally inside their own box (text clipping)
    const clipped = [...f.querySelectorAll('.btn, .chip, .ptag, .badge, .stab, .nm, .orow .l, .srow .n')].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis').slice(0, 6).map((el) => el.className + ': ' + el.textContent.trim().slice(0, 40))
    out.frames.push({ k, top: Math.round(fr.top + scrollY), w: Math.round(fr.width), h: Math.round(fr.height), vis, clipped })
  })
  return out
})
console.log(JSON.stringify(info, null, 1))
if (errors.length) console.log('ERRORS', errors)
let clip
if (mode === 'full') clip = { x: 0, y: Number(y0), width: 1446, height: Math.min(Number(h0), info.height - Number(y0)) }
else { const fr = info.frames[Number(mode)]; clip = { x: 40, y: fr.top - 4, width: fr.w + 8, height: fr.h + 8 } }
await page.screenshot({ path: '_src/_preview.png', clip, fullPage: true })
await browser.close()
