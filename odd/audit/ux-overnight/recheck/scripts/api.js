// helper: globalThis.api(method, path, body) from inside page context
globalThis.api = (m, p, b) => page.evaluate(async ([m, p, b]) => {
  const t = localStorage.getItem('hound.auth.accessToken').replace(/"/g, '')
  const r = await fetch('http://localhost:3003' + p, { method: m, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined })
  let j = null; try { j = await r.json() } catch {}
  return { s: r.status, j }
}, [m, p, b])
