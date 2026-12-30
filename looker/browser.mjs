// Runs one real browser build, opens one page, and reports what was on the screen.
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'

export const HOME = '/opt/browsers'
const OLD_ROOT = '/opt/stretch'
const NEEDS_OLD_ROOT = 71 // older builds crash on a 2026 libc
const sleep = (t) => new Promise((r) => setTimeout(r, t))

export const installed = () => fs.readdirSync(HOME).filter((x) => /^\d+$/.test(x) && fs.existsSync(`${HOME}/${x}/chrome`)).map(Number).sort((a, b) => a - b)

let display
export function prepare() {
  if (display) return
  display = ':77'
  spawn('Xvfb', [display, '-screen', '0', '1024x768x24', '-nolisten', 'tcp', '-ac'], { stdio: 'ignore', detached: true }).unref()
  const sh = `mountpoint -q /dev/shm || mount -t tmpfs tmpfs /dev/shm; chmod 1777 /dev/shm; for d in proc dev dev/shm opt/browsers tmp; do mountpoint -q ${OLD_ROOT}/$d || mount --bind /$d ${OLD_ROOT}/$d; done`
  try { execFileSync('sudo', ['sh', '-c', sh], { stdio: 'ignore' }) } catch {}
}

let nextPort = 9300
const FIND_TEXT = `(function(){var b=document.body;if(!b)return JSON.stringify({text:'',title:document.title});
return JSON.stringify({title:document.title,text:(b.innerText||'').slice(0,60000),height:document.documentElement.scrollHeight,
font:getComputedStyle(b).fontFamily,ready:document.readyState})})()`

/** version is a number or 'today'. onlyProxy keeps every request on the tape. */
export async function look(version, url, tape, { settle = 900, max = 14000, full = false } = {}) {
  prepare()
  const v = version === 'today' ? 999 : version
  const port = nextPort = nextPort >= 9800 ? 9301 : nextPort + 1
  const profile = `/tmp/look-${port}`
  fs.rmSync(profile, { recursive: true, force: true }); fs.mkdirSync(profile, { recursive: true })
  const args = ['--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking',
    '--disable-component-update', '--disable-default-apps', '--disable-dev-shm-usage', '--disable-popup-blocking', '--disable-infobars', '--mute-audio', '--disable-quic', '--ignore-certificate-errors',
    '--test-type', '--hide-scrollbars', '--window-position=0,0', '--window-size=1024,768', '--lang=en-US', '--disable-translate', '--disable-features=Translate,HttpsUpgrades,MediaRouter,OptimizationHints,LocalNetworkAccessChecks',
    `--proxy-server=127.0.0.1:${tape.port}`, '--proxy-bypass-list=<-loopback>', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank']
  const bin = `${HOME}/${version}/chrome`
  const env = { PATH: process.env.PATH, HOME: profile, DISPLAY: display, LANG: 'en_US.UTF-8' }
  const p = v < NEEDS_OLD_ROOT
    ? spawn('sudo', ['chroot', '--userspec=' + process.getuid() + ':' + process.getgid(), OLD_ROOT, '/usr/bin/env', `DISPLAY=${display}`, `HOME=${profile}`, bin, ...args], { stdio: 'ignore', detached: true })
    : spawn(bin, args, { stdio: 'ignore', env, detached: true })
  const started = Date.now(); let ws
  const out = { version, errors: [], text: '', title: '', png: null, ms: 0, started: false }
  try {
    let tab
    for (let i = 0; i < 90 && !tab; i++) {
      await sleep(100)
      try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(1500) })).json()).find((t) => t.type === 'page' && t.webSocketDebuggerUrl) } catch {}
    }
    if (!tab) throw new Error('browser did not start')
    out.started = true
    ws = new WebSocket(tab.webSocketDebuggerUrl)
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; setTimeout(no, 5000) })
    let id = 0, loaded = 0, dialog = 0; const wait = new Map()
    const send = (method, params = {}, t = 9000) => new Promise((ok) => {
      const n = ++id; const timer = setTimeout(() => { wait.delete(n); ok({ timeout: true }) }, t)
      wait.set(n, (d) => { clearTimeout(timer); ok(d) }); ws.send(JSON.stringify({ id: n, method, params }))
    })
    const scripts = new Map()
    ws.onmessage = (e) => {
      const d = JSON.parse(e.data)
      if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); return }
      if (d.method === 'Page.loadEventFired') loaded = Date.now()
      if (d.method === 'Page.javascriptDialogOpening') { dialog++; send('Page.handleJavaScriptDialog', { accept: false }) }
      if (d.method === 'Debugger.scriptFailedToParse' || d.method === 'Debugger.scriptParsed') scripts.set(d.params.scriptId, d.params.url)
      if (d.method === 'Console.messageAdded' && v < 58) { // how browsers this old report a crash
        const m = d.params.message; if (m.level === 'error' && m.source === 'javascript') out.errors.push({ message: m.text.split('\n')[0].replace(/^Uncaught (\(in promise\) )?/, '').slice(0, 300), url: m.url || '', line: (m.line || 1) - 1, column: (m.column || 1) - 1 })
      } else if (d.method === 'Runtime.exceptionThrown') {
        const x = d.params.exceptionDetails; const top = x.stackTrace?.callFrames?.[0]
        const m = (x.exception?.description || x.exception?.value || x.text || '') + ''
        out.errors.push({ message: m.split('\n')[0].replace(/^Uncaught (\(in promise\) )?/, '').slice(0, 300), url: x.url || top?.url || scripts.get(x.scriptId) || '', line: x.lineNumber ?? top?.lineNumber ?? 0, column: x.columnNumber ?? top?.columnNumber ?? 0 })
      }
    }
    await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Debugger.enable'), ...(v < 58 ? [send('Console.enable')] : [])])
    const nav = await send('Page.navigate', { url }, 15000)
    if (nav.result?.errorText) out.navError = nav.result.errorText
    const t0 = Date.now()
    while (Date.now() - t0 < max) {
      await sleep(120)
      if (loaded && Date.now() - loaded > settle && tape.quietFor() > settle) break
      if (!loaded && Date.now() - t0 > 4000 && tape.quietFor() > 3000) break
    }
    const r = await send('Runtime.evaluate', { expression: FIND_TEXT, returnByValue: true })
    try { Object.assign(out, JSON.parse(r.result.result.value)) } catch {}
    const shot = await send('Page.captureScreenshot', { format: 'png' }, 12000)
    if (shot.result?.data) out.png = Buffer.from(shot.result.data, 'base64')
    out.userAgent = (await send('Runtime.evaluate', { expression: 'navigator.userAgent', returnByValue: true })).result?.result?.value
  } catch (e) { out.failure = String(e.message || e) } finally {
    try { ws?.close() } catch {}
    try { execFileSync('sudo', ['pkill', '-9', '-f', `remote-debugging-port=${port}`], { stdio: 'ignore' }) } catch {}
    fs.rm(profile, { recursive: true, force: true }, () => {})
    out.ms = Date.now() - started
  }
  return out
}
