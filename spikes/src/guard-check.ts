// Prints what the spike guard sees right now, without a key and without touching anything:
// the watched set (from config/targets.json) and whether this minute is inside the quiet window.
//   npm run guard
import { watchedSet, QUIET_FROM_MINUTE, QUIET_TO_MINUTE } from './guard.ts';

const w = await watchedSet();
console.log(`watched set: ${w.size} object hashes from config/targets.json`);
for (const h of [...w].slice(0, 8)) console.log(`  ${h}`);
const m = new Date().getUTCMinutes();
console.log(`minute ${m}: ${m >= QUIET_FROM_MINUTE && m <= QUIET_TO_MINUTE ? 'inside' : 'OUTSIDE'} the quiet window (${QUIET_FROM_MINUTE} to ${QUIET_TO_MINUTE})`);
