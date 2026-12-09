// globals: URL_, ID, PREP (optional code string)
const out = []
for (const mobile of [false, true]) for (const dark of [false, true]) {
  await L.size(page, mobile); await page.goto('http://127.0.0.1:4175' + URL_); await L.theme(page, dark); await L.settle(page, 1200)
  if (typeof PREP === 'function') await PREP(mobile, dark)
  const id = ID + '-' + (dark ? 'dark' : 'light') + '-' + (mobile ? 'm' : 'd')
  await L.shot(page, id); out.push(id)
  const ov = await L.overflow(page); if (ov) out.push('  overflow: ' + ov.split('\n').slice(0,5).join(' | '))
}
return out.join('\n')
