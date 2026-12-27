/* Push the generated rows into Supabase through PostgREST.
   Usage: upload.js [--only=table,table] [--dry] [--truncate] */
const fs = require('fs');
const path = require('path');

const URL = 'https://ktcbxjgsqqircqvbgjsp.supabase.co';
const KEY = process.env.SB_KEY || 'sb_publishable_pHJBoG2f1uITcOirpUhW9g_sC8R1C_E';
const OUT = path.join(__dirname, 'out');

const ORDER = ['teachers', 'classes', 'students', 'subjects', 'chapters', 'exams', 'exam_schedules', 'exam_subjects', 'marks',
  'routine', 'lesson_plans', 'quizzes', 'quiz_scores', 'questions', 'seat_plans', 'duty_roster', 'scrutiny',
  'ledger', 'budgets', 'tasks', 'ctr', 'settings'];

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const trunc = args.includes('--truncate');
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const CHUNK = 50;

const head = {
  apikey: KEY, Authorization: 'Bearer ' + KEY,
  'Content-Type': 'application/json', Prefer: 'return=minimal'
};

async function post(table, rows) {
  const res = await fetch(URL + '/rest/v1/' + table, { method: 'POST', headers: head, body: JSON.stringify(rows) });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(table + ' HTTP ' + res.status + ': ' + txt.slice(0, 400));
  }
}
/* PostgREST rejects a batch whose objects don't all have the same keys.
   Missing columns are filled with the schema default, never null, so the app
   always gets '' / 0 / [] for text-number-list fields. */
const SPEC = {
  teachers: { name: null, subject: '', phone: '', email: '', designation: '', status: 'Active' },
  classes: { name: null, section: '', teacher_id: null, order_no: 0 },
  subjects: { name: null, short_code: '', class_id: null, teacher_id: null, mcq_full: 0, cq_full: 0, practical_full: 0 },
  students: { name: null, class_id: null, roll: '', gender: '', guardian_phone: '', religion: '', birth_date: '', status: 'active' },
  chapters: { class_id: null, subject_id: null, title: null, order_no: 0, start_date: '', end_date: '', status: 'planned' },
  routine: { class_id: null, day: null, period: 0, subject_id: null, teacher_id: null, start_time: '', end_time: '' },
  lesson_plans: { date: null, class_id: null, subject_id: null, chapter_id: null, period: 0, topic: '', done: false, notes: '' },
  exams: { name: null, class_id: null, exam_date: '', term: '', status: 'upcoming', note: '' },
  exam_schedules: { exam_id: null, date: '', period: 0, subject_id: null, room: '', start_time: '', end_time: '', note: '' },
  marks: { exam_id: null, student_id: null, subject_id: null, part: 'total', obtained: 0, full: 0 },
  quizzes: { title: null, class_id: null, subject_id: null, date: '', total_mcq: 0 },
  quiz_scores: { quiz_id: null, student_id: null, correct: 0, wrong: 0, score: 0 },
  questions: { class_id: null, subject_id: null, chapter_id: null, type: 'mcq', difficulty: '', body: '', options: [], answer: '', explain: '' },
  seat_plans: { exam_id: null, class_id: null, room: '', layout: [] },
  duty_roster: { exam_id: null, date: '', period: 0, room: '', teacher_id: null, note: '' },
  scrutiny: { exam_id: null, student_id: null, subject_id: null, date: '', status: 'pending', note: '' },
  tasks: { date: '', title: null, kind: 'task', done: false, detail: '' },
  ctr: { class_id: null, week_start: '', criteria: {} },
  ledger: { date: '', kind: 'income', category: '', party: '', amount: 0, method: '', note: '' },
  budgets: { month: '', category: '', planned: 0 },
  settings: { key: null, value: '' }
};
function uniform(table, rows) {
  const spec = SPEC[table];
  const extra = new Set();
  rows.forEach((r) => Object.keys(r).forEach((k) => {
    if (k === 'id' || k === 'created_at') return;
    if (!spec || !(k in spec)) extra.add(k);
  }));
  if (extra.size) throw new Error(table + ': unknown column(s) ' + Array.from(extra).join(', '));
  const cols = ['id', 'created_at'].concat(Object.keys(spec || {}));
  return rows.map((r) => {
    const out = {};
    cols.forEach((k) => {
      const v = r[k];
      out[k] = v === undefined || v === null ? (k === 'id' || k === 'created_at' ? v : (spec && k in spec ? spec[k] : null)) : v;
    });
    return out;
  });
}
async function count(table) {
  const res = await fetch(URL + '/rest/v1/' + table + '?select=id', { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, Range: '0-0', 'Range-Unit': 'items', Prefer: 'count=exact' } });
  const cr = res.headers.get('content-range') || '';
  const m = /\/(\d+)$/.exec(cr);
  return m ? Number(m[1]) : -1;
}

(async () => {
  let failed = 0;
  for (const table of ORDER) {
    if (only.length && !only.includes(table)) continue;
    const f = path.join(OUT, table + '.json');
    if (!fs.existsSync(f)) continue;
    const rows = JSON.parse(fs.readFileSync(f, 'utf8'));
    const before = await count(table);
    console.log(table + ': ' + rows.length + ' rows (db has ' + before + ')' + (dry ? ' [dry]' : ''));
    if (dry) continue;
    if (trunc) {
      const res = await fetch(URL + '/rest/v1/' + table + '?id=not.is.null', {
        method: 'DELETE', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY }
      });
      if (!res.ok) console.log('  truncate failed: ' + res.status + ' ' + (await res.text()).slice(0, 200));
    }
    for (let i = 0; i < rows.length; i += CHUNK) {
      try { await post(table, uniform(table, rows.slice(i, i + CHUNK))); }
      catch (e) { console.log('  ERROR ' + e.message); failed++; break; }
    }
    const after = await count(table);
    console.log('  -> db now ' + after);
    if (after < rows.length) failed++;
  }
  console.log(failed ? 'FAILED TABLES: ' + failed : 'UPLOAD CLEAN');
})();
