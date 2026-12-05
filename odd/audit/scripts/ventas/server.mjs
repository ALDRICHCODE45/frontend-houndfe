// Long-lived audit driver: keeps Chromium and named pages alive and evaluates step code
// posted by do.mjs (http://127.0.0.1:9334/run). Local only.
import http from 'node:http'
import { chromium } from '@playwright/test'
import * as L from './lib.mjs'

const browser = await chromium.launch()
const pages = new Map()

async function getPage(name, { width = 1440, height = 900, dark = false } = {}) {
  let p = pages.get(name)
  if (p && !p.isClosed()) {
    const v = p.viewportSize()
    if (v.width !== width || v.height !== height) await p.setViewportSize({ width, height })
    return p
  }
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', locale: 'es-MX', timezoneId: 'America/Mexico_City' })
  p = await ctx.newPage()
  L.attach(p)
  pages.set(name, p)
  return p
}

http.createServer((req, res) => {
  let body = ''
  req.on('data', c => (body += c))
  req.on('end', async () => {
    const logs = []
    const origLog = console.log
    console.log = (...a) => logs.push(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '))
    try {
      const { name, code, opts } = JSON.parse(body)
      const page = await getPage(name, opts || {})
      const fn = new Function('page', 'L', 'browser', 'pages', `return (async () => { ${code} })()`)
      const r = await fn(page, L, browser, pages)
      if (r !== undefined) logs.push(typeof r === 'string' ? r : JSON.stringify(r, null, 1))
    } catch (e) {
      logs.push('STEP ERROR: ' + String(e.message).split('\n').slice(0, 6).join('\n'))
    }
    console.log = origLog
    res.end(logs.join('\n'))
  })
}).listen(9334, '127.0.0.1', () => console.log('driver up'))
