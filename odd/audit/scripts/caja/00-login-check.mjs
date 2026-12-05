import fs from 'node:fs'
const [email, password] = fs.readFileSync('/tmp/houndfe-audit/admin.txt', 'utf8').split('\n').map((s) => s.trim())
const r = await fetch('http://localhost:3003/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
const b = await r.text()
console.log(r.status, b.replace(/eyJ[\w.-]+/g, '<jwt>').slice(0, 300))
