/* Profile key columns: distinct values + counts, so the transform can normalise. */
const fs = require('fs');
const path = require('path');
const X = path.join(__dirname, 'x');
const rowsOf = (gid) => JSON.parse(fs.readFileSync(path.join(X, gid + '.rows.json'), 'utf8'));
const tally = (rows, idx, skipHeader) => {
  const t = {};
  rows.slice(skipHeader ? 1 : 0).forEach((r) => {
    const v = String(r[idx] == null ? '' : r[idx]).trim();
    if (v === '') return;
    t[v] = (t[v] || 0) + 1;
  });
  return Object.entries(t).sort((a, b) => b[1] - a[1]);
};
const show = (label, list, max) => {
  console.log('-- ' + label + ' distinct=' + list.length);
  console.log('   ' + list.slice(0, max || 20).map((e) => e[0] + '(' + e[1] + ')').join(', ').slice(0, 900));
};

const jobs = JSON.parse(fs.readFileSync(path.join(__dirname, 'profile.json'), 'utf8'));
for (const j of jobs) {
  const rows = rowsOf(j.gid);
  console.log('== sheet ' + j.name + ' gid=' + j.gid + ' rows=' + rows.length);
  for (const c of j.cols) show(j.gid + ' col' + c.i + ' ' + c.label, tally(rows, c.i, j.header !== false), c.max);
}
