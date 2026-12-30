// One investigation: open the link on every device, find where it breaks, name the culprit, repair it, look again.
import { execFile } from 'node:child_process'
import { Tape, publicAddress, speaksOldTls } from './tape.mjs'
import { look, installed } from './browser.mjs'
import { grid, judge, badness, atTheDoor } from './judge.mjs'
import { culprit, healer } from './fix.mjs'

const jpeg = (png) => new Promise((ok) => {
  if (!png) return ok(null)
  const p = execFile('convert', ['png:-', '-quality', '78', 'webp:-'], { encoding: 'buffer', maxBuffer: 2e7 }, (e, out) => ok(e ? null : out.toString('base64')))
  p.stdin.on('error', () => {}); p.stdin.end(png)
})
export function cleanUrl(s) {
  s = String(s || '').trim(); if (!/^[a-z][a-z0-9+.-]*:/i.test(s) || /^[\w.-]+:\d+/.test(s)) s = 'https://' + s
  const u = new URL(s); if (!/^https?:$/.test(u.protocol)) throw new Error('Only web links, please.')
  if (u.username || u.password || (u.port && !/^(80|443)$/.test(u.port))) throw new Error('That kind of link is not allowed here.')
  return u.href
}

export async function investigate(input, devices, emit, { heal = true } = {}) {
  const url = cleanUrl(input), t0 = Date.now(), all = installed()
  try { await publicAddress(new URL(url).hostname) } catch (e) { return emit({ type: 'door', reason: /blocked/.test(e.message) ? 'That address is not on the public internet.' : 'No website answers at that address.' }) }
  const tape = await new Tape().start(), open = async (v, t = tape, o) => { const r = await look(v, url, t, o); if (!r.started) Object.assign(r, await look(v, url, t, o)); r.grid = grid(r.png); return r }
  const tell = async (type, r, extra) => emit({ type, version: r.version, picture: await jpeg(r.png), browser: (/Chrome\/([\d.]+)/.exec(r.userAgent || '') || [])[1], title: r.title, ms: r.ms, ...extra })
  try {
    const mark = (what) => emit({ type: 'clock', what, ms: Date.now() - t0 })
    const base = await open('today'); await tell('today', base, { requests: tape.total, bytes: tape.bytes })
    const door = atTheDoor(base); if (door) return emit({ type: 'door', reason: door })
    const u = new URL(url), [again, tlsOk] = await Promise.all([open('today'), u.protocol === 'https:' ? speaksOldTls(u.hostname).catch(() => true) : true])
    const seen = new Map()
    const check = async (v) => {
      if (seen.has(v)) return seen.get(v)
      const r = await open(v); if (!r.started) { const j = { ...r, verdict: 'nostart', crashes: [] }; seen.set(v, j); return j }
      const j = { ...r, ...judge(base, again, r, url) }
      if (!tlsOk && v < 70) j.verdict = 'refused'
      seen.set(v, j); return j
    }
    const near = (v) => all.filter((x) => x <= v).pop() ?? all[0]
    const family = [...new Set(devices.map(near))]
    await Promise.all(family.map(async (v) => { const j = await check(v); await tell('seen', j, { verdict: j.verdict, kept: j.kept, changed: j.changed, crash: j.crashes?.[0]?.message }) }))
    mark('family')
    if (!tlsOk) emit({ type: 'tls', reason: 'This server only speaks TLS 1.3. Browsers before Chrome 70 cannot connect to it at all.' })

    const states = family.filter((v) => seen.get(v).verdict !== 'nostart').sort((a, b) => a - b), top = Math.max(...states.map((v) => badness(seen.get(v).verdict)))
    if (top <= 0) return emit({ type: 'done', ok: true, ms: Date.now() - t0 })

    // Find the release where it stops working. Three browsers at a time until two neighbours disagree.
    const level = top >= badness('broken') ? badness('broken') : top, bad = (v) => badness(seen.get(v).verdict) >= level
    let lo = all.indexOf(Math.max(...states.filter(bad))), hi = all.length
    for (const v of states) if (!bad(v) && all.indexOf(v) > lo) { hi = all.indexOf(v); break }
    while (hi - lo > 1) {
      const n = hi - lo, picks = [...new Set([1, 2, 3].map((i) => lo + Math.round(n * i / 4)))].filter((i) => i > lo && i < hi)
      emit({ type: 'search', from: all[lo], to: all[hi] ?? 'today', trying: picks.map((i) => all[i]) })
      await Promise.all(picks.map((i) => check(all[i])))
      for (const i of picks) { const j = seen.get(all[i]); emit({ type: 'tried', version: all[i], verdict: j.verdict }); if (j.verdict === 'nostart') continue; if (bad(all[i])) lo = Math.max(lo, i) }
      for (const i of picks) if (i > lo && !bad(all[i])) hi = Math.min(hi, i)
      if (picks.every((i) => seen.get(all[i]).verdict === 'nostart')) break
    }
    mark('search')
    const last = all[lo], first = all[hi] ?? 'today'
    const edge = seen.get(last); await tell('edge', edge, { verdict: edge.verdict, last, first })
    let c = await culprit(edge, last, first === 'today' ? 999 : first, tape, url)
    if (c && !tlsOk && last < 70) c = { kind: 'tls', name: 'TLS 1.3 only', since: 70, url, also: [], message: 'The connection is refused before the page starts.' }
    mark('culprit')
    emit({ type: 'culprit', last, first, culprit: c })

    if (heal) await Promise.all(states.filter((v) => badness(seen.get(v).verdict) > 0).slice(0, 3).map(async (v) => {
      const stats = { scripts: 0, styles: 0, skipped: 0 }, copy = await new Tape().start()
      copy.reels = new Map(tape.reels); copy.rewrite = healer(v, copy, stats)
      try {
        const r = await open(v, copy, { settle: 1500, max: 22000 }), j = judge(base, again, r, url), was = seen.get(v)
        const better = badness(j.verdict) < badness(was.verdict) || (j.verdict === was.verdict && j.changed < was.changed * 0.6)
        await tell('healed', r, { verdict: j.verdict, was: was.verdict, better, kept: j.kept, stats, still: j.crashes?.[0]?.message })
      } finally { copy.stop() }
    }))
    emit({ type: 'done', ok: false, ms: Date.now() - t0 })
  } finally { tape.stop() }
}
