/* Smart School — convert the exported old-app workbook into relational rows.
   Reads _import/x/<gid>.rows.json, writes _import/out/<table>.json + a summary.
   Nothing is uploaded here; upload.js pushes the files to Supabase. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const X = path.join(__dirname, 'x');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

const rowsOf = (gid) => JSON.parse(fs.readFileSync(path.join(X, gid + '.rows.json'), 'utf8'));
const uid = () => crypto.randomUUID();
const now = new Date().toISOString();

const JUNK = new Set(['', 'null', 'undefined', 'NaN', '-', '/', '#NUM!', '#VALUE!', '#REF!', '#DIV/0!', '#N/A', 'NULL']);
function clean(v) {
  if (v === null || v === undefined) return '';
  let s = String(v).replace(/\s+/g, ' ').trim();
  if (JUNK.has(s)) return '';
  return numFix(s);
}
/* "151001.0" -> "151001", "8.801724636567E12" -> "8801724636567" */
function numFix(s) {
  if (/^\d+\.0+$/.test(s)) return s.replace(/\.0+$/, '');
  if (/^\d+(\.\d+)?[eE][+-]?\d+$/.test(s)) {
    const n = Number(s);
    if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  }
  return s;
}
const num = (v) => { const s = clean(v); if (!s) return null; const n = Number(s.replace(/,/g, '')); return isNaN(n) ? null : n; };
const pad = (n) => String(n).padStart(2, '0');
const EPOCH = Date.UTC(1899, 11, 30);
/* '@DATE:46163.0' -> '2026-05-22'; fraction < 1 -> '08:30' */
function dayOf(v) {
  const s = clean(v);
  if (!s) return '';
  const m = /^@DATE:([\d.]+)$/.exec(s);
  if (m) {
    const f = Number(m[1]);
    if (f < 1) return '';
    const d = new Date(EPOCH + Math.floor(f) * 86400000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d2 = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (d2) return d2[3] + '-' + pad(d2[2]) + '-' + pad(d2[1]);
  return s;
}
function timeOf(v) {
  const s = clean(v);
  const m = /^@DATE:([\d.]+)$/.exec(s);
  if (m) {
    let f = Number(m[1]);
    if (f >= 1) f = f - Math.floor(f);
    return clock(f);
  }
  if (/^0?\.\d+$/.test(s)) return clock(Number(s));
  const t = /^(\d{1,2}):(\d{2})/.exec(s);
  if (t) return pad(Number(t[1])) + ':' + t[2];
  return s;
}
function clock(f) {
  const mins = Math.round(f * 1440);
  return pad(Math.floor(mins / 60) % 24) + ':' + pad(mins % 60);
}
const WORDN = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX: 6, SEVEN: 7, EIGHT: 8, NINE: 9, TEN: 10, ELEVEN: 11, TWELVE: 12 };
function normClass(c) {
  const s = clean(c).toUpperCase();
  if (!s) return '';
  if (s === 'PLAY GROUP' || s === 'PG') return 'Play Group';
  if (s === 'NURSERY') return 'Nursery';
  if (s === 'KG' || s === 'KINDERGARTEN') return 'KG';
  let m = /^CLASS\s*(\d+)$/.exec(s) || /^(\d+)$/.exec(s);
  if (m) return 'Class ' + Number(m[1]);
  if (WORDN[s]) return 'Class ' + WORDN[s];
  return title(s.toLowerCase());
}
const normSubject = (s) => clean(s);
function title(s) {
  return String(s).replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1));
}
function normSection(s) {
  const v = clean(s);
  if (!v) return '';
  if (v === v.toUpperCase()) return title(v.toLowerCase());
  return v;
}
function normExam(s) {
  const v = clean(s);
  if (!v) return '';
  let m = /^CT[\s-]*([12345])$/i.exec(v);
  if (m) return 'CT-' + m[1];
  if (/^[A-Z]{1,4}$/.test(v)) return v;
  m = /^(mid|term)[\s-]*(term|1|2)$/i.exec(v);
  if (m) return title(v.toLowerCase());
  return title(v.toLowerCase());
}
const DAYN = { SUNDAY: 1, MONDAY: 2, TUESDAY: 3, WEDNESDAY: 4, THURSDAY: 5, FRIDAY: 6, SATURDAY: 7 };
const PERIODN = { '1ST': 1, '2ND': 2, '3RD': 3, '4TH': 4, '5TH': 5, '6TH': 6, '7TH': 7, '8TH': 8, '9TH': 9, '10TH': 10 };
const periodNum = (p) => { const s = String(clean(p)).toUpperCase(); return PERIODN[s] || Number(s.replace(/[^\d]/g, '')) || 0; };
const dayName = (d) => { const s = String(clean(d)).toUpperCase(); return DAYN[s] ? title(s.toLowerCase()) : title(s.toLowerCase()); };

/* ---------------- table builders ---------------- */
const T = {};
const put = (t, row) => {
  const merged = Object.assign({ id: uid(), created_at: now }, row);
  (T[t] = T[t] || []).push(merged);
  row.id = merged.id;
  return merged;
};
const summary = [];

/* class (name + section) registry */
const classMap = {};   // "Class 8|Discoverer" -> id
const classRank = (name) => {
  if (name === 'Play Group') return 1;
  if (name === 'Nursery') return 2;
  if (name === 'KG') return 3;
  const m = /^Class (\d+)$/.exec(name);
  return m ? 3 + Number(m[1]) : 90;
};
function ensureClass(rawName, rawSection) {
  const name = normClass(rawName);
  if (!name) return null;
  let section = normSection(rawSection);
  /* numeric "sections" are room numbers that were typed into that column */
  if (/^\d+$/.test(section)) section = '';
  const key = name + '|' + section;
  if (classMap[key]) return classMap[key];
  const row = { name: name, section: section, order_no: classRank(name) * 10 };
  put('classes', row);
  classMap[key] = row.id;
  return row.id;
}

/* teacher registry */
const teacherMap = {}; // lowercase name -> id
function ensureTeacher(rawName) {
  const name = clean(rawName);
  if (!name) return null;
  const key = name.toLowerCase();
  if (teacherMap[key]) return teacherMap[key];
  const row = { name: name, status: 'Active' };
  put('teachers', row);
  teacherMap[key] = row.id;
  return row.id;
}

/* subject registry per class */
const subjectMap = {}; // "classId||subject" -> id
function ensureSubject(classId, rawName) {
  const name = normSubject(rawName);
  if (!name || !classId) return null;
  const key = classId + '||' + name.toLowerCase();
  if (subjectMap[key]) return subjectMap[key];
  const row = { class_id: classId, name: name };
  put('subjects', row);
  subjectMap[key] = row.id;
  return row.id;
}

/* student registry: id = school student id string -> row */
const studentMap = {}; // "sid|classId" -> {id, name, roll}
const studentBySid = {}; // sid -> first match (fallback)
function ensureStudent(sid, name, rawClass, rawSection, extra) {
  const id = clean(sid);
  const nm = clean(name);
  if (!nm) return null;
  const clsId = ensureClass(rawClass, rawSection);
  const key = (id || nm) + '|' + (clsId || '');
  if (studentMap[key]) return studentMap[key];
  const row = Object.assign({
    name: nm, class_id: clsId, roll: id, gender: '', guardian_phone: '', religion: '', status: 'active'
  }, extra || {});
  if (id && extra && extra.enrolled === false) row.status = 'active';
  put('students', row);
  studentMap[key] = row;
  if (id && !studentBySid[id]) studentBySid[id] = row;
  if (!id && !studentBySid[nm.toLowerCase()]) studentBySid[nm.toLowerCase()] = row;
  return row;
}
function findStudent(sid, name, rawClass, rawSection) {
  const id = clean(sid);
  const nm = clean(name);
  const clsId = classMap[normClass(rawClass) + '|' + normSection(rawSection)];
  if (id && studentMap[id + '|' + (clsId || '')]) return studentMap[id + '|' + (clsId || '')];
  if (id && studentBySid[id]) return studentBySid[id];
  if (nm && studentBySid[nm.toLowerCase()]) return studentBySid[nm.toLowerCase()];
  if (id || nm) return ensureStudent(id, nm, rawClass, rawSection, {});
  return null;
}

/* exam registry: school-wide + per class-section */
const examByName = {};
const examByPair = {};
function ensureExam(name, pairId, info) {
  const nm = normExam(name);
  if (!nm) return null;
  const key = nm + '|' + (pairId || '');
  if (examByPair[key]) return examByPair[key];
  const row = Object.assign({ name: nm, class_id: pairId || null, term: '', status: 'upcoming', exam_date: '', note: '' }, info || {});
  if (!row.class_id && examByName[nm]) { examByPair[key] = examByName[nm]; return examByName[nm]; }
  put('exams', row);
  examByPair[key] = row.id;
  if (!row.class_id) examByName[nm] = row.id;
  return row.id;
}
const examOf = (name, pairId) => {
  const nm = normExam(name);
  if (!nm) return null;
  if (pairId && examByPair[nm + '|' + pairId]) return examByPair[nm + '|' + pairId];
  return examByName[nm] || null;
};

/* chapter registry */
const chapterMap = {};
function ensureChapter(classId, subjectId, titleRaw, dates) {
  const t = clean(titleRaw);
  if (!t || !classId || !subjectId) return null;
  const key = classId + '|' + subjectId + '|' + t.toLowerCase();
  if (chapterMap[key]) {
    if (dates) updateRowById(chapterMap[key], 'chapters', dates);
    return chapterMap[key];
  }
  const row = Object.assign({ class_id: classId, subject_id: subjectId, title: t, order_no: 0, start_date: '', end_date: '', status: 'planned' }, dates || {});
  put('chapters', row);
  chapterMap[key] = row.id;
  return row.id;
}
function updateRowById(id, table, patch) {
  const arr = T[table] || [];
  for (const r of arr) if (r.id === id) { Object.assign(r, patch); return; }
}

/* ---------------- 1. settings ---------------- */
(function settings() {
  const s = rowsOf('33');
  const named = (v) => v && !/^\d+([.,]\d+)?$/.test(v);
  const inc = s.slice(1).map((r) => clean(r[0])).filter(named);
  const exp = s.slice(1).map((r) => clean(r[1])).filter(named);
  put('settings', { key: 'income_categories', value: inc.join(',') });
  put('settings', { key: 'expense_categories', value: exp.join(',') });
  put('settings', { key: 'imported_from', value: 'Update Task Expense and Students Manage 1.4' });
  /* period times */
  const pt = rowsOf('15');
  const times = {};
  pt.slice(1).forEach((r) => {
    const p = periodNum(r[0]);
    if (!p) return;
    times[p] = { start: timeOf(r[1]), end: timeOf(r[2]) };
  });
  put('settings', { key: 'period_times', value: JSON.stringify(times) });
  summary.push('period_times loaded for ' + Object.keys(times).length + ' periods');
  global.__PERIOD_TIMES = times;
})();
const PT = global.__PERIOD_TIMES || {};

/* ---------------- 2. classes ---------------- */
(function classInfo() {
  const rows = rowsOf('16');
  rows.slice(1).forEach((r) => {
    const id = ensureClass(r[0], r[1]);
    const t = clean(r[2]);
    if (id && t) updateRowById(id, 'classes', { _teacherName: t });
  });
})();

/* ---------------- 3. teachers ---------------- */
(function teachers() {
  const rows = rowsOf('17');
  rows.slice(1).forEach((r) => {
    const name = clean(r[0]);
    if (!name) return;
    const phone = [r[1], r[2], r[3], r[4]].map(clean).find((v) => /^\d{9,14}$/.test(v)) || '';
    const id = ensureTeacher(name);
    updateRowById(id, 'teachers', { phone: phone, designation: '', status: 'Active' });
  });
  /* link section teachers onto classes now that all teachers exist */
  (T.classes || []).forEach((c) => {
    if (c._teacherName) {
      c.teacher_id = teacherMap[c._teacherName.toLowerCase()] || null;
      delete c._teacherName;
    }
  });
})();

/* ---------------- 4. students ---------------- */
(function students() {
  const rows = rowsOf('34');
  rows.slice(1).forEach((r) => {
    const sid = clean(r[0]);
    const name = clean(r[1]);
    if (!name) return;
    const phone = clean(r[4]);
    const rel = clean(r[5]);
    const gen = clean(r[6]);
    ensureStudent(sid, name, r[2], r[3], {
      guardian_phone: /^\d{9,14}$/.test(phone) ? phone : '',
      religion: /^(hinduism|islam|christianity|buddhism)$/i.test(rel) ? title(rel.toLowerCase()) : '',
      gender: /^(male|female)$/i.test(gen) ? title(gen.toLowerCase()) : ''
    });
  });
  const ar = rowsOf('4');
  ar.slice(1).forEach((r) => {
    const sid = clean(r[0]);
    const name = clean(r[1]);
    if (!name) return;
    const s = ensureStudent(sid, name, r[2], r[3], {});
    if (s) s.status = 'archived';
  });
})();

/* ---------------- 5. routine (defines many subjects) ---------------- */
(function routine() {
  const rows = rowsOf('19');
  rows.slice(1).forEach((r) => {
    const day = dayName(r[0]);
    const p = periodNum(r[1]);
    const clsId = ensureClass(r[2], r[3]);
    if (!day || !p || !clsId) return;
    const sub = ensureSubject(clsId, r[4]);
    const t = clean(r[5]);
    if (t && t.toLowerCase() !== 'free') ensureTeacher(t);
    put('routine', {
      class_id: clsId, day: day, period: p, subject_id: sub,
      teacher_id: t ? teacherMap[t.toLowerCase()] || null : null,
      start_time: (PT[p] || {}).start || '', end_time: (PT[p] || {}).end || ''
    });
  });
})();

/* ---------------- 6. marks + exams ---------------- */
(function marks() {
  const rows = rowsOf('40');
  rows.slice(1).forEach((r) => {
    const date = dayOf(r[1]);
    const stu = findStudent(r[2], r[3], r[4], r[5]);
    const clsId = stu ? stu.class_id : ensureClass(r[4], r[5]);
    if (!clsId) return;
    const subjectId = ensureSubject(clsId, r[6]);
    const examName = normExam(r[7]);
    if (!examName || !subjectId || !stu) return;
    const examId = ensureExam(examName, clsId, { exam_date: date });
    const score = num(r[9]);
    const full = num(r[10]);
    const parts = [['mcq', num(r[11])], ['cq', num(r[12])], ['practical', num(r[13])]];
    parts.forEach((p) => {
      if (p[1] === null) return;
      put('marks', { exam_id: examId, student_id: stu.id, subject_id: subjectId, part: p[0], obtained: p[1], full: 0 });
    });
    if (score !== null || full !== null) {
      put('marks', { exam_id: examId, student_id: stu.id, subject_id: subjectId, part: 'total', obtained: score === null ? 0 : score, full: full === null ? 0 : full });
    }
    const topic = clean(r[8]);
    if (topic) ensureChapter(clsId, subjectId, /^chapter/i.test(topic) ? topic : 'Chapter ' + topic, null);
  });
})();

/* ---------------- 6b. exam_subjects (what each exam actually covers) ----------------
   The old app stored the paper's full marks inside each mark row, not in its own
   table, so an exam "covers" a subject exactly when marks exist for that pair.
   MCQ:CQ split 40:60 of the paper total — that is what the one perfect 50-mark
   CT-2 paper shows (20 MCQ + 30 CQ). Papers recorded as a single score (CA, CT-1)
   are written tests, so their full goes to CQ. */
(function examSubjects() {
  const pairs = {};
  (T.marks || []).forEach((m) => {
    if (!m.exam_id || !m.subject_id) return;
    const k = m.exam_id + '|' + m.subject_id;
    const p = pairs[k] || (pairs[k] = { exam_id: m.exam_id, subject_id: m.subject_id, mcq: false, cq: false, full: 0 });
    if (m.part === 'total') p.full = Math.max(p.full, Number(m.full) || 0);
    else if (m.part === 'mcq' || m.part === 'cq') p[m.part] = true;
  });
  Object.values(pairs).forEach((p) => {
    const mcq = (p.mcq || p.cq) ? Math.round(p.full * 0.4) : 0;
    const cq = p.full - mcq;
    put('exam_subjects', {
      exam_id: p.exam_id, subject_id: p.subject_id,
      mcq_full: mcq, cq_full: cq, practical_full: 0, pass_mark: 0
    });
  });
})();

/* ---------------- 7. exam settings (school-wide exams) ---------------- */
(function examSettings() {
  const rows = rowsOf('8');
  rows.slice(1).forEach((r) => {
    const nm = normExam(r[1]);
    if (!nm) return;
    const st = clean(r[2]).toLowerCase();
    ensureExam(nm, null, {
      term: clean(r[0]),
      status: st === 'completed' ? 'done' : st === 'active' ? 'ongoing' : 'upcoming',
      exam_date: dayOf(r[3]),
      note: [dayOf(r[3]), dayOf(r[4])].filter(Boolean).join(' to ')
    });
  });
  /* exam names that only appear in roster-style sheets */
  ['20', '22', '11', '7', '10'].forEach((gid) => {
    rowsOf(gid).slice(1).forEach((r) => {
      const nm = normExam(gid === '20' ? r[1] : gid === '22' ? r[4] : gid === '11' ? r[1] : gid === '7' ? r[1] : r[1]);
      if (nm) ensureExam(nm, null, { term: clean(gid === '20' ? r[0] : gid === '22' ? r[5] : r[0]) });
    });
  });
})();

/* ---------------- 8. exam schedules (Exam_Routine) ---------------- */
(function examSchedules() {
  const rows = rowsOf('20');
  rows.slice(1).forEach((r) => {
    const nm = normExam(r[1]);
    const clsId = ensureClass(r[4], r[5]);
    if (!nm || !clsId) return;
    const examId = ensureExam(nm, clsId, { exam_date: dayOf(r[2]) });
    const rawSec = clean(r[5]);
    put('exam_schedules', {
      exam_id: examId, date: dayOf(r[2]), period: 0,
      subject_id: ensureSubject(clsId, r[6]),
      room: clean(r[9]) || (/^\d+$/.test(rawSec) ? rawSec : ''),
      start_time: timeOf(r[7]), end_time: timeOf(r[8]),
      note: ''
    });
  });
})();

/* ---------------- 9. chapters ---------------- */
(function chapters() {
  const cp = rowsOf('3');
  cp.slice(1).forEach((r) => {
    const clsId = ensureClass(r[1], r[2]);
    const sub = ensureSubject(clsId, r[3]);
    ensureChapter(clsId, sub, r[4], { start_date: dayOf(r[5]), end_date: dayOf(r[6]), status: 'ongoing' });
  });
  /* QB chapter lists (no header row) */
  const qs = rowsOf('29');
  qs.forEach((r) => {
    const clsId = ensureClass(r[0], '');
    const sub = ensureSubject(clsId, r[1]);
    ensureChapter(clsId, sub, r[2], null);
  });
  /* chapters named inside the question banks */
  ['24', '26', '28'].forEach((gid) => {
    rowsOf(gid).slice(1).forEach((r) => {
      const clsId = ensureClass(r[0], '');
      const sub = ensureSubject(clsId, r[1]);
      ensureChapter(clsId, sub, r[2], null);
    });
  });
})();

/* ---------------- 10. lesson plans ---------------- */
(function lessonPlans() {
  const lp = rowsOf('2');
  lp.slice(1).forEach((r) => {
    const clsId = ensureClass(r[1], r[2]);
    const sub = ensureSubject(clsId, r[3]);
    const ch = ensureChapter(clsId, sub, r[4], null);
    const notes = [
      r[7] && 'LO: ' + clean(r[7]),
      r[8] && 'SC: ' + clean(r[8]),
      r[9] && 'Starter: ' + clean(r[9]),
      r[10] && 'Main: ' + clean(r[10]),
      r[11] && 'Practice: ' + clean(r[11]),
      r[12] && 'Wrap-up: ' + clean(r[12]),
      r[13] && 'Materials: ' + clean(r[13]),
      r[14] && 'Diff.: ' + clean(r[14]),
      r[15] && 'CW: ' + clean(r[15]),
      r[16] && 'HW: ' + clean(r[16])
    ].filter(Boolean).join(' | ');
    put('lesson_plans', {
      date: dayOf(r[6]), class_id: clsId, subject_id: sub, chapter_id: ch,
      period: num(r[5]) || 0, topic: clean(r[4]), done: false, notes: notes
    });
  });
  const ls = rowsOf('39');
  ls.slice(1).forEach((r) => {
    const clsId = ensureClass(r[2], r[3]);
    const sub = ensureSubject(clsId, r[4]);
    put('lesson_plans', {
      date: dayOf(r[1]), class_id: clsId, subject_id: sub, chapter_id: null, period: 0,
      topic: clean(r[5]), done: false,
      notes: [clean(r[6]) && 'CW: ' + clean(r[6]), clean(r[7]) && 'HW: ' + clean(r[7])].filter(Boolean).join(' | ')
    });
  });
})();

/* ---------------- 11. quizzes ---------------- */
(function quizzes() {
  const rows = rowsOf('27');
  const byQuiz = {};
  rows.slice(1).forEach((r) => {
    const qid = clean(r[0]) || clean(r[7]);
    if (!qid) return;
    byQuiz[qid] = byQuiz[qid] || { r: r, list: [] };
    byQuiz[qid].list.push(r);
  });
  Object.keys(byQuiz).forEach((qid) => {
    const g = byQuiz[qid];
    const clsId = ensureClass(g.r[3], g.r[4]);
    const sub = ensureSubject(clsId, g.r[5]);
    put('quizzes', {
      title: clean(g.r[7]) || ('Quiz ' + qid), class_id: clsId, subject_id: sub,
      date: dayOf(g.r[1]), total_mcq: num(g.r[8]) || 0
    });
    const quizRow = (T.quizzes || [])[(T.quizzes || []).length - 1];
    g.list.forEach((r) => {
      const stu = findStudent(r[9], r[10], g.r[3], g.r[4]);
      if (!stu) return;
      put('quiz_scores', {
        quiz_id: quizRow.id, student_id: stu.id,
        correct: num(r[11]) || 0, wrong: num(r[12]) || 0, score: num(r[13]) || 0
      });
    });
  });
})();

/* ---------------- 12. question bank ---------------- */
(function questionBank() {
  const mcq = rowsOf('24');
  mcq.slice(1).forEach((r) => {
    const clsId = ensureClass(r[0], '');
    const sub = ensureSubject(clsId, r[1]);
    const ch = clean(r[2]);
    const chId = ch ? ensureChapter(clsId, sub, ch, null) : null;
    const body = [clean(r[3]), clean(r[4])].filter(Boolean).join(' — ');
    if (!body) return;
    const opts = [r[5], r[6], r[7], r[8]].map(clean).filter(Boolean);
    put('questions', {
      class_id: clsId, subject_id: sub, chapter_id: chId, type: 'mcq', difficulty: '',
      body: body + (clean(r[10]) ? ' [Board: ' + clean(r[10]) + ']' : ''),
      options: opts, answer: clean(r[9]), explain: ''
    });
  });
  const cq = rowsOf('28');
  cq.slice(1).forEach((r) => {
    const clsId = ensureClass(r[0], '');
    const sub = ensureSubject(clsId, r[1]);
    const chId = clean(r[2]) ? ensureChapter(clsId, sub, clean(r[2]), null) : null;
    const stem = clean(r[3]);
    const parts = [];
    const ans = [];
    ['a', 'b', 'c'].forEach((k, i) => {
      const q = clean(r[4 + i * 2]);
      const a = clean(r[5 + i * 2]);
      if (q) parts.push('(' + k + ') ' + q);
      if (a) ans.push('(' + k + ') ' + a);
    });
    if (!parts.length) return;
    put('questions', {
      class_id: clsId, subject_id: sub, chapter_id: chId, type: 'cq', difficulty: '',
      body: [stem, parts.join(' ')].filter(Boolean).join(' ') + (clean(r[10]) ? ' [Board: ' + clean(r[10]) + ']' : ''),
      options: [], answer: '', explain: ans.join(' ')
    });
  });
  const tw = rowsOf('26');
  tw.slice(1).forEach((r) => {
    const clsId = ensureClass(r[0], '');
    const sub = ensureSubject(clsId, r[1]);
    const chId = clean(r[2]) ? ensureChapter(clsId, sub, clean(r[2]), null) : null;
    const body = clean(r[4]);
    if (!body) return;
    put('questions', {
      class_id: clsId, subject_id: sub, chapter_id: chId, type: 'sq', difficulty: clean(r[3]),
      body: body + (clean(r[6]) ? ' [Board: ' + clean(r[6]) + ']' : ''),
      options: [], answer: '', explain: clean(r[5])
    });
  });
})();

/* ---------------- 13. seat plans ---------------- */
(function seatPlans() {
  const rows = rowsOf('11');
  const groups = {};
  rows.slice(1).forEach((r) => {
    const examName = normExam(r[1]);
    const clsId = ensureClass(r[6], r[7]);
    const room = clean(r[2]);
    if (!examName || !clsId) return;
    const key = examName + '|' + clsId + '|' + room;
    groups[key] = groups[key] || [];
    const stu = findStudent(r[4], r[5], r[6], r[7]);
    groups[key].push({ student_id: stu ? stu.id : null, seat: clean(r[3]), roll: clean(r[4]) });
  });
  const roomRows = rowsOf('23');
  const gridByRoom = {};
  roomRows.slice(1).forEach((r) => {
    const room = numFix(clean(r[0]));
    if (room && clean(r[2])) gridByRoom[room] = clean(r[2]);
  });
  Object.keys(groups).forEach((key) => {
    const parts = key.split('|');
    const examId = examOf(parts[0], parts[1]) || ensureExam(parts[0], parts[1], {});
    put('seat_plans', { exam_id: examId, class_id: parts[1], room: parts[2], layout: groups[key] });
    const grid = gridByRoom[numFix(String(parts[2]).replace(/^[A-Za-z]+/, '-').replace(/^-/, ''))] ||
      gridByRoom[parts[2]] || gridByRoom[String(parts[2]).replace(/[^0-9]/g, '')];
    if (grid) put('settings', { key: 'sp_grid_' + examId + '_' + parts[1] + '_' + parts[2], value: grid });
  });
  summary.push('room grids known: ' + Object.keys(gridByRoom).length);
})();

/* ---------------- 14. duty roster ---------------- */
(function duty() {
  const dr = rowsOf('22');
  dr.slice(1).forEach((r) => {
    const t = clean(r[3]);
    const tid = t ? ensureTeacher(t) : null;
    const examId = examOf(normExam(r[4]), null);
    if (!clean(r[1])) return;
    put('duty_roster', {
      exam_id: examId, date: dayOf(r[1]), room: numFix(clean(r[2])),
      teacher_id: tid, note: ''
    });
  });
  const dc = rowsOf('7');
  dc.slice(1).forEach((r) => {
    const t = clean(r[4]);
    const examId = examOf(normExam(r[1]), null);
    if (!clean(r[2])) return;
    put('duty_roster', {
      exam_id: examId, date: dayOf(r[2]), room: numFix(clean(r[3])),
      teacher_id: t ? ensureTeacher(t) : null,
      note: clean(r[1]) + ' · check: ' + (clean(r[5]) === 'Yes' ? 'checked' : 'not checked')
    });
  });
})();

/* ---------------- 15. scrutiny ---------------- */
(function scrutiny() {
  const rows = rowsOf('12');
  rows.slice(1).forEach((r) => {
    const clsId = ensureClass(r[0], '');
    const sub = ensureSubject(clsId, r[1]);
    const dist = dayOf(r[4]);
    const rec = dayOf(r[5]);
    put('scrutiny', {
      exam_id: null, student_id: null, subject_id: sub, date: dist || rec,
      status: rec ? 'done' : 'pending',
      note: [clean(r[0]), clean(r[1]), clean(r[2]) && 'teacher ' + clean(r[2]), num(r[3]) + ' copies',
        dist && 'distributed ' + dist, rec && 'received ' + rec].filter(Boolean).join(' · ')
    });
  });
})();

/* ---------------- 16. finance ---------------- */
(function finance() {
  const lg = rowsOf('31');
  lg.slice(1).forEach((r) => {
    const amount = num(r[5]);
    if (amount === null) return;
    put('ledger', {
      date: dayOf(r[1]), kind: clean(r[2]).toLowerCase() === 'expense' ? 'expense' : 'income',
      category: clean(r[3]), party: '', amount: amount, method: clean(r[6]), note: clean(r[4])
    });
  });
  const bd = rowsOf('41');
  bd.slice(1).forEach((r) => {
    const d = dayOf(r[0]);
    const planned = num(r[2]);
    if (planned === null) return;
    put('budgets', { month: /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : d, category: clean(r[1]), planned: planned });
  });
  const sd = rowsOf('32');
  sd.slice(1).forEach((r) => {
    const amount = num(r[4]);
    if (amount === null) return;
    put('ledger', {
      date: dayOf(r[1]), kind: 'expense', category: clean(r[2]), party: '', amount: amount,
      method: '', note: 'Shop dues: ' + clean(r[3]) + (clean(r[5]) ? ' · status ' + clean(r[5]) : '')
    });
  });
})();

/* ---------------- 17. tasks ---------------- */
(function tasks() {
  const rows = rowsOf('1');
  rows.slice(1).forEach((r) => {
    const titleRaw = clean(r[2]);
    if (!titleRaw) return;
    const st = clean(r[3]).toLowerCase();
    const det = [];
    if (clean(r[3])) det.push('Status: ' + clean(r[3]));
    if (dayOf(r[4])) det.push('Deadline: ' + dayOf(r[4]));
    if (clean(r[5])) det.push('Progress: ' + clean(r[5]));
    put('tasks', {
      date: dayOf(r[1]), title: titleRaw, kind: 'task',
      done: st === 'completed' || st === 'done',
      detail: det.join(' · ')
    });
  });
})();

/* ---------------- 18. class teacher report (aggregated) ---------------- */
(function ctr() {
  const rows = rowsOf('6');
  const groups = {};
  rows.slice(1).forEach((r) => {
    const clsId = ensureClass(r[3], r[4]);
    const d = dayOf(r[2]);
    if (!clsId || !d) return;
    const mon = mondayOf(d);
    const key = clsId + '|' + mon;
    groups[key] = groups[key] || [];
    groups[key].push({ cw: num(r[10]), hw: num(r[11]), resp: num(r[9]), perf: num(r[12]) });
  });
  Object.keys(groups).forEach((key) => {
    const parts = key.split('|');
    const list = groups[key];
    const crit = {};
    const avg = (f) => {
      const v = list.map((x) => x[f]).filter((n) => n !== null);
      return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
    };
    const academic = avg('cw'), homework = avg('hw'), behaviour = avg('resp'), discipline = avg('perf');
    if (academic !== null) crit.Academic = academic;
    if (homework !== null) crit.Homework = homework;
    if (behaviour !== null) crit.Behaviour = behaviour;
    if (discipline !== null) crit.Discipline = discipline;
    if (!Object.keys(crit).length) return;
    put('ctr', { class_id: parts[0], week_start: parts[1], criteria: crit });
  });
})();
function mondayOf(d) {
  const p = d.split('-').map(Number);
  const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  const day = dt.getUTCDay(); /* 0=Sun */
  const back = (day + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - back);
  return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
}

/* ---------------- 19. subject teacher, from who actually takes those periods ---------------- */
(function backfillSubjectTeachers() {
  const tally = {};
  (T.routine || []).forEach((r) => {
    if (!r.subject_id || !r.teacher_id) return;
    const k = r.subject_id + '|' + r.teacher_id;
    tally[k] = (tally[k] || 0) + 1;
  });
  const best = {};
  Object.keys(tally).forEach((k) => {
    const parts = k.split('|');
    const sid = parts[0], tid = parts[1], n = tally[k];
    if (!best[sid] || n > best[sid].n) best[sid] = { tid: tid, n: n };
  });
  (T.subjects || []).forEach((s) => { if (best[s.id]) s.teacher_id = best[s.id].tid; });
})();

/* ---------------- report ---------------- */
const order = ['settings', 'classes', 'teachers', 'students', 'subjects', 'chapters', 'exams', 'exam_schedules',
  'exam_subjects', 'marks', 'routine', 'lesson_plans', 'quizzes', 'quiz_scores', 'questions', 'seat_plans', 'duty_roster',
  'scrutiny', 'ledger', 'budgets', 'tasks', 'ctr'];
console.log('rows per table:');
order.forEach((t) => {
  const arr = T[t] || [];
  if (arr.length) fs.writeFileSync(path.join(OUT, t + '.json'), JSON.stringify(arr));
  console.log('  ' + t + ': ' + arr.length);
});
summary.forEach((s) => console.log('  note: ' + s));
