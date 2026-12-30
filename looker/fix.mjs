// Finds which piece of modern code an old browser choked on, and rewrites the page so it does not.
import * as esbuild from 'esbuild'
import postcss from 'postcss'
import layers from '@csstools/postcss-cascade-layers'
import { transform as css } from 'lightningcss'
import { Worker } from 'node:worker_threads'
import fs from 'node:fs'
import { createRequire } from 'node:module'
const CORE = fs.readFileSync(createRequire(import.meta.url).resolve('core-js-bundle/minified.js'), 'utf8')

// Chrome release that first understood each piece of syntax.
export const SYNTAX = {
  'optional-chain': [80, 'optional chaining, a?.b'], 'nullish-coalescing': [80, 'the ?? operator'], 'logical-assignment': [85, 'the ??= and ||= operators'],
  'object-rest-spread': [60, 'object spread, {...a}'], 'async-await': [55, 'async functions'], 'async-generator': [63, 'async generators'], 'for-await': [63, 'for await loops'],
  'class-field': [72, 'class fields'], 'class-static-field': [72, 'static class fields'], 'class-private-field': [74, 'private class fields, #x'], 'class-private-method': [84, 'private class methods'],
  'class-static-blocks': [94, 'static class blocks'], 'class-private-brand-check': [91, 'private checks, #x in y'], 'optional-catch-binding': [66, 'catch without a name'],
  'bigint': [67, 'big integers, 10n'], 'dynamic-import': [63, 'import() on demand'], 'import-meta': [64, 'import.meta'], 'top-level-await': [89, 'await outside a function'],
  'exponent-operator': [52, 'the ** operator'], 'regexp-lookbehind-assertions': [62, 'regex lookbehind'], 'regexp-named-capture-groups': [64, 'named regex groups'], 'regexp-unicode-property-escapes': [64, 'regex \\p{…}'], 'regexp-dot-all-flag': [62, 'the regex s flag'],
}
// Chrome release that first shipped each built-in, by the words the browser uses when it is missing.
export const BUILT_IN = [[/globalThis is not defined/, 71, 'globalThis'], [/ResizeObserver is not defined/, 64, 'ResizeObserver'], [/IntersectionObserver is not defined/, 51, 'IntersectionObserver'], [/AbortController is not defined/, 66, 'AbortController'],
  [/structuredClone is not/, 98, 'structuredClone()'], [/queueMicrotask is not/, 71, 'queueMicrotask()'], [/WeakRef is not/, 84, 'WeakRef'], [/randomUUID is not/, 92, 'crypto.randomUUID()'], [/BigInt is not/, 67, 'BigInt'],
  [/\.at is not a function/, 92, 'Array.at()'], [/replaceAll is not/, 85, 'replaceAll()'], [/fromEntries is not/, 73, 'Object.fromEntries()'], [/flatMap is not/, 69, 'flatMap()'], [/\.flat is not/, 69, 'flat()'], [/matchAll is not/, 73, 'matchAll()'],
  [/allSettled is not/, 76, 'Promise.allSettled()'], [/\.finally is not/, 63, 'Promise.finally()'], [/hasOwn is not/, 93, 'Object.hasOwn()'], [/toSorted is not/, 110, 'toSorted()'], [/toReversed is not/, 110, 'toReversed()'], [/findLast is not/, 97, 'findLast()'],
  [/Object\.entries is not/, 54, 'Object.entries()'], [/Object\.values is not/, 54, 'Object.values()'], [/padStart is not/, 57, 'padStart()'], [/append is not/, 54, 'append()'], [/replaceChildren is not/, 86, 'replaceChildren()'], [/withResolvers is not/, 119, 'Promise.withResolvers()'], [/Object\.groupBy is not/, 117, 'Object.groupBy()'], [/URL\.canParse is not/, 120, 'URL.canParse()'], [/customElements is not/, 54, 'custom elements'], [/requestIdleCallback is not/, 47, 'requestIdleCallback()']]
// When the script cannot be read back, the browser's own complaint still names the token.
const TOKENS = [[/token '?(\?\?=|\|\|=|&&=)/, 85, 'the ??= and ||= operators'], [/token '?(\?\.|\?\?|\?|\.)'?$/, 80, 'optional chaining, a?.b'], [/token '?\.\.\./, 60, 'object spread, {...a}'], [/private field|token '?#/i, 74, 'private class fields, #x'], [/token '?='?$/, 72, 'class fields']]
const STYLE = [[/@layer\b/, 99, 'cascade layers, @layer'], [/oklch\(|oklab\(/, 111, 'oklch() colours'], [/color-mix\(/, 111, 'color-mix()'], [/@container\b/, 105, 'container queries'], [/:has\(/, 105, ':has()'], [/:is\(/, 88, ':is()'], [/:where\(/, 88, ':where()'],
  [/\binset:/, 87, 'inset'], [/aspect-ratio:/, 88, 'aspect-ratio'], [/\bclamp\(/, 79, 'clamp()'], [/display:\s*grid/, 57, 'CSS grid'], [/\bgap:/, 84, 'gap between flex items'], [/\bdvh\b/, 108, 'dvh units']]

/** Syntax in this source that `bad` cannot read and `good` can. Each candidate is checked by asking the compiler to remove it. */
export async function syntaxCulprits(code, bad, good) {
  const all = Object.fromEntries(Object.keys(SYNTAX).map((k) => [k, true])), found = []
  const run = async (supported) => { try { return (await esbuild.transform(code, { supported, logLevel: 'silent', target: 'esnext' })).code } catch (e) { return 'ERR' + (e.errors?.[0]?.text || '') } }
  const plain = await run(all); if (plain.startsWith('ERR')) return []
  await Promise.all(Object.entries(SYNTAX).map(async ([k, [since, name]]) => { if (since > bad && since <= good && (await run({ ...all, [k]: false })) !== plain) found.push({ since, name }) }))
  return found.sort((a, b) => b.since - a.since)
}

const lineAt = (code, line, col) => { const l = code.split('\n')[line] || ''; const from = Math.max(0, col - 60); return { text: l.slice(from, from + 130).trim(), at: Math.min(col, 60) } }

/** Names the culprit for a failing look: { kind, name, since, url, line, column, code, message } */
export async function culprit(seen, bad, good, tape, pageUrl) {
  for (const e of (seen.crashes || []).slice(0, 4)) {
    let code = ''
    try {
      const r = await tape.get(e.url || pageUrl); code = r.body.toString('utf8')
      if (/text\/html/.test(r.headers['content-type'] || '')) code = scriptAround(code, e.line) ?? code
    } catch {}
    const base = { url: e.url || pageUrl, line: e.line + 1, column: e.column + 1, message: e.message }
    if (/SyntaxError/.test(e.message)) {
      const all = await syntaxCulprits(code, bad, good)
      if (all.length) return { kind: 'syntax', ...all[0], also: all.slice(1, 4).map((x) => x.name), code: lineAt((await tape.get(e.url || pageUrl)).body.toString('utf8'), e.line, e.column), ...base }
    }
    const t = TOKENS.find(([re, since]) => re.test(e.message) && since > bad && since <= good)
    if (t) return { kind: 'syntax', name: t[2], since: t[1], also: [], code: lineAt((await tape.get(e.url || pageUrl)).body.toString('utf8'), e.line, e.column), ...base }
    const b = BUILT_IN.find(([re, since]) => re.test(e.message) && since > bad && since <= good)
    if (b) return { kind: 'missing', name: b[2], since: b[1], also: [], code: lineAt((await tape.get(e.url || pageUrl)).body.toString('utf8'), e.line, e.column), ...base }
  }
  if (bad < 61) for (const [k, p] of tape.reels) if (k.startsWith('GET ' + pageUrl)) {
    if (/<script[^>]+type=["']?module/i.test((await p).body.toString('utf8'))) return { kind: 'module', name: 'JavaScript modules, <script type="module">', since: 61, also: [], url: pageUrl, message: 'The browser skips the script without a word.' }
  }
  if (seen.verdict === 'messy' || !seen.crashes?.length) {
    const hits = new Map()
    for (const [k, p] of tape.reels) { const r = await p; if (!/text\/(css|html)/.test(r.headers['content-type'] || '')) continue; const s = r.body.toString('utf8'); for (const [re, since, name] of STYLE) if (since > bad && since <= good && re.test(s)) hits.set(name, { since, name, url: k.split(' ')[1] }) }
    const list = [...hits.values()].sort((a, b) => (/@layer/.test(b.name) - /@layer/.test(a.name)) || b.since - a.since)
    if (list.length) return { kind: 'style', ...list[0], also: list.slice(1, 4).map((x) => x.name), message: 'The browser throws these styles away without a word.' }
  }
  const e = seen.crashes?.[0]
  return e ? { kind: 'unknown', name: null, message: e.message, url: e.url || pageUrl, line: e.line + 1, column: e.column + 1, also: [] } : null
}
function scriptAround(html, line) { const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi; let m; while ((m = re.exec(html))) { const a = html.slice(0, m.index).split('\n').length - 1, b = a + m[0].split('\n').length; if (line >= a && line <= b && m[2].trim()) return m[2] } return null }

// Runs before anything else: a RegExp that drops flags this browser has never heard of.
const REGEXP = `(function(w){var N=w.RegExp;try{new N('\\\\p{Extended_Pictographic}','us');return}catch(e){}var E='\\\\u2600-\\\\u27BF\\\\uD83C-\\\\uD83E\\\\uDC00-\\\\uDFFF';
function R(p,f){try{return f===undefined?new N(p):new N(p,f)}catch(e){var s=String(p&&p.source||p).replace(/\\\\p\\{(Emoji|Extended_Pict|RI|Regional)[A-Za-z_=]*\\}/gi,function(m,a,i,t){var o=t.lastIndexOf('[',i);return o>t.lastIndexOf(']',i)?E:'['+E+']'}).replace(/\\\\p\\{[^}]*\\}/g,'\\\\w'),g=String(f===undefined?p&&p.flags||'':f).replace(/[uvds]/g,'');return new N(s,g)}}
R.prototype=N.prototype;R.prototype.constructor=R;Object.getOwnPropertyNames(N).forEach(function(k){if(!(k in R)||k=='lastIndex')try{Object.defineProperty(R,k,{configurable:true,get:function(){return N[k]}})}catch(e){}});if(w.Symbol&&Symbol.species)try{Object.defineProperty(R,Symbol.species,{get:function(){return N}})}catch(e){}w.RegExp=R})(window);`
const EXTRA = `(function(w){var P0;if(P0=w.Element&&w.Element.prototype,P0&&!P0.scrollTo)P0.scrollTo=function(a,b){if(a&&typeof a=='object'){if(a.left!=null)this.scrollLeft=a.left;if(a.top!=null)this.scrollTop=a.top}else{this.scrollLeft=a;this.scrollTop=b}};
if(!w.crypto)w.crypto={};if(!w.crypto.randomUUID&&w.crypto.getRandomValues)w.crypto.randomUUID=function(){var b=w.crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;return Array.prototype.map.call(b,function(x,i){return(i==4||i==6||i==8||i==10?'-':'')+('0'+x.toString(16)).slice(-2)}).join('')};
if(!w.ResizeObserver)w.ResizeObserver=function(cb){var l=[],s=this;function t(){var c=[];l.forEach(function(o){var r=o.e.getBoundingClientRect();if(r.width!==o.w||r.height!==o.h){o.w=r.width;o.h=r.height;var z=[{inlineSize:r.width,blockSize:r.height}];c.push({target:o.e,contentRect:r,borderBoxSize:z,contentBoxSize:z,devicePixelContentBoxSize:z})}});if(c.length)cb(c,s)}var i;this.observe=function(e){l.push({e:e});i=i||setInterval(t,250);setTimeout(t,0)};this.unobserve=function(e){l=l.filter(function(o){return o.e!==e})};this.disconnect=function(){l=[];clearInterval(i);i=0}};
if(!w.IntersectionObserver)w.IntersectionObserver=function(cb){var s=this;this.observe=function(e){setTimeout(function(){var r=e.getBoundingClientRect();cb([{target:e,isIntersecting:true,intersectionRatio:1,boundingClientRect:r,intersectionRect:r,time:0}],s)},0)};this.unobserve=this.disconnect=function(){};this.takeRecords=function(){return[]}};
if(!w.AbortController){w.AbortSignal=function(){this.aborted=false;this.l=[]};w.AbortSignal.prototype={addEventListener:function(t,f){this.l.push(f)},removeEventListener:function(){},throwIfAborted:function(){}};w.AbortController=function(){this.signal=new w.AbortSignal};w.AbortController.prototype.abort=function(){this.signal.aborted=true;this.signal.l.forEach(function(f){f({type:'abort'})})}}
if(!w.WeakRef){w.WeakRef=function(o){this.o=o};w.WeakRef.prototype.deref=function(){return this.o}}if(!w.FinalizationRegistry){w.FinalizationRegistry=function(){};w.FinalizationRegistry.prototype={register:function(){},unregister:function(){}}}
if(!w.requestIdleCallback){w.requestIdleCallback=function(f){return setTimeout(function(){f({didTimeout:false,timeRemaining:function(){return 9}})},1)};w.cancelIdleCallback=clearTimeout}
var P=w.Element&&w.Element.prototype;[P,w.Document&&w.Document.prototype,w.DocumentFragment&&w.DocumentFragment.prototype].forEach(function(p){if(!p)return;function n(a){var f=document.createDocumentFragment();a.forEach(function(x){f.appendChild(x&&x.nodeType?x:document.createTextNode(String(x)))});return f}
if(!p.append)p.append=function(){this.appendChild(n([].slice.call(arguments)))};if(!p.prepend)p.prepend=function(){this.insertBefore(n([].slice.call(arguments)),this.firstChild)};if(!p.replaceChildren)p.replaceChildren=function(){while(this.firstChild)this.removeChild(this.firstChild);this.append.apply(this,arguments)}});
if(P&&!P.toggleAttribute)P.toggleAttribute=function(n,f){var h=this.hasAttribute(n);f=f===undefined?!h:f;f?this.setAttribute(n,''):this.removeAttribute(n);return f};
if(w.performance&&!w.performance.getEntriesByName)w.performance.getEntriesByName=function(){return[]}})(window);`

const jsOptions = (v) => ({ target: 'chrome' + Math.max(v, 51), charset: 'ascii', logLevel: 'silent', supported: { destructuring: true, 'default-argument': true, 'new-target': true, 'for-of': true, generator: true, 'const-and-let': true, 'inline-script': false } })
/** Below Chrome 71 regular expressions need rewriting too, which Babel does and esbuild does not. */
const pool = [], asks = new Map(); let turn = 0, ask = 0
function veryOld(code, v) {
  if (!pool.length) for (let i = 0; i < 4; i++) { const w = new Worker(new URL('./old-worker.mjs', import.meta.url)); w.unref(); w.on('error', () => {}); w.on('message', (m) => { asks.get(m.id)?.(m); asks.delete(m.id) }); pool.push(w) }
  return new Promise((ok, no) => {
    const id = ++ask, t = setTimeout(() => { asks.delete(id); no(new Error('slow')) }, 25000)
    asks.set(id, (m) => { clearTimeout(t); m.error ? no(new Error(m.error)) : ok(m.code) }); pool[turn++ % 4].postMessage({ id, code, v })
  })
}
async function oldJs(code, v, stats) {
  if (v < 64 || (v < 71 && /\\p\{/.test(code))) { try { const c = await veryOld(code, v); stats.scripts++; return c } catch {} }
  try { const r = await esbuild.transform(code, jsOptions(v)); if (r.code !== code) stats.scripts++; return r.code } catch { stats.skipped++; return code }
}
async function oldCss(code, v, stats) {
  let s = code
  try { if (/@layer\b/.test(s) && v < 99) s = (await postcss([layers({ onRevertLayerKeyword: false, onConditionalRulesChangingLayerOrder: false, onImportLayerRule: false })]).process(s, { from: undefined })).css } catch { stats.skipped++ }
  try { s = css({ filename: 'a.css', code: Buffer.from(s), errorRecovery: true, minify: false, targets: { chrome: v << 16 } }).code.toString(); stats.styles++ } catch { stats.skipped++ }
  return s
}
/** Old browsers before 61 skip modules, so the module and everything it imports becomes one plain script. */
async function bundle(entry, inline, v, tape, stats) {
  const web = { name: 'web', setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => { if (a.kind === 'entry-point') return { path: a.path, namespace: 'web' }; try { return { path: new URL(a.path, a.importer || entry).href, namespace: 'web' } } catch { return { path: a.path, external: true } } })
    b.onLoad({ filter: /.*/, namespace: 'web' }, async (a) => { if (inline && a.path === entry + '#inline') return { contents: inline, loader: 'js' }; const r = await tape.get(a.path); return { contents: r.body.toString('utf8'), loader: /css/.test(r.headers['content-type'] || '') ? 'empty' : 'js' } })
  } }
  try {
    const r = await esbuild.build({ entryPoints: [inline ? entry + '#inline' : entry], bundle: true, write: false, format: 'iife', plugins: [web], ...jsOptions(v), define: { 'import.meta.url': JSON.stringify(entry), 'import.meta.env': '{}' } })
    const code = r.outputFiles[0].text; stats.scripts++
    try { return await veryOld(code, v) } catch { return code }
  } catch { stats.skipped++; return null }
}

/** Returns a rewriter for the tape that serves the same page in words browser `v` understands. */
export function healer(v, tape, stats) {
  const made = new Map()
  return async (url, r) => {
    const type = r.headers['content-type'] || '', key = url + r.body.length
    if (!/javascript|ecmascript|text\/css|text\/html/.test(type) || !r.body.length) return r
    if (made.has(key)) return made.get(key)
    const headers = { ...r.headers }; for (const k of ['content-security-policy', 'content-security-policy-report-only', 'etag']) delete headers[k]
    const done = (async () => {
      let s = r.body.toString('utf8')
      if (/css/.test(type)) s = await oldCss(s, v, stats)
      else if (/html/.test(type)) s = await oldHtml(s, url, v, tape, stats)
      else s = await oldJs(s, v, stats)
      return { ...r, headers, body: Buffer.from(s) }
    })()
    made.set(key, done); return done
  }
}
async function oldHtml(html, url, v, tape, stats) {
  const parts = []; let at = 0; const late = []
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>|<style\b([^>]*)>([\s\S]*?)<\/style>/gi; let m
  while ((m = re.exec(html))) {
    parts.push(html.slice(at, m.index)); at = re.lastIndex
    if (m[4] !== undefined) { parts.push(`<style${m[3]}>${await oldCss(m[4], v, stats)}</style>`); continue }
    const attr = m[1].replace(/\s(integrity|nonce)=("[^"]*"|'[^']*'|\S+)/gi, ''), type = (/\btype=["']?([^"'\s>]+)/i.exec(attr) || [])[1] || '', src = (/\bsrc=["']?([^"'\s>]+)/i.exec(attr) || [])[1]
    if (type === 'module' && v < 64) { const u = src ? new URL(src.replace(/&amp;/g, '&'), url).href : url; const b = await bundle(u, src ? null : m[2], v, tape, stats); if (b) late.push(b); continue }
    if (/\snomodule\b/i.test(attr) && v < 64) continue
    if (src || (type && !/javascript|module/i.test(type)) || !m[2].trim()) { parts.push(`<script${attr}>${m[2]}</script>`); continue }
    parts.push(`<script${attr}>${(await oldJs(m[2], v, stats)).replace(/<\/script/gi, '<\\/script')}</script>`)
  }
  parts.push(html.slice(at)); let out = parts.join('').replace(/(<link\b[^>]*?)\sintegrity=("[^"]*"|'[^']*')/gi, '$1').replace(/<meta[^>]+content-security-policy[^>]*>/gi, '')
  const safe = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')
  const first = `${v < 71 ? `<script>${safe(REGEXP)}</script>` : ''}<script>${safe(CORE)}</script><script>${safe(EXTRA)}</script>`
  out = /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, (h) => h + first) : first + out
  if (late.length) { const tail = late.map((s) => `<script>${safe(s)}</script>`).join(''); const i = out.toLowerCase().lastIndexOf('</body>'); out = i < 0 ? out + tail : out.slice(0, i) + tail + out.slice(i) }
  return out
}
