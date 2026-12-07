// usage: node do.mjs <page> login.js  (page name = gerente|cajero|repartidor)
const fs = await import('node:fs')
const u = JSON.parse(fs.readFileSync('/tmp/houndfe-r2-smoke.json', 'utf8')).users[globalThis.__who || 'gerente']
const url = await H.login(page, { email: u.email, password: u.password })
log('logged in as', u.name, '->', url)
log(await H.text(page, 'body', 1500))
