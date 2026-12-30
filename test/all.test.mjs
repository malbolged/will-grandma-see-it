import test from 'node:test'
import assert from 'node:assert/strict'
import zlib from 'node:zlib'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { publicAddress, Tape } from '../looker/tape.mjs'
import { judge, grid, atTheDoor } from '../looker/judge.mjs'
import { syntaxCulprits, healer, culprit } from '../looker/fix.mjs'
import { cleanUrl } from '../house/server.mjs'
import { worse, issue } from '../house/watch.mjs'

const { transform } = createRequire(new URL('../looker/package.json', import.meta.url))('esbuild')
const crcless = (type, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(type, 4, 'latin1'); d.copy(b, 8); return b }
const png = (f, w = 64, h = 48) => { const raw = Buffer.alloc(h * (w * 3 + 1)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f(x, y).forEach((v, i) => { raw[y * (w * 3 + 1) + 1 + x * 3 + i] = v }); const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), crcless('IHDR', ih), crcless('IDAT', zlib.deflateSync(raw)), crcless('IEND', Buffer.alloc(0))]) }
const white = grid(png(() => [255, 255, 255])), busy = grid(png((x, y) => [(x * 37) % 255, (y * 53) % 255, ((x + y) * 17) % 255]))
const text = 'the party starts at seven on saturday bring a warm coat and something to drink'
const base = { text, grid: busy, errors: [], started: true, title: 'Party' }, page = 'https://party.example.com/'

test('links to private places are refused', async () => { for (const h of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.1.1', '100.100.1.1', 'localhost', 'sprite.internal', 'looker--old-browsers.sprite.internal', '[::1]', 'printer']) await assert.rejects(publicAddress(h), /blocked/, h) })
test('only web links are accepted', () => { assert.equal(cleanUrl('fly.io'), 'https://fly.io/'); for (const u of ['javascript:alert(1)', 'file:///etc/passwd', 'nothing', '']) assert.throws(() => cleanUrl(u)) })
test('a white screen is blank', () => assert.equal(judge(base, base, { text: '', grid: white, errors: [] }, page).verdict, 'blank'))
test('the same page is fine', () => assert.equal(judge(base, base, { ...base }, page).verdict, 'fine'))
test('a crash today’s browser also has is not blamed on age', () => { const errors = [{ message: 'TypeError: x is not a function', url: page + 'a.js' }]; assert.equal(judge({ ...base, errors }, base, { ...base, errors }, page).verdict, 'fine') })
test('a crash only the old browser has counts', () => assert.equal(judge(base, base, { ...base, errors: [{ message: "SyntaxError: Unexpected token '?'", url: page + 'a.js' }] }, page).verdict, 'hurt'))
test('a crashed tracker does not count', () => assert.equal(judge(base, base, { ...base, errors: [{ message: "SyntaxError: Unexpected token '?'", url: 'https://www.googletagmanager.com/gtag/js' }] }, page).verdict, 'fine'))
test('a robot check is not blamed on Grandma', () => assert.match(atTheDoor({ started: true, title: 'Just a moment...', text: 'Verify you are human', grid: busy }), /robots/))
test('names the syntax an old browser cannot read', async () => { assert.equal((await syntaxCulprits('const a = b ?? 1', 79, 81))[0].since, 80); assert.equal((await syntaxCulprits('a ??= 1', 84, 87))[0].since, 85); assert.deepEqual(await syntaxCulprits('var a = 1', 49, 144), []) })
const tapeOf = (o) => { const t = new Tape(); for (const [u, [type, body]] of Object.entries(o)) t.reels.set('GET ' + u + ' ', Promise.resolve({ status: 200, headers: { 'content-type': type }, body: Buffer.from(body) })); return t }
test('names a missing built-in', async () => { const t = tapeOf({ [page + 'a.js']: ['text/javascript', 'x.at(0)'] }); const c = await culprit({ verdict: 'hurt', crashes: [{ message: 'TypeError: x.at is not a function', url: page + 'a.js', line: 0, column: 2 }] }, 91, 95, t, page); assert.equal(c.name, 'Array.at()'); assert.equal(c.line, 1) })
test('repaired script still does the same thing', async () => { const s = { scripts: 0, styles: 0, skipped: 0 }, r = await healer(67, new Tape(), s)(page + 'a.js', { status: 200, headers: { 'content-type': 'text/javascript' }, body: Buffer.from('var o={a:null};var r=[o?.b??5,(o.a??=7)];') }); const out = r.body.toString(); assert.ok(!/\?\?|\?\./.test(out)); assert.equal(vm.runInNewContext(out + ';JSON.stringify(r)'), '[5,7]') })
test('modules become one plain script for browsers that skip them', async () => { const t = tapeOf({ [page + 'm.js']: ['text/javascript', "import {n} from './n.js'; window.r = n ?? 0"], [page + 'n.js']: ['text/javascript', 'export const n = 41'] }); const s = { scripts: 0, styles: 0, skipped: 0 }, r = await healer(49, t, s)(page, { status: 200, headers: { 'content-type': 'text/html' }, body: Buffer.from('<html><head></head><body><script type="module" src="/m.js"></script></body></html>') }); const h = r.body.toString(); assert.ok(!/type="module"/.test(h)); assert.ok(h.includes('41')); assert.equal(s.skipped, 0) })
test('the page script itself is old enough for Chrome 49', async () => { const fs = await import('node:fs'); const js = fs.readFileSync(new URL('../house/public/room.js', import.meta.url), 'utf8'); await transform(js, { target: 'es5' }); assert.deepEqual(await syntaxCulprits(js, 49, 160), []) })
test('the morning round reports only what got worse', () => { assert.deepEqual(worse({ 67: 'fine', 81: 'hurt' }, { 67: 'blank', 81: 'hurt' }), ['67']); assert.deepEqual(worse(undefined, { 67: 'hurt', 109: 'fine' }), ['67']); assert.deepEqual(worse({ 67: 'fine' }, { 67: 'nostart' }), []) })
test('the issue names the release and the line', () => { const i = issue('https://a.com/', 'abc', { 67: 'blank' }, { last: 79, first: 81, culprit: { name: 'the ?? operator', since: 80, url: 'https://a.com/x.js', line: 49, column: 3, message: 'SyntaxError' } }); assert.match(i.title, /Chrome 79/); assert.match(i.body, /x\.js:49:3/) })
