// node tools/snap.mjs <chrome> <url> <width> <height> <out.png> [headless] : opens our own page in a given browser and checks it
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const [, , bin, url, w, h, out, headless] = process.argv, port = 9300 + Math.floor(Math.random() * 90), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-')), sleep = (t) => new Promise((r) => setTimeout(r, t))
const p = spawn(bin, [`--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--window-position=-3000,0', `--window-size=${w},${h}`, ...(headless ? ['--headless=new'] : []), 'about:blank'], { stdio: 'ignore' })
try {
  let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(500); try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page') } catch {} }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j }); let n = 0; const wait = {}, errors = []
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait[d.id]?.(d); else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.text + ' ' + (d.params.exceptionDetails.exception?.description || '')); else if (d.method === 'Console.messageAdded' && d.params.message.level === 'error') errors.push(d.params.message.text) }
  const send = (method, params = {}) => new Promise((r) => { wait[++n] = r; ws.send(JSON.stringify({ id: n, method, params })) })
  await send('Page.enable'); await send('Runtime.enable'); await send('Console.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: +w < 600, fitWindow: false })
  await send('Page.navigate', { url }); await sleep(7000)
  const js = `JSON.stringify({ua:(/Chrome\\/[0-9]+/.exec(navigator.userAgent)||[''])[0],overflow:document.documentElement.scrollWidth-window.innerWidth,says:[].map.call(document.querySelectorAll('.says'),function(e){return e.textContent}),report:(document.querySelector('.report h2')||{}).textContent,bulbs:document.querySelectorAll('.bulb').length,gallery:document.querySelectorAll('#gallery li').length,images:[].every.call(document.images,function(i){return i.naturalWidth>0})})`
  console.log((await send('Runtime.evaluate', { expression: js })).result.result.value, 'errors:', errors)
  fs.writeFileSync(out, Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64')); await send('Browser.close').catch(() => {})
} finally { p.kill() }
process.exit(0)
