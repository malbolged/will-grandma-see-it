// Stands in for the worker so the page can be worked on without a Sprite. Its pictures are flat colours, never real looks.
import http from 'node:http'
import { execFileSync } from 'node:child_process'
const pic = (c) => execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', `color=${c}:s=1024x700`, '-frames:v', '1', '-f', 'webp', '-'], { maxBuffer: 1e7 }).toString('base64')
const P = { blank: pic('white'), ok: pic('0x9fc5b2') }, sleep = (t) => new Promise((r) => setTimeout(r, t))
http.createServer(async (q, s) => {
  if (q.method !== 'POST') return s.end('{}')
  const e = (o) => s.write(JSON.stringify(o) + '\n'), st = { scripts: 12, styles: 3, skipped: 0 }, w = +process.env.WAIT || 700
  await sleep(w); e({ type: 'today', version: 'today', picture: P.ok, title: 'Fake page' }); await sleep(w)
  for (const [v, x] of [[109, 'fine'], [81, 'fine'], [67, 'blank'], [49, 'blank']]) { e({ type: 'seen', version: v, verdict: x, picture: x === 'fine' ? P.ok : P.blank }); await sleep(w / 2) }
  e({ type: 'search', from: 67, to: 81, trying: [70, 73, 76] }); await sleep(w); for (const v of [70, 73, 76]) e({ type: 'tried', version: v, verdict: 'blank' })
  e({ type: 'culprit', last: 79, first: 81, culprit: { kind: 'syntax', name: 'the ?? operator', since: 80, url: 'https://example.test/app.js', line: 49, column: 31, message: "SyntaxError: Unexpected token '?'", also: ['optional chaining, a?.b'], code: { text: 'const size = options.size ?? 12; draw(size)', at: 26 } } }); await sleep(w)
  e({ type: 'healed', version: 67, was: 'blank', verdict: 'fine', better: true, picture: P.ok, stats: st }); e({ type: 'healed', version: 49, was: 'blank', verdict: 'blank', better: false, picture: P.blank, stats: st }); e({ type: 'done', ok: false }); s.end()
}).listen(8091)
