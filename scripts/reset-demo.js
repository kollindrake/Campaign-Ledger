// Deletes the local data file so the next server start begins again (blank, or the demo with LEDGER_DEMO=true).
import fs from 'node:fs';
import path from 'node:path';

const file = process.env.LEDGER_DATA ?? path.resolve('data/ledger.json');
fs.rmSync(file, { force: true });
console.log(`Removed ${file}. The next start is a blank campaign; start with LEDGER_DEMO=true for the demo campaign.`);
