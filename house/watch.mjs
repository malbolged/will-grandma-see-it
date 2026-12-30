// The morning round. A Sprites automation wakes this Sprite, it opens the owner's links on every device,
// compares with yesterday and files a GitHub issue through the connector when somebody has lost sight of one.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { lookAt, cleanUrl } from './server.mjs'

const DATA = process.env.DATA || path.dirname(fileURLToPath(import.meta.url)) + '/data'
const GATEWAY = process.env.GATEWAY || 'http://sprite.internal/v1/gateway', SITE = process.env.SITE || 'https://grandma-carf5.sprites.app'
const NAMES = { 49: 'Grandpa', 67: 'Grandma', 81: 'Uncle Ted', 109: 'Dad' }, RANK = ['fine', 'messy', 'hurt', 'broken', 'blank', 'refused']
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(DATA + '/' + f, 'utf8')) } catch { return d } }
const site = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

/** People whose view got worse since last time. On the first visit, anything short of fine counts. */
export function worse(before, now) { return Object.keys(now).filter((v) => now[v] !== 'nostart' && RANK.indexOf(now[v]) > RANK.indexOf(before?.[v] ?? 'fine')) }

export function issue(url, id, now, c) {
  const k = c?.culprit || {}, lines = Object.entries(now).map(([v, x]) => `- ${NAMES[v] || 'Chrome ' + v} (Chrome ${v}): ${x}`)
  return { title: `${site(url)} breaks in Chrome ${c?.last} and older`, body: `${k.name ? `**Cause:** ${k.name}, which needs Chrome ${k.since}.` : '**Cause:** not named.'}\n**Where:** ${k.url || 'unknown'}${k.line ? `:${k.line}:${k.column}` : ''}\n**Error:** \`${k.message || 'none'}\`\n**Works from:** ${c?.first === 'today' ? 'the latest Chrome' : 'Chrome ' + c?.first}\n\n${lines.join('\n')}\n\n[See what each of them saw](${SITE}/l/${id})\n\nFiled by the morning round of Will Grandma See It?` }
}

async function github() {
  try { const l = await (await fetch(GATEWAY + '/list', { signal: AbortSignal.timeout(5000) })).json(); return l.connections?.find((c) => c.provider === 'github')?.gateway_base_url || null } catch { return null }
}

export async function round() {
  const watch = read('watch.json', { repo: null, links: [] }), last = read('last.json', {}), diary = read('diary.json', []), gate = await github()
  for (const link of watch.links) {
    const url = cleanUrl(link), job = lookAt(url, [49, 67, 81, 109], { fresh: true }); await job.done
    const now = Object.fromEntries(job.events.filter((e) => e.type === 'seen').map((e) => [e.version, e.verdict])), c = job.events.find((e) => e.type === 'culprit'), door = job.events.find((e) => e.type === 'door')
    const entry = { at: new Date().toISOString(), url }
    if (door || !Object.keys(now).length) { entry.text = `${site(url)}: could not look. ${door?.reason || ''}`; diary.unshift(entry); continue }
    const lost = worse(last[url], now)
    entry.text = lost.length ? `${site(url)}: ${lost.map((v) => NAMES[v]).join(', ')} can no longer see it properly.` : Object.values(now).every((v) => v === 'fine') ? `${site(url)}: everyone can see it.` : `${site(url)}: no change since last time.`
    if (lost.length && watch.repo && gate) {
      const r = await fetch(`${gate.replace(/\/$/, '')}/repos/${watch.repo}/issues`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(issue(url, job.id, now, c)) })
      const j = await r.json().catch(() => ({})); if (r.ok) entry.issue = j.html_url; else console.log('issue not filed', r.status, j.message)
    }
    last[url] = now; diary.unshift(entry); console.log(entry.text, entry.issue || '')
  }
  fs.writeFileSync(DATA + '/last.json', JSON.stringify(last)); fs.writeFileSync(DATA + '/diary.json', JSON.stringify(diary.slice(0, 60)))
}
if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) await round()
