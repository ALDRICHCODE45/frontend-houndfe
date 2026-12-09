// Layout size check (round 2 of the recheck): what jsdom cannot measure.
// Run against the preview after `pnpm build --mode development`, with the driver up:
//   node odd/audit/ux-overnight/recheck/scripts/server.mjs &
//   node odd/audit/ux-overnight/recheck/scripts/do.mjs a odd/audit/ux-overnight/recheck/scripts/size-check.js
// Read-only: it never creates, edits or charges anything. Expects a logged-in page on «Sucursal Centro».
// Fails (returns FAIL lines) when a 44px target is smaller, a warning note is not --hf-warning, or an
// attribution icon is not on its text's first line.
const B = 'http://127.0.0.1:4173'
const ARNES = '3dc07955-beeb-43b3-be7e-f683f6e72b0d'
const out = []
const check = (ok, label) => out.push(`${ok ? 'PASS' : 'FAIL'} ${label}`)
const size = (el) => el.evaluate((n) => { const r = n.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) } })

// 1. Barcode quick load: 44px actions, sticky block flush to the scroll edge (desktop and phone).
for (const mobile of [false, true]) {
  await L.size(page, mobile)
  await page.goto(B + '/pos/products/barcodes'); await L.settle(page, 1200)
  const r = await page.evaluate(async () => {
    const block = document.querySelector('[data-testid=barcode-capture-block]')
    if (!block) return null
    let sc = block.parentElement
    while (sc && !['auto', 'scroll'].includes(getComputedStyle(sc).overflowY)) sc = sc.parentElement
    sc.scrollTop = 1500; await new Promise((res) => setTimeout(res, 300))
    return {
      gap: Math.round(block.getBoundingClientRect().top - sc.getBoundingClientRect().top),
      buttons: [...block.querySelectorAll('button')].map((b) => [b.innerText.trim() || b.getAttribute('aria-label'), Math.round(b.getBoundingClientRect().height), Math.round(b.getBoundingClientRect().width)]),
    }
  })
  const vp = mobile ? '390' : '1440'
  if (!r) { check(false, `${vp} barcodes: capture block missing`); continue }
  check(r.gap === 0, `${vp} barcodes: sticky gap ${r.gap}px`)
  for (const [name, h, w] of r.buttons) check(h >= 44 && w >= 44, `${vp} barcodes: «${name}» ${w}×${h}`)
}

// 2. Axes editor and price lists on «Arnés Acolchado para Paseo».
await L.size(page, false)
await page.goto(`${B}/pos/products/${ARNES}`); await L.settle(page, 1500)
await page.locator('[data-task=presentations]').click(); await L.settle(page, 1200)
for (const btn of await page.locator('.product-axes__actions button').all()) {
  const s = await size(btn)
  check(s.w >= 44 && s.h >= 44, `axis action «${await btn.getAttribute('aria-label')}» ${s.w}×${s.h}`)
}
for (const chip of await page.locator('[data-testid=axis-suggestions] button').all()) {
  const r = await chip.evaluate((n) => ({ h: Math.round(n.getBoundingClientRect().height), radius: getComputedStyle(n).borderRadius }))
  check(r.h >= 44 && parseFloat(r.radius) > 100, `axis chip «${await chip.innerText()}» ${r.h}px radius ${r.radius}`)
}
const lists = await page.evaluate(() => [...document.querySelectorAll('input[aria-label^="Precio de venta de"]')].map((i) => ({ label: i.getAttribute('aria-label'), value: i.value })))
for (const l of lists) check(l.value !== '0.00', `price list «${l.label.slice(19, 40)}» value «${l.value}» (no literal 0.00)`)

// 3. POS: touch targets (pointer: coarse) and, when a line note is on screen, its tone and icon.
const ctx = await page.context().browser().newContext({ storageState: await page.context().storageState(), viewport: { width: 1440, height: 900 }, hasTouch: true, locale: 'es-MX' })
const t = await ctx.newPage()
await t.goto(B + '/pos/ventas/nueva'); await L.settle(t, 2500)
const pos = await t.evaluate(() => {
  const m = (el) => el && { w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }
  const notes = [...document.querySelectorAll('.sales-pos-line-note[data-tone="warning"]')].filter((n) => n.offsetParent).map((el) => {
    const probe = document.createElement('span'); probe.style.color = 'var(--hf-warning)'; el.appendChild(probe)
    const warning = getComputedStyle(probe).color; probe.remove()
    const icon = el.querySelector('svg, [class*="i-lucide"]'); const text = el.querySelector('span.flex-1')
    const range = document.createRange(); range.selectNodeContents(text)
    return { color: getComputedStyle(el).color, warning, iconTop: Math.round(icon.getBoundingClientRect().top), firstLineTop: Math.round(range.getClientRects()[0].top) }
  })
  return {
    coarse: matchMedia('(pointer: coarse)').matches,
    tabClose: m(document.querySelector('.sales-pos-tab-close')),
    resolver: m(document.querySelector('[data-testid=zero-price-resolve]')),
    discount: m(document.querySelector('[data-testid=totals-discount-toggle]')),
    notes,
  }
})
await ctx.close()
check(pos.coarse, 'touch context reports pointer: coarse')
for (const key of ['tabClose', 'resolver', 'discount']) {
  if (pos[key]) check(pos[key].h >= 44, `touch ${key} ${pos[key].w}×${pos[key].h}`)
  else out.push(`SKIP touch ${key}: not on screen`)
}
if (pos.notes.length === 0) out.push('SKIP warning notes: no line without price in the open sale')
for (const n of pos.notes) {
  check(n.color === n.warning, `warning note color ${n.color} vs --hf-warning ${n.warning}`)
  check(Math.abs(n.iconTop - n.firstLineTop) <= 4, `note icon top ${n.iconTop} vs first text line ${n.firstLineTop}`)
}
return out.join('\n')
