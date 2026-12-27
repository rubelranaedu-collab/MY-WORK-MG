/* One-off backfill: exam_subjects for the rows already in Supabase.
   Same rules as transform.js section 6b; reads out/marks.json because those ids
   are the ids the live tables hold. Usage: examsubjects.js [--push] */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const URL_ = 'https://ktcbxjgsqqircqvbgjsp.supabase.co';
const KEY_ = process.env.SB_KEY || 'sb_publishable_pHJBoG2f1uITcOirpUhW9g_sC8R1C_E';
const OUT = path.join(__dirname, 'out');
const marks = JSON.parse(fs.readFileSync(path.join(OUT, 'marks.json'), 'utf8'));

const now = new Date().toISOString();
const pairs = {};
marks.forEach((m) => {
  if (!m.exam_id || !m.subject_id) return;
  const k = m.exam_id + '|' + m.subject_id;
  const p = pairs[k] || (pairs[k] = { exam_id: m.exam_id, subject_id: m.subject_id, mcq: false, cq: false, full: 0 });
  if (m.part === 'total') p.full = Math.max(p.full, Number(m.full) || 0);
  else if (m.part === 'mcq' || m.part === 'cq') p[m.part] = true;
});

const rows = Object.values(pairs).map((p) => {
  const mcq = (p.mcq || p.cq) ? Math.round(p.full * 0.4) : 0;
  return {
    id: crypto.randomUUID(), created_at: now,
    exam_id: p.exam_id, subject_id: p.subject_id,
    mcq_full: mcq, cq_full: p.full - mcq, practical_full: 0, pass_mark: 0
  };
});

console.log('exam_subjects rows:', rows.length);
rows.forEach((r) => console.log('  ' + r.exam_id.slice(0, 8) + ' mcq=' + r.mcq_full + ' cq=' + r.cq_full));
fs.writeFileSync(path.join(OUT, 'exam_subjects.json'), JSON.stringify(rows));

if (process.argv.includes('--push')) {
  (async () => {
    const res = await fetch(URL_ + '/rest/v1/exam_subjects', {
      method: 'POST',
      headers: { apikey: KEY_, Authorization: 'Bearer ' + KEY_, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(rows)
    });
    console.log('push HTTP', res.status, res.ok ? 'OK' : (await res.text()).slice(0, 400));
  })();
}
