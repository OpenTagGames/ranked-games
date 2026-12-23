"""python3 -I tools/ratings.py <folder with the packs of ranked-replays> [<order.json>] [<seasons.json>]
Run it again after each new set of replays. Needs only docs/data/games.bin.gz and nothing to install.
The rating before and after a game, and the season, stand only in the replays. Writes
  docs/data/ratings.json        how many games, the seasons with their first and last known day, the players
  docs/data/rating/<number>.json one row for each rated game of a player
  docs/data/season.gz           one byte for each complete game of games.bin.gz: its season, 0 when it is not known
order.json (private, it holds days): {"<day>_<anything>": [number of the game, ...]} in the order the games were played.
seasons.json (optional): {"<number of a game>": season} for games whose season was read without copying the replay.
A game between two games of the same season is of that season. For all others the season stays unknown."""
import glob, gzip, hashlib, json, os, struct, sys, unicodedata
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KIND = {'ctf': 0, 'nf': 1}


def main(packs, order=None, probes=None):
    out = {l.split('#')[0].strip() for l in open(os.path.join(ROOT, 'tools', 'leftout.txt'))} - {''}
    plain = lambda name: unicodedata.normalize('NFC', name).strip().lower()
    hidden = lambda name: bool(out) and hashlib.pbkdf2_hmac('sha256', plain(name).encode(), b'ranked-games 2026', 600_000, 12).hex() in out   # as in strip.py
    games = {}
    for f in glob.glob(os.path.join(packs, '*.rrp.json')):
        pack = open(f[:-5], 'rb').read()
        for row in json.load(open(f, encoding='utf-8')):
            at = row[7]
            head = json.loads(gzip.decompress(pack[at + 8:at + 8 + struct.unpack_from('<I', pack, at + 4)[0]]))
            games[row[0]] = (row, head['meta'])
    when, days = {}, {g: x[0][1] for g, x in games.items()}
    if order:
        for i, (k, v) in enumerate(json.load(open(order)).items()):
            when[v[0]], days[v[0]] = i, k[:10]
    place = lambda g: (days[g], when.get(g, 0), g)
    season = {g: m['season'] for g, (_, m) in games.items() if m['season'] is not None}
    if probes:
        season.update({int(g): s for g, s in json.load(open(probes)).items()})
    # the season of the games in between
    known, line = dict(season), sorted(days, key=place)
    marks = [i for i, g in enumerate(line) if g in season]
    for a, b in zip(marks, marks[1:]):
        if season[line[a]] == season[line[b]]:
            known.update((g, season[line[a]]) for g in line[a:b])
    seasons = {}
    for g in line:
        if g in known:
            s = seasons.setdefault(known[g], [known[g], days[g], days[g], 0])
            s[2] = days[g]; s[3] += 1
    maps, players, names, count = {}, {}, {}, [0, 0]
    for g in sorted(games, key=place):
        row, meta = games[g]
        kind = KIND[row[3]]
        count[kind] += 1
        m, seen = maps.setdefault(row[2], len(maps)), set()
        for name, number, team, before, after, tier, part in row[9]:
            if before is None or after is None or number in seen or not number or name == f'Player {number}':
                continue   # somebody who left and came back stands in the list twice
            seen.add(number); names[number] = name
            players.setdefault(number, []).append([g, row[1], kind, meta['season'], before, after, row[10], m, *(row[5:7] if team == 1 else row[6:4:-1]), tier, part])
    for number in [n for n, name in names.items() if hidden(name)]:
        del players[number]
    folder = os.path.join(ROOT, 'docs/data/rating')
    os.makedirs(folder, exist_ok=True)
    for f in os.listdir(folder):
        if f.endswith('.json') and int(f[:-5]) not in players:
            os.remove(os.path.join(folder, f))
    save = lambda f, v: json.dump(v, open(os.path.join(ROOT, 'docs/data', f), 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    for n, rows in players.items():
        save(f'rating/{n}.json', rows)
    dates = sorted(x[0][1] for x in games.values())
    b = gzip.open(os.path.join(ROOT, 'docs/data/games.bin.gz')).read()
    numbers = struct.unpack_from(f'<{struct.unpack_from("<I", b)[0]}I', b, 8)
    save('ratings.json', {'no_season': sum(g not in known for g in numbers), 'games': len(games), 'kinds': count, 'void': sum(x[0][10] for x in games.values()), 'first': dates[0], 'last': dates[-1], 'seasons': [[*seasons[s], sum(known.get(g) == s for g in numbers), sum(m['season'] == s for _, m in games.values())] for s in sorted(seasons)],   # number, first and last day, games in all, on the page, with ratings
                          
                          'maps': list(maps), 'players': [[n, names[n], sum(r[2] == 0 for r in rows), sum(r[2] == 1 for r in rows)] for n, rows in sorted(players.items())]})
    open(os.path.join(ROOT, 'docs/data/season.gz'), 'wb').write(gzip.compress(bytes(known.get(g, 0) for g in numbers), 9, mtime=0))
    print(json.dumps({'rated games': len(games), 'players': len(players), 'seasons': sorted(seasons.values()), 'complete games with a season': sum(g in known for g in numbers), 'of': len(numbers)}))


if __name__ == '__main__':
    main(*sys.argv[1:4])
