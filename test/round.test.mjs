// Runs the real morning round against a stand-in worker and a stand-in GitHub gateway.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
test('the morning round files one issue when Grandma loses sight of a link, and none the next day', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'round-')), filed = []
  const looker = http.createServer((q, s) => { q.resume(); if (q.method !== 'POST') return s.end('{}'); for (const e of [{ type: 'today', version: 'today', picture: '', title: 'Mine' }, { type: 'seen', version: 67, verdict: 'blank', picture: '' }, { type: 'seen', version: 109, verdict: 'fine', picture: '' }, { type: 'culprit', last: 79, first: 81, culprit: { name: 'the ?? operator', since: 80, url: 'https://mine.example.com/a.js', line: 4, column: 2, message: 'SyntaxError' } }, { type: 'done', ok: false }]) s.write(JSON.stringify(e) + '\n'); s.end() })
  const gate = http.createServer((q, s) => { let b = ''; q.on('data', (d) => { b += d }).on('end', () => { s.setHeader('content-type', 'application/json'); if (q.url === '/list') return s.end(JSON.stringify({ connections: [{ provider: 'github', gateway_base_url: `http://localhost:${gate.address().port}/github` }] })); filed.push([q.url, JSON.parse(b)]); s.statusCode = 201; s.end('{"html_url":"https://github.com/me/mine/issues/1"}') }) })
  await new Promise((r) => looker.listen(0, r)); await new Promise((r) => gate.listen(0, r))
  Object.assign(process.env, { LOOKER: `http://localhost:${looker.address().port}`, GATEWAY: `http://localhost:${gate.address().port}`, DATA: dir })
  fs.writeFileSync(dir + '/watch.json', '{"repo":"me/mine","links":["https://mine.example.com"]}')
  const { round } = await import('../house/watch.mjs')
  await round(); await round()
  const diary = JSON.parse(fs.readFileSync(dir + '/diary.json', 'utf8'))
  assert.equal(filed.length, 1); assert.equal(filed[0][0], '/github/repos/me/mine/issues'); assert.match(filed[0][1].body, /a\.js:4:2/)
  assert.equal(diary.length, 2); assert.match(diary[1].text, /Grandma can no longer/); assert.ok(diary[1].issue); assert.match(diary[0].text, /no change/)
  for (const s of [looker, gate]) { s.closeAllConnections(); s.close() }
})
