const fs = require('fs');
const content = fs.readFileSync('deploy/cloudflare/worker.ts', 'utf8');
// The exact string to find and replace
const oldStr = `    pathname === '/api/analytics/reset'
  );`;
const newStr = `    pathname === '/api/analytics/reset' ||
    pathname === '/api/content'
  );`;
const newContent = content.replace(oldStr, newStr);
fs.writeFileSync('deploy/cloudflare/worker.ts', newContent);
console.log('Done');
console.log('Replaced:', content.includes(oldStr) ? 'YES' : 'NO');