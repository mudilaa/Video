import { db } from '../lib/db';
import { processNext } from '../lib/pipeline';
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function run() {
  console.log('Storyframe worker online. Waiting for queued projects.');
  while (true) {
    try { if (!await processNext()) await pause(2500); }
    catch (error) { console.error('Worker error:', error); await pause(5000); }
  }
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, async () => { await db.$disconnect(); process.exit(0); });
void run();
