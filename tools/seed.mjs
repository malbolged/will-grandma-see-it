// node tools/seed.mjs <site> url...  : sends links through the public page and prints each result
const [, , site, ...urls] = process.argv; const D = process.env.DEVICES || '49,67,81,109'
for (const u of urls) {
  const t = Date.now(), r = await fetch(`${site}/api/look?url=${encodeURIComponent(u)}&devices=${D}`); if (r.status !== 200) { console.log(u, r.status, await r.text()); continue }
  const ev = (await r.text()).trim().split('\n').map((l) => JSON.parse(l)), f = (k) => ev.filter((e) => e.type === k), c = f('culprit')[0]
  console.log(`${f('end')[0]?.id} ${u} ${Math.round((Date.now() - t) / 1000)}s | ${f('seen').sort((a, b) => a.version - b.version).map((e) => e.version + ':' + e.verdict).join(' ')} | ${c ? `${c.last}/${c.first} ${c.culprit?.name || '?? ' + c.culprit?.message}` : ''} | ${f('healed').sort((a, b) => a.version - b.version).map((e) => e.version + (e.better ? '->' : ' no ') + e.verdict).join(' ')} ${f('door')[0]?.reason || ''}`)
}
