/* One-line layout print for the sheets the importer will read. */
const fs = require('fs');
const path = require('path');
const X = path.join(__dirname, 'x');
const sheets = JSON.parse(fs.readFileSync(path.join(__dirname, 'sheets.json'), 'utf8'));
const byGid = {};
sheets.forEach((s, i) => { byGid[s.gid] = s; });
process.argv.slice(2).forEach((gid) => {
  const rows = JSON.parse(fs.readFileSync(path.join(X, gid + '.rows.json'), 'utf8'));
  const s = byGid[gid] || { name: '?' };
  const cut = (c) => String(c == null ? '' : c).slice(0, 18);
  console.log(gid + ' ' + s.name + ' [rows=' + rows.length + ']');
  if (rows[0]) console.log('   H: ' + rows[0].map(cut).join('|'));
  if (rows[1]) console.log('   1: ' + rows[1].map(cut).join('|'));
});
