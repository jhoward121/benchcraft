const fs = require('fs');
const content = fs.readFileSync('deploy/cloudflare/worker.ts', 'utf8');
const idx = content.indexOf('analytics/reset');
console.log('Index of analytics/reset:', idx);
if (idx >= 0) {
  console.log('Context:', content.substring(Math.max(0, idx - 50), idx + 80));
}