// usage: set globalThis.__id before; shoots light/dark x d/m of the current page
const id = globalThis.__id || 'x'
const out = []
for (const mobile of [false, true]) for (const dark of [false, true]) {
  await L.size(page, mobile); await L.theme(page, dark); await page.waitForTimeout(400)
  const tag = `${id}-${dark ? 'dark' : 'light'}-${mobile ? 'm' : 'd'}`
  await L.shot(page, tag)
  const ov = await L.overflow(page)
  out.push(tag + (ov ? '\n  overflow: ' + ov.split('\n').slice(0, 5).join('\n  ') : ''))
}
await L.size(page, false); await L.theme(page, false)
return out.join('\n')
