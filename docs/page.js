const $ = (id) => document.getElementById(id), [front, people] = await Promise.all(['front', 'names'].map(async (f) => (await fetch(`data/${f}.json`)).json()));   // people: [number, name, complete games]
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
const plain = (name) => name.normalize('NFC').trim().toLowerCase(), fold = (name) => name.normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase();
const nameOf = new Map(people.map((p) => [p[0], p[1]])), byName = new Map(people.map((p) => [plain(p[1]), p]));
const called = (n) => nameOf.get(n) ?? (n === 0 ? 'Left out' : 'Some Ball');   // 0 asked to be left out; the others had no registered name
const address = (player, id) => { const q = new URLSearchParams(); if (player) q.set('player', player); if (id) q.set('game', id); return `${location.pathname}${q.size ? `?${q}` : ''}`; };
/* a player's name as a link to that player's page, or plain text when there is none */
function person(to, n) {
  if (!nameOf.has(n)) return add(to, 'span', { textContent: called(n), className: 'nobody' });
  return add(to, 'a', { textContent: called(n), href: address(called(n)), onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; e.preventDefault(); history.pushState(null, '', address(called(n))); openPlayer(n); } });
}
const S = front.sums;
$('count').textContent = `${say(front.games)} real games, ${month(0)} to ${month(front.months.length - 1)} 2026. Pick a map and watch one.`;

/* ---------- one game as a time line ---------- */
const RED = '#ff6a6a', BLUE = '#69a5ff', KIND = ['grabs the flag', 'captures', 'loses the flag', 'pops', 'returns the flag', 'tags', 'takes a power-up', 'leaves'];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let game = null, t = 0, playing = !calm, me = null, ask = 0, spoken = null;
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
/* c: [place in the list, tenths of a second, red, blue, month, the players' numbers, the game's number] */
async function show(c, m) {
  const [j, tenths, red, blue, when, numbers, id] = c, now = ++ask; let ev;
  try { ev = await lines(j); } catch { if (now === ask) $('now').textContent = 'This game could not be loaded. Please try again.'; return; }
  if (now !== ask) return;
  const length = Math.max(tenths / 10, ev.at(-1)?.[0] ?? 0), seats = numbers.length;   // the last capture can fall into the last tenth of a second
  const team = Array(seats).fill(-1); for (const e of ev) if (team[e[1]] < 0) team[e[1]] = e[2];
  const order = [0, 1].flatMap((s) => team.map((x, i) => (x === s ? i : -1)).filter((i) => i >= 0)), row = []; order.forEach((s, i) => { row[s] = i; });
  const holds = [], open = {};
  for (const [at, s, , k] of ev) { if (k === 0) open[s] = at; if ((k === 1 || k === 2 || k === 7) && open[s] !== undefined) { holds.push([open[s], at, s, k === 1]); delete open[s]; } }
  for (const s in open) holds.push([open[s], length, +s, false]);
  game = { ev, holds, team, order, row, numbers, length, m, id }; spoken = null; $('map').value = m; t = 0; playing = !calm; $('play').textContent = playing ? 'Pause' : 'Play';
  $('which').textContent = `${front.maps[m][0]}, ${month(when)}`; $('line').setAttribute('aria-label', `Time line of a game on ${front.maps[m][0]}, red ${red}, blue ${blue}`); labels(); paint(); rolls(id);
}
const cv = $('line'), g = cv.getContext('2d'); let still = null, stillFor = null, LEFT = 62;
/* the names stand beside the drawing as links */
function labels() {
  if (!game) return; const w = cv.clientWidth, H = (cv.clientHeight - 40) / game.order.length, box = $('names'); g.font = '15px system-ui, sans-serif';
  LEFT = Math.min(w < 520 ? 104 : 150, Math.ceil(Math.max(...game.order.map((s) => g.measureText(called(game.numbers[s])).width)) + 12));
  box.replaceChildren(); $('watch').style.setProperty('--left', `${LEFT}px`);
  for (const s of game.order) { const a = person(box, game.numbers[s]); a.title = called(game.numbers[s]); a.classList.add(own(s) ? 'own' : game.team[s] ? 'b' : 'r'); a.style.height = a.style.lineHeight = `${H}px`; }
}
const own = (s) => me !== null && game.numbers[s] === me;
const X = (s, w) => LEFT + (s / game.length) * (w - LEFT - 6);
function drawing(c, w, h) {
  const n = game.order.length, H = (h - 40) / n, y = (s) => 18 + H * (game.row[s] + 0.5);
  c.font = '14px system-ui, sans-serif'; c.textBaseline = 'middle';
  for (let q = 0; q <= game.length; q += 60) { const x = X(q, w); c.fillStyle = '#2b343c'; c.fillRect(x, 18, 1, h - 40); c.fillStyle = '#a9b4bc'; if (w > 520 || q % 120 === 0) c.fillText(q / 60, x - 3, h - 9); }
  for (const s of game.order) { c.fillStyle = own(s) ? '#3a3425' : '#232b32'; c.fillRect(LEFT, y(s) - H * 0.36, w - LEFT - 6, H * 0.72); }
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
  if (last !== spoken || !last) { spoken = last; const p = $('now'); if (last) { p.replaceChildren(); person(p, game.numbers[last[1]]); p.append(` ${KIND[last[3]]}`); } else if (p.textContent !== 'The game begins') p.textContent = 'The game begins'; }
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
new ResizeObserver(() => { still = null; labels(); paint(); }).observe(cv);
const example = ([j, ticks, ...rest]) => [j, Math.round(ticks / 6), ...rest];   // front.json has the length in ticks
const maps = front.maps.map((m, i) => i).sort((a, b) => front.maps[b][3] - front.maps[a][3]), turn = {};
for (const i of maps) add($('map'), 'option', { value: i, textContent: `${front.maps[i][0]} (${one(front.maps[i][3], 'game')})` });
function pick(first) { const m = +$('map').value, p = front.pick[m], c = p[(turn[m] = ((turn[m] ?? Math.floor(Math.random() * p.length)) + 1) % p.length)]; if (first !== true) history.replaceState(null, '', address(nameOf.get(me), c[6])); return show(example(c), m); }
$('map').onchange = $('other').onclick = () => pick();
$('link').onclick = async () => { if (!game) return; const url = location.origin + address(nameOf.get(me), game.id); try { await navigator.clipboard.writeText(url); $('link').textContent = 'Link copied'; setTimeout(() => { $('link').textContent = 'Copy link to this game'; }, 3000); } catch { prompt('The link to this game', url); } };
/* any complete game by its number */
async function openGame(id) {
  for (const [m, list] of front.pick.entries()) { const c = list.find((x) => x[6] === id); if (c) return show(example(c), m); }
  const now = ++ask; $('now').textContent = 'Loading the game.';
  try { await table(); } catch { if (now === ask) $('now').textContent = 'This game could not be loaded. Please try again.'; return; }
  if (now !== ask) return; let a = 0, b = all.n - 1; while (a < b) { const c = (a + b) >> 1; if (all.game[c] < id) a = c + 1; else b = c; }
  if (all.game[a] !== id) { await pick(true); $('which').textContent = `There is no complete game ${id}. This is another one: ${$('which').textContent}`; return; }
  return show(entry(a), all.map[a]);
}
const entry = (i) => [i, all.length[i], all.red[i], all.blue[i], all.month[i], [...all.number.subarray(all.first[i], all.first[i + 1])], all.game[i]];

/* ---------- replays: a game links to the viewer when its replay is in the public set ---------- */
const SET = '../ranked-replays/find/'; let index = null; const parts = new Map();
const theSet = () => (index ??= fetch(`${SET}index.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
const part = (file) => { if (!parts.has(file)) parts.set(file, load(SET + file).then((b) => JSON.parse(new TextDecoder().decode(b))).catch(() => null)); return parts.get(file); };
const viewer = (id) => { const q = new URLSearchParams({ game: `game-${id}` }); if (nameOf.has(me)) q.set('follow', nameOf.get(me)); return `../replay-viewer/#${q}`; };
async function rolls(id) {
  $('roll').hidden = true; if (!(await theSet())) return;
  const list = await part(`n/${Math.floor(id / 1000)}.json.gz`); if (game?.id === id && list?.some((x) => x[0] === id)) { $('roll').href = viewer(id); $('roll').hidden = false; }
}
async function replaysOf(name) {   // the numbers of a player's games that have a replay
  const x = await theSet(); if (!x) return new Set(); const key = name.trim().toLowerCase(); let h = 0x811c9dc5; for (const c of new TextEncoder().encode(key)) h = Math.imul(h ^ c, 0x01000193) >>> 0;
  const p = await part(`p/${h % x.buckets}.json.gz`); return new Set(p && Object.hasOwn(p, key) ? p[key].rows.map((r) => r[0]) : []);
}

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

/* ---------- find a player ---------- */
let all = null, loading = null, shown = 50, rows = [], rival = null, asked = 0, replays = new Set();
async function table() { try { return (all = await (loading ??= read())); } catch (e) { loading = null; throw e; } }
async function read() {
  const b = await load('data/games.bin.gz'), v = new DataView(b), n = v.getUint32(0, true), s = v.getUint32(4, true); let p = 8;
  const take = (T, k) => { const a = new T(b.slice(p, p + k * T.BYTES_PER_ELEMENT)); p += k * T.BYTES_PER_ELEMENT; return a; };
  const d = { n, game: take(Uint32Array, n), length: take(Uint16Array, n), map: take(Uint16Array, n), month: take(Uint8Array, n), red: take(Uint8Array, n), blue: take(Uint8Array, n), seats: take(Uint8Array, n) };
  Object.assign(d, { number: take(Uint32Array, s), hold: take(Uint16Array, s) }); for (const k of ['team', 'captures', 'grabs', 'pops', 'returns', 'tags']) d[k] = take(Uint8Array, s);
  d.first = new Uint32Array(n + 1); for (let i = 0; i < n; i++) d.first[i + 1] = d.first[i] + d.seats[i]; return d;
}
/* every name with the typed letters: names that begin with them first, then by how many games they played */
function fitting(text) { const q = fold(text); if (!q) return []; const at = (p) => { const n = fold(p[1]); return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3; }; return people.map((p) => [at(p), p]).filter((x) => x[0] < 3).sort((a, b) => a[0] - b[0] || b[1][2] - a[1][2]).map((x) => x[1]); }
function chooser(form, input, list, said, use) {
  let on = -1, open = []; const close = () => { list.hidden = true; on = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const take = (p) => { input.value = p[1]; said.textContent = ''; close(); use(p[0]); };
  const mark = () => { [...list.children].forEach((x, i) => { x.setAttribute('aria-selected', i === on); if (i === on) { input.setAttribute('aria-activedescendant', x.id); x.scrollIntoView({ block: 'nearest' }); } }); if (on < 0) input.removeAttribute('aria-activedescendant'); };
  const suggest = () => {
    open = fitting(input.value).slice(0, 30); list.replaceChildren(); on = -1;
    open.forEach((p, i) => { const x = add(list, 'li', { id: `${list.id}${i}`, onmousedown: (e) => e.preventDefault(), onclick: () => take(p) }); x.setAttribute('role', 'option'); add(x, 'span', { textContent: p[1] }); add(x, 'small', { textContent: one(p[2], 'game') }); });
    list.hidden = !open.length; input.setAttribute('aria-expanded', String(!!open.length)); mark();
  };
  input.oninput = suggest; input.onfocus = () => { table().catch(() => {}); if (input.value) suggest(); }; input.onblur = close;
  input.onkeydown = (e) => { if (e.key === 'Escape') close(); else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && open.length) { e.preventDefault(); if (list.hidden) suggest(); on = (on + (e.key === 'ArrowDown' ? 1 : on < 0 ? 0 : -1) + open.length) % open.length; mark(); } else if (e.key === 'Enter' && on >= 0 && !list.hidden) { e.preventDefault(); take(open[on]); } };
  form.onsubmit = (e) => {
    e.preventDefault(); if (!input.value.trim()) return; const exact = byName.get(plain(input.value)), fit = fitting(input.value); if (exact || fit.length === 1) { take(exact ?? fit[0]); return; }
    said.textContent = fit.length ? `${say(fit.length)} players have that in their name. Pick one from the list.` : 'No player has that in the name. Only games played under a registered name can be found.'; if (fit.length) { input.focus(); suggest(); } else close();
  };
}
chooser($('ask'), $('name'), $('namelist'), $('said'), (n) => { history.pushState(null, '', address(called(n))); openPlayer(n); });
function closePlayer() { asked++; me = null; rows = []; $('me').hidden = true; $('said').textContent = ''; $('name').value = ''; document.title = TITLE; labels(); still = null; paint(); }
const TITLE = document.title;
async function openPlayer(n, scroll = true) {
  const now = ++asked, name = called(n); $('me').hidden = true; $('said').textContent = 'Loading the games.'; $('name').value = name; if (scroll) $('mine').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  try { await table(); } catch { if (now === asked) $('said').textContent = 'The games could not be loaded. Please try again.'; return; }
  if (now !== asked) return; me = n; rows = []; rival = null; replays = new Set(); $('saidother').textContent = $('othername').value = ''; $('key').textContent = ''; $('showkey').hidden = false; document.title = `${name}, ranked games`;
  for (let i = 0; i < all.n; i++) for (let s = all.first[i]; s < all.first[i + 1]; s++) if (all.number[s] === n) rows.push({ i, s, won: all.red[i] > all.blue[i] === (all.team[s] === 1) });
  labels(); still = null; paint();
  if (!rows.length) { $('said').textContent = `${name} is in the files, but in no complete game.`; return; }
  $('said').textContent = ''; $('who').textContent = name; $('sum').textContent = `${one(rows.length, 'complete game')}. Number ${n} in the files.`;
  const fill = (el, first, list) => { el.replaceChildren(); add(el, 'option', { value: '', textContent: first }); for (const [v, x] of list) add(el, 'option', { value: v, textContent: x }); };
  fill($('fmap'), 'All maps', maps.filter((m) => rows.some((r) => all.map[r.i] === m)).map((m) => [m, front.maps[m][0]])); fill($('fmonth'), 'All months', front.months.map((_, i) => [i, month(i)]).filter(([i]) => rows.some((r) => all.month[r.i] === i)));
  $('me').hidden = false; mine(); replaysOf(name).then((x) => { if (now === asked && x.size) { replays = x; table2(filtered()); } });
}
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
  $('best').textContent = fair.length ? `The best map with ten games or more is ${front.maps[fair[0][0]][0]}: ${Math.round(fair[0][2])}% won in ${say(fair[0][1])} games.` : 'No map with ten games yet.';
  bars($('mymaps'), by.sort((a, b) => b[1] - a[1]).slice(0, 12).map(([m, n, w]) => [`${front.maps[m][0]} (${n})`, w, `${Math.round(w)}%`]));
  mates(list); table2(list);
}
function mates(list) {
  const m = new Map();
  for (const r of list) for (let s = all.first[r.i]; s < all.first[r.i + 1]; s++) { const n = all.number[s]; if (n === me || !nameOf.has(n)) continue; const x = m.get(n) ?? m.set(n, [0, 0, 0, 0]).get(n), o = all.team[s] === all.team[r.s] ? 0 : 2; x[o]++; x[o + 1] += r.won; }
  let top = [...m].sort((a, b) => b[1][0] + b[1][2] - a[1][0] - a[1][2]).slice(0, 10); if (rival !== null) top = [[rival, m.get(rival) ?? [0, 0, 0, 0]], ...top.filter((x) => x[0] !== rival)];
  const T = $('mates'); T.replaceChildren(); const h = add(T, 'tr'); for (const x of ['Player', 'Games together', 'Won together', 'Games against', 'Won against']) add(h, 'th', { textContent: x });
  for (const [n, x] of top) { const r = add(T, 'tr'); person(add(r, 'td'), n); for (const v of [say(x[0]), percent(x[1], x[0]), say(x[2]), percent(x[3], x[2])]) add(r, 'td', { textContent: v }); }
}
chooser($('askother'), $('othername'), $('otherlist'), $('saidother'), (n) => { if (n === me) { $('saidother').textContent = 'That is the same player.'; return; } rival = n; $('saidother').textContent = `${called(n)} is in the first line.`; mates(filtered()); });
/* the numbers of the others in a game: the same side, then the other side */
const others = ({ i, s }) => [true, false].map((same) => { const list = []; for (let k = all.first[i]; k < all.first[i + 1]; k++) if (k !== s && (all.team[k] === all.team[s]) === same) list.push(all.number[k]); return list; });
function table2(list) {
  const o = $('order').value, val = { new: (r) => all.month[r.i], old: (r) => -all.month[r.i], captures: (r) => all.captures[r.s], returns: (r) => all.returns[r.s], hold: (r) => all.hold[r.s] }[o]; const sorted = [...list].sort((a, b) => val(b) - val(a) || a.i - b.i);
  const T = $('games'); T.replaceChildren(); const h = add(T, 'tr'); for (const x of ['', 'Month', 'Map', 'Result', 'Score', 'Length', 'Captures', 'Returns', 'Hold', 'Pops', 'Played with', 'Played against']) add(h, 'th', { textContent: x });
  for (const r of sorted.slice(0, shown)) {
    const { i, s } = r, own = all.team[s] === 1, tr = add(T, 'tr');
    const first = add(tr, 'td'); add(first, 'button', { textContent: 'Watch', onclick: () => { history.pushState(null, '', address(called(me), all.game[i])); show(entry(i), all.map[i]); $('watch').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); } });
    if (replays.has(all.game[i])) add(first, 'a', { textContent: 'Watch the balls roll', href: viewer(all.game[i]), className: 'roll' });
    for (const v of [month(all.month[i]), front.maps[all.map[i]][0], r.won ? 'Won' : 'Lost', own ? `${all.red[i]}:${all.blue[i]}` : `${all.blue[i]}:${all.red[i]}`, clock(all.length[i] / 10), all.captures[s], all.returns[s], `${Math.round(all.hold[s] / 10)} s`, all.pops[s]]) add(tr, 'td', { textContent: v });
    for (const side of others(r)) { const td = add(tr, 'td', { className: 'group' }); side.forEach((n, k) => { if (k) td.append(', '); person(td, n); }); }
  }
  $('more').hidden = sorted.length <= shown;
}
$('more').onclick = () => { shown += 100; table2(filtered()); }; $('order').onchange = () => table2(filtered()); $('fmap').onchange = $('fmonth').onchange = $('measure').onchange = mine;
$('csv').onclick = () => {
  const q = (x) => (/[",\n]/.test(x) ? `"${x.replaceAll('"', '""')}"` : x), out = ['game,month,map,map_name,length,team,score_own,score_other,won,captures,grabs,returns,tags,pops,hold,player,played_with,played_against'];
  for (const r of filtered()) { const { i, s } = r, own = all.team[s] === 1, m = front.maps[all.map[i]]; out.push([all.game[i], front.months[all.month[i]], m[1] ?? '', q(m[0]), all.length[i] / 10, own ? 'red' : 'blue', own ? all.red[i] : all.blue[i], own ? all.blue[i] : all.red[i], +r.won, all.captures[s], all.grabs[s], all.returns[s], all.tags[s], all.pops[s], all.hold[s] / 10, q(called(me)), ...others(r).map((x) => q(x.map(called).join('; ')))].join()); }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([out.join('\n') + '\n'], { type: 'text/csv' })), download: `${called(me).replace(/[^\p{L}\p{N}]+/gu, '-')}-ranked-games.csv` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
/* the key for being left out: strip.py in tools/ makes the same one */
$('showkey').onclick = async () => {
  const n = me, E = new TextEncoder(); $('showkey').hidden = true; $('key').textContent = 'One moment.';
  try {
    const k = await crypto.subtle.importKey('raw', E.encode(plain(called(n))), 'PBKDF2', false, ['deriveBits']), bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: E.encode('ranked-games 2026'), iterations: 600000 }, k, 96);
    if (n === me) $('key').textContent = [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, '0')).join('');
  } catch { if (n === me) { $('key').textContent = 'The key could not be made. Please try again.'; $('showkey').hidden = false; } }
};

/* ---------- the address: ?player=<name>&game=<number> ---------- */
async function route(first) {
  const q = new URLSearchParams(location.search), name = q.get('player'), id = Number(q.get('game')), p = name && byName.get(plain(name));
  const open = p ? (p[0] === me ? null : openPlayer(p[0], !id)) : (me !== null || !first ? closePlayer() : null);
  if (name && !p) { $('said').textContent = 'No player with this name is in the files.'; $('mine').scrollIntoView(); }
  if (id) { if (game?.id !== id) await openGame(id); } else if (first) pick(true);
  await open;
}
addEventListener('popstate', () => route(false)); route(true);
document.body.dataset.ready = 1;
