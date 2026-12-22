const $ = (id) => document.getElementById(id), front = await (await fetch('data/front.json')).json();
const add = (to, tag, more = {}) => to.appendChild(Object.assign(document.createElement(tag), more));
const say = (n, d = 0) => Number(n).toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d });
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const percent = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : 'none');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const month = (i) => MONTHS[+front.months[i].slice(5) - 1], one = (n, what) => `${say(n)} ${what}${n === 1 ? '' : 's'}`;
const load = async (file) => {
  const r = await fetch(file); if (!r.ok) throw new Error(file);
  const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2);
  return h[0] === 31 && h[1] === 139 ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b;
};
const S = front.sums;
$('count').textContent = `${say(front.games)} real games, ${month(0)} to ${month(front.months.length - 1)} 2026. Pick a map and watch one.`;

/* ---------- one game as a time line ---------- */
const RED = '#ff6a6a', BLUE = '#69a5ff', KIND = ['grabs the flag', 'captures', 'loses the flag', 'pops', 'returns the flag', 'tags', 'takes a power-up', 'leaves'];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let game = null, t = 0, playing = !calm, me = null, ask = 0;
const blocks = new Map();
async function lines(j) {
  const k = Math.floor(j / front.block);
  if (!blocks.has(k)) { if (blocks.size > 20) blocks.clear(); blocks.set(k, load(`data/lines/${k}.gz`)); }
  let b; try { b = new DataView(await blocks.get(k)); } catch (e) { blocks.delete(k); throw e; }
  let p = 0; for (let i = j % front.block; i > 0; i--) p += 4 + b.getUint32(p, true);
  const end = p + 4 + b.getUint32(p, true), ev = []; p += 4;
  for (let at = 0; p < end;) { let d = 0, s = 0, c; do { c = b.getUint8(p++); d |= (c & 127) << s; s += 7; } while (c & 128); at += d; c = b.getUint8(p++); ev.push([at / 60, c >> 4, (c >> 3) & 1, c & 7]); }
  return ev;
}
async function show(j, m, length, red, blue, when, seats, mine = -1) {
  const id = ++ask; let ev;
  try { ev = await lines(j); } catch { if (id === ask) $('now').textContent = 'This game could not be loaded. Please try again.'; return; }
  if (id !== ask) return;
  length = Math.max(length / 10, ev.at(-1)?.[0] ?? 0);   // the last capture can fall into the last tenth of a second
  const team = Array(seats).fill(-1); for (const e of ev) if (team[e[1]] < 0) team[e[1]] = e[2];
  const order = [0, 1].flatMap((s) => team.map((x, i) => (x === s ? i : -1)).filter((i) => i >= 0)), row = [], label = []; let r = 0, u = 0;
  order.forEach((s, i) => { row[s] = i; label[s] = s === mine ? 'You' : team[s] ? `Blue ${++u}` : `Red ${++r}`; });
  const holds = [], open = {};
  for (const [at, s, , k] of ev) { if (k === 0) open[s] = at; if ((k === 1 || k === 2 || k === 7) && open[s] !== undefined) { holds.push([open[s], at, s, k === 1]); delete open[s]; } }
  for (const s in open) holds.push([open[s], length, +s, false]);
  game = { ev, holds, team, order, row, label, length, mine, m }; t = 0; playing = !calm; $('play').textContent = playing ? 'Pause' : 'Play';
  $('which').textContent = `${front.maps[m][0]}, ${month(when)}`; $('line').setAttribute('aria-label', `Time line of a game on ${front.maps[m][0]}, red ${red}, blue ${blue}`); paint();
}
const cv = $('line'), g = cv.getContext('2d'), LEFT = 62; let still = null, stillFor = null;
const X = (s, w) => LEFT + (s / game.length) * (w - LEFT - 6);
function drawing(c, w, h) {
  const n = game.order.length, H = (h - 40) / n, y = (s) => 18 + H * (game.row[s] + 0.5);
  c.font = '14px system-ui, sans-serif'; c.textBaseline = 'middle';
  for (let q = 0; q <= game.length; q += 60) { const x = X(q, w); c.fillStyle = '#2b343c'; c.fillRect(x, 18, 1, h - 40); c.fillStyle = '#a9b4bc'; if (w > 520 || q % 120 === 0) c.fillText(q / 60, x - 3, h - 9); }
  for (const s of game.order) { c.fillStyle = s === game.mine ? '#f2b84b' : game.team[s] ? BLUE : RED; c.fillText(game.label[s], 0, y(s)); c.fillStyle = s === game.mine ? '#3a3425' : '#232b32'; c.fillRect(LEFT, y(s) - H * 0.36, w - LEFT - 6, H * 0.72); }
  for (const [a, b, s, won] of game.holds) { c.fillStyle = game.team[s] ? BLUE : RED; c.globalAlpha = won ? 1 : 0.55; c.fillRect(X(a, w), y(s) - H * 0.36, Math.max(1.5, X(b, w) - X(a, w)), H * 0.72); } c.globalAlpha = 1;
  let r = 0, b = 0, room = 0;
  for (const [at, s, team, k] of game.ev) {
    const x = X(at, w), v = y(s);
    if (k === 1) { c.fillStyle = '#f2b84b'; c.fillRect(x - 1, 18, 2, h - 40); if (team) b++; else r++; c.fillStyle = team ? BLUE : RED; if (x >= room) { c.textAlign = 'center'; c.fillText(`${r}:${b}`, Math.min(w - 16, x), 8); c.textAlign = 'left'; room = x + 32; } }
    else if (k === 2 || k === 3) { c.strokeStyle = '#eef2f4'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, v, 3.5, 0, 7); c.stroke(); }
    else if (k === 4) { c.fillStyle = '#eef2f4'; c.beginPath(); c.arc(x, v, 3, 0, 7); c.fill(); }
    else if (k === 5) { c.fillStyle = '#eef2f4'; c.beginPath(); c.moveTo(x, v - 4); c.lineTo(x + 4, v); c.lineTo(x, v + 4); c.lineTo(x - 4, v); c.fill(); }
    else if (k === 6) { c.fillStyle = '#7fe0a3'; c.fillRect(x - 3, v - 3, 6, 6); }
  }
}
function paint() {
  if (!game) return;
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1);
  if (stillFor !== game || !still || still.width !== Math.round(w * d)) { still = document.createElement('canvas'); cv.width = still.width = Math.round(w * d); cv.height = still.height = Math.round(h * d); const c = still.getContext('2d'); c.scale(d, d); drawing(c, w, h); stillFor = game; }
  const x = X(t, w); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.drawImage(still, 0, 0, w, h); g.fillStyle = 'rgba(25,30,35,.72)'; g.fillRect(x, 0, w - x, h - 20); g.fillStyle = '#fff'; g.fillRect(x - 1, 14, 2, h - 34);
  let r = 0, b = 0, last = null; for (const e of game.ev) { if (e[0] > t) break; if (e[3] === 1) { if (e[2]) b++; else r++; } last = e; }
  $('red').textContent = r; $('blue').textContent = b; $('clock').textContent = clock(t); $('at').value = Math.round((1000 * t) / game.length);
  const text = last ? `${game.label[last[1]]} ${last[1] === game.mine ? KIND[last[3]].replace(/^(\S+?)s\b/, '$1') : KIND[last[3]]}` : 'The game begins'; if ($('now').textContent !== text) $('now').textContent = text;
}
let before = performance.now();
requestAnimationFrame(function step(now) {
  const dt = Math.min(0.1, (now - before) / 1000); before = now;
  if (game && playing) { t = Math.min(game.length, t + dt * +$('speed').value); if (t >= game.length) { playing = false; $('play').textContent = 'Watch again'; } paint(); }
  requestAnimationFrame(step);
});
const seek = (s) => { t = Math.max(0, Math.min(game.length, s)); if (t < game.length && !playing) $('play').textContent = 'Play'; paint(); };
$('at').oninput = () => game && seek(($('at').value / 1000) * game.length);
cv.onclick = (e) => { const b = cv.getBoundingClientRect(); if (game) seek(((e.clientX - b.left - LEFT) / (b.width - LEFT - 6)) * game.length); };
$('play').onclick = () => { if (!game) return; if (t >= game.length) t = 0; playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; };
new ResizeObserver(() => { still = null; paint(); }).observe(cv);
const maps = front.maps.map((m, i) => i).sort((a, b) => front.maps[b][3] - front.maps[a][3]), turn = {};
for (const i of maps) add($('map'), 'option', { value: i, textContent: `${front.maps[i][0]} (${one(front.maps[i][3], 'game')})` });
function pick() { const m = +$('map').value, p = front.pick[m], c = p[(turn[m] = ((turn[m] ?? Math.floor(Math.random() * p.length)) + 1) % p.length)]; return show(c[0], m, Math.round(c[1] / 6), c[2], c[3], c[4], c[5]); }
$('map').onchange = $('other').onclick = pick; pick();

/* ---------- sums ---------- */
const fact = (to, big, text) => { const d = add(to, 'div'); add(d, 'b', { textContent: big }); d.append(text); };
const often = maps.filter((i) => front.maps[i][3] >= 500), capsOf = (i) => front.maps[i][4] / front.maps[i][3], byCaps = [...often].sort((a, b) => capsOf(b) - capsOf(a));
fact($('facts'), percent(S.scored, S.grabs), 'of all grabs end in a capture.');
fact($('facts'), percent(S.under_two_seconds, S.grabs), 'of all grabs are over within two seconds.');
fact($('facts'), clock(S.longest_lost / 60), 'is the longest anyone held a flag and still did not score.');
fact($('facts'), percent(S.first_wins, front.games), 'of games go to the team with the first capture.');
fact($('facts'), percent(S.behind_two_and_won, front.games), 'of games are won by a team that was two or more behind.');
fact($('facts'), percent(S.overtime, front.games), 'of games go past eight minutes.');
fact($('facts'), say(capsOf(byCaps[0]), 1), `captures a game on ${front.maps[byCaps[0]][0]}, the most of any map with 500 games. ${front.maps[byCaps.at(-1)][0]} has the fewest: ${say(capsOf(byCaps.at(-1)), 1)}.`);

/* ---------- find my games ---------- */
let all = null, keys = null, shown = 50, rows = [], rival = null; const called = new Map();
async function table() {
  const b = await load('data/games.bin.gz'), v = new DataView(b), n = v.getUint32(0, true), s = v.getUint32(4, true); let p = 8;
  const take = (T, k) => { const a = new T(b.slice(p, p + k * T.BYTES_PER_ELEMENT)); p += k * T.BYTES_PER_ELEMENT; return a; };
  const d = { n, game: take(Uint32Array, n), length: take(Uint16Array, n), map: take(Uint16Array, n), month: take(Uint8Array, n), red: take(Uint8Array, n), blue: take(Uint8Array, n), seats: take(Uint8Array, n) };
  Object.assign(d, { number: take(Uint32Array, s), hold: take(Uint16Array, s) }); for (const k of ['team', 'captures', 'grabs', 'pops', 'returns', 'tags']) d[k] = take(Uint8Array, s);
  d.first = new Uint32Array(n + 1); for (let i = 0; i < n; i++) d.first[i + 1] = d.first[i] + d.seats[i]; return d;
}
async function numberOf(name) {
  keys ??= await (await fetch('data/keys.json')).json();
  const E = new TextEncoder(), k = await crypto.subtle.importKey('raw', E.encode(name.normalize('NFC').trim().toLowerCase()), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: E.encode(keys.salt), iterations: keys.rounds }, k, keys.bytes * 8);
  const key = [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, '0')).join(''); return [keys.keys[key], key];
}
const NOTFOUND = 'Not found. Check the spelling. Only games played under a registered name can be found.';
$('ask').onsubmit = async (e) => {
  e.preventDefault(); const name = $('name').value.trim(); if (!name) return;
  $('me').hidden = true; $('said').textContent = 'Looking...'; const button = $('ask').querySelector('button'); button.disabled = true;
  try {
    const [n, key] = await numberOf(name); if (n === undefined) { $('said').textContent = NOTFOUND; return; }
    all ??= await table(); me = n; $('key').textContent = key; rows = []; rival = null; called.clear(); $('saidother').textContent = ''; $('othername').value = '';
    for (let i = 0; i < all.n; i++) for (let s = all.first[i]; s < all.first[i + 1]; s++) if (all.number[s] === n) rows.push({ i, s, won: all.red[i] > all.blue[i] === (all.team[s] === 1) });
    if (!rows.length) { $('said').textContent = 'You are in the files, but in no complete game.'; return; }
    $('said').textContent = `${name}: ${one(rows.length, 'complete game')}. You are player ${n}.`;
    const fill = (el, first, list) => { el.replaceChildren(); add(el, 'option', { value: '', textContent: first }); for (const [v, x] of list) add(el, 'option', { value: v, textContent: x }); };
    fill($('fmap'), 'All maps', maps.filter((m) => rows.some((r) => all.map[r.i] === m)).map((m) => [m, front.maps[m][0]])); fill($('fmonth'), 'All months', front.months.map((_, i) => [i, month(i)]).filter(([i]) => rows.some((r) => all.month[r.i] === i)));
    $('me').hidden = false; mine();
  } catch { $('said').textContent = 'The games could not be loaded. Please try again.'; } finally { button.disabled = false; }
};
const MEASURE = { won: ['Games won', (r) => (r.won ? 100 : 0), '%'], captures: ['Captures a game', (r) => all.captures[r.s]], returns: ['Returns a game', (r) => all.returns[r.s]], hold: ['Hold a game, in seconds', (r) => all.hold[r.s] / 10], pops: ['Pops a game', (r) => all.pops[r.s]] };
for (const k in MEASURE) add($('measure'), 'option', { value: k, textContent: MEASURE[k][0] });
const mean = (list, k) => list.reduce((a, r) => a + MEASURE[k][1](r), 0) / list.length;
const filtered = () => rows.filter((r) => ($('fmap').value === '' || all.map[r.i] === +$('fmap').value) && ($('fmonth').value === '' || all.month[r.i] === +$('fmonth').value));
function bars(to, list) { to.replaceChildren(); const top = Math.max(...list.map((x) => x[1]), 1e-9); for (const [name, v, text] of list) { const r = add(to, 'div', { className: 'row' }); add(r, 'span', { textContent: name }); add(add(r, 'div', { className: 'bar' }), 'i').style.width = `${(100 * v) / top}%`; add(r, 'span', { textContent: text }); } }
const group = (list, by) => { const m = new Map(); for (const r of list) { const k = by(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
function mine() {
  const list = filtered(), box = $('totals'); shown = 50; box.replaceChildren(); $('csv').disabled = !list.length;
  for (const id of ['months', 'mymaps', 'mates', 'games']) $(id).replaceChildren(); $('best').textContent = ''; $('more').hidden = true;
  if (!list.length) { box.textContent = 'No games with this map in this month.'; return; }
  const won = list.filter((r) => r.won).length; fact(box, percent(won, list.length), `won: ${say(won)} of ${one(list.length, 'game')}`);
  fact(box, say(mean(list, 'captures'), 2), 'captures a game'); fact(box, say(mean(list, 'returns'), 1), 'returns a game'); fact(box, `${say(mean(list, 'hold'))} s`, 'with the flag a game'); fact(box, say(mean(list, 'pops'), 1), 'pops a game');
  const k = $('measure').value, digits = k === 'won' || k === 'hold' ? 0 : 1, unit = MEASURE[k][2] ?? '';
  bars($('months'), [...group(list, (r) => all.month[r.i])].sort((a, b) => a[0] - b[0]).map(([m, l]) => [`${month(m)} (${l.length})`, mean(l, k), say(mean(l, k), digits) + unit]));
  const by = [...group(list, (r) => all.map[r.i])].map(([m, l]) => [m, l.length, mean(l, 'won')]), fair = by.filter((x) => x[1] >= 10).sort((a, b) => b[2] - a[2]);
  $('best').textContent = fair.length ? `Your best map with ten games or more is ${front.maps[fair[0][0]][0]}: ${Math.round(fair[0][2])}% won in ${say(fair[0][1])} games.` : 'No map with ten games yet.';
  bars($('mymaps'), by.sort((a, b) => b[1] - a[1]).slice(0, 12).map(([m, n, w]) => [`${front.maps[m][0]} (${n})`, w, `${Math.round(w)}%`]));
  mates(list); table2(list);
}
function mates(list) {
  const m = new Map();
  for (const r of list) for (let s = all.first[r.i]; s < all.first[r.i + 1]; s++) { const n = all.number[s]; if (!n || n === me) continue; const x = m.get(n) ?? m.set(n, [0, 0, 0, 0]).get(n), o = all.team[s] === all.team[r.s] ? 0 : 2; x[o]++; x[o + 1] += r.won; }
  let top = [...m].sort((a, b) => b[1][0] + b[1][2] - a[1][0] - a[1][2]).slice(0, 10); if (rival !== null) top = [[rival, m.get(rival) ?? [0, 0, 0, 0]], ...top.filter((x) => x[0] !== rival)];
  const T = $('mates'); T.replaceChildren(); const h = add(T, 'tr'); for (const x of ['Player', 'Games together', 'Won together', 'Games against', 'Won against']) add(h, 'th', { textContent: x });
  for (const [n, x] of top) { const r = add(T, 'tr'); for (const v of [called.get(n) ?? `Player ${n}`, say(x[0]), percent(x[1], x[0]), say(x[2]), percent(x[3], x[2])]) add(r, 'td', { textContent: v }); }
}
$('askother').onsubmit = async (e) => { e.preventDefault(); const name = $('othername').value.trim(); if (!name) return; const asked = me; $('saidother').textContent = 'Looking...'; try { const [n] = await numberOf(name); if (asked !== me) return; if (n === undefined) { $('saidother').textContent = NOTFOUND; return; } if (n === me) { $('saidother').textContent = 'That is you.'; return; } called.set(n, name); rival = n; $('saidother').textContent = `${name} is in the first line.`; mates(filtered()); } catch { $('saidother').textContent = 'That did not work. Please try again.'; } };
function table2(list) {
  const o = $('order').value, val = { new: (r) => all.month[r.i], old: (r) => -all.month[r.i], captures: (r) => all.captures[r.s], returns: (r) => all.returns[r.s], hold: (r) => all.hold[r.s] }[o]; const sorted = [...list].sort((a, b) => val(b) - val(a) || a.i - b.i);
  const T = $('games'); T.replaceChildren(); const h = add(T, 'tr'); for (const x of ['', 'Month', 'Map', 'Result', 'Score', 'Length', 'Captures', 'Returns', 'Hold', 'Pops']) add(h, 'th', { textContent: x });
  for (const r of sorted.slice(0, shown)) {
    const { i, s } = r, own = all.team[s] === 1, tr = add(T, 'tr');
    add(add(tr, 'td'), 'button', { textContent: 'Watch', onclick: () => { $('map').value = all.map[i]; show(i, all.map[i], all.length[i], all.red[i], all.blue[i], all.month[i], all.seats[i], s - all.first[i]); $('watch').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); } });
    for (const v of [month(all.month[i]), front.maps[all.map[i]][0], r.won ? 'Won' : 'Lost', own ? `${all.red[i]}:${all.blue[i]}` : `${all.blue[i]}:${all.red[i]}`, clock(all.length[i] / 10), all.captures[s], all.returns[s], `${Math.round(all.hold[s] / 10)} s`, all.pops[s]]) add(tr, 'td', { textContent: v });
  }
  $('more').hidden = sorted.length <= shown;
}
$('more').onclick = () => { shown += 100; table2(filtered()); }; $('order').onchange = () => table2(filtered()); $('fmap').onchange = $('fmonth').onchange = $('measure').onchange = mine;
$('csv').onclick = () => {
  const q = (x) => (/[",\n]/.test(x) ? `"${x.replaceAll('"', '""')}"` : x), out = ['game,month,map,map_name,length,team,score_own,score_other,won,captures,grabs,returns,tags,pops,hold'];
  for (const r of filtered()) { const { i, s } = r, own = all.team[s] === 1, m = front.maps[all.map[i]]; out.push([all.game[i], front.months[all.month[i]], m[1] ?? '', q(m[0]), all.length[i] / 10, own ? 'red' : 'blue', own ? all.red[i] : all.blue[i], own ? all.blue[i] : all.red[i], +r.won, all.captures[s], all.grabs[s], all.returns[s], all.tags[s], all.pops[s], all.hold[s] / 10].join()); }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([out.join('\n') + '\n'], { type: 'text/csv' })), download: 'my-ranked-games.csv' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
document.body.dataset.ready = 1;
