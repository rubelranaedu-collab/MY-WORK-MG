/* Dump exact cell arrays for a sheet to expose column alignment issues. */
const fs = require('fs');
const path = require('path');
const gid = process.argv[2];
const n = Number(process.argv[3] || 4);
const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'x', gid + '.rows.json'), 'utf8'));
for (let i = 0; i < Math.min(n, rows.length); i++) {
  console.log(i + ': ' + rows[i].map((c, j) => j + '=' + String(c).slice(0, 26)).join('  '));
}
