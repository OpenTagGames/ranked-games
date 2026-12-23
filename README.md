# Ranked games, second by second

[![A ranked game replayed as a time line](media/film.webp)](https://opentaggames.github.io/ranked-games/)

**[Watch a game, or find a player](https://opentaggames.github.io/ranked-games/)**: pick a map and a real game runs as a time line, with the players' names. Type part of any name and see that player's captures, returns and hold time month by month, the best map, results with and against others, the rating after each game as far as it is known, and every game. Choose capture the flag or neutral flag, a season and a month: every number and list follows. Each player, each game and each choice has its own address to send, and the games can be downloaded as CSV.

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
| `data/players.parquet` | one row for each player of a game, with name and sums | 5 MB |
| `data/players.csv.gz` | one row for each player of a game, with name and sums | 8 MB |
| `data/events-*.parquet` | one row for each grab, capture, pop and so on (6 files) | 73 MB |
| `data/events-*.csv.gz` | one row for each grab, capture, pop and so on (6 files) | 122 MB |

[COLUMNS.md](COLUMNS.md) says what each column means and which games were left out. To look first: [three games](data/sample-events.csv).

## Names

The files show the names that registered players had in public ranked games. The source's own public pages show the same names.

- Each player has one lasting number and one name, spelled as in that player's newest game here. Somebody who took a different name is two players here.
- Players without a registered name have no name in the files, and a new number in each game. The page calls them "Some Ball".
- There are no servers, no match numbers, no account numbers and no dates, only the month.

If you do not want to be in here, read on.

## Being left out

1. Open your own page under "Find a player" and press "Show my key" at the end of it.
2. Open an issue with the key. You do not need to write your name. Somebody who tries all names can still find out whose key it is.
3. We add the key to `tools/leftout.txt` and build again. Your name is then in none of the files, your number is 0 in every game, and nobody can find you on the page.

The games themselves stay, because seven others played in them. We also replace the old files in the history of this repository, but we cannot call back copies that others have already made. Your names on the source's pages are up to the source.

## How it is made

`tools/strip.py` reads the source's bulk files and writes the games with a number for each player, and the name of each number. `tools/build.py` makes all files here from that and leaves out who asked for it.

The kind of flag is the one written in the map's own file. The rating before and after a game and the season stand only in the replays, so `tools/ratings.py` reads the ratings from the public set [ranked-replays](https://github.com/OpenTagGames/ranked-replays): 82 games of 15 December 2026 so far, more with each set. The borders of the seasons were found by reading the season of 61 replays by halving; a game between two games of one season is of that season.

| Season | First and last game that we hold | Complete games on the page |
|---|---|---|
| 1 | 7 March to 24 March 2026 | 0 |
| 2 | 24 March to 14 June 2026 | 17,000 |
| 3 | 15 June to 14 September 2026 | 22,988 |
| 4 | 15 September to 14 December 2026 | 15,802 |
| 5 | from 15 December 2026 | 0 |

For 3 complete games the season is not known. The first season may have begun before our first game, and the last one goes on.

## Source and licence

The match data was collected by **[TagPro Analytics](https://tagpro.eu)**, which offers it for analysis and asks for credit. Please credit that site too when you use these files. This collection is under [CC BY 4.0](LICENSE) as far as it is ours, the code under [MIT](LICENSE-CODE). An unofficial fan project.
