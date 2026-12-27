/* Check the generated rows: unique ids, FK integrity, suspicious nulls. */
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'out');
const load = (t) => { const f = path.join(OUT, t + '.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []; };
const tables = ['settings', 'classes', 'teachers', 'students', 'subjects', 'chapters', 'exams', 'exam_schedules',
  'marks', 'routine', 'lesson_plans', 'quizzes', 'quiz_scores', 'questions', 'seat_plans', 'duty_roster',
  'scrutiny', 'ledger', 'budgets', 'tasks', 'ctr'];
const ids = {};
let bad = 0;
tables.forEach((t) => {
  const rows = load(t);
  const set = new Set();
  rows.forEach((r) => { if (set.has(r.id)) { console.log('DUP ID in ' + t); bad++; } set.add(r.id); });
  ids[t] = set;
});
const fk = {
  classes: { teacher_id: 'teachers' },
  students: { class_id: 'classes' },
  subjects: { class_id: 'classes', teacher_id: 'teachers' },
  chapters: { class_id: 'classes', subject_id: 'subjects' },
  exams: { class_id: 'classes' },
  exam_schedules: { exam_id: 'exams', subject_id: 'subjects' },
  marks: { exam_id: 'exams', student_id: 'students', subject_id: 'subjects' },
  routine: { class_id: 'classes', subject_id: 'subjects', teacher_id: 'teachers' },
  lesson_plans: { class_id: 'classes', subject_id: 'subjects', chapter_id: 'chapters' },
  quizzes: { class_id: 'classes', subject_id: 'subjects' },
  quiz_scores: { quiz_id: 'quizzes', student_id: 'students' },
  questions: { class_id: 'classes', subject_id: 'subjects', chapter_id: 'chapters' },
  seat_plans: { exam_id: 'exams', class_id: 'classes' },
  duty_roster: { exam_id: 'exams', teacher_id: 'teachers' },
  scrutiny: { exam_id: 'exams', student_id: 'students', subject_id: 'subjects' },
  ctr: { class_id: 'classes' }
};
tables.forEach((t) => {
  const rows = load(t);
  const spec = fk[t] || {};
  const stat = {};
  rows.forEach((r) => {
    Object.keys(spec).forEach((col) => {
      const v = r[col];
      stat[col] = stat[col] || { null: 0, bad: 0 };
      if (v === null || v === undefined) { stat[col].null++; if (v === undefined) console.log('UNDEFINED ' + t + '.' + col + ' in ' + JSON.stringify(r).slice(0, 120)); return; }
      if (!ids[spec[col]] || !ids[spec[col]].has(v)) { stat[col].bad++; }
    });
  });
  const parts = Object.keys(stat).map((c) => c + ': ' + stat[c].bad + ' bad/' + stat[c].null + ' null');
  const anyBad = Object.keys(stat).some((c) => stat[c].bad > 0);
  if (anyBad) bad++;
  console.log((anyBad ? 'XX ' : 'ok ') + t + ' (' + rows.length + ') ' + parts.join(', '));
});
/* seat plan layouts */
const stuIds = ids.students;
let missing = 0, cells = 0;
load('seat_plans').forEach((p) => (p.layout || []).forEach((c) => { cells++; if (c.student_id && !stuIds.has(c.student_id)) missing++; }));
console.log('seat cells=' + cells + ' orphan=' + missing);
/* settings keys referencing exams */
const examIds = ids.exams;
load('settings').forEach((s) => {
  const m = /^sp_grid_([0-9a-f-]{36})_/.exec(s.key || '');
  if (m && !examIds.has(m[1])) console.log('XX settings grid key points at missing exam: ' + s.key);
});
console.log(bad ? 'PROBLEMS FOUND: ' + bad : 'FK CHECK CLEAN');
