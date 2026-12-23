const fs = require('fs');
const content = fs.readFileSync('deploy/cloudflare/worker.ts', 'utf8');
const newContent = content.replace(
  'pathname === "/api/analytics/reset"\n  );',
  'pathname === "/api/analytics/reset" ||\n    pathname === "/api/content"\n  );'
);
fs.writeFileSync('deploy/cloudflare/worker.ts', newContent);
console.log('Done');