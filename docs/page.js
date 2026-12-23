const $ = (id) => document.getElementById(id), [front, people, rated] = await Promise.all(['front', 'names', 'ratings'].map(async (f) => { const r = await fetch(`data/${f}.json`); return r.ok ? r.json() : null; }));   // people: [number, name, complete games, those with two flags]
const add = (to, tag, more = {}) => to.appendChild(Object.assign(document.createElement(tag), more));
const say = (n, d = 0) => Number(n).toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d });
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const percent = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : 'none');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (m) => MONTHS[+m.slice(5, 7) - 1], month = (i) => monthName(front.months[i]), dayName = (d) => `${+d.slice(8)} ${monthName(d)} ${d.slice(0, 4)}`, days = (a, b) => (a === b ? dayName(a) : a.slice(0, 4) === b.slice(0, 4) ? `${+a.slice(8)} ${monthName(a)} to ${dayName(b)}` : `${dayName(a)} to ${dayName(b)}`), one = (n, what) => `${say(n)} ${what}${n === 1 ? '' : 's'}`;
const load = async (file) => {
  const r = await fetch(file); if (!r.ok) throw new Error(file);
  const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2);
  return h[0] === 31 && h[1] === 139 ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b;
};
const plain = (name) => name.normalize('NFC').trim().toLowerCase(), fold = (name) => name.normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase();
const ratedOf = new Map((rated?.players ?? []).map((p) => [p[0], p])); { const had = new Set(people.map((p) => p[0])); for (const p of ratedOf.values()) if (!had.has(p[0])) people.push([p[0], p[1], 0, 0]); }   // players who are only in the replays
const nameOf = new Map(people.map((p) => [p[0], p[1]])), byName = new Map(people.map((p) => [plain(p[1]), p]));
const called = (n) => nameOf.get(n) ?? (n === 0 ? 'Left out' : 'Some Ball');   // 0 asked to be left out; the others had no registered name
/* the choice at the top and on a player's page: kind of flag, season, month. It stands in the address */
const F = { kind: '', season: '', month: '' }, KINDS = { ctf: 'capture the flag', nf: 'neutral flag', unknown: 'kind of flag not known' }, kindOf = (m) => front.maps[m][2] ?? 'unknown', kinds = ['ctf', 'nf', ...(front.sums.unknown ? ['unknown'] : [])];
const address = (player, id) => { const q = new URLSearchParams(); if (player) q.set('player', player); for (const k in F) if (F[k]) q.set(k, F[k]); if (id) q.set('game', id); return `${location.pathname}${q.size ? `?${q}` : ''}`; };
/* a player's name as a link to that player's page, or plain text when there is none */
function person(to, n) {
  if (!nameOf.has(n)) return add(to, 'span', { textContent: called(n), className: 'nobody' });
  return add(to, 'a', { textContent: called(n), href: address(called(n)), onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; e.preventDefault(); history.pushState(null, '', address(called(n))); openPlayer(n); } });
}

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
  game = { ev, holds, team, order, row, numbers, length, m, id, j, when }; spoken = null; if (![...$('map').options].some((o) => +o.value === m)) add($('map'), 'option', { value: m, textContent: front.maps[m][0] }); $('map').value = m; t = 0; playing = !calm; $('play').textContent = playing ? 'Pause' : 'Play';
  $('which').textContent = `${front.maps[m][0]}, ${KINDS[kindOf(m)]}, ${month(when)}`; $('line').setAttribute('aria-label', `Time line of a game on ${front.maps[m][0]}, red ${red}, blue ${blue}`); labels(); paint(); rolls(id);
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
const wide = () => !F.season && !F.month;   // no season and no month chosen: front.json is enough
async function pick(first) {
  const m = +$('map').value; if (!wide()) {
    const now = ++ask; try { await table(); } catch { if (now === ask) $('now').textContent = 'The games could not be loaded. Please try again.'; return; } if (now !== ask) return;
    const list = []; for (let i = 0; i < all.n; i++) if (all.map[i] === m && fits(i)) list.push(i); if (!list.length) return; const i = list[Math.floor(Math.random() * list.length)];
    if (first !== true) history.replaceState(null, '', address(nameOf.get(me), all.game[i])); return show(entry(i), m);
  }
  const p = front.pick[m], c = p[(turn[m] = ((turn[m] ?? Math.floor(Math.random() * p.length)) + 1) % p.length)]; if (first !== true) history.replaceState(null, '', address(nameOf.get(me), c[6])); return show(example(c), m);
}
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
const seasonText = (n) => { const x = rated?.seasons.find((q) => q[0] === n); return `Season ${n}${x ? `, ${days(x[1], x[2])}` : ''}`; };
const fits = (i) => (!F.kind || kindOf(all.map[i]) === F.kind) && (!F.month || front.months[all.month[i]] === F.month) && (!F.season || String(all.season[i] || 'unknown') === F.season);
/* the sums of the chosen games: from front.json, or counted when a season or a month is chosen */
async function sums() {
  const per = new Map(), caps = (m) => per.get(m) ?? per.set(m, [0, 0]).get(m);
  if (wide()) { for (const m of maps) if (!F.kind || kindOf(m) === F.kind) per.set(m, [front.maps[m][3], front.maps[m][4]]); return [front.sums[F.kind || 'all'], per]; }
  await table(); const t = { games: 0, grabs: 0, scored: 0, under_two_seconds: 0, longest_lost: 0, behind_two_and_won: 0, first_wins: 0, overtime: 0 };
  for (let i = 0; i < all.n; i++) if (fits(i)) { const c = caps(all.map[i]), w = all.marks[i]; c[0]++; c[1] += all.red[i] + all.blue[i]; t.games++; t.grabs += all.fgrabs[i]; t.scored += all.scored[i]; t.under_two_seconds += all.short[i]; t.longest_lost = Math.max(t.longest_lost, all.lost[i]); t.behind_two_and_won += w & 1; t.first_wins += (w >> 1) & 1; t.overtime += (w >> 2) & 1; }
  return [t, per];
}
const chosen = () => [F.kind && KINDS[F.kind], F.season && (F.season === 'unknown' ? 'season not known' : `season ${F.season}`), F.month && monthName(F.month)].filter(Boolean).join(', ');
let filling = 0;
/* the first part of the page for the choice: how many games, the list of maps, what the games say */
async function top() {
  const now = ++filling, box = $('facts'); let S, per; try { [S, per] = await sums(); } catch { if (now === filling) $('count').textContent = 'The games could not be loaded. Please try again.'; return false; } if (now !== filling) return false;
  $('count').textContent = S.games ? `${one(S.games, 'real game')}${chosen() ? `: ${chosen()}` : ''}${F.month || F.season ? '' : `, ${month(0)} to ${month(front.months.length - 1)} 2026`}. Pick a map and watch one.` : `There is no game to watch for this choice: ${chosen()}. The game below is another one.`;
  const list = [...per].sort((a, b) => b[1][0] - a[1][0]), was = $('map').options.length ? +$('map').value : -1; $('map').disabled = $('other').disabled = !list.length;
  if (list.length) { $('map').replaceChildren(); for (const [m, x] of list) add($('map'), 'option', { value: m, textContent: `${front.maps[m][0]} (${one(x[0], 'game')})` }); if (per.has(was)) $('map').value = was; }
  box.replaceChildren(); $('said2').textContent = S.games ? (chosen() ? `Counted over ${one(S.games, 'game')}: ${chosen()}.` : `Counted over all ${say(S.games)} complete games.`) : 'No game fits this choice.'; if (F.season) $('said2').textContent += F.season === 'unknown' ? ' No replay tells the season of these.' : ' The dates of a season are those of its first and last game that we hold.'; if (!S.games) return true;
  fact(box, percent(S.scored, S.grabs), 'of all grabs end in a capture.');
  fact(box, percent(S.under_two_seconds, S.grabs), 'of all grabs are over within two seconds.');
  fact(box, clock(S.longest_lost / 60), 'is the longest anyone held a flag and still did not score.');
  fact(box, percent(S.first_wins, S.games), 'of games go to the team with the first capture.');
  fact(box, percent(S.behind_two_and_won, S.games), 'of games are won by a team that was two or more behind.');
  fact(box, percent(S.overtime, S.games), 'of games go past eight minutes.');
  const least = wide() ? 500 : 50, often = list.filter((x) => x[1][0] >= least).map(([m, x]) => [front.maps[m][0], x[1] / x[0]]).sort((a, b) => b[1] - a[1]);
  if (often.length > 1) fact(box, say(often[0][1], 1), `captures a game on ${often[0][0]}, the most of any map with ${least} games. ${often.at(-1)[0]} has the fewest: ${say(often.at(-1)[1], 1)}.`);
  return true;
}
/* the same three choices stand at the top and on a player's page */
const seasons = [...(rated?.seasons ?? [])].reverse().map((x) => [String(x[0]), `${seasonText(x[0])}${x[4] !== 0 ? '' : x[5] ? ' (ratings only)' : ' (no games here yet)'}`]), monthsAll = [...new Set([...front.months, ...(rated ? [rated.first.slice(0, 7), rated.last.slice(0, 7)] : [])])].sort();
for (const box of document.querySelectorAll('.choice')) {
  const b = add(box, 'div', { className: 'switch' }); b.setAttribute('role', 'group'); b.setAttribute('aria-label', 'Kind of flag');
  for (const [k, text] of [['', 'All games'], ...kinds.map((k) => [k, KINDS[k][0].toUpperCase() + KINDS[k].slice(1)])]) { const x = add(b, 'button', { type: 'button', textContent: text, onclick: () => choose({ kind: k }) }); x.dataset.kind = k; }
  for (const [k, title, list] of [['season', 'Season', [['', 'All seasons'], ...seasons, ...(!rated || rated.no_season ? [['unknown', 'Season not known']] : [])]], ['month', 'Month', [['', 'All months'], ...monthsAll.map((m) => [m, `${monthName(m)}${front.months.includes(m) ? '' : ' (ratings only)'}`])]]]) {
    const x = add(add(box, 'label', { textContent: title }), 'select', { onchange: (e) => choose({ [k]: e.target.value }) }); x.dataset.choice = k; for (const [v, text] of list) add(x, 'option', { value: v, textContent: text });
  }
}
function controls() { for (const x of document.querySelectorAll('[data-kind]')) x.setAttribute('aria-pressed', String(x.dataset.kind === F.kind)); for (const x of document.querySelectorAll('[data-choice]')) x.value = F[x.dataset.choice]; }
const shownFits = () => game && (!F.kind || kindOf(game.m) === F.kind) && (wide() || (all && fits(game.j)));
async function choose(change) { Object.assign(F, change); history.pushState(null, '', address(nameOf.get(me))); await apply(); }
async function apply(first) {
  controls(); if (me !== null && !$('me').hidden) mine(); const ok = await top(); if (ok && !first && !$('map').disabled && !shownFits()) await pick(true);
}

/* ---------- find a player ---------- */
let all = null, loading = null, shown = 50, rows = [], rival = null, asked = 0, replays = new Set();
async function table() { try { return (all = await (loading ??= read())); } catch (e) { loading = null; throw e; } }
async function read() {
  const [b, seasonOf] = await Promise.all([load('data/games.bin.gz'), load('data/season.gz').catch(() => null)]), v = new DataView(b), n = v.getUint32(0, true), s = v.getUint32(4, true); let p = 8;
  const take = (T, k) => { const a = new T(b.slice(p, p + k * T.BYTES_PER_ELEMENT)); p += k * T.BYTES_PER_ELEMENT; return a; };
  const d = { n, game: take(Uint32Array, n), length: take(Uint16Array, n), map: take(Uint16Array, n), month: take(Uint8Array, n), red: take(Uint8Array, n), blue: take(Uint8Array, n), seats: take(Uint8Array, n) };
  Object.assign(d, { number: take(Uint32Array, s), hold: take(Uint16Array, s) }); for (const k of ['team', 'captures', 'grabs', 'pops', 'returns', 'tags']) d[k] = take(Uint8Array, s);
  for (const k of ['fgrabs', 'short', 'lost']) d[k] = take(Uint16Array, n); d.scored = take(Uint8Array, n); d.marks = take(Uint8Array, n); d.season = seasonOf?.byteLength === n ? new Uint8Array(seasonOf) : new Uint8Array(n);   // small sums of each game; season 0: not known
  d.first = new Uint32Array(n + 1); for (let i = 0; i < n; i++) d.first[i + 1] = d.first[i] + d.seats[i]; return d;
}
/* every name with the typed letters: names that begin with them first, then by how many games they played */
function played(p) { if (wide()) return F.kind === 'ctf' ? p[3] : F.kind === 'nf' && !front.sums.unknown ? p[2] - p[3] : p[2]; if (!all) return null; if (played.of !== `${F.kind} ${F.season} ${F.month}`) { played.of = `${F.kind} ${F.season} ${F.month}`; played.n = new Map(); for (let i = 0; i < all.n; i++) if (fits(i)) for (let s = all.first[i]; s < all.first[i + 1]; s++) played.n.set(all.number[s], (played.n.get(all.number[s]) ?? 0) + 1); } return played.n.get(p[0]) ?? 0; }
function fitting(text) { const q = fold(text); if (!q) return []; const at = (p) => { const n = fold(p[1]); return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3; }; return people.map((p) => [at(p), p]).filter((x) => x[0] < 3).sort((a, b) => a[0] - b[0] || (played(b[1]) ?? b[1][2]) - (played(a[1]) ?? a[1][2])).map((x) => x[1]); }
function chooser(form, input, list, said, use) {
  let on = -1, open = []; const close = () => { list.hidden = true; on = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const take = (p) => { input.value = p[1]; said.textContent = ''; close(); use(p[0]); };
  const mark = () => { [...list.children].forEach((x, i) => { x.setAttribute('aria-selected', i === on); if (i === on) { input.setAttribute('aria-activedescendant', x.id); x.scrollIntoView({ block: 'nearest' }); } }); if (on < 0) input.removeAttribute('aria-activedescendant'); };
  const suggest = () => {
    open = fitting(input.value).slice(0, 30); list.replaceChildren(); on = -1;
    open.forEach((p, i) => { const x = add(list, 'li', { id: `${list.id}${i}`, onmousedown: (e) => e.preventDefault(), onclick: () => take(p) }); x.setAttribute('role', 'option'); add(x, 'span', { textContent: p[1] }); add(x, 'small', { textContent: played(p) === null ? '' : p[2] ? one(played(p), 'game') : 'ratings only' }); });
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
  if (!rows.length && !ratedOf.has(n)) { $('said').textContent = `${name} is in the files, but in no complete game.`; return; }
  $('said').textContent = ''; $('who').textContent = name; $('sum').textContent = `${rows.length ? one(rows.length, 'complete game') : 'No complete game in the files that end in November, only ratings'}. Number ${n} in the files.`; $('counted').hidden = !rows.length;
  const fill = (el, first, list) => { el.replaceChildren(); add(el, 'option', { value: '', textContent: first }); for (const [v, x] of list) add(el, 'option', { value: v, textContent: x }); };
  fill($('fmap'), 'All maps', maps.filter((m) => rows.some((r) => all.map[r.i] === m)).map((m) => [m, front.maps[m][0]]));
  points = []; mark = null; const got = ratedOf.has(n) ? fetch(`data/rating/${n}.json`).then((r) => (r.ok ? r.json() : Promise.reject())) : Promise.resolve([]);
  $('me').hidden = false; $('ratingsaid').textContent = ratedOf.has(n) ? 'Loading the ratings.' : ''; mine();
  got.then((x) => { if (now === asked) { points = x; gains = new Map(x.map((r) => [r[0], r[5] - r[4]])); rating(); if (rows.length) table2(filtered()); } }, () => { if (now === asked) $('ratingsaid').textContent = 'The ratings could not be loaded. Please try again.'; });
  replaysOf(name).then((x) => { if (now === asked && x.size) { replays = x; if (rows.length) table2(filtered()); point(); } });
}
const MEASURE = { won: ['Games won', (r) => (r.won ? 100 : 0), '%'], captures: ['Captures a game', (r) => all.captures[r.s]], returns: ['Returns a game', (r) => all.returns[r.s]], hold: ['Hold a game, in seconds', (r) => all.hold[r.s] / 10], pops: ['Pops a game', (r) => all.pops[r.s]] };
for (const k in MEASURE) add($('measure'), 'option', { value: k, textContent: MEASURE[k][0] });
const mean = (list, k) => list.reduce((a, r) => a + MEASURE[k][1](r), 0) / list.length;
const filtered = () => rows.filter((r) => fits(r.i) && ($('fmap').value === '' || all.map[r.i] === +$('fmap').value));
function bars(to, list) { to.replaceChildren(); const top = Math.max(...list.map((x) => x[1]), 1e-9); for (const [name, v, text] of list) { const r = add(to, 'div', { className: 'row' }); add(r, 'span', { textContent: name }); add(add(r, 'div', { className: 'bar' }), 'i').style.width = `${(100 * v) / top}%`; add(r, 'span', { textContent: text }); } }
const group = (list, by) => { const m = new Map(); for (const r of list) { const k = by(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
function mine() {
  rating(); if (!rows.length) return; const list = filtered(), box = $('totals'); shown = 50; box.replaceChildren(); $('csv').disabled = !list.length;
  for (const id of ['months', 'mymaps', 'mates', 'games']) $(id).replaceChildren(); $('best').textContent = ''; $('more').hidden = true;
  if (!list.length) { box.textContent = `No complete game of this player fits this choice${chosen() ? `: ${chosen()}` : ''}${$('fmap').value === '' ? '' : `, on ${front.maps[$('fmap').value][0]}`}.`; return; }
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
  const T = $('games'); T.replaceChildren(); const h = add(T, 'tr'); for (const x of ['', 'Month', 'Map', 'Flag', 'Result', 'Score', 'Length', 'Captures', 'Returns', 'Hold', 'Pops', ...(gains.size ? ['Rating'] : []), 'Played with', 'Played against']) add(h, 'th', { textContent: x });
  for (const r of sorted.slice(0, shown)) {
    const { i, s } = r, own = all.team[s] === 1, tr = add(T, 'tr');
    const first = add(tr, 'td'); add(first, 'button', { textContent: 'Watch', onclick: () => { history.pushState(null, '', address(called(me), all.game[i])); show(entry(i), all.map[i]); $('watch').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); } });
    if (replays.has(all.game[i])) add(first, 'a', { textContent: 'Watch the balls roll', href: viewer(all.game[i]), className: 'roll' });
    for (const v of [month(all.month[i]), front.maps[all.map[i]][0], { ctf: 'Capture', nf: 'Neutral' }[kindOf(all.map[i])] ?? 'Not known', r.won ? 'Won' : 'Lost', own ? `${all.red[i]}:${all.blue[i]}` : `${all.blue[i]}:${all.red[i]}`, clock(all.length[i] / 10), all.captures[s], all.returns[s], `${Math.round(all.hold[s] / 10)} s`, all.pops[s], ...(gains.size ? [gains.has(all.game[i]) ? signed(gains.get(all.game[i])) : ''] : [])]) add(tr, 'td', { textContent: v });
    for (const side of others(r)) { const td = add(tr, 'td', { className: 'group' }); side.forEach((n, k) => { if (k) td.append(', '); person(td, n); }); }
  }
  $('more').hidden = sorted.length <= shown;
}
$('more').onclick = () => { shown += 100; table2(filtered()); }; $('order').onchange = () => table2(filtered()); $('fmap').onchange = $('measure').onchange = mine;
$('csv').onclick = () => {
  const q = (x) => (/[",\n]/.test(x) ? `"${x.replaceAll('"', '""')}"` : x), out = ['game,month,season,mode,map,map_name,length,team,score_own,score_other,won,captures,grabs,returns,tags,pops,hold,player,played_with,played_against'];
  for (const r of filtered()) { const { i, s } = r, own = all.team[s] === 1, m = front.maps[all.map[i]]; out.push([all.game[i], front.months[all.month[i]], all.season[i] || '', m[2] ?? '', m[1] ?? '', q(m[0]), all.length[i] / 10, own ? 'red' : 'blue', own ? all.red[i] : all.blue[i], own ? all.blue[i] : all.red[i], +r.won, all.captures[s], all.grabs[s], all.returns[s], all.tags[s], all.pops[s], all.hold[s] / 10, q(called(me)), ...others(r).map((x) => q(x.map(called).join('; ')))].join()); }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([out.join('\n') + '\n'], { type: 'text/csv' })), download: `${called(me).replace(/[^\p{L}\p{N}]+/gu, '-')}-ranked-games.csv` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
/* ---------- the rating over time ---------- */
/* points: [game, day, 0 two flags or 1 neutral flag, season, before, after, declared void, map, own score, other score, tier, part of the tier], oldest first */
let ready;   // set.json of the public replay set: how many replays are ready
let points = [], gains = new Map(), curve = [], mark = null, side = 0, places = [];
const tint = (d) => (d > 0 ? '#7fe0a3' : d < 0 ? '#ff9a8a' : '#a9b4bc'), signed = (v) => `${v < 0 ? '\u2212' : '+'}${say(Math.abs(v), 2)}`, LINE = ['ctf', 'nf'];
const inTime = (r) => (!F.month || r[1].startsWith(F.month)) && (!F.season || String(r[3] ?? 'unknown') === F.season);
for (const b of $('ratingkind').children) b.onclick = () => { side = +b.dataset.line; mark = null; if (F.kind && F.kind !== LINE[side]) choose({ kind: LINE[side] }); else rating(); };
function rating() {
  if (me === null) return; const known = points.filter(inTime), box = $('ratingfacts'); $('rating').hidden = !points.length || F.kind === 'unknown';
  if (!rated) { $('ratingsaid').textContent = 'The ratings are not here yet.'; return; }
  if (ready === undefined) { ready = null; fetch('../ranked-replays/set.json').then((r) => (r.ok ? r.json() : null)).then((x) => { if (x?.games && x.total) { ready = x; rating(); } }).catch(() => {}); }
  const reach = `It grows with each set of replays: ${ready ? `${say(ready.games)} of ${say(ready.total)} games are ready so far (${days(ready.first, ready.last)})` : `${one(rated.games, 'game')} so far (${days(rated.first, rated.last)})`}.${ready && ready.games > rated.games ? ` The ratings of ${say(rated.games)} of them are in.` : ''}`;
  if (!ratedOf.has(me)) { $('ratingsaid').textContent = `${called(me)} is in none of the rated games yet. ${reach.replace('It grows', 'The ratings grow')}`; return; }
  if (!points.length) return;
  if (LINE.includes(F.kind)) side = LINE.indexOf(F.kind); else if (!known.some((r) => r[2] === side)) side = known.some((r) => r[2] === 1 - side) ? 1 - side : side;
  for (const b of $('ratingkind').children) b.setAttribute('aria-pressed', String(+b.dataset.line === side));
  curve = known.filter((r) => r[2] === side); mark = curve.length ? Math.min(mark ?? curve.length - 1, curve.length - 1) : null;
  $('ratingsaid').textContent = `${curve.length ? `This line holds ${one(curve.length, 'game')} with ${side ? 'a neutral flag' : 'two flags'}.` : `No rated game with ${side ? 'a neutral flag' : 'two flags'} in this choice.`} ${curve.length ? reach : reach.replace('It grows', 'The ratings grow')}`;
  box.replaceChildren(); $('curve').hidden = !curve.length;
  if (curve.length) {
    const after = curve.map((r) => r[5]), won = curve.reduce((a, r) => a + r[5] - r[4], 0), hi = after.indexOf(Math.max(...after)), lo = after.indexOf(Math.min(...after));
    fact(box, say(after.at(-1), 0), `after the last game, ${dayName(curve.at(-1)[1])}`); fact(box, signed(won), `${won < 0 ? 'lost' : 'gained'} over ${curve.length === 1 ? 'this game' : `these ${say(curve.length)} games`}`);
    fact(box, say(after[hi], 0), `best, ${dayName(curve[hi][1])}`); fact(box, say(after[lo], 0), `lowest, ${dayName(curve[lo][1])}`);
  }
  draw(); point();
}
const NS = 'http://www.w3.org/2000/svg', svg = (to, tag, at, text) => { const x = to.appendChild(document.createElementNS(NS, tag)); for (const k in at) x.setAttribute(k, at[k]); if (text !== undefined) x.textContent = text; return x; };
const gapBefore = (i) => i > 0 && Math.abs(curve[i][4] - curve[i - 1][5]) > 0.011, tri = (x, y, d, z, up = d > 0) => d === 0 ? `M${x - z * 0.8} ${y - z * 0.8}h${1.6 * z}v${1.6 * z}h${-1.6 * z}z` : `M${x - z} ${y + (up ? z : -z) * 0.85}h${2 * z}L${x} ${y - (up ? z : -z) * 0.95}z`;
/* the line begins with the rating before the first game; every game has the same width */
function draw() {
  const box = $('curve'), w = box.clientWidth, h = 320; box.replaceChildren(); $('gapsign').hidden = true; $('evensign').hidden = !curve.some((r) => r[4] === r[5]); if (!curve.length || !w) return;
  const g = svg(box, 'svg', { viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true' }), all = [curve[0][4], ...curve.map((r) => r[5])], lo = Math.min(...all), hi = Math.max(...all), room = Math.max(10, (hi - lo) * 0.16);
  const L = 48, R = w - 22, T = 34, B = h - 34, X = (i) => L + ((i + 1) / curve.length) * (R - L), Y = (v) => B - ((v - lo + room) / (hi - lo + 2 * room)) * (B - T), step = [5, 10, 20, 50, 100, 200, 500].find((x) => (hi - lo + 2 * room) / x <= 5) ?? 1000;
  for (let v = Math.ceil((lo - room) / step) * step; v <= hi + room; v += step) { svg(g, 'path', { d: `M${L} ${Y(v)}H${R}`, stroke: '#2b343c' }); svg(g, 'text', { x: L - 8, y: Y(v) + 5, 'text-anchor': 'end' }, v); }
  let free = L;   // season borders, each named when there is room
  curve.forEach((r, i) => { if (i && r[3] === curve[i - 1][3]) return; const x = i ? (X(i - 1) + X(i)) / 2 : L; if (i) svg(g, 'path', { d: `M${x} ${T - 24}V${B}`, stroke: '#a9b4bc', 'stroke-dasharray': '2 5', 'stroke-width': 1.5 }); if (x + 6 >= free) { svg(g, 'text', { x: x + (i ? 6 : 0), y: 18 }, r[3] ? `Season ${r[3]}` : 'Season not known'); free = x + 84; } });
  let solid = `M${L} ${Y(all[0])}`, gap = ''; curve.forEach((r, i) => { const y = Y(r[5]); if (gapBefore(i)) { gap += `M${X(i - 1)} ${Y(curve[i - 1][5])}L${X(i)} ${y}`; solid += `M${X(i)} ${y}`; } else solid += `L${X(i)} ${y}`; });
  svg(g, 'path', { d: solid, fill: 'none', stroke: '#f2b84b', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }); if (gap) { $('gapsign').hidden = false; svg(g, 'path', { d: gap, fill: 'none', stroke: '#f2b84b', 'stroke-width': 2, 'stroke-dasharray': '6 5' }); }
  if ((R - L) / curve.length >= 13) curve.forEach((r, i) => svg(g, 'path', { d: tri(X(i), Y(r[5]), r[5] - r[4], 5), fill: tint(r[5] - r[4]) }));
  const after = all.slice(1); for (const [word, v, up] of [['Best', Math.max(...after), 1], ['Lowest', Math.min(...after), 0]]) { const i = after.indexOf(v), x = X(i); if (!up && v === Math.max(...after)) continue; svg(g, 'circle', { cx: x, cy: Y(v), r: 9, fill: 'none', stroke: '#eef2f4', 'stroke-width': 1.5 }); svg(g, 'text', { class: 'strong', x: Math.max(L + 40, Math.min(R - 40, x)), y: Y(v) + (up ? -15 : 25), 'text-anchor': 'middle' }, `${word} ${say(v, 0)}`); }
  const a = curve[0][1], b = curve.at(-1)[1]; svg(g, 'text', { x: L, y: h - 10 }, dayName(a)); if (a !== b) svg(g, 'text', { x: R, y: h - 10, 'text-anchor': 'end' }, dayName(b));
  places = [X, Y, svg(g, 'path', { stroke: '#fff', 'stroke-width': 1.5 }), svg(g, 'path', { stroke: '#fff', 'stroke-width': 2, 'stroke-linejoin': 'round' }), T, B, L, R];
}
function point() {
  $('ratingroll').hidden = true; if (mark === null || !curve[mark] || !places.length) { $('reading').textContent = ''; return; }
  const r = curve[mark], d = r[5] - r[4], [X, Y, line, dot, T, B] = places, x = X(mark); line.setAttribute('d', `M${x} ${T}V${B}`); dot.setAttribute('d', tri(x, Y(r[5]), d, 8)); dot.setAttribute('fill', tint(d));
  const p = $('reading'); p.replaceChildren(); add(p, 'b', { textContent: d ? `${signed(d)} ` : 'No change ' }); p.append(`${d ? `from ${say(r[4], 2)} to ${say(r[5], 2)}` : `at ${say(r[5], 2)}`}. ${dayName(r[1])}, ${rated.maps[r[7]]}, ${r[6] ? 'declared void' : r[8] > r[9] ? 'won' : r[8] < r[9] ? 'lost' : 'level'} ${r[8]}:${r[9]}. Game ${say(mark + 1)} of ${say(curve.length)} in this line.`);
  const c = $('curve'); for (const [k, v] of [['min', 1], ['max', curve.length], ['now', mark + 1], ['text', p.textContent]]) c.setAttribute(`aria-value${k}`, v);
  if (replays.has(r[0])) { $('ratingroll').href = viewer(r[0]); $('ratingroll').hidden = false; }
}
const at = (e) => { if (!curve.length || !places.length) return; const [, , , , , , L, R] = places, x = e.clientX - $('curve').getBoundingClientRect().left; mark = Math.max(0, Math.min(curve.length - 1, Math.round(((x - L) / (R - L)) * curve.length) - 1)); point(); };
$('curve').onpointermove = $('curve').onpointerdown = at;
$('curve').onkeydown = (e) => { const to = { ArrowLeft: mark - 1, ArrowDown: mark - 1, ArrowRight: mark + 1, ArrowUp: mark + 1, PageDown: mark - 20, PageUp: mark + 20, Home: 0, End: curve.length - 1 }[e.key]; if (to === undefined || mark === null) return; e.preventDefault(); mark = Math.max(0, Math.min(curve.length - 1, to)); point(); };
let wideAs = 0; new ResizeObserver(() => { const w = $('curve').clientWidth; if (w && w !== wideAs) { wideAs = w; draw(); point(); } }).observe($('curve'));

/* the key for being left out: strip.py in tools/ makes the same one */
$('showkey').onclick = async () => {
  const n = me, E = new TextEncoder(); $('showkey').hidden = true; $('key').textContent = 'One moment.';
  try {
    const k = await crypto.subtle.importKey('raw', E.encode(plain(called(n))), 'PBKDF2', false, ['deriveBits']), bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: E.encode('ranked-games 2026'), iterations: 600000 }, k, 96);
    if (n === me) $('key').textContent = [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, '0')).join('');
  } catch { if (n === me) { $('key').textContent = 'The key could not be made. Please try again.'; $('showkey').hidden = false; } }
};

/* ---------- the address: ?player=<name>&kind=ctf|nf&season=<number>|unknown&month=<year-month>&game=<number> ---------- */
async function route(first) {
  const q = new URLSearchParams(location.search), name = q.get('player'), id = Number(q.get('game')), p = name && byName.get(plain(name)), was = JSON.stringify(F);
  F.kind = kinds.includes(q.get('kind')) ? q.get('kind') : ''; F.season = q.get('season') === 'unknown' || seasons.some((x) => x[0] === q.get('season')) ? q.get('season') : ''; F.month = monthsAll.includes(q.get('month')) ? q.get('month') : '';
  const changed = first || was !== JSON.stringify(F), ready = changed ? apply(true) : null;
  const open = p ? (p[0] === me ? null : openPlayer(p[0], !id)) : (me !== null || !first ? closePlayer() : null);
  if (name && !p) { $('said').textContent = 'No player with this name is in the files.'; $('mine').scrollIntoView(); }
  if (id) { if (game?.id !== id) await openGame(id); } else if (changed) { await ready; if ((first && $('map').options.length) || !shownFits()) { if ($('map').disabled) { if (first) { $('map').value = maps[0]; await show(example(front.pick[maps[0]][0]), maps[0]); } } else await pick(true); } }
  await open;
}
addEventListener('popstate', () => route(false)); route(true);
document.body.dataset.ready = 1;
