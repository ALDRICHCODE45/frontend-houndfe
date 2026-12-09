// node do.mjs <page> -e "<js>" | node do.mjs <page> <file.js>
import fs from 'node:fs'
const [name, arg, code] = process.argv.slice(2)
const src = arg === '-e' ? code : fs.readFileSync(arg, 'utf8')
const r = await fetch('http://127.0.0.1:9362/run', { method: 'POST', body: JSON.stringify({ name, code: src }) })
console.log(await r.text())
