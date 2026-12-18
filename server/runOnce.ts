import { initSchema } from './db.js';
import { seedDatabaseIfEmpty } from './seed.js';
import { runAutomationPipeline } from './services/scheduler.js';

initSchema();
seedDatabaseIfEmpty();

const run = await runAutomationPipeline({ triggerType: 'manual' });
console.log(JSON.stringify(run, null, 2));
