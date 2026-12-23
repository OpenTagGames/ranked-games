"""python3 tools/build.py <games.jsonl.gz> <keys.json> <maps.json> <names.json> [processes]
Step 2 of 2. Works on what tools/strip.py wrote. Writes data/ and docs/data/. Needs numpy and pyarrow.
Players whose key stands in tools/leftout.txt become number 0 without a name in every game."""
import collections, gzip, io, json, os, random, struct, sys
from multiprocessing import Pool
import numpy as np
import pyarrow as pa
import pyarrow.csv as pc
import pyarrow.parquet as pq
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import timeline
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KINDS = ['grab', 'capture', 'drop', 'pop', 'return', 'tag', 'power-up', 'guarding', 'button']
LINE = {'grab': 0, 'capture': 1, 'drop': 2, 'pop': 3, 'return': 4, 'tag': 5, 'power-up': 6}   # 7 = the player left
POWER = {1: 1, 2: 2, 4: 3, 8: 4}
PART = 5_000_000   # events in one file
BLOCK = 250        # games in one file of time lines
LEFT = {'capture', 'drop', 'quit', 'switch', 'end'}


def read(line):
    month, mp, length, finished, private, score, seats = json.loads(line)
    if private:
        return None
    events, table, caps, faults, gone, blocks = [], [], [0, 0], 0, [], 0
    for seat, (number, side, blob) in enumerate(seats, 1):
        try:
            log = timeline.player_events(blob, side, length)
        except Exception:
            faults, log = 1, []
        c, began, power = collections.Counter(), {}, {}
        joined, left, last = (0 if side else None), None, side

        def close(kind, t):
            if kind in began:
                i = began.pop(kind)
                events[i][5] = t - events[i][0]
                c[kind + ' time'] += t - events[i][0]
        for t, k, team, extra in log:
            blocks += k == 'block_on'
            if k in LEFT:
                close('grab', t)
            if k in ('quit', 'switch', 'end'):
                for x in ('guarding', 'button'):
                    close(x, t)
                for i in power.values():
                    events[i][5] = t - events[i][0]
                power.clear()
            if k == 'join':
                joined = t if joined is None else joined
                last, left = team, None
            elif k == 'switch':
                last = team
            elif k == 'quit':
                left = t
                gone.append((t, seat, team))
            if k in ('grab', 'capture', 'drop', 'pop', 'return', 'tag'):
                c[k] += 1
                events.append([t, seat, team, KINDS.index(k), 0, -1])
                if k == 'grab':
                    began['grab'] = len(events) - 1
                if k == 'capture' and team:
                    caps[team - 1] += 1
            elif k == 'powerup':
                c[k] += 1
                power[extra] = len(events)
                events.append([t, seat, team, 6, POWER[extra], -1])
            elif k == 'powerdown' and extra in power:
                i = power.pop(extra)
                events[i][5] = t - events[i][0]
            elif k in ('prevent_on', 'button_on'):
                x = 'guarding' if k == 'prevent_on' else 'button'
                began[x] = len(events)
                events.append([t, seat, team, KINDS.index(x), 0, -1])
            elif k in ('prevent_off', 'button_off'):
                close('guarding' if k == 'prevent_off' else 'button', t)
        table.append([seat, number, last, c['capture'], c['grab'], c['drop'], c['pop'], c['return'], c['tag'], c['powerup'],
                      c['grab time'], c['guarding time'], joined if joined is not None else -1, left if left is not None else -1])
    events.sort(key=lambda e: (e[0], e[1], e[3]))
    why = ('not finished' if not finished else 'ended in the first minute' if length < 3600 else 'level at the end' if score[0] == score[1]
           else 'captures do not fit the score' if caps != score or faults else '')
    return [month, mp, length, score, why, table, events, gone, blocks]


def text(table):
    b = io.BytesIO()
    pc.write_csv(table, b, pc.WriteOptions(include_header=False, quoting_style='none' if 'kind' in table.column_names else 'needed'))
    return (','.join(table.column_names) + '\n').encode() + b.getvalue()


def many(lines):
    return [read(x) for x in lines]


def main(source, keyfile, mapfile, namefile, procs=4):
    lines = gzip.open(source, 'rt').read().splitlines()
    with Pool(int(procs)) as pool:
        games = [g for part in pool.imap(many, [lines[i:i + 200] for i in range(0, len(lines), 200)]) for g in part]
    private = sum(g is None for g in games)
    games = [g for g in games if g]
    keys = json.load(open(keyfile))
    out_file = os.path.join(ROOT, 'tools', 'leftout.txt')
    out = {l.split('#')[0].strip() for l in open(out_file)} - {''}
    gone_numbers = {keys['keys'][k] for k in out if k in keys['keys']}
    present = {s[1] for g in games for s in g[5]}
    called = {int(n): name for n, name in json.load(open(namefile, encoding='utf-8')).items() if int(n) in present and int(n) not in gone_numbers}
    for g in games:
        for s in g[5]:
            if s[1] in gone_numbers:
                s[1] = 0
    names = json.load(open(mapfile))
    maps = sorted({g[1] for g in games})
    rows = collections.Counter(g[1] for g in games)
    why = collections.Counter(g[4] for g in games)
    for d in ('data', 'docs/data/lines'):
        os.makedirs(os.path.join(ROOT, d), exist_ok=True)
        for f in os.listdir(os.path.join(ROOT, d)):
            if f.endswith(('.gz', '.parquet', '.csv')):
                os.remove(os.path.join(ROOT, d, f))

    def save(table, name):
        pq.write_table(table, os.path.join(ROOT, 'data', name + '.parquet'), compression='zstd', compression_level=19,
                       use_dictionary=[c for c in table.column_names if c in ('kind', 'month', 'name', 'map_name', 'mode', 'complete', 'overtime')],
                       column_encoding={'game': 'DELTA_BINARY_PACKED', 'tick': 'DELTA_BINARY_PACKED'} if 'tick' in table.column_names else None)
        with open(os.path.join(ROOT, 'data', name + '.csv.gz'), 'wb') as f:
            f.write(gzip.compress(text(table), 9, mtime=0))

    col = lambda v, t: pa.array(v, type=t)
    n = len(games)
    first = [str(names[str(g[1])][0]) for g in games]
    sheet = pa.table({
        'game': col(range(1, n + 1), pa.int32()), 'month': [g[0] for g in games], 'map': col([names[str(g[1])][2] for g in games], pa.int32()), 'map_name': first,
        'mode': [names[str(g[1])][1] for g in games], 'length': col([round(g[2] / 60, 2) for g in games], pa.float64()),
        'score_red': col([g[3][0] for g in games], pa.int16()), 'score_blue': col([g[3][1] for g in games], pa.int16()),
        'overtime': col([int(g[2] > 28830) for g in games], pa.int8()), 'complete': col([int(not g[4]) for g in games], pa.int8())})
    save(sheet, 'games')
    P = [[i, *s] for i, g in enumerate(games, 1) for s in g[5]]
    P = np.array(P, np.int64)
    head = ['game', 'player', 'number', 'team', 'captures', 'grabs', 'drops', 'pops', 'returns', 'tags', 'power_ups', 'hold', 'guarding', 'joined', 'left']
    T = {h: P[:, i] for i, h in enumerate(head)}
    small = {h: pa.array(T[h].astype(np.int32)) for h in head[:11]}
    none = lambda a: pa.array(np.round(a / 60, 2), mask=a < 0)
    small = {**{h: small[h] for h in head[:3]}, 'name': pa.array([called.get(x) for x in T['number'].tolist()], pa.string()), **{h: small[h] for h in head[3:11]}}
    players = pa.table({**small, **{h: none(T[h]) for h in head[11:]}})
    save(players, 'players')
    E = np.array([[i, *e] for i, g in enumerate(games, 1) for e in g[6]], np.int32)
    ends = np.cumsum([len(g[6]) for g in games])
    kinds, at, part = pa.array(KINDS), 0, 1
    while at < len(E):
        # a game never lies in two files
        stop = int(ends[np.searchsorted(ends, min(at + PART, len(E)), 'right') - 1]) if at + PART < len(E) else len(E)
        e = E[at:stop]
        t = pa.table({'game': e[:, 0], 'tick': e[:, 1], 'player': e[:, 2].astype(np.int8), 'team': e[:, 3].astype(np.int8),
                      'kind': pa.DictionaryArray.from_arrays(pa.array(e[:, 4].astype(np.int8)), kinds).cast(pa.string()),
                      'which': pa.array(e[:, 5].astype(np.int8), mask=e[:, 5] == 0), 'lasted': pa.array(e[:, 6], mask=e[:, 6] < 0)})
        save(t, f'events-{part:02}')
        if part == 1:
            k = int(ends[2])
            open(os.path.join(ROOT, 'data', 'sample-events.csv'), 'wb').write(text(t.slice(0, k)))
            open(os.path.join(ROOT, 'data', 'sample-games.csv'), 'wb').write(text(sheet.slice(0, 3)))
            open(os.path.join(ROOT, 'data', 'sample-players.csv'), 'wb').write(text(players.slice(0, sum(len(g[5]) for g in games[:3]))))
        at, part = stop, part + 1
    page(games, names, called, maps)
    print(json.dumps({'games': n, 'private rooms left out': private, 'complete': why[''], 'not complete': {k: v for k, v in why.items() if k}, 'events': len(E),
          'kinds': {k: int((E[:, 4] == i).sum()) for i, k in enumerate(KINDS)}, 'blocking left out': sum(g[8] for g in games), 'seats': len(P), 'most seats': int(P[:, 1].max()), 'numbers': len(set(T['number'].tolist())),
          'with a name': len(called), 'left out on request': len(gone_numbers), 'maps': len(maps), 'maps without an id': [(names[str(m)][0], rows[m]) for m in maps if names[str(m)][2] is None],
          'modes': dict(collections.Counter(names[str(g[1])][1] for g in games)), 'months': dict(collections.Counter(g[0] for g in games)),
          'more than eight': sum(len(g[5]) > 8 for g in games), 'fewer than eight': sum(len(g[5]) < 8 for g in games)}, indent=1))


def page(games, names, called, maps):
    """docs/data: what the page loads. All numbers little-endian."""
    good = [(i, g) for i, g in enumerate(games, 1) if not g[4]]
    months = sorted({g[0] for _, g in good})
    where = {m: k for k, m in enumerate(m for m in maps if any(g[1] == m for _, g in good))}
    A = lambda v, t: np.array(v, dtype=t).tobytes()
    seats = [s for _, g in good for s in g[5]]
    b = b''.join([struct.pack('<II', len(good), len(seats)), A([i for i, _ in good], '<u4'), A([round(g[2] / 6) for _, g in good], '<u2'), A([where[g[1]] for _, g in good], '<u2'),
                  A([months.index(g[0]) for _, g in good], 'u1'), A([g[3][0] for _, g in good], 'u1'), A([g[3][1] for _, g in good], 'u1'), A([len(g[5]) for _, g in good], 'u1'),
                  A([s[1] for s in seats], '<u4'), A([round(s[10] / 6) for s in seats], '<u2'),
                  *[A([min(255, sum(s[j] for j in js)) for s in seats], 'u1') for js in ((2,), (3,), (4,), (5, 6), (7,), (8,))]])   # team, captures, grabs, all pops, returns, tags
    for k in range(0, len(good), BLOCK):
        block = []
        for _, g in good[k:k + BLOCK]:
            ev = [(t, s, team, LINE[KINDS[kind]]) for t, s, team, kind, _, _ in g[6] if KINDS[kind] in LINE] + [(t, s, team, 7) for t, s, team in g[7]]
            ev.sort()
            w, last = bytearray(), 0
            for t, s, team, kind in ev:
                d, last = t - last, t
                while d > 127:
                    w.append(d & 127 | 128)
                    d >>= 7
                w += bytes((d, (s - 1) << 4 | (team == 2) << 3 | kind))
            block.append(struct.pack('<I', len(w)) + w)
        open(os.path.join(ROOT, f'docs/data/lines/{k // BLOCK}.gz'), 'wb').write(gzip.compress(b''.join(block), 9, mtime=0))
    # every name with its number, how many complete games and how many of them with two flags, most games first
    kind = lambda m: names[str(m)][1] if names[str(m)][1] in ('ctf', 'nf') else None   # the map file's own word, None when it has none
    played = collections.Counter(s[1] for s in seats)
    two = collections.Counter(s[1] for _, g in good if kind(g[1]) == 'ctf' for s in g[5])
    json.dump(sorted(([n, name, played[n], two[n]] for n, name in called.items()), key=lambda x: (-x[2], x[1].lower())),
              open(os.path.join(ROOT, 'docs/data/names.json'), 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    # sums over all games, over each kind of flag, and small numbers for each game so that the page can sum up any choice
    per, sums, small = {m: [0, 0, 0, 0, 0] for m in where}, {}, []
    fresh = lambda: {'games': 0, 'grabs': 0, 'scored': 0, 'under_two_seconds': 0, 'longest_lost': 0, 'behind_two_and_won': 0, 'first_wins': 0, 'overtime': 0}
    for _, g in good:
        red = g[3][0] > g[3][1]
        p = per[g[1]]
        p[0] += 1; p[1] += sum(g[3]); p[2] += red; p[3] += g[2] > 28830; p[4] += sum(s[5] + s[6] for s in g[5])
        lead, low = 0, 0
        caps = [(e[0], e[2]) for e in g[6] if e[3] == 1]
        for _, team in caps:
            lead += 1 if (team == 1) == red else -1
            low = min(low, lead)
        got = {(e[0], e[1]) for e in g[6] if e[3] == 1}
        grabs = [(e[5], (e[0] + e[5], e[1]) in got) for e in g[6] if e[3] == 0]
        x = {'games': 1, 'grabs': len(grabs), 'scored': sum(ok for _, ok in grabs), 'under_two_seconds': sum(t < 120 for t, _ in grabs),
             'longest_lost': max([t for t, ok in grabs if not ok], default=0), 'behind_two_and_won': int(low <= -2), 'first_wins': int((caps[0][1] == 1) == red), 'overtime': int(g[2] > 28830)}
        small.append([x['grabs'], x['under_two_seconds'], x['longest_lost'], x['scored'], x['behind_two_and_won'] | x['first_wins'] << 1 | x['overtime'] << 2])
        for k in ('all', kind(g[1]) or 'unknown'):
            t = sums.setdefault(k, fresh())
            for w in x:
                t[w] = max(t[w], x[w]) if w == 'longest_lost' else t[w] + x[w]
    b += b''.join(A([min(65535, r[i]) for r in small], '<u2') for i in range(3)) + b''.join(A([min(255, r[i]) for r in small], 'u1') for i in (3, 4))
    open(os.path.join(ROOT, 'docs/data/games.bin.gz'), 'wb').write(gzip.compress(b, 9, mtime=0))
    n = len(good)
    pick, seen = collections.defaultdict(list), []
    mixed = random.Random(1).sample(range(n), n)
    for j in mixed:
        g = good[j][1]
        # a lively game to look at first: close, with captures on both sides
        if min(g[3]) >= 2 and abs(g[3][0] - g[3][1]) == 1 and len(pick[g[1]]) < 12 and len(g[5]) == 8:
            pick[g[1]].append(j)
    for j in mixed:
        g = good[j][1]
        if len(pick[g[1]]) < 4 and j not in pick[g[1]]:
            pick[g[1]].append(j)
    front = {'games': n, 'all': len(games), 'months': months, 'block': BLOCK, 'maps': [[names[str(m)][0], names[str(m)][2], kind(m), *per[m]] for m in where],
             'pick': [[[j, good[j][1][2], *good[j][1][3], months.index(good[j][1][0]), [s[1] for s in good[j][1][5]], good[j][0]] for j in pick[m]] for m in where],
             'sums': sums}
    json.dump(front, open(os.path.join(ROOT, 'docs/data/front.json'), 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    print(json.dumps(front['sums']), n)


if __name__ == '__main__':
    main(*sys.argv[1:6])
