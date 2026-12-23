const fs = require('fs');
const content = fs.readFileSync('deploy/cloudflare/worker.ts', 'utf8');
console.log('File length:', content.length);
const idx = content.indexOf('pathname === "/api/analytics/reset"');
console.log('Index of analytics/reset:', idx);
if (idx >= 0) {
  console.log('Found at index:', idx);
  console.log('Context before:', content.substring(Math.max(0, idx - 50), idx));
  console.log('Context after:', content.substring(idx, idx + 60));
}