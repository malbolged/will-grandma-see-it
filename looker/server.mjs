// The worker's only door. The house Sprite calls it over the private network.
import http from 'node:http'
import { execFile } from 'node:child_process'
import { investigate } from './investigate.mjs'
import { installed, prepare } from './browser.mjs'

const started = new Date().toISOString()
prepare(); let busy = 0
// Every link gets a computer nobody has used before: after each look the Sprite goes back to its clean checkpoint.
const wipe = () => { if (process.env.CLEAN) { busy = 1; setTimeout(() => execFile('sprite-env', ['checkpoint', 'restore', process.env.CLEAN], (e, o, x) => { if (e) { console.log('wipe failed', x); busy = 0 } }), 300) } }
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  if (u.pathname === '/health') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ browsers: installed(), busy, since: started })) }
  if (u.pathname !== '/look' || req.method !== 'POST') { res.writeHead(404); return res.end() }
  let body = ''; for await (const c of req) { body += c; if (body.length > 9000) return res.destroy() }
  if (busy) { res.writeHead(409); return res.end() }
  busy = 1; res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' })
  const emit = (e) => res.write(JSON.stringify(e) + '\n'); const beat = setInterval(() => emit({ type: 'beat' }), 5000)
  try { const q = JSON.parse(body); await investigate(q.url, q.devices, emit, q) } catch (e) { emit({ type: 'door', reason: String(e.message || e).slice(0, 200) }) } finally { clearInterval(beat); busy = 0; res.end(wipe) }
}).listen(8080, '0.0.0.0', () => console.log('looker ready', installed().length, 'browsers'))
