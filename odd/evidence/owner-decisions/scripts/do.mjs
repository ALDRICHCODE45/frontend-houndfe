// node do.mjs <page> -e "<js>" | node do.mjs <page> <file>. Env W,H viewport; STATE=<storageState path> for a new context.
import fs from 'node:fs'
const [name, arg, code] = process.argv.slice(2)
const src = arg === '-e' ? code : fs.readFileSync(arg, 'utf8')
const opts = {}
if (process.env.W) opts.width = +process.env.W
if (process.env.H) opts.height = +process.env.H
if (process.env.STATE) opts.state = process.env.STATE
const r = await fetch('http://127.0.0.1:9345/run', { method: 'POST', body: JSON.stringify({ name, code: src, opts }) })
console.log(await r.text())
