"""python3 -I tools/strip.py <folder with the source's bulk files> <private folder> <out.jsonl.gz> <keys.json>
python3 -I tools/strip.py names <folder with the source's bulk files> <private folder> <names.json>
Step 1 of 2. Reads the source's bulk files and writes the games with a number for each player. One process, standard library only.
The second form writes the name of each number, spelled as in the player's newest public ranked game. Names seen only in private rooms are not in it.
The private folder keeps the table from name to number, so that a player has the same number in the next build. It is never published.
Out, one line a game, months in order and games of a month in a random order: [month, map, length in frames, finished, private room, [red, blue],
[[player number, side at the start, the source's packed events] ... in a random order]]"""
import collections, glob, gzip, hashlib, json, os, random, sys, time, unicodedata
SALT, ROUNDS, BYTES = 'ranked-games 2026', 600_000, 12   # docs/page.js uses the same three
rnd = random.SystemRandom()


def plain(name):
    return unicodedata.normalize('NFC', name).strip().lower()


def key(name):
    return hashlib.pbkdf2_hmac('sha256', plain(name).encode(), SALT.encode(), ROUNDS, BYTES).hex()


def registered(p):
    return bool(p['auth'] and plain(p['name']) and '\u2022\u2022\u2022' not in p['name'])


def newest(bulk):
    found = {}
    for f in sorted(glob.glob(os.path.join(bulk, 'matches_*.json.gz'))):
        for m in json.load(gzip.open(f)).values():
            for p in m['players'] if m['timeLimit'] == 8 and not m['group'] else ():
                if registered(p) and m['date'] >= found.get(plain(p['name']), (0,))[0]:
                    found[plain(p['name'])] = (m['date'], unicodedata.normalize('NFC', p['name']).strip())
    return found


def names(found, private, out):
    table = json.load(open(os.path.join(private, 'numbers.json')))
    with open(os.open(out, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w', encoding='utf-8') as o:
        json.dump({str(table[w][0]): name for w, (_, name) in sorted(found.items())}, o, ensure_ascii=False)
    print('names', len(found))


def main(bulk, private, out, keys):
    os.makedirs(private, mode=0o700, exist_ok=True)
    games, spelled, count = [], collections.defaultdict(set), collections.Counter()
    for f in sorted(glob.glob(os.path.join(bulk, 'matches_*.json.gz'))):
        for m in json.load(gzip.open(f)).values():
            if m['timeLimit'] != 8:
                continue
            seats, seen = [], set()
            for p in m['players']:
                name = p['name']
                known = registered(p)
                who = plain(name) if known else None
                if known and who in seen:
                    count['one name twice in a game'] += 1
                if known:
                    seen.add(who)
                    spelled[who].add(name)
                    count['seats with a registered name'] += 1
                else:
                    count['seats without'] += 1
                seats.append([who, p['team'], p['events']])
            rnd.shuffle(seats)
            month = time.strftime('%Y-%m', time.gmtime(m['date']))
            games.append([month, m['mapId'], m['duration'], int(m['finished']), int(bool(m['group'])), [t['score'] for t in m['teams']], seats])
            count['games'] += 1
            count['private room'] += bool(m['group'])
        print(os.path.basename(f), len(games), len(spelled), flush=True)
    table_file = os.path.join(private, 'numbers.json')
    table = json.load(open(table_file)) if os.path.exists(table_file) else {}
    new = [w for w in spelled if w not in table]
    # numbers without a name are made anew for each game, from the same range, so a number does not tell which kind it is
    used = {v[0] for v in table.values()}
    free = [n for n in range(1, 100_000) if n not in used]
    rnd.shuffle(free)
    for i, w in enumerate(new):
        table[w] = [free.pop(), key(w)]
        if i % 500 == 0:
            print('keys', i, 'of', len(new), flush=True)
    with open(os.open(table_file, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as t:
        json.dump(table, t)
    rnd.shuffle(games)
    games.sort(key=lambda g: g[0])
    with gzip.open(out, 'wt') as o:
        for g in games:
            g[6] = [[table[w][0] if w else free.pop(), side, ev] for w, side, ev in g[6]]
            o.write(json.dumps(g, separators=(',', ':')) + '\n')
    json.dump({'salt': SALT, 'rounds': ROUNDS, 'bytes': BYTES, 'keys': dict(sorted((table[w][1], table[w][0]) for w in spelled))}, open(keys, 'w'))
    print(dict(count), 'names', len(spelled), 'with more than one spelling', sum(len(v) > 1 for v in spelled.values()))
    print('END')


if __name__ == '__main__':
    if sys.argv[1] == 'names':
        names(newest(sys.argv[2]), *sys.argv[3:5])
    else:
        main(*sys.argv[1:5])
