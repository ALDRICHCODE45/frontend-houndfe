// T4k-A: board 07/08 shot | live T4k-A shot, side by side (local files only, no app, no network).
import fs from 'node:fs'
import path from 'node:path'
import { launch, SHOTS } from './lib.mjs'

const PAIRS = [
  ['order-1366', 'T4k-board07-frame1.png', 'T4k-A-order-1366x768.png'],
  ['modal-1366', 'T4k-board07-frame2.png', 'T4k-A-modal-card-free-1366x768.png'],
  ['unchanged-1366', 'T4k-board07-modal-unchanged-state.png', 'T4k-A-modal-unchanged-1366x768.png'],
  ['after-free', 'T4k-board07-states.png', 'T4k-A-summary-after-free-1366x768.png'],
  ['sheet-390', 'T4k-board08-frame4.png', 'T4k-A-summary-sheet-390x844.png'],
]

const browser = await launch()
try {
  const page = await browser.newPage({ viewport: { width: 2800, height: 1000 } })
  for (const [name, board, live] of PAIRS) {
    const src = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(SHOTS, f)).toString('base64')
    await page.setContent(`<html><body style="margin:0;background:#fff;font:600 16px system-ui">
      <div id="c" style="display:inline-flex;gap:24px;padding:16px;align-items:flex-start">
        <figure style="margin:0"><figcaption>Board · ${board}</figcaption><img src="${src(board)}" style="display:block;max-height:1200px;border:1px solid #ccc"></figure>
        <figure style="margin:0"><figcaption>Live · ${live}</figcaption><img src="${src(live)}" style="display:block;max-height:1200px;border:1px solid #ccc"></figure>
      </div></body></html>`)
    await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0))
    const out = path.join(SHOTS, `T4k-A-sbs-${name}.png`)
    await page.locator('#c').screenshot({ path: out })
    console.log('shot', path.relative(process.cwd(), out))
  }
} finally {
  await browser.close()
}
