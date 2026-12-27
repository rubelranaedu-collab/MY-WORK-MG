/* Print header + a couple of sample rows for chosen sheets, tightly truncated. */
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'x');
const want = process.argv.slice(2);
for (const gid of want) {
  const f = path.join(OUT, gid + '.rows.json');
  if (!fs.existsSync(f)) { console.log('== gid ' + gid + ': MISSING'); continue; }
  const rows = JSON.parse(fs.readFileSync(f, 'utf8'));
  console.log('== gid ' + gid + ' rows=' + rows.length);
  for (let i = 0; i < Math.min(4, rows.length); i++) {
    console.log('  ' + i + ': ' + rows[i].map((c) => String(c).slice(0, 34)).join(' | '));
  }
}
