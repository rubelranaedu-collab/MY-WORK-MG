/* js/screens/examsearch.js — Smart School — Exam Super Search (one box finds
   everything about one exam) + Scrutiny Roster (after-results re-check register).
   Pattern notes:
   - registers with screen(key, { title, render })
   - filter state lives in the hash via go(route, params); the search term is
     URL-encoded when written and decoded when read back
   - event handlers are attached directly to freshly rendered nodes (never the
     delegated on() helper) so re-renders cannot double-fire
*/

screen('supersearch', { title: 'Exam Super Search', render: SxRenderSuperSearch });
screen('scrutiny', { title: 'Scrutiny Roster', render: SxRenderScrutiny });

/* ---------- shared bits ---------- */

function SxHas(list, id) {
  for (var i = 0; i < list.length; i++) { if (list[i].id === id) return true; }
  return false;
}
function SxFind(list, id) {
  return list.filter(function (x) { return x.id === id; })[0] || null;
}
function SxMatch(hay, q) {
  return String(hay === undefined || hay === null ? '' : hay).toLowerCase().indexOf(q) !== -1;
}
function SxEnc(s) { try { return encodeURIComponent(String(s || '')); } catch (e) { return ''; } }
function SxDec(s) {
  if (!s) return '';
  try { return decodeURIComponent(String(s)); } catch (e) { return String(s); }
}
function SxExamOptions(exams) {
  return exams.map(function (e) {
    return { value: e.id, label: e.name + (e.exam_date ? ' (' + e.exam_date + ')' : '') };
  });
}
function SxClassOptions(classes) {
  return mineFirst(classes)
    .map(function (c) { return { value: c.id, label: clsName(c) }; });
}
function SxClassLabel(c) {
  if (!c) return '—';
  return clsName(c);
}
function SxPartLabel(p) {
  if (p === 'mcq') return 'MCQ';
  if (p === 'cq') return 'CQ';
  if (p === 'practical') return 'Practical';
  if (p === 'total') return 'Total';
  return String(p || '—');
}
/* seat lookup from seat_plans layouts for one exam: student_id -> {seat, room}
   (same read pattern as epSeatMap in examops.js; layout entries are {student_id, seat, roll}) */
function SxSeatMap(plans) {
  var m = {};
  plans.forEach(function (p) {
    var layout = p.layout;
    if (typeof layout === 'string') { try { layout = JSON.parse(layout); } catch (e) { layout = []; } }
    (Array.isArray(layout) ? layout : []).forEach(function (cell) {
      if (cell && cell.student_id) m[cell.student_id] = { seat: cell.seat, room: p.room || '' };
    });
  });
  return m;
}
function SxLinesHtml(lines) {
  if (!lines || !lines.length) return '—';
  return lines.map(function (l) {
    var pct = l.pct === null || l.pct === undefined ? '—' : Math.round(l.pct) + '%';
    return esc(l.subject) + ' ' + esc(l.obtained) + '/' + esc(l.full) + ' (' + pct +
      (l.grade ? ', ' + esc(l.grade) : '') + ')';
  }).join('<br>');
}

/* ---------- 1. Exam Super Search ---------- */

async function SxRenderSuperSearch(holder, params) {
  params = params || {};
  var L = await lookups();
  if (!L.exams.length) {
    holder.innerHTML = page('Exam Super Search', 'One box that finds everything about one exam.') +
      emptyState('No exams yet. Create one under Exam Manager → Exam manager first.');
    return;
  }
  var exam = SxFind(L.exams, params.exam) || L.exams[0];
  var query = SxDec(params.q).trim();
  var school = await getSchool() || { name: 'My School' };

  var html = page('Exam Super Search', 'Find a student, roll, subject, room or teacher inside one exam');
  html += filterBar(
    selectHtml('SxExam', SxExamOptions(L.exams), exam.id, 'Exam') +
    '<div class="sx-qbox"><label for="SxQuery">Search</label>' +
    '<input id="SxQuery" type="text" autocomplete="off" value="' + esc(query) + '" ' +
    'placeholder="student name, roll, subject, room or teacher..."></div>' +
    ' <button class="btn" id="SxGo">Search</button>' +
    ' <button class="btn ghost noprint" id="SxClear">Clear</button>' +
    ' <button class="btn ghost noprint" id="SxPrint">Print results</button>');

  var data = null;
  if (query.length >= 2) {
    data = await SxGatherSearch(exam, query, L);
    html += SxChipsHtml(data);
    if (SxAnyHit(data)) {
      html += SxSectionsHtml(data);
    } else {
      html += emptyState('Nothing found for "' + query + '" in the exam "' + exam.name + '". ' +
        'Tip: names must match the roster spelling exactly — try a shorter word or check the class / room name.');
    }
  } else if (query) {
    html += '<div class="okbox">Type at least 2 characters to search.</div>';
  } else {
    html += '<div class="sx-hint">Pick an exam, then type a search term: a student name or roll, ' +
      'a subject, a room or a teacher on duty.</div>';
  }
  holder.innerHTML = html;

  var examSel = q('[name="SxExam"]', holder);
  var qInput = q('#SxQuery', holder);
  function runSearch() {
    var term = String(qInput.value || '').trim();
    if (term.length < 2) {
      q('#SxQuery', holder).focus();
      return;
    }
    go('supersearch', { exam: examSel.value, q: SxEnc(term) });
  }
  if (examSel) examSel.onchange = function () {
    go('supersearch', { exam: this.value, q: SxEnc(String(qInput.value || '').trim()) });
  };
  if (qInput) qInput.onkeydown = function (e) { if (e.key === 'Enter') runSearch(); };
  var goBtn = q('#SxGo', holder);
  if (goBtn) goBtn.onclick = runSearch;
  var clearBtn = q('#SxClear', holder);
  if (clearBtn) clearBtn.onclick = function () {
    confirmBox('Clear the search term and results?', async function () {
      go('supersearch', { exam: examSel.value });
    });
  };
  var printBtn = q('#SxPrint', holder);
  if (printBtn) printBtn.onclick = function () {
    guard(async function () {
      if (!data || !SxAnyHit(data)) throw new Error('Search first — there are no results to print yet.');
      var printHtml = '<div class="sx-print-head"><h2>' + esc(schoolName(school)) + '</h2>' +
        '<div>' + esc(exam.name) + (exam.exam_date ? ' · ' + esc(exam.exam_date) : '') + '</div>' +
        '<div>Super search for: "' + esc(query) + '" · printed ' + esc(ymd()) + '</div></div>' +
        SxSectionsHtml(data);
      printArea(el('<div class="reportcard sx-print">' + printHtml + '</div>'));
    });
  };
}

async function SxGatherSearch(exam, query, L) {
  var q = query.toLowerCase();

  /* seat map for this exam (may be empty early in the year) */
  var plans = (await allCached('seat_plans')).filter(function (p) { return p.exam_id === exam.id; });
  var seats = SxSeatMap(plans);

  /* students matched by name / roll / id */
  var students = L.students.filter(function (s) {
    return s.status !== 'archived' && (SxMatch(s.name, q) || SxMatch(s.roll, q) || SxMatch(s.id, q));
  }).map(function (s) {
    var seatInfo = seats[s.id] || null;
    return {
      id: s.id, roll: s.roll, name: s.name, cls: SxClassLabel(L.classById[s.class_id]),
      seat: seatInfo ? String(seatInfo.seat || '') : '', room: seatInfo ? seatInfo.room : '', lines: null
    };
  });
  var results = await examResults(exam.id, null);
  var resBy = {};
  results.rows.forEach(function (r) { resBy[r.student.id] = r; });
  students.forEach(function (row) {
    var r = resBy[row.id];
    row.lines = r ? r.lines : null;
  });

  /* subjects / papers matched */
  var esAll = (await allCached('exam_subjects')).filter(function (x) { return x.exam_id === exam.id; });
  var marksAll = (await allCached('marks')).filter(function (m) { return m.exam_id === exam.id; });
  var target = L.students.filter(function (s) {
    return s.status !== 'archived' && (!exam.class_id || s.class_id === exam.class_id);
  }).length;
  var subjects = esAll.filter(function (x) {
    var su = L.subjectById[x.subject_id] || {};
    return SxMatch(su.name, q) || SxMatch(su.short_code, q);
  }).map(function (x) {
    var srows = marksAll.filter(function (m) { return m.subject_id === x.subject_id; });
    var enteredMap = {};
    srows.forEach(function (m) { if (m.student_id) enteredMap[m.student_id] = 1; });
    var entered = Object.keys(enteredMap).length;
    return {
      name: (L.subjectById[x.subject_id] || {}).name || '?',
      mcq: Number(x.mcq_full) || 0, cq: Number(x.cq_full) || 0, practical: Number(x.practical_full) || 0,
      pass: x.pass_mark === null || x.pass_mark === undefined ? '' : String(x.pass_mark),
      rowCount: srows.length, entered: entered, missing: Math.max(0, target - entered)
    };
  });

  /* rooms matched (seat plan rooms + duty rooms) */
  var roomSet = {};
  plans.forEach(function (p) { if (p.room && SxMatch(p.room, q)) roomSet[p.room] = 0; });
  Object.keys(roomSet).forEach(function (r) { roomSet[r] = 0; });
  Object.keys(seats).forEach(function (sid) {
    var r = seats[sid].room;
    if (r && roomSet[r] !== undefined) roomSet[r]++;
  });
  var rooms = Object.keys(roomSet).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });

  /* duty rows matched by room / teacher / note */
  var teacherById = {};
  L.teachers.forEach(function (t) { teacherById[t.id] = t; });
  var dutyAll = (await allCached('duty_roster')).filter(function (d) { return d.exam_id === exam.id; });
  var duty = dutyAll.filter(function (d) {
    return SxMatch(d.room, q) || SxMatch((teacherById[d.teacher_id] || {}).name, q) || SxMatch(d.note, q);
  }).sort(function (a, b) {
    return String(a.date || '').localeCompare(String(b.date || '')) || (Number(a.period) || 0) - (Number(b.period) || 0);
  }).map(function (d) {
    return {
      date: d.date || '', period: d.period, room: d.room || '',
      teacher: (teacherById[d.teacher_id] || {}).name || '— unassigned —', note: d.note || ''
    };
  });

  /* individual marks rows behind the query */
  var marks = marksAll.filter(function (m) {
    var st = L.studentById[m.student_id] || {};
    var su = L.subjectById[m.subject_id] || {};
    return SxMatch(st.name, q) || SxMatch(st.roll, q) || SxMatch(su.name, q) || SxMatch(m.part, q);
  }).map(function (m) {
    var st = L.studentById[m.student_id] || {};
    return {
      id: m.id, student: (st.name || '?') + (st.roll ? ' (' + st.roll + ')' : ''),
      subject: (L.subjectById[m.subject_id] || {}).name || '?', part: SxPartLabel(m.part),
      obtained: m.obtained, full: m.full
    };
  });

  return { students: students, subjects: subjects, rooms: rooms, roomSeats: roomSet, duty: duty, marks: marks, examId: exam.id };
}

function SxAnyHit(d) {
  return !!(d && (d.students.length || d.subjects.length || d.rooms.length || d.duty.length || d.marks.length));
}

function SxChipsHtml(d) {
  return '<div class="sx-chips chip-row">' +
    chip(d.students.length + ' students', 'blue') +
    chip(d.subjects.length + ' subjects', '') +
    chip(d.rooms.length + ' rooms', '') +
    chip(d.duty.length + ' duty rows', 'amber') +
    chip(d.marks.length + ' marks rows', 'gray') +
    '</div>';
}

function SxSectionsHtml(d) {
  var html = '';
  if (d.students.length) {
    html += card('Students matched (' + d.students.length + ')', tableHtml([
      { label: 'Roll', render: function (r) { return esc(r.roll || '—'); } },
      { label: 'Name', render: function (r) { return '<b>' + esc(r.name) + '</b>'; } },
      { label: 'Class', render: function (r) { return esc(r.cls); } },
      { label: 'Seat', render: function (r) { return esc(r.seat || '—'); } },
      { label: 'Room', render: function (r) { return esc(r.room || '—'); } },
      { label: 'Marks for this exam', render: function (r) { return SxLinesHtml(r.lines); } }
    ], d.students, { empty: 'No students match.' }), 'sx-card sx-wide');
  }
  if (d.subjects.length) {
    html += card('Subjects / papers matched (' + d.subjects.length + ')', tableHtml([
      { label: 'Subject', render: function (r) { return '<b>' + esc(r.name) + '</b>'; } },
      { label: 'Full marks (MCQ / CQ / Practical)', render: function (r) { return esc(r.mcq + ' / ' + r.cq + ' / ' + r.practical); } },
      { label: 'Pass mark', align: 'right', render: function (r) { return esc(r.pass || '—'); } },
      { label: 'Marks rows', align: 'right', render: function (r) { return esc(r.rowCount); } },
      { label: 'Students entered', align: 'right', render: function (r) { return esc(r.entered); } },
      { label: 'Missing', align: 'right', render: function (r) {
          return r.missing ? chip(r.missing + ' missing', 'amber') : chip('all in', 'green'); } }
    ], d.subjects, { empty: 'No subjects match.' }), 'sx-card sx-wide');
  }
  if (d.rooms.length || d.duty.length) {
    var inner = '';
    if (d.rooms.length) {
      inner += '<div class="chip-row" style="margin-bottom:10px">' + d.rooms.map(function (r) {
        return chip(r + ' · ' + (d.roomSeats[r] || 0) + ' seated', '');
      }).join(' ') + '</div>';
    }
    if (d.duty.length) {
      inner += tableHtml([
        { label: 'Date', render: function (r) { return esc(r.date || '—'); } },
        { label: 'Period', render: function (r) { return esc(r.period != null && r.period !== '' ? 'P' + r.period : '—'); } },
        { label: 'Room', render: function (r) { return '<b>' + esc(r.room || '—') + '</b>'; } },
        { label: 'Teacher on duty', render: function (r) { return esc(r.teacher); } },
        { label: 'Note', render: function (r) { return esc(r.note || ''); } }
      ], d.duty, { empty: 'No duty rows match.' });
    } else {
      inner += emptyState('No duty rows for these rooms yet. Add them under Exam Manager → Invigilator duty.');
    }
    html += card('Rooms / teachers on duty (' + d.rooms.length + ' rooms · ' + d.duty.length + ' duty rows)', inner, 'sx-card sx-wide');
  }
  if (d.marks.length) {
    var show = d.marks.slice(0, 200);
    var note = d.marks.length > show.length
      ? '<div class="sx-note">Showing the first 200 of ' + d.marks.length + ' marks rows — narrow the search.</div>' : '';
    html += card('Marks detail matched (' + d.marks.length + ')', tableHtml([
      { label: 'Student', render: function (r) { return esc(r.student); } },
      { label: 'Subject', render: function (r) { return esc(r.subject); } },
      { label: 'Part', render: function (r) { return esc(r.part); } },
      { label: 'Obtained', align: 'right', render: function (r) { return esc(r.obtained); } },
      { label: 'Full', align: 'right', render: function (r) { return esc(r.full); } },
      { label: '', render: function () {
          return '<button class="btn small ghost" data-go="marks" data-exam="' + esc(d.examId) + '">Edit</button>'; } }
    ], show, { empty: 'No marks rows match.' }) + note, 'sx-card sx-wide');
  }
  return html;
}

/* ---------- 2. Scrutiny Roster ---------- */

async function SxRenderScrutiny(holder, params) {
  params = params || {};
  var L = await lookups();
  var school = await getSchool() || { name: 'My School' };
  var all = await allCached('scrutiny');

  var examId = SxHas(L.exams, params.exam) ? params.exam : '';
  var clsId = SxHas(L.classes, params.cls) ? params.cls : '';
  var status = ['pending', 'done', 'filed'].indexOf(params.status) >= 0 ? params.status : '';
  var month = /^\d{4}-\d{2}$/.test(String(params.month || '')) ? String(params.month) : '';

  var rows = all.filter(function (r) {
    if (examId && r.exam_id !== examId) return false;
    if (status && String(r.status || '') !== status) return false;
    if (month && String(r.date || '').slice(0, 7) !== month) return false;
    if (clsId) {
      var st = L.studentById[r.student_id];
      if (!st || st.class_id !== clsId) return false;
    }
    return true;
  }).sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });

  var counts = { pending: 0, done: 0, filed: 0 };
  rows.forEach(function (r) { if (counts[r.status] !== undefined) counts[r.status]++; });

  var html = page('Scrutiny Roster', 'After-results re-check register — who asked, for which subject, and the outcome');
  html += filterBar(
    selectHtml('SxfExam', [{ value: '', label: 'All exams' }].concat(SxExamOptions(L.exams)), examId, 'Exam') +
    selectHtml('SxfClass', [{ value: '', label: 'All classes' }].concat(SxClassOptions(L.classes)), clsId, 'Class') +
    selectHtml('SxfStatus', [
      { value: '', label: 'All statuses' }, { value: 'pending', label: 'Pending' },
      { value: 'done', label: 'Done' }, { value: 'filed', label: 'Filed' }
    ], status, 'Status') +
    '<div class="sx-qbox"><label for="SxMonth">Month</label><input id="SxMonth" type="month" value="' + esc(month) + '"></div>' +
    ' <button class="btn" id="SxAdd">+ Add request</button>' +
    ' <button class="btn ghost noprint" id="SxPrintRoster">Print roster</button>');

  html += '<div class="stats">' +
    statTile(rows.length, 'Requests', '') +
    statTile(counts.pending, 'Pending', 'amber') +
    statTile(counts.done, 'Done', 'green') +
    statTile(counts.filed, 'Filed', '') +
    '</div>';

  var cols = [
    { label: 'Date', render: function (r) { return esc(r.date || '—'); } },
    { label: 'Student', render: function (r) {
        var st = L.studentById[r.student_id] || {};
        return esc((st.roll ? st.roll + ' · ' : '') + (st.name || 'Unknown student')); } },
    { label: 'Class', render: function (r) {
        var st = L.studentById[r.student_id] || {};
        return esc(SxClassLabel(L.classById[st.class_id])); } },
    { label: 'Exam', render: function (r) { return esc((L.examById[r.exam_id] || {}).name || '—'); } },
    { label: 'Subject', render: function (r) { return esc((L.subjectById[r.subject_id] || {}).name || '—'); } },
    { label: 'Status', render: function (r) { return SxStatusChip(r.status); } },
    { label: 'Note', render: function (r) { return esc(r.note || ''); } },
    { label: 'Actions', render: function (r) {
        return '<div class="sx-actions">' +
          '<button class="btn small ghost" data-edit="' + esc(r.id) + '">Edit</button>' +
          '<button class="btn small danger" data-del="' + esc(r.id) + '">Delete</button></div>'; } }
  ];
  if (rows.length) {
    html += card('Requests (' + rows.length + ')',
      '<div class="sx-wide">' + tableHtml(cols, rows, { empty: '' }) + '</div>', 'sx-card');
  } else if (!all.length) {
    html += emptyState('No scrutiny requests yet. Use + Add request when a student asks for a re-check.');
  } else {
    html += emptyState('No requests match these filters. Clear the exam / class / status / month filters above.');
  }
  holder.innerHTML = html;

  q('[name="SxfExam"]', holder).onchange = function () { go('scrutiny', { exam: this.value, cls: clsId, status: status, month: month }); };
  q('[name="SxfClass"]', holder).onchange = function () { go('scrutiny', { exam: examId, cls: this.value, status: status, month: month }); };
  q('[name="SxfStatus"]', holder).onchange = function () { go('scrutiny', { exam: examId, cls: clsId, status: this.value, month: month }); };
  var monthInp = q('#SxMonth', holder);
  if (monthInp) monthInp.onchange = function () { go('scrutiny', { exam: examId, cls: clsId, status: status, month: this.value }); };

  q('#SxAdd', holder).onclick = function () {
    guard(async function () { SxScrutinyForm(null, L); });
  };
  q('#SxPrintRoster', holder).onclick = function () {
    guard(async function () {
      if (!rows.length) throw new Error('Nothing to print — no requests match these filters.');
      printArea(SxRosterPrintNode(school, L, rows, examId, month));
    });
  };
  qa('[data-edit]', holder).forEach(function (b) {
    b.onclick = function () {
      var r = SxFind(rows, b.dataset.edit);
      if (r) guard(async function () { SxScrutinyForm(r, L); });
    };
  });
  qa('[data-del]', holder).forEach(function (b) {
    b.onclick = function () {
      var r = SxFind(rows, b.dataset.del);
      if (!r) return;
      var st = L.studentById[r.student_id] || {};
      confirmBox('Delete the scrutiny request for ' + (st.name || 'this student') + '?', async function () {
        await deleteRow('scrutiny', r.id);
        go('scrutiny', { exam: examId, cls: clsId, status: status, month: month });
      });
    };
  });
}

function SxStatusChip(s) {
  if (s === 'done') return chip('done', 'green');
  if (s === 'filed') return chip('filed', 'gray');
  return chip('pending', 'amber');
}

function SxRosterPrintNode(school, L, rows, examId, month) {
  var exam = examId ? SxFind(L.exams, examId) : null;
  var whenLine = exam ? exam.name : (month ? 'Month ' + month : 'All exams');
  var printCols = [
    { label: 'Date', render: function (r) { return esc(r.date || '—'); } },
    { label: 'Student', render: function (r) {
        var st = L.studentById[r.student_id] || {};
        return esc((st.roll ? st.roll + ' · ' : '') + (st.name || '?')); } },
    { label: 'Class', render: function (r) {
        var st = L.studentById[r.student_id] || {};
        return esc(SxClassLabel(L.classById[st.class_id])); } },
    { label: 'Exam', render: function (r) { return esc((L.examById[r.exam_id] || {}).name || '—'); } },
    { label: 'Subject', render: function (r) { return esc((L.subjectById[r.subject_id] || {}).name || '—'); } },
    { label: 'Status', render: function (r) { return esc(String(r.status || 'pending')); } },
    { label: 'Note', render: function (r) { return esc(r.note || ''); } }
  ];
  var inner = '<div class="sx-print-head"><h2>' + esc(schoolName(school)) + '</h2>' +
    '<div><b>Scrutiny Roster</b> — ' + esc(whenLine) + '</div>' +
    '<div>Printed ' + esc(ymd()) + ' · ' + rows.length + ' request(s)</div></div>' +
    tableHtml(printCols, rows, { empty: '' }) +
    '<div class="sx-sigs"><div class="sx-sig"><span></span>Class Teacher</div>' +
    '<div class="sx-sig"><span></span>Headmaster</div></div>';
  return el('<div class="reportcard sx-print">' + inner + '</div>');
}

function SxScrutinyForm(row, L) {
  var isEdit = !!row;
  var st = row ? (L.studentById[row.student_id] || {}) : {};
  var body = '<div class="row">' +
    '<div class="field"><label>Date</label><input name="SxFDate" type="date" value="' + esc(row ? (row.date || '') : ymd()) + '"></div>' +
    '<div class="field"><label>Exam</label>' + selectHtml('SxFExam',
      [{ value: '', label: '— pick exam —' }].concat(SxExamOptions(L.exams)),
      row ? (row.exam_id || '') : '') + '</div>' +
    '<div class="field"><label>Class</label>' + selectHtml('SxFClass',
      [{ value: '', label: 'All classes' }].concat(SxClassOptions(L.classes)),
      st.class_id || '') + '</div>' +
    '</div><div class="row">' +
    '<div class="field"><label>Student</label><select name="SxFStudent"><option value="">— pick student —</option></select></div>' +
    '<div class="field"><label>Subject</label><select name="SxFSubject"><option value="">— pick subject —</option></select></div>' +
    '<div class="field"><label>Status</label>' + selectHtml('SxFStatus',
      [{ value: 'pending', label: 'pending' }, { value: 'done', label: 'done' }, { value: 'filed', label: 'filed' }],
      row ? (row.status || 'pending') : 'pending') + '</div>' +
    '</div><div class="field"><label>Note</label><textarea name="SxFNote" rows="3" ' +
    'placeholder="what was asked, what was found...">' + esc(row ? (row.note || '') : '') + '</textarea></div>';

  var bg = modal(isEdit ? 'Edit scrutiny request' : 'Add scrutiny request', body, async function (bgEl) {
    var data = {
      date: q('[name="SxFDate"]', bgEl).value.trim(),
      exam_id: q('[name="SxFExam"]', bgEl).value,
      student_id: q('[name="SxFStudent"]', bgEl).value,
      subject_id: q('[name="SxFSubject"]', bgEl).value,
      status: q('[name="SxFStatus"]', bgEl).value || 'pending',
      note: q('[name="SxFNote"]', bgEl).value.trim()
    };
    if (!data.date) throw new Error('Please pick a date.');
    if (!data.student_id) throw new Error('Please pick a student (pick a class first if the list is empty).');
    if (isEdit) await updateRow('scrutiny', row.id, data);
    else await insertRow('scrutiny', data);
  }, isEdit ? 'Save' : 'Add');

  var classSel = q('[name="SxFClass"]', bg);
  var examSel = q('[name="SxFExam"]', bg);
  classSel.onchange = function () {
    guard(async function () { await SxFillStudents(bg, classSel.value, ''); });
  };
  examSel.onchange = function () {
    guard(async function () { await SxFillSubjects(bg, examSel.value, ''); });
  };
  guard(async function () {
    await SxFillStudents(bg, st.class_id || '', row ? row.student_id : '');
    await SxFillSubjects(bg, row ? (row.exam_id || '') : '', row ? row.subject_id : '');
  });
}

/* student options follow the class select inside the modal; re-read allCached('students') */
async function SxFillStudents(bg, classId, keep) {
  var stu = (await allCached('students')).filter(function (s) {
    return s.status !== 'archived' && (!classId || s.class_id === classId);
  }).sort(function (a, b) {
    return String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true }) ||
      String(a.name || '').localeCompare(String(b.name || ''));
  });
  var sel = q('[name="SxFStudent"]', bg);
  if (!sel) return;
  var keepId = keep || sel.value;
  sel.innerHTML = '<option value="">— pick student —</option>' + stu.map(function (s) {
    return '<option value="' + esc(s.id) + '">' + esc((s.roll ? s.roll + ' · ' : '') + s.name) + '</option>';
  }).join('');
  for (var i = 0; i < sel.options.length; i++) {
    if (sel.options[i].value === keepId) { sel.value = keepId; return; }
  }
  sel.value = '';
}

async function SxFillSubjects(bg, examId, keep) {
  var sel = q('[name="SxFSubject"]', bg);
  if (!sel) return;
  var keepId = keep || sel.value;
  var names = [];
  if (examId) {
    var es = (await allCached('exam_subjects')).filter(function (x) { return x.exam_id === examId; });
    var subs = await allCached('subjects');
    var subById = {};
    subs.forEach(function (s) { subById[s.id] = s; });
    names = es.map(function (x) { return { value: x.subject_id, label: (subById[x.subject_id] || {}).name || '?' }; });
  }
  if (!names.length) {
    names = (await allCached('subjects')).map(function (s) { return { value: s.id, label: s.name }; });
  }
  sel.innerHTML = '<option value="">— pick subject —</option>' + names.map(function (o) {
    return '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>';
  }).join('');
  for (var i = 0; i < sel.options.length; i++) {
    if (sel.options[i].value === keepId) { sel.value = keepId; return; }
  }
  sel.value = '';
}
