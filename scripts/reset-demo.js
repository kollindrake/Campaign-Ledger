// Deletes the local demo store so the next server start re-seeds it.
import fs from 'node:fs';
import path from 'node:path';

const file = process.env.LEDGER_DATA ?? path.resolve('data/ledger.json');
fs.rmSync(file, { force: true });
console.log(`Removed ${file}. Restart the server to re-seed the demo campaigns.`);
