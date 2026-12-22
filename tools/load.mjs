// node tools/load.mjs: reads the first file of events, nothing to install
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const [head, ...rows] = gunzipSync(readFileSync('data/events-01.csv.gz')).toString().trimEnd().split('\n');
const names = head.split(','), kind = names.indexOf('kind'), count = {};
for (const row of rows) { const k = row.split(',')[kind]; count[k] = (count[k] ?? 0) + 1; }
console.log(rows.length, 'events', count);
