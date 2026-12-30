// ES5 on purpose. This page has to open on Grandma's computer too.
(function () {
  var MACHINES = [
    [49, 'Windows XP or Vista PC', 'crt'], [67, 'Mac from 2013 (OS X Mavericks)', 'mac'], [81, 'KitKat tablet (Android 4.4)', 'tab'], [87, 'Mac on OS X Yosemite', 'mac'],
    [95, 'Lollipop phone or tablet (Android 5)', 'tab'], [103, 'Mac on El Capitan or Sierra', 'mac'], [109, 'Windows 7 or 8 laptop', 'lap'], [119, 'Nougat tablet (Android 7)', 'tab'],
    [138, 'Oreo or Pie tablet (Android 8, 9)', 'tab'], [144, 'Computer last updated in early 2026', 'lap']]
  var RELEASES = [49, 53, 58, 61, 64, 67, 70, 73, 76, 79, 81, 84, 87, 91, 95, 99, 103, 109, 114, 119, 125, 131, 138, 144, 'today']
  var START = [{ n: 'Grandma', v: 67 }, { n: 'Grandpa', v: 49 }, { n: 'Uncle Ted', v: 81 }, { n: 'Dad', v: 109 }]
  var SAYS = {
    blank: ['It’s all white, dear.', 'Nothing there. Is it switched on?', 'Blank. Very funny.', 'It won’t load.'],
    broken: ['Most of it is missing, dear.', 'I only got a bit of it.', 'Where’s the rest?', 'Half of it’s gone.'],
    hurt: ['I can see it, but something’s not right.', 'It’s there. It’s not well, though.', 'Looks fine. Doesn’t work right.', 'It loads, but parts have crashed.'],
    messy: ['It’s all jumbled up, dear.', 'Somebody’s dropped it.', 'Did you design this?', 'The layout’s all over the place.'],
    refused: ['It says it can’t connect, dear.', 'It won’t let me in.', 'Can’t connect. Not my wifi.', 'Connection refused.'],
    nostart: ['My computer won’t start today.', 'It won’t start.', 'It won’t turn on.', 'It won’t start.'],
    fine: ['Oh, that’s lovely!', 'Very nice.', 'Yep, got it.', 'Works for me.'] }
  var AFTER = ['Oh! There it is. Lovely.', 'Well, look at that.', 'Now we’re talking.', 'Fixed.']
  var WORDS = { blank: 'sees nothing', broken: 'sees only part of it', hurt: 'sees it, but scripts crashed', messy: 'sees it jumbled', refused: 'cannot connect', fine: 'sees it', nostart: 'could not try' }
  var BAD = ['fine', 'messy', 'hurt', 'broken', 'blank', 'refused']
  var dates = {}, state = null, xhr = null
  function $(i) { return document.getElementById(i) }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x !== undefined && x !== null) e.textContent = x; return e }
  function machine(v) { for (var i = 0; i < MACHINES.length; i++) if (MACHINES[i][0] === v) return MACHINES[i]; return [v, 'Chrome ' + v, 'lap'] }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  function when(v) { var d = dates[v]; return d ? MONTHS[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4) : 'Chrome ' + v }
  function family() { try { var f = JSON.parse(localStorage.getItem('family')); if (f && f.length === 4) return f } catch (e) {} return JSON.parse(JSON.stringify(START)) }
  function save(f) { try { localStorage.setItem('family', JSON.stringify(f)) } catch (e) {} }
  function src(p) { return 'data:image/webp;base64,' + p }
  function site(u) { return u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') }
  function say(t) { $('note').textContent = t || '' }
  function get(u, f) { var x = new XMLHttpRequest(); x.open('GET', u); x.onload = function () { if (x.status === 200) f(JSON.parse(x.responseText)) }; x.send() }

  var tags = el('div', 'tags'); document.querySelector('.shelf').appendChild(tags)
  function drawFamily() {
    var box = $('family'), f = family(); box.innerHTML = ''; tags.innerHTML = ''
    f.forEach(function (p, i) {
      var m = machine(p.v), one = el('div', 'one'), says = el('div', 'says quiet'), b = el('button', 'dev ' + m[2]), s = el('span', 'screen'); b.type = 'button'
      b.appendChild(s); if (m[2] === 'mac') b.appendChild(el('span', 'chin')); b.appendChild(el('span', 'foot'))
      one.appendChild(says); one.appendChild(b); var y = el('div', 'tiny'); y.appendChild(el('b', '', p.n)); y.appendChild(document.createTextNode(m[1])); one.appendChild(y); box.appendChild(one)
      var t = el('div', 'tag'); t.appendChild(el('b', '', p.n)); t.appendChild(document.createTextNode(m[1] + ', stuck on Chrome ' + p.v)); tags.appendChild(t)
      b.setAttribute('aria-label', p.n + ', ' + m[1])
      b.onclick = function () { if (!state) return; var r = state.seen[p.v], h = state.healed[p.v]; if (!r || !h || !h.better) return; state.showing[p.v] = state.showing[p.v] === 'after' ? 'before' : 'after'; paint() }
    })
  }
  function paint() {
    var f = family(), ones = $('family').children
    f.forEach(function (p, i) {
      var one = ones[i], says = one.children[0], dev = one.children[1], screen = dev.children[0], r = state && state.seen[p.v], h = state && state.healed[p.v]
      var after = r && h && h.better && state.showing[p.v] === 'after', now = after ? h : r, key = now ? (after ? 'a' : 'b') + state.key : state && state.running ? 'wait' : 'off'
      if (screen.getAttribute('data-k') !== key) {
        screen.setAttribute('data-k', key); screen.innerHTML = ''
        if (now && now.picture) { var g = el('img', 'new'); g.src = src(now.picture); g.alt = p.n + ' ' + WORDS[now.verdict]; screen.appendChild(g) }
        else if (key === 'wait') screen.appendChild(el('span', 'busy', 'starting up…'))
        if (after) screen.appendChild(el('span', 'mended', 'repaired'))
      }
      dev.style.cursor = h && h.better ? 'pointer' : 'default'; dev.title = h && h.better ? 'Click to compare before and after the repair' : ''
      says.className = now ? 'says' : 'says quiet'; says.textContent = now ? after ? (now.verdict === 'fine' ? AFTER[i] : 'Better than it was.') : SAYS[now.verdict][i] : '.'
    })
  }
  function drawLights() {
    var box = $('lights'), n = RELEASES.length, i, pts = []; box.innerHTML = ''
    for (i = 0; i < n; i++) { var x = 2 + 96 * i / (n - 1), y = 12 + 15 * Math.sin(i / (n - 1) * Math.PI * 4 + .5) + 8; pts.push([x, y]) }
    var d = 'M0 8'; pts.forEach(function (p) { d += ' L' + p[0] * 10 + ' ' + p[1] }); d += ' L1000 8'
    box.innerHTML = '<svg viewBox="0 0 1000 84" preserveAspectRatio="none"><path d="' + d + '" fill="none" stroke="#0f2f28" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>'
    RELEASES.forEach(function (v, k) {
      var b = el('div', 'bulb'); b.style.left = pts[k][0] + '%'; b.style.top = pts[k][1] - 2 + 'px'; b.appendChild(el('i')); b.appendChild(el('b', '', v === 'today' ? 'now' : (dates[v] || '').slice(0, 4) !== (dates[RELEASES[k - 1]] || '').slice(0, 4) ? (dates[v] || '').slice(0, 4) : '')); b.setAttribute('data-v', v); box.appendChild(b)
    })
    light()
  }
  function light() {
    var bs = $('lights').querySelectorAll('.bulb'), c = state && state.culprit, known = state ? state.known : {}
    for (var i = 0; i < bs.length; i++) {
      var v = bs[i].getAttribute('data-v'), n = v === 'today' ? 999 : +v, k = 'bulb'
      if (state && state.done && !c && state.today && !state.door) k += ' on'
      else if (c) k += n === c.last ? ' bad' : n > c.last ? ' on' : ' off'
      else if (state && state.trying && state.trying.indexOf(n) >= 0) k += ' trying'
      else if (v === 'today' && state && state.today) k += ' on'
      else if (known[v]) k += known[v] === 'fine' ? ' on' : ' off'
      bs[i].className = k
    }
    var t = ''
    if (c) t = 'It works from ' + (c.first === 'today' ? 'the latest release' : 'Chrome ' + c.first + ' (' + when(c.first) + ')') + ' onwards. In Chrome ' + c.last + ' it goes wrong.'
    else if (state && state.trying) t = 'Looking for the release where it breaks: trying Chrome ' + state.trying.join(', ') + '.'
    else if (state && state.done && state.today && !state.door) t = 'Every browser the family uses can show it.'
    else if (!state) t = 'One bulb for each browser release, 2016 to today.'
    $('lightnote').textContent = t
  }

  function start(url) { state = { url: url, key: Date.now(), seen: {}, healed: {}, known: {}, showing: {}, running: true, today: null }; $('report').hidden = true; drawFamily(); paint(); light() }
  function take(e) {
    var s = state; if (!s) return
    if (e.type === 'saved') s.saved = true
    if (e.type === 'queue') say(e.ahead === 1 ? 'One link is ahead of yours.' : e.ahead + ' links are ahead of yours.')
    if (e.type === 'start') say('Opening ' + site(s.url) + ' in today’s browser first…')
    if (e.type === 'today') { s.today = e; say('Now on the family’s computers…') }
    if (e.type === 'seen') { s.seen[e.version] = e; s.known[e.version] = e.verdict; paint() }
    if (e.type === 'search') { s.trying = e.trying; say('Somebody can’t see it properly. Finding out why…') }
    if (e.type === 'tried') s.known[e.version] = e.verdict
    if (e.type === 'edge') s.edge = e
    if (e.type === 'culprit') { s.culprit = e; s.trying = null; say('Found it. Repairing the page and showing it to them again…') }
    if (e.type === 'healed') { s.healed[e.version] = e; if (e.better) s.showing[e.version] = s.saved ? 'before' : 'after'; paint() }
    if (e.type === 'door') { s.door = e.reason; say(e.reason) }
    if (e.type === 'done') { s.done = true }
    if (e.type === 'end') { s.running = false; s.trying = null; s.id = e.id; if (!s.door) say(''); $('go').disabled = false; paint(); report(); if (s.saved && Object.keys(s.healed).length) setTimeout(function () { if (state === s) { mendAll() } }, 2600) }
    light()
  }
  function mendAll() { for (var v in state.healed) if (state.healed[v].better) state.showing[v] = 'after'; paint() }

  function ask(url) {
    if (xhr) xhr.abort(); if (!url) return
    start(url); $('go').disabled = true; say('Knocking…')
    var at = 0, vs = family().map(function (p) { return p.v }); xhr = new XMLHttpRequest(); var x = xhr
    x.open('GET', '/api/look?url=' + encodeURIComponent(url) + '&devices=' + vs.join(','))
    function pull() { var i; while ((i = x.responseText.indexOf('\n', at)) >= 0) { var l = x.responseText.slice(at, i); at = i + 1; if (l) { var e = JSON.parse(l); take(e) } } }
    x.onprogress = function () { if (x.status === 200) pull() }
    x.onload = function () { $('go').disabled = false; if (x.status === 200) return pull(); state = null; paint(); light(); try { say(JSON.parse(x.responseText).error) } catch (e) { say('Something went wrong. Please try again.') } }
    x.onerror = function () { $('go').disabled = false; if (state) state.running = false; paint(); say('The connection dropped. Please try again.') }
    x.send()
  }
  function open(id, quiet) { get('/api/saved/' + id, function (l) { start(l.url); state.saved = true; $('url').value = quiet ? '' : site(l.url); l.tried.forEach(take); l.events.forEach(take); take({ type: 'end', id: l.id }); if (!quiet) { history.replaceState(null, '', '/l/' + l.id); window.scrollTo(0, 0) } else say('An earlier link: ' + site(l.url)) }) }

  function list(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] }
  function report() {
    var s = state, r = $('report'), f = family(); r.innerHTML = ''; if (s.door || !s.today) return
    var first = f[0], v = (s.seen[first.v] || {}).verdict || 'nostart', c = s.culprit && s.culprit.culprit, mended = f.filter(function (p) { return s.healed[p.v] && s.healed[p.v].better })
    var all = f.every(function (p) { return s.seen[p.v] && s.seen[p.v].verdict === 'fine' })
    r.appendChild(el('h2', '', all ? 'Yes. The whole family can see it.' : v === 'fine' ? 'Yes, but not everyone can.' : v === 'blank' || v === 'refused' ? 'No. ' + first.n + ' can’t see it.' : v === 'broken' ? 'Only some of it.' : v === 'nostart' ? first.n + '’s computer would not start.' : 'She sees it, but it’s broken.'.replace('She', first.n)))
    r.appendChild(el('p', 'sum', f.map(function (p) { return p.n + ' ' + WORDS[(s.seen[p.v] || { verdict: 'nostart' }).verdict] }).join('. ') + '.'))
    if (s.culprit) {
      var b = el('div', 'blame'), last = s.culprit.last; b.appendChild(el('h3', '', c && c.name ? 'The bad bulb: ' + c.name : 'The bad bulb'))
      b.appendChild(el('p', '', c && c.name ? 'Chrome learned this in ' + when(c.since) + '. Any browser that stopped updating before then trips over it.' : 'We found the release, but could not name the feature. The browser’s own complaint is below.'))
      if (c && c.url) { var w = c.url.split('?')[0]; b.appendChild(el('p', '', w + (c.line ? ', line ' + c.line + (c.column ? ', column ' + c.column : '') : ''))) }
      if (c && c.code && c.code.text) { var pre = el('pre'), t = c.code.text, k = Math.max(0, Math.min(c.code.at, t.length - 1)); pre.appendChild(document.createTextNode(t.slice(0, k))); pre.appendChild(el('mark', '', t.slice(k, k + 3))); pre.appendChild(document.createTextNode(t.slice(k + 3))); b.appendChild(pre) }
      if (c && c.message) b.appendChild(el('p', '', 'Chrome ' + last + ' said: ' + c.message))
      if (c && c.also && c.also.length) b.appendChild(el('p', '', 'The same file also uses ' + list(c.also) + '.')); r.appendChild(b)
    }
    if (mended.length) {
      var p = mended[0], best = mended.filter(function (q) { return s.healed[q.v].was === 'blank' }); if (best.length) p = best[0]
      r.appendChild(el('h3', '', 'After the repair, in the same old browser')); var h = s.healed[p.v]
      r.appendChild(el('p', '', 'The agent rewrote ' + h.stats.scripts + ' scripts and ' + h.stats.styles + ' stylesheets in words Chrome ' + p.v + ' understands, then opened the page again. ' + (mended.length > 1 ? 'It helped ' + list(mended.map(function (q) { return q.n })) + '.' : 'It helped ' + p.n + '.')))
      var pair = el('div', 'pair');[[s.seen[p.v], 'Before'], [h, 'After']].forEach(function (z) { var g = el('figure'), im = el('img'); im.src = src(z[0].picture); im.alt = z[1]; g.appendChild(im); g.appendChild(el('figcaption', '', z[1] + ': ' + p.n + ' ' + WORDS[z[0].verdict])); pair.appendChild(g) }); r.appendChild(pair)
    }
    var lost = f.filter(function (p) { var h = s.healed[p.v]; return h && !h.better }); if (lost.length) r.appendChild(el('p', '', 'The repair did not help ' + list(lost.map(function (q) { return q.n })) + '. Send a postcard instead.'))
    var acts = el('div', 'acts')
    function act(t, fn, plain) { var b = el('button', plain ? 'plain' : '', t); b.type = 'button'; b.onclick = function () { fn(b) }; acts.appendChild(b) }
    if (!all) act('Save a postcard for ' + first.n, postcard)
    if (s.culprit) act('Copy a bug report', function (b) { copy(bug(), b) }, 1)
    act('Copy a link to this result', function (b) { copy(location.origin + '/l/' + s.id, b) }, 1)
    r.appendChild(acts); if (!all) r.appendChild(el('p', '', 'A postcard is one small file with a picture of the page and its address. Attach it to an email and it opens on anything.')); r.hidden = false
  }
  function bug() { var s = state, c = s.culprit.culprit || {}, f = family(); return '## ' + site(s.url) + ' breaks in Chrome ' + s.culprit.last + ' and older\n\nWorks from: ' + (s.culprit.first === 'today' ? 'the latest Chrome' : 'Chrome ' + s.culprit.first) + '\nCause: ' + (c.name || 'not named') + (c.since ? ' (needs Chrome ' + c.since + ')' : '') + '\nWhere: ' + (c.url || '') + (c.line ? ':' + c.line + ':' + c.column : '') + '\nError: ' + (c.message || '') + '\n\n' + f.map(function (p) { return '- Chrome ' + p.v + ' (' + machine(p.v)[1] + '): ' + WORDS[(s.seen[p.v] || { verdict: 'nostart' }).verdict] }).join('\n') + '\n\nA likely fix is to lower the build target, for example `build.target: "chrome' + Math.min.apply(null, f.map(function (p) { return p.v })) + '"`.\n\nFull result: ' + location.origin + '/l/' + s.id + '\n' }
  function copy(t, b) { var a = el('textarea'); a.value = t; a.style.position = 'fixed'; a.style.left = '-999px'; document.body.appendChild(a); a.select(); var ok = false; try { ok = document.execCommand('copy') } catch (e) {} document.body.removeChild(a); var o = b.textContent; b.textContent = ok ? 'Copied' : 'Could not copy'; setTimeout(function () { b.textContent = o }, 1600) }
  function esc(t) { return t.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] }) }
  function postcard() {
    var im = new Image(), s = state; im.onload = function () {
      var c = document.createElement('canvas'); c.width = im.width; c.height = im.height; var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0)
      var t = esc(s.today.title || site(s.url)), h = '<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><title>' + t + '</title></head><body bgcolor="#f4f1ea" text="#1d2a26"><center><h1><font face="Georgia">' + t + '</font></h1><p><img src="' + c.toDataURL('image/jpeg', .85) + '" width="800" border="1" alt="' + t + '"></p><p><font face="Verdana" size="4">This is a picture of <a href="' + esc(s.url) + '">' + esc(site(s.url)) + '</a>, because your browser can’t show the page itself.</font></p></center></body></html>'
      var a = el('a'); a.href = URL.createObjectURL(new Blob([h], { type: 'text/html' })); a.download = 'postcard.html'; document.body.appendChild(a); a.click(); document.body.removeChild(a)
    }; im.src = src(s.today.picture)
  }

  function drawGallery() {
    get('/api/gallery', function (g) {
      var ul = $('gallery'); ul.innerHTML = ''; g.forEach(function (l) {
        var li = el('li'), b = el('button'); b.type = 'button'; b.appendChild(el('span', 'site', site(l.url)))
        var ks = Object.keys(l.before), fixed = Object.keys(l.after).length
        b.appendChild(el('span', 'why', l.culprit ? 'Stopped by ' + l.culprit + '. ' + (fixed ? 'Repaired for ' + fixed + ' of them.' : 'Not repaired.') : l.last ? 'Breaks in Chrome ' + l.last + '.' + (fixed ? ' Repaired for ' + fixed + ' of them.' : '') : 'Everyone can see it.'))
        var m = el('span', 'marks'); START.forEach(function (p) { var v = l.before[p.v]; if (!v) return; var bad = BAD.indexOf(v), d = el('span', 'dot' + (bad >= 3 ? ' no' : bad > 0 ? ' half' : ''), bad >= 3 ? '✕' : bad > 0 ? '~' : '✓'); d.title = p.n + ' ' + WORDS[v]; m.appendChild(d) }); b.appendChild(m)
        b.onclick = function () { open(l.id) }; li.appendChild(b); ul.appendChild(li)
      }); var m = /^\/l\/([0-9a-f]{12})/.exec(location.pathname), q = /[?&]url=([^&]+)/.exec(location.search)
      if (m) open(m[1]); else if (q) { var u = decodeURIComponent(q[1].replace(/\+/g, ' ')); $('url').value = u; ask(u) } else if (g.length && !state) open(g[0].id, true)
    })
    get('/api/diary', function (d) { if (!d.length) return; $('rounds').hidden = false; d.forEach(function (x) { var li = el('li'); li.appendChild(el('b', '', x.at.slice(0, 10))); li.appendChild(document.createTextNode(x.text + ' ')); if (x.issue) { var a = el('a', '', 'Issue filed'); a.href = x.issue; li.appendChild(a) } $('diary').appendChild(li) }) })
  }
  function drawEditor() {
    var f = family(), box = $('editor'); box.innerHTML = ''
    f.forEach(function (p, i) {
      var r = el('div', 'row'), n = el('input'), s = el('select'); n.value = p.n; n.maxLength = 18; n.setAttribute('aria-label', 'Name'); s.setAttribute('aria-label', 'Machine for ' + p.n)
      MACHINES.forEach(function (m) { var o = el('option', '', m[1] + ', Chrome ' + m[0]); o.value = m[0]; if (m[0] === p.v) o.selected = true; s.appendChild(o) })
      function ch() { f[i] = { n: n.value.trim() || START[i].n, v: +s.value }; save(f); state = null; $('report').hidden = true; say('Paste a link to see what they see.'); drawFamily(); paint(); light() } n.onchange = ch; s.onchange = ch; r.appendChild(n); r.appendChild(s); box.appendChild(r)
    })
  }
  $('ask').onsubmit = function (e) { e.preventDefault(); var u = $('url').value.trim(); if (!u) return say('Paste a link first.'); history.replaceState(null, '', '/'); $('url').blur(); ask(u) }
  drawFamily(); drawEditor(); get('/dates.json', function (d) { dates = d; drawLights(); drawGallery() })
})()
