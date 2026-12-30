// The public Sprite: serves the living room, queues links for the worker and remembers what everybody saw.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import crypto from 'node:crypto'

const HERE = path.dirname(fileURLToPath(import.meta.url)), PUB = path.join(HERE, 'public'), DATA = process.env.DATA || HERE + '/data', LOOKS = DATA + '/looks'
const LOOKER = process.env.LOOKER || 'http://looker--old-browsers.sprite.internal'
const PER_DAY = +(process.env.PER_DAY || 150), PER_PERSON = 8, FRESH = 24 * 3600e3
fs.mkdirSync(LOOKS, { recursive: true })
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', woff2: 'font/woff2', png: 'image/png', webp: 'image/webp' }
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return d } }
const sleep = (t) => new Promise((r) => setTimeout(r, t))

export const cleanUrl = (s) => { s = String(s || '').trim().slice(0, 2000); if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s; const u = new URL(s); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw new Error('bad link'); u.hash = ''; return u.href }
const idOf = (url, devices) => crypto.createHash('sha256').update(url + '|' + devices.join()).digest('hex').slice(0, 12)

let line = Promise.resolve(), waiting = 0; const people = new Map(); let day = '', today = 0, running = new Map()

/** Runs one look. Everyone who asks for the same link while it runs shares the same look. */
export function lookAt(url, devices, { fresh = false } = {}) {
  const id = idOf(url, devices), file = `${LOOKS}/${id}.json`
  const old = read(file); if (old && !fresh && (old.keep || Date.now() - old.at < FRESH)) return { id, saved: old }
  if (running.has(id)) return running.get(id)
  const job = { id, events: [], subs: new Set(), ahead: waiting }; running.set(id, job); waiting++
  const emit = (e) => { job.events.push(e); for (const f of job.subs) f(e) }
  job.done = line = line.then(async () => {
    try {
      emit({ type: 'start' }); let res
      for (let i = 0; i < 45 && !res; i++) { // the worker is away for a few seconds while it wipes itself
        try { const r = await fetch(LOOKER + '/look', { method: 'POST', body: JSON.stringify({ url, devices }), signal: AbortSignal.timeout(240000) }); if (r.status === 200) res = r; else await r.body?.cancel() } catch {}
        if (!res) await sleep(1000)
      }
      if (!res) return emit({ type: 'door', reason: 'The old computers are not answering right now. Please try again in a minute.' })
      let buf = ''; const dec = new TextDecoder()
      for await (const c of res.body) { buf += dec.decode(c, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const s = buf.slice(0, i); buf = buf.slice(i + 1); if (s) emit(JSON.parse(s)) } }
      const kept = job.events.filter((e) => !/^(beat|clock|start|search|tried)$/.test(e.type))
      if (kept.some((e) => e.type === 'done')) { const was = read(file); fs.writeFileSync(file, JSON.stringify({ id, url, devices, at: Date.now(), keep: was?.keep, tried: job.events.filter((e) => e.type === 'tried'), events: kept })) }
      else if (!kept.some((e) => e.type === 'door')) emit({ type: 'door', reason: 'The look was cut short. Please try again.' })
    } catch (e) { console.log('look failed', e.message); emit({ type: 'door', reason: 'The look was cut short. Please try again.' }) } finally { waiting--; running.delete(id); emit({ type: 'end', id }) }
  })
  return job
}

const summary = (l) => { const e = l.events, v = {}, a = {}; for (const x of e) { if (x.type === 'seen') v[x.version] = x.verdict; if (x.type === 'healed' && x.better) a[x.version] = x.verdict } const c = e.find((x) => x.type === 'culprit'); return { id: l.id, url: l.url, at: l.at, before: v, after: a, last: c?.last, first: c?.first, culprit: c?.culprit?.name || null, since: c?.culprit?.since } }

async function api(req, res, u) {
  const json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)) }
  if (u.pathname === '/api/gallery') return json(read(DATA + '/gallery.json', []).map((id) => read(`${LOOKS}/${id}.json`)).filter(Boolean).map(summary))
  if (u.pathname === '/api/diary') return json(read(DATA + '/diary.json', []).slice(0, 12))
  const one = /^\/api\/saved\/([0-9a-f]{12})$/.exec(u.pathname)
  if (one) { const l = read(`${LOOKS}/${one[1]}.json`); return l ? json(l) : json({ error: 'not found' }, 404) }
  if (u.pathname !== '/api/look') return json({ error: 'not found' }, 404)
  let url; try { url = cleanUrl(u.searchParams.get('url')) } catch { return json({ error: 'That does not look like a web link.' }, 400) }
  const devices = [...new Set((u.searchParams.get('devices') || '').split(',').map(Number).filter((n) => n >= 49 && n < 200))].sort((a, b) => a - b).slice(0, 5)
  if (!devices.length) return json({ error: 'Nobody is on the mantelpiece.' }, 400)
  const id = idOf(url, devices), has = running.has(id) || (read(`${LOOKS}/${id}.json`)?.at || 0) > Date.now() - FRESH || read(`${LOOKS}/${id}.json`)?.keep
  if (!has) {
    const who = String(req.headers['fly-client-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim(), hour = Math.floor(Date.now() / 3600e3), k = who + hour, d = new Date().toISOString().slice(0, 10)
    if (people.size > 5000) people.clear(); if (day !== d) { day = d; today = 0 }
    if ((people.get(k) || 0) >= PER_PERSON) return json({ error: 'You have sent a lot of links this hour. The old computers need a rest; the ones below still open.' }, 429)
    if (today >= PER_DAY || waiting > 12) return json({ error: 'The old computers are busy. The looks below are saved and open straight away.' }, 429)
    people.set(k, (people.get(k) || 0) + 1); today++
  }
  res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
  const send = (e) => res.write(JSON.stringify(e) + '\n'), job = lookAt(url, devices)
  if (job.saved) { send({ type: 'saved' }); for (const e of job.saved.events) send(e); send({ type: 'end', id: job.id, saved: job.saved.at }); return res.end() }
  if (job.ahead) send({ type: 'queue', ahead: job.ahead })
  const beat = setInterval(() => send({ type: 'beat' }), 8000), sub = (e) => { send(e); if (e.type === 'end') { clearInterval(beat); job.subs.delete(sub); res.end() } }
  for (const e of job.events) send(e); job.subs.add(sub); req.on('close', () => { clearInterval(beat); job.subs.delete(sub) })
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  if (u.pathname.startsWith('/api/')) return api(req, res, u).catch((e) => { console.log(e); try { res.writeHead(500); res.end() } catch {} })
  const f = path.join(PUB, (u.pathname === '/' || u.pathname.startsWith('/l/') ? '/index.html' : decodeURIComponent(u.pathname)))
  if (!f.startsWith(PUB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not here, dear.') }
  res.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'cache-control': /woff2|png$/.test(f) ? 'public, max-age=86400' : 'no-cache', 'x-content-type-options': 'nosniff' }); fs.createReadStream(f).pipe(res)
}).listen(+process.env.PORT || 8080, '0.0.0.0', () => console.log('the living room is open'))
