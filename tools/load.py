"""python3 tools/load.py: reads everything (pip install pandas pyarrow)."""
import glob
import pandas as pd

games = pd.read_parquet('data/games.parquet')
players = pd.read_parquet('data/players.parquet')
events = pd.concat(pd.read_parquet(f) for f in sorted(glob.glob('data/events-*.parquet')))
good = games[games.complete == 1]
print(len(good), 'complete games,', len(events), 'events')
print(players[players.game.isin(good.game)].groupby('number').captures.mean().nlargest(5))
