// Decides what a relative saw. Plain arithmetic on text and pixels; no model gets a vote.
import zlib from 'node:zlib'

/** Decodes an 8-bit PNG into a small grid of average colours plus a "how empty is it" figure. */
export function grid(png, W = 32, H = 24) {
  if (!png || png.length < 60) return null
  let p = 8, w, h, ch; const idat = []
  while (p < png.length) {
    const n = png.readUInt32BE(p), type = png.toString('latin1', p + 4, p + 8), d = png.subarray(p + 8, p + 8 + n)
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = { 2: 3, 6: 4 }[d[9]]; if (!ch || d[8] !== 8) return null }
    if (type === 'IDAT') idat.push(d)
    p += n + 12
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), row = w * ch
  let prev = Buffer.alloc(row); const cells = Array.from({ length: W * H }, () => [0, 0, 0, 0]); const colours = new Map(); let seen = 0
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], cur = Buffer.from(raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)))
    for (let i = 0; i < row; i++) {
      const a = i >= ch ? cur[i - ch] : 0, b = prev[i], c = i >= ch ? prev[i - ch] : 0
      if (f === 1) cur[i] += a; else if (f === 2) cur[i] += b; else if (f === 3) cur[i] += (a + b) >> 1
      else if (f === 4) { const q = a + b - c, x = Math.abs(q - a), z = Math.abs(q - b), t = Math.abs(q - c); cur[i] += x <= z && x <= t ? a : z <= t ? b : c }
    }
    if (y % 2 === 0) for (let x = 0; x < w; x += 2) {
      const i = x * ch, g = cells[Math.floor(y * H / h) * W + Math.floor(x * W / w)]
      g[0] += cur[i]; g[1] += cur[i + 1]; g[2] += cur[i + 2]; g[3]++
      const k = (cur[i] >> 3) << 10 | (cur[i + 1] >> 3) << 5 | cur[i + 2] >> 3; colours.set(k, (colours.get(k) || 0) + 1); seen++
    }
    prev = cur
  }
  return { cells: cells.map((c) => [c[0] / c[3], c[1] / c[3], c[2] / c[3]]), flat: Math.max(...colours.values()) / seen }
}

/** Share of the screen that looks clearly different, 0 to 1. */
export function difference(a, b) {
  if (!a || !b) return 1
  let n = 0; a.cells.forEach((c, i) => { const d = b.cells[i]; if (Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]) > 60) n++ })
  return n / a.cells.length
}

const words = (t) => new Set((t.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []))
export function kept(base, other) { const a = words(base); if (!a.size) return 1; const b = words(other); let n = 0; for (const w of a) if (b.has(w)) n++; return n / a.size }

const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').split('.').slice(-2).join('.') } catch { return '' } }
const OLD_AGE = /SyntaxError|is not defined|is not a function|is not a constructor|Unexpected|Invalid regular expression|not supported/i

export const WORST = ['fine', 'messy', 'hurt', 'broken', 'blank', 'refused']
export const badness = (v) => WORST.indexOf(v)

/**
 * base: today's browser. again: today's browser a second time, which shows how much the page changes on its own.
 * Returns { verdict, kept, changed, crashes }.
 */
export function judge(base, again, seen, pageUrl) {
  if (seen.navError && !seen.text) return { verdict: 'refused', kept: 0, changed: 1, crashes: [] }
  const k = kept(base.text, seen.text), g = seen.grid, noise = again ? difference(base.grid, again.grid) : 0
  const changed = Math.max(0, difference((again || base).grid, g) - noise)
  const known = new Set([...base.errors, ...(again?.errors || [])].map((e) => e.message))
  const crashes = seen.errors.filter((e) => !known.has(e.message) && OLD_AGE.test(e.message))
  const own = crashes.filter((e) => !TRACKERS.test(e.url)), first = own.filter((e) => host(e.url) === host(pageUrl) || !e.url || /cdn|static|assets/.test(e.url))
  const r = { kept: +k.toFixed(3), changed: +changed.toFixed(3), noise: +noise.toFixed(3), flat: g ? +g.flat.toFixed(3) : 1, crashes: own }
  const baseEmpty = words(base.text).size < 4
  if (g && g.flat > 0.985 && (base.grid?.flat ?? 1) < 0.975 && (k < 0.5 || baseEmpty)) return { verdict: 'blank', ...r }
  if (!baseEmpty && k < 0.12) return { verdict: 'blank', ...r }
  if (!baseEmpty && k < 0.55) return { verdict: 'broken', ...r }
  if (baseEmpty && changed > 0.5) return { verdict: 'broken', ...r }
  if (first.length) return { verdict: 'hurt', ...r }
  if (changed > 0.4) return { verdict: 'messy', ...r }
  return { verdict: 'fine', ...r }
}
export const TRACKERS = /googletagmanager|google-analytics|doubleclick|googlesyndication|facebook\.net|hotjar|segment\.(com|io)|clarity\.ms|analytics|sentry|intercom|hubspot|\/gtag|events\.framer|onetrust|cookielaw|datadog|posthog|newrelic|nr-data|amplitude|mixpanel|plausible|recaptcha|challenges\.cloudflare/i

/** A page that is itself a bot check or an error says nothing about old browsers. */
export function atTheDoor(b) {
  if (!b.started) return 'Our own browser did not start. That is our fault, not the page’s.'
  if (b.navError) return `The page did not open, even in today’s browser (${b.navError.replace('net::ERR_', '').toLowerCase().replace(/_/g, ' ')}).`
  if (/just a moment|attention required|access denied|are you a robot|verify you are human|security check|pardon our interruption/i.test(b.title + ' ' + b.text.slice(0, 400)) && b.text.length < 1500) return 'This site stops robots at the door, so nobody could look for you. It says nothing about Grandma’s browser.'
  if (!b.text.trim() && (b.grid?.flat ?? 1) > 0.995) return 'The page is empty even in today’s browser.'
  return null
}
