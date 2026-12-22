# Ranked games, second by second

[![A ranked game replayed as a time line](media/film.webp)](https://opentaggames.github.io/ranked-games/)

**[Watch a game, or find your own](https://opentaggames.github.io/ranked-games/)**: pick a map and a real game runs as a time line. Type your name and see your captures, returns and hold time month by month, your best map, and how you do with and against others.

This is every ranked game we hold: 60,922 games from March to November 2026, 55,793 of them complete, with 25,262,905 events and 1,522 registered players.

Some things in it:

- 8% of all grabs end in a capture, and 33% are over within two seconds.
- The longest anyone held a flag without scoring: 2 minutes 43 seconds.
- The team that captures first wins 68% of the games.
- 13% of the games are won by a team that was two or more behind.

## Load it

Python (`pip install pandas pyarrow`):

```python
import glob
import pandas as pd
games = pd.read_parquet('data/games.parquet')
players = pd.read_parquet('data/players.parquet')
events = pd.concat(pd.read_parquet(f) for f in sorted(glob.glob('data/events-*.parquet')))
```

JavaScript: `node tools/load.mjs` reads the same tables as CSV with nothing to install.

| File | What | Size |
|---|---|---|
| `data/games.parquet` | one row a game | 428 kB |
| `data/games.csv.gz` | one row a game | 473 kB |
| `data/players.parquet` | one row for each player of a game, with sums | 5 MB |
| `data/players.csv.gz` | one row for each player of a game, with sums | 7 MB |
| `data/events-*.parquet` | one row for each grab, capture, pop and so on (6 files) | 73 MB |
| `data/events-*.csv.gz` | one row for each grab, capture, pop and so on (6 files) | 122 MB |

[COLUMNS.md](COLUMNS.md) says what each column means and which games were left out. To look first: [three games](data/sample-events.csv).

## Who can be found in here

There are no names, no servers, no match numbers and no dates, only the month. Each player has one lasting number, made at random. But numbers are not a disguise:

- **Whoever knows a name can find that player's games.** "Find my games" does exactly that, for any registered name. `docs/data/keys.json` holds a slow salted hash of each name. Somebody with a list of names can try them all.
- **Whoever recognizes one game knows the numbers in it.** Map, score and exact length often fit only one game on the source's public match pages, and those pages show the names. From there a number leads to all games of that player here.

The source's own public pages also show each player's games by name. If you do not want to be in this collection, read on.

## Being left out

1. Type your name under "Find my games" and copy your key. It stands at the end of your page.
2. Open an issue with the key and nothing else. Do not write your name.
3. We add the key to `tools/leftout.txt` and build again. Your number becomes 0 in every game, and your name is no longer found.

The games themselves stay, because seven others played in them. We also replace the old files in the history of this repository, but we cannot call back copies that others have already made. Your names on the source's pages are up to the source.

## How it is made

`tools/strip.py` reads the source's bulk files and writes games without names. `tools/build.py` makes all files here from that. The table from name to number stays on one computer and is not published.

## Source and licence

The match data was collected by **[TagPro Analytics](https://tagpro.eu)**, which offers it for analysis and asks for credit. Please credit that site too when you use these files. This collection is under [CC BY 4.0](LICENSE) as far as it is ours, the code under [MIT](LICENSE-CODE). An unofficial fan project.
