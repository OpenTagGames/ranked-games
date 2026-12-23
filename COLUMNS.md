# What each column means

Every table comes as Parquet and as gzipped CSV with the same columns. An empty cell means that the value does not apply. Three whole games to look at in the browser: [games](data/sample-games.csv), [players](data/sample-players.csv), [events](data/sample-events.csv).

## games: one row a game

| Column | Meaning |
|---|---|
| `game` | our number for the game. Games stand in the order of their months, and in a random order inside a month |
| `month` | year and month of the start, in universal time. There is no day |
| `map` | number of the map on the public map site: `https://fortunatemaps.herokuapp.com/map/<number>`. Empty when we found no map with the same tiles there |
| `map_name` | name of the map |
| `mode` | `ctf` two flags, `nf` neutral flag |
| `length` | seconds played |
| `score_red`, `score_blue` | captures at the end |
| `overtime` | 1 when the game went past eight minutes |
| `complete` | 1 when the game can be counted, see below |

## players: one row for each player of a game

| Column | Meaning |
|---|---|
| `game`, `player` | the game, and the player's place in it: 1 to 8, more when somebody was replaced. The places are dealt at random in each game |
| `number` | the player's lasting number, the same in every game. A player without a registered name gets a new number in each game. 0 is a player who asked to be left out |
| `name` | the player's name, spelled as in the newest game here. One number has one name. Empty for players without a registered name and for those who asked to be left out |
| `team` | 1 red, 2 blue. The last team, if the player changed sides |
| `captures`, `grabs`, `returns`, `tags`, `power_ups` | how often |
| `drops`, `pops` | popped while holding the flag, popped without it. Add both for all pops |
| `hold`, `guarding` | seconds with the flag, seconds of guarding as the game itself counts them (it calls this "prevent") |
| `joined`, `left` | second of joining (0 from the start) and of leaving (empty when still there at the end) |

## events: one row an event

| Column | Meaning |
|---|---|
| `game`, `player`, `team` | as above. `team` is the side at that moment |
| `tick` | time since the start. 60 ticks are one second |
| `kind` | `grab`, `capture`, `drop`, `pop`, `return`, `tag`, `power-up`, `guarding`, `button` |
| `which` | the power-up: 1 juke juice, 2 rolling bomb, 3 tagpro, 4 top speed |
| `lasted` | ticks until the flag, the power-up, the guarding or the button was let go |

Guarding comes from a counter of the game that rises in whole seconds. With a neutral flag it often starts for several players of a team at once, so it says less there.

Events of a game stand in the order of time, and a game never lies in two files.

## Which games are here

All public games with the ranked time limit of eight minutes that the source held from March to November 2026: 60,922 games.

- **55,793 are complete.** Use these for sums.
- **5,129 are marked `complete` = 0:** 4,655 ended in the first minute, 468 level at the end, 6 captures do not fit the score.
- **2,173 are left out:** games in private rooms that also had a limit of eight minutes. They are not ranked.

2 of the 51 maps have no number, because the public map site has no copy with the same tiles that we could find. They were played in 1,556 games.

## What is not here

- Positions, speeds and key presses. The source does not have them, so this is no material for copying how people steer.
- Where players popped. The source has the places, but not always who it was.
- "Blocking" events. There are 8,365,860 of them, more than of any other kind, and they say little.
- Players who left before the end. The source lists only who was there at the end, so 2,142 games have fewer than eight players.
