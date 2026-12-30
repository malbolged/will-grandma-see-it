// node try.mjs <url> [devices]: one investigation in the terminal, pictures in /tmp/shots
import fs from 'node:fs'
import { investigate } from './investigate.mjs'
fs.mkdirSync('/tmp/shots', { recursive: true }); const name = process.argv[2].replace(/https?:\/\//, '').replace(/\W+/g, '_').slice(0, 30)
await investigate(process.argv[2], (process.argv[3] || '49,81,109,144').split(',').map(Number), (e) => {
  if (e.picture) { fs.writeFileSync(`/tmp/shots/${name}-${e.type}-${e.version}.webp`, Buffer.from(e.picture, 'base64')); e.picture = '…' }
  console.log(JSON.stringify(e).slice(0, 600))
}); process.exit()
