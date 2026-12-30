// The tape: a proxy that sits between every browser and the internet.
// Today's browser records the page, then each old browser is played the same tape,
// so a difference on screen comes from the browser and not from a changed site.
import http from 'node:http'
import https from 'node:https'
import tls from 'node:tls'
import dns from 'node:dns/promises'
import net from 'node:net'
import fs from 'node:fs'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'

const LIMIT = { one: 15e6, all: 120e6, requests: 900 }
// Adverts and trackers are left out for every browser alike. They slow the page and change on each visit.
export const ADS = /(^|\.)(doubleclick\.net|googlesyndication\.com|google-analytics\.com|googletagmanager\.com|googletagservices\.com|googleadservices\.com|adservice\.google\.\w+|content-autofill\.googleapis\.com|optimizationguide-pa\.googleapis\.com|scorecardresearch\.com|imrworldwide\.com|mparticle\.com|permutive\.\w+|optimizely\.com|cxense\.com|piano\.io|tinypass\.com|hotjar\.\w+|clarity\.ms|segment\.(io|com)|amplitude\.com|mixpanel\.com|facebook\.net|criteo\.\w+|taboola\.com|outbrain\.com|amazon-adsystem\.com|adnxs\.com|rubiconproject\.com|pubmatic\.com|dv\.tech|doubleverify\.com|chartbeat\.\w+|quantserve\.com|quantcount\.com|bing\.com\/bat|analytics\.tiktok\.com|snapchat\.com|simpleanalyticscdn\.com|plausible\.io|posthog\.com|sentry\.io|datadoghq\.\w+|newrelic\.com|nr-data\.net)$/i
const DROP = new Set(['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive', 'strict-transport-security',
  'alt-svc', 'public-key-pins', 'expect-ct', 'nel', 'report-to', 'clear-site-data'])

const blocks = new net.BlockList()
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) blocks.addSubnet(a, n, 'ipv4')

/** Finds a public IPv4 address for a host, or throws. Private and internal addresses are never reachable. */
export async function publicAddress(host) {
  host = host.replace(/^\[|\]$/g, '').toLowerCase()
  if (net.isIPv6(host)) throw new Error('blocked address')
  if (/(^|\.)(localhost|internal|local|lan|home|corp)$/.test(host) || (!host.includes('.'))) throw new Error('blocked address')
  const list = net.isIPv4(host) ? [host] : (await dns.lookup(host, { family: 4, all: true })).map((x) => x.address)
  if (!list.length || list.some((ip) => blocks.check(ip, 'ipv4'))) throw new Error('blocked address')
  return list[0]
}

const CERTS = '/tmp/looker-certs'
function certs() {
  if (!fs.existsSync(CERTS + '/leaf.key')) {
    fs.mkdirSync(CERTS, { recursive: true })
    const o = { cwd: CERTS, stdio: 'ignore' }
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365', '-sha256', '-subj', '/CN=looker', '-keyout', 'ca.key', '-out', 'ca.pem'], o)
    execFileSync('openssl', ['genrsa', '-out', 'leaf.key', '2048'], o)
  }
  return CERTS
}
const contexts = new Map()
function contextFor(host) {
  if (contexts.has(host)) return contexts.get(host)
  const dir = certs(); const id = contexts.size + '-' + process.pid
  fs.writeFileSync(`${dir}/${id}.cnf`, `subjectAltName=DNS:${host}\n`)
  execFileSync('openssl', ['req', '-new', '-key', 'leaf.key', '-subj', '/CN=' + host.slice(0, 60), '-out', id + '.csr'], { cwd: dir, stdio: 'ignore' })
  execFileSync('openssl', ['x509', '-req', '-in', id + '.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-set_serial', String(Date.now()) + contexts.size, '-days', '300', '-sha256', '-extfile', id + '.cnf', '-out', id + '.pem'], { cwd: dir, stdio: 'ignore' })
  const c = tls.createSecureContext({ key: fs.readFileSync(dir + '/leaf.key'), cert: fs.readFileSync(`${dir}/${id}.pem`) })
  contexts.set(host, c); return c
}

const unzip = (buf, enc) => {
  try {
    if (enc === 'gzip' || enc === 'x-gzip') return zlib.gunzipSync(buf)
    if (enc === 'br') return zlib.brotliDecompressSync(buf)
    if (enc === 'deflate') { try { return zlib.inflateSync(buf) } catch { return zlib.inflateRawSync(buf) } }
  } catch { return buf }
  return buf
}

export class Tape {
  constructor() { this.reels = new Map(); this.bytes = 0; this.live = 0; this.rewrite = null; this.pending = 0; this.lastActivity = Date.now() }

  async start() {
    const handle = (req, res) => this.#serve(req, res).catch(() => { try { res.writeHead(502); res.end() } catch {} })
    this.inner = http.createServer(handle)
    this.server = http.createServer(handle)
    this.sockets = new Set()
    this.server.on('connection', (s) => { this.sockets.add(s); s.on('close', () => this.sockets.delete(s)); s.on('error', () => {}) })
    this.server.on('connect', (req, sock) => {
      const [host, port] = req.url.split(':')
      if (port !== '443') return sock.destroy()
      sock.write('HTTP/1.1 200 OK\r\n\r\n')
      let ctx; try { ctx = contextFor(host) } catch { return sock.destroy() }
      const t = new tls.TLSSocket(sock, { isServer: true, secureContext: ctx, ALPNProtocols: ['http/1.1'], minVersion: 'TLSv1' })
      t.on('error', () => sock.destroy()); t.secureHost = host
      this.inner.emit('connection', t)
    })
    this.inner.on('upgrade', (_, s) => s.destroy())
    await new Promise((r) => this.server.listen(0, '127.0.0.1', r))
    this.port = this.server.address().port
    return this
  }
  stop() { for (const s of this.sockets) s.destroy(); this.server.close() }
  quietFor() { return this.pending ? 0 : Date.now() - this.lastActivity }

  async #serve(req, res) {
    this.pending++; this.lastActivity = Date.now()
    try {
      const secure = req.socket.secureHost
      const url = secure ? `https://${secure}${req.url}` : req.url
      if (!/^https?:/.test(url)) { res.writeHead(400); return res.end() }
      const chunks = []; for await (const c of req) { chunks.push(c); if (chunks.length > 2000) break }
      let r = await this.get(url, { method: req.method, headers: req.headers, body: Buffer.concat(chunks) })
      if (this.rewrite) r = await this.rewrite(url, r)
      const h = {}; for (const [k, v] of Object.entries(r.headers)) if (!DROP.has(k)) h[k] = v
      h['content-length'] = r.body.length
      res.writeHead(r.status, h); res.end(req.method === 'HEAD' ? undefined : r.body)
    } finally { this.pending--; this.lastActivity = Date.now() }
  }

  /** Plays a request from the tape, or records it if it is new. */
  async get(url, { method = 'GET', headers = {}, body = Buffer.alloc(0) } = {}) {
    const doc = /text\/html/.test(headers.accept || '')
    const ua = headers['user-agent'] || ''
    const plain = `${method} ${url} ${body.length ? body.toString('base64').slice(0, 400) : ''}`
    const keys = [`${plain} ${ua}`, plain]
    if (!doc && this.reels.has(keys[1])) return this.reels.get(keys[1])
    if (this.reels.has(keys[0])) return this.reels.get(keys[0])
    let h; try { h = new URL(url).hostname } catch { h = '' }
    if (ADS.test(h)) return { status: 204, headers: { 'access-control-allow-origin': headers.origin || '*' }, body: Buffer.alloc(0) }
    if (!doc && (++this.live > LIMIT.requests || this.bytes > LIMIT.all)) return { status: 503, headers: {}, body: Buffer.alloc(0) }
    const p = this.#fetch(url, method, headers, body).catch((e) => ({ status: 502, headers: { 'x-looker-error': String(e.message).replace(/[^ -~]/g, '') }, body: Buffer.alloc(0), failed: true }))
    this.total = (this.total || 0) + 1
    const varies = p.then((r) => doc || /user-agent/i.test(r.headers.vary || ''))
    this.reels.set(keys[0], p); if (!doc) this.reels.set(keys[1], p)
    const r = await p; this.bytes += r.body.length
    if (!doc && await varies) this.reels.delete(keys[1])
    return r
  }

  async #fetch(url, method, headers, body) {
    const u = new URL(url)
    if (u.port && u.port !== '80' && u.port !== '443') throw new Error('blocked port')
    const ip = await publicAddress(u.hostname)
    const h = { ...headers, host: u.host, 'accept-encoding': 'gzip, br' }
    for (const k of ['proxy-connection', 'connection', 'if-none-match', 'if-modified-since', 'content-length', 'range']) delete h[k]
    if (body.length) h['content-length'] = body.length
    return new Promise((ok, no) => {
      const q = (u.protocol === 'https:' ? https : http).request({ host: ip, servername: net.isIP(u.hostname) ? undefined : u.hostname, port: u.port || (u.protocol === 'https:' ? 443 : 80), path: u.pathname + u.search, method, headers: h, timeout: 12000 }, (r) => {
        const parts = []; let n = 0
        r.on('data', (c) => { n += c.length; if (n > LIMIT.one) { q.destroy(); no(new Error('too large')) } else parts.push(c) })
        r.on('end', () => ok({ status: r.statusCode, headers: r.headers, body: unzip(Buffer.concat(parts), r.headers['content-encoding']) }))
        r.on('error', no); r.on('aborted', () => no(new Error('cut off')))
      })
      const cap = setTimeout(() => q.destroy(new Error('too slow')), 15000); q.on('close', () => clearTimeout(cap))
      q.on('timeout', () => q.destroy(new Error('timeout'))); q.on('error', no); q.end(body.length ? body : undefined)
    })
  }
}

/** Can a browser limited to TLS 1.2 (Chrome before 70) reach this host at all? */
export async function speaksOldTls(host) {
  const ip = await publicAddress(host)
  return new Promise((ok) => {
    const s = tls.connect({ host: ip, port: 443, servername: host, maxVersion: 'TLSv1.2', timeout: 6000, rejectUnauthorized: false }, () => { ok(true); s.destroy() })
    s.on('error', (e) => { ok(!/version|handshake|alert|protocol/i.test(e.message)); s.destroy() }); s.on('timeout', () => { ok(true); s.destroy() })
  })
}
