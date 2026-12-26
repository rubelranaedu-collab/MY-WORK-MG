/* Smart School — My Class Hub: one page per class, the single place I go to
   run a class — schedule, lesson plans, CW/HW + attendance entries, marks and
   performance, and every class report, all deep-linked to the real editors.

   Pattern follows js/screens/overview.js:
   - register with screen(key, { title, render })
   - read via data.js helpers (lookups, allCached, examResults, chapterProgress,
     todayClasses, rosterForClass, myClassIds, mineFirst, clsName, ymd, dayName)
   - render via ui.js blocks (page, card, chip, statTile, tableHtml, tabsHtml,
     filterBar, emptyState, progressBar, selectHtml, esc, el, q, qa)
   - every module-local helper is prefixed hub* (single shared global scope)
   - writes go through updateRow + render('classhub', {cls, tab, flash}) only;
     marking/picking never duplicates another screen's editor.

   Marks rule (data.js examResults): a 'total' marks row is authoritative and
   is never added to the part rows — we reuse examResults, so the rule holds. */

screen('classhub', { title: 'My Class Hub', render: renderClassHub });

var HUB_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'schedule', label: 'Schedule' },
  { key: 'plans', label: 'Lesson plans' },
  { key: 'entries', label: 'Entries' },
  { key: 'marks', label: 'Marks & performance' },
  { key: 'reports', label: 'Reports' }
];
var HUB_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/* ---- tiny local formatters ---- */

function hubTabOf(k) {
  for (var i = 0; i < HUB_TABS.length; i++) if (HUB_TABS[i].key === k) return k;
  return 'overview';
}
function hubToMin(hm) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function hubPct(x) {
  return (x === null || x === undefined || isNaN(x)) ? '—' : (Math.round(x * 10) / 10) + '%';
}
function hubGradeTone(g) {
  if (!g || g === '-') return 'gray';
  if (g[0] === 'A') return 'green';
  if (g[0] === 'B') return 'blue';
  if (g === 'C' || g === 'D') return 'amber';
  return 'red';
}
function hubAttr(v) { return esc(v == null ? '' : String(v)); }

/* ---- exam selection for this class (honest: only exams THIS class has) ---- */

/* exams that have at least one marks row for a student of this class,
   oldest first; school-wide exams (no class_id) count too. */
async function hubExamsWithMarks(L, clsId) {
  var roster = await rosterForClass(clsId);
  var idSet = {};
  roster.forEach(function (s) { idSet[s.id] = 1; });
  var marksAll = await allCached('marks');
  return L.exams
    .filter(function (e) { return e.class_id === clsId || !e.class_id; })
    .sort(function (a, b) { return String(a.exam_date || '').localeCompare(String(b.exam_date || '')); })
    .filter(function (e) {
      return marksAll.some(function (m) { return m.exam_id === e.id && idSet[m.student_id]; });
    });
}
function hubClassExamsDesc(L, clsId) {
  return L.exams
    .filter(function (e) { return e.class_id === clsId || !e.class_id; })
    .sort(function (a, b) { return String(b.exam_date || '').localeCompare(String(a.exam_date || '')); });
}

/* ============================ screen shell ============================ */

async function renderClassHub(holder, params) {
  params = params || {};
  var L = await lookups();
  if (!L.classes.length) {
    holder.innerHTML = page('My Class Hub', 'One page per class: schedule, lesson plans, entries, marks, reports') +
      emptyState('No classes yet. Add them under Academics → Classes & sections.');
    return;
  }

  /* scope to MY classes first — this is my personal workspace */
  var mineIds = await myClassIds();
  var mineList = mineFirst(L.classes.filter(function (c) { return mineIds.indexOf(c.id) >= 0; }));
  var clsId = (clsFilterRows(L.classes, params.cls)[0] || mineList[0] || mineFirst(L.classes)[0] || {}).id;
  var c = L.classById[clsId];
  if (!c) {
    holder.innerHTML = page('My Class Hub', '') + emptyState('That class no longer exists. Pick one from My Classes.');
    return;
  }
  var tab = hubTabOf(params.tab);

  var html = page('My Class Hub', clsName(c) + ' — everything for this class in one page',
    '<button class="btn ghost" data-go="myclasses">My classes</button>');
  html += filterBar(clsSectionFilterHtml(mineFirst(L.classes), clsId, { single: true }));
  html += tabsHtml(HUB_TABS, tab);
  if (params.flash) html += '<div class="okbox">' + esc(params.flash) + '</div>';

  var inner;
  if (tab === 'schedule') inner = await hubSchedule(L, c, clsId);
  else if (tab === 'plans') inner = await hubPlans(L, c, clsId);
  else if (tab === 'entries') inner = await hubEntries(L, c, clsId);
  else if (tab === 'marks') inner = await hubMarks(L, c, clsId);
  else if (tab === 'reports') inner = await hubReports(L, c, clsId);
  else inner = await hubOverview(L, c, clsId);

  holder.innerHTML = html + inner;

  /* ---- wiring: bound to this fresh holder, never to #screen ---- */
  wireClsSectionFilter(holder, function (v) { go('classhub', { cls: v, tab: tab }); });

  qa('.tab', holder).forEach(function (b) {
    b.onclick = function () { go('classhub', { cls: clsId, tab: b.dataset.tab }); };
  });

  /* lesson plan Done tick — writes through updateRow, confirms in one line */
  qa('[data-hub-done]', holder).forEach(function (inp) {
    inp.onchange = function () {
      var planId = inp.dataset.hubDone;
      var topic = inp.dataset.hubTopic || 'this lesson plan';
      var checked = inp.checked;
      guard(async function () {
        await updateRow('lesson_plans', planId, { done: !!checked });
        await render('classhub', { cls: clsId, tab: 'plans',
          flash: (checked ? 'Done ticked' : 'Done cleared') + ' for “' + topic + '”.' });
      });
    };
  });

  /* CW/HW marking deep-links into the existing entry editor */
  qa('[data-hub-open-entry]', holder).forEach(function (btn) {
    btn.onclick = function () { go('cwhw', { entry: btn.dataset.hubOpenEntry }); };
  });

  /* class note save */
  var saveNoteBtn = q('[data-act="save-note"]', holder);
  if (saveNoteBtn) {
    saveNoteBtn.onclick = async function () {
      var ta = q('#hubClassNote', holder);
      if (!ta) return;
      var noteText = ta.value.trim();
      var me = await meTeacher();
      var today = ymd();
      var notesAll = await allCached('class_notes');
      var existing = notesAll.filter(function (n) { return n.class_id === clsId && n.date === today; })[0];
      guard(async function () {
        if (existing) {
          await updateRow('class_notes', existing.id, { note: noteText });
        } else {
          await insertRow('class_notes', { date: today, class_id: clsId, teacher_id: me ? me.id : null, note: noteText });
        }
        await render('classhub', { cls: clsId, tab: tab, flash: 'Class note saved.' });
      });
    };
  }
}

/* ============================ 1. Overview ============================ */

async function hubOverview(L, c, clsId) {
  var today = ymd();
  var roster = await rosterForClass(clsId);
  var prog = await chapterProgress(clsId);
  var rows = (await todayClasses(today)).filter(function (r) { return r.classId === clsId; });
  rows.sort(function (a, b) {
    var ta = hubToMin(a.start), tb = hubToMin(b.start);
    return (ta === null ? 1e9 : ta) - (tb === null ? 1e9 : tb) || (a.period || 0) - (b.period || 0);
  });
  var now = new Date();
  var cur = now.getHours() * 60 + now.getMinutes();
  var currentIdx = -1, nextIdx = rows.length;
  for (var i = 0; i < rows.length; i++) {
    var s = hubToMin(rows[i].start), e = hubToMin(rows[i].end);
    if (s !== null && e !== null && cur >= s && cur <= e) { currentIdx = i; nextIdx = i + 1; break; }
    if (s !== null && s > cur) { nextIdx = i; break; }
  }
  var teacher = (L.teachers.filter(function (t) { return t.id === c.teacher_id; })[0] || {}).name || '';
  var plansToday = (await allCached('lesson_plans')).filter(function (p) { return p.class_id === clsId && p.date === today; });
  var marksExams = await hubExamsWithMarks(L, clsId);
  var lastExam = marksExams.length ? marksExams[marksExams.length - 1] : null;

  var html = '<div class="stats">' +
    statTile(roster.length, 'Students on roster', roster.length ? 'green' : 'red') +
    statTile(rows.length, 'Periods today', rows.length ? 'blue' : 'gray') +
    statTile(prog.total ? prog.pct + '%' : '—', 'Chapters done', 'green') +
    statTile(lastExam ? hubPct(null) : '—', 'Exam marked', 'gray') +
    '</div>';

  /* class identity */
  html += card('Class card', '<div class="list-row-wrap">' +
    '<div class="list-row"><span>Class</span><span><b>' + esc(clsName(c)) + '</b></span></div>' +
    '<div class="list-row"><span>Section</span><span>' + esc(c.section || '—') + '</span></div>' +
    '<div class="list-row"><span>Class teacher</span><span>' + esc(teacher || 'Not assigned') + '</span></div>' +
    '<div class="list-row"><span>Roster</span><span>' + roster.length + ' active student' + (roster.length === 1 ? 's' : 's') +
      (roster.length ? '' : ' — add them under Students → Roster') + '</span></div>' +
    '<div class="list-row"><span>Subjects</span><span>' +
      (L.subjects.filter(function (x) { return x.class_id === clsId; }).map(function (x) { return esc(x.name); }).join(', ') || '—') +
      '</span></div></div>');

  /* chapter progress */
  var chHtml = prog.total
    ? progressBar(prog.pct, 'Chapters ' + prog.done + ' of ' + prog.total + ' done') +
      (prog.current ? '<p style="margin:8px 0 0">' + chip('Now: ' + prog.current.title, 'green') + '</p>' : '')
    : emptyState('No chapters saved for this class yet. Add them under Academics → Chapters.');
  html += card('Chapter progress', chHtml);

  /* today's periods of THIS class, with Now/Next against the clock */
  var dayHtml;
  if (!rows.length) {
    dayHtml = emptyState('No period of ' + clsName(c) + ' on ' + dayName(today) + '. Change it in Academics → Edit Routine.');
  } else {
    dayHtml = '';
    rows.forEach(function (r, idx) {
      var e2 = hubToMin(r.end);
      var isPast = currentIdx < 0 && idx < nextIdx && hubToMin(r.start) !== null && hubToMin(r.start) <= cur;
      if (currentIdx >= 0 && idx < currentIdx) isPast = true;
      var tag = idx === currentIdx ? chip('Now', 'green')
        : (idx === nextIdx ? chip('Next', 'amber') : (isPast ? chip('Over', 'gray') : ''));
      dayHtml += '<div class="hub-period-row' + (idx === currentIdx ? ' now' : '') + '">' +
        '<span class="hub-time">' + esc(r.start ? r.start + ' – ' + (r.end || '') : '—') + '</span>' +
        '<span><b>P' + esc(r.period) + '</b> · ' + esc(r.subject || 'no subject') + '</span>' +
        (r.teacher ? '<span class="muted">' + esc(r.teacher) + '</span>' : '') + ' ' + tag + '</div>';
    });
  }
  html += card('Today · ' + dayName(today) + ' ' + today, dayHtml);

  /* class note for today */
  var me = await meTeacher();
  var notesAll = await allCached('class_notes');
  var todayNote = notesAll.filter(function (n) { return n.class_id === clsId && n.date === today; })[0];
  var noteHtml = '<div class="field"><label>What happened in class today?</label>' +
    '<textarea id="hubClassNote" rows="3" placeholder="Write a note about today\'s class...">' + esc(todayNote ? todayNote.note : '') + '</textarea></div>' +
    '<div class="chip-row"><button class="btn small" data-act="save-note">Save note</button>' +
    (todayNote ? '<span class="muted">Last saved: ' + esc(todayNote.created_at ? new Date(todayNote.created_at).toLocaleString() : '') + '</span>' : '') +
    '</div>';
  html += card('Class note · ' + today, noteHtml);

  /* quick actions */
  var examAttr = lastExam ? ' data-exam="' + hubAttr(lastExam.id) + '"' : '';
  var todayPlans = plansToday.length
    ? chip(plansToday.filter(function (p) { return p.done; }).length + '/' + plansToday.length + ' lesson plans done today', 'blue')
    : chip('No lesson plan for today yet', 'gray');
  html += card('Quick actions', '<div class="chip-row" style="margin-bottom:10px">' + todayPlans + '</div>' +
    '<div class="chip-row">' +
    '<button class="btn small" data-go="attendance" data-cls="' + hubAttr(clsId) + '">Take attendance</button>' +
    '<button class="btn small ghost" data-go="cwhw" data-cls="' + hubAttr(clsId) + '">CW / HW</button>' +
    '<button class="btn small ghost" data-go="lessonplans" data-cls="' + hubAttr(clsId) + '">Lesson plan</button>' +
    '<button class="btn small ghost" data-go="chapters" data-cls="' + hubAttr(clsId) + '">Chapters</button>' +
    '<button class="btn small ghost" data-go="students" data-cls="' + hubAttr(clsId) + '">Roster</button>' +
    '<button class="btn small ghost" data-go="marks"' + examAttr + '>Marks entry</button>' +
    '<button class="btn small ghost" data-go="routineedit" data-cls="' + hubAttr(clsId) + '">Edit routine</button>' +
    '</div>');
  return html;
}

/* ============================ 2. Schedule ============================ */

async function hubSchedule(L, c, clsId) {
  var rows = (await allCached('routine')).filter(function (r) { return r.class_id === clsId; });
  var editBtn = '<div class="chip-row" style="margin-top:10px">' +
    '<button class="btn small" data-go="routineedit" data-cls="' + hubAttr(clsId) + '">Edit routine</button>' +
    '<button class="btn small ghost" data-go="schoolroutine" data-cls="' + hubAttr(clsId) + '">See in School Routine</button></div>';
  if (!rows.length) {
    return card('Weekly schedule · ' + clsName(c),
      emptyState('No weekly routine saved for this class yet. Press “Edit routine” to fill the grid.') + editBtn);
  }
  var maxP = 0, by = {};
  rows.forEach(function (r) {
    var p = Number(r.period) || 0;
    if (p > maxP) maxP = p;
    by[r.day + '|' + p] = r;
  });
  var todayDay = dayName(ymd());
  var cols = [{ label: 'Day', render: function (d) {
      return '<b>' + esc(d.day) + '</b>' + (d.day === todayDay ? ' ' + chip('today', 'green') : '');
    } }];
  for (var p = 1; p <= maxP; p++) {
    cols.push(hubPeriodCol(L, by, p));
  }
  var data = HUB_DAYS.map(function (dn) { return { day: dn }; });
  return card('Weekly schedule · ' + clsName(c) + ' · ' + rows.length + ' periods a week',
    tableHtml(cols, data, { empty: 'No routine rows found.' }) + editBtn);
}
function hubPeriodCol(L, by, p) {
  return { label: 'P' + p, render: function (d) {
    var r = by[d.day + '|' + p];
    if (!r) return '<span class="muted">—</span>';
    var sub = (L.subjectById[r.subject_id] || {}).name || '';
    var time = r.start_time ? '<div class="hub-cell-time">' + esc(r.start_time) + '–' + esc(r.end_time || '') + '</div>' : '';
    return '<div class="hub-cell">' + esc(sub || 'no subject') + time + '</div>';
  } };
}

/* ============================ 3. Lesson plans ============================ */

async function hubPlans(L, c, clsId) {
  var plans = (await allCached('lesson_plans')).filter(function (p) { return p.class_id === clsId; })
    .sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || '')) || (Number(a.period) || 0) - (Number(b.period) || 0);
    });
  var chaptersTbl = await allCached('chapters');
  var doneCount = plans.filter(function (p) { return p.done; }).length;

  var head = '<div class="chip-row" style="margin-bottom:10px">' +
    chip(plans.length + ' plans saved', 'gray') + ' ' +
    chip(doneCount + ' done', 'green') + ' ' +
    '<button class="btn small ghost" data-go="lessonplans" data-cls="' + hubAttr(clsId) + '">Open Lesson plans screen</button></div>';

  var cols = [
    { label: 'Date', render: function (p) {
        return esc(p.date || '—') + '<div class="hub-cell-time">' + esc(p.date ? dayName(p.date) : '') + '</div>'; } },
    { label: 'P', align: 'right', render: function (p) { return esc(Number(p.period) || 0); } },
    { label: 'Subject', render: function (p) { return esc((L.subjectById[p.subject_id] || {}).name || '—'); } },
    { label: 'Chapter', render: function (p) {
        var ch = chaptersTbl.filter(function (x) { return x.id === p.chapter_id; })[0];
        return esc(ch ? ch.title : '—'); } },
    { label: 'Topic / objective', render: function (p) { return esc(p.topic || '—'); } },
    { label: 'Notes', render: function (p) { return esc(p.notes || ''); } },
    { label: 'Done', align: 'center', render: function (p) {
        return '<input type="checkbox" data-hub-done="' + hubAttr(p.id) + '" data-hub-topic="' + hubAttr(p.topic || 'this plan') + '"' +
          (p.done ? ' checked' : '') + ' title="Tick when taught">'; } }
  ];
  var body = plans.length
    ? tableHtml(cols, plans.slice(0, 40), { empty: '' })
    : emptyState('No lesson plans saved for this class yet. Plan the day under Academics → Lesson plans.');
  if (plans.length > 40) body += '<p class="muted">Showing the newest 40 of ' + plans.length + '.</p>';
  return card('Lesson plans · ' + clsName(c) + ' (newest first)', head + body);
}

/* ============================ 4. Entries (CW/HW + attendance) ============================ */

async function hubEntries(L, c, clsId) {
  var roster = await rosterForClass(clsId);
  var today = ymd();

  /* ---- CW/HW assigned to this class ---- */
  var entries = (await allCached('cwhw')).filter(function (e) { return e.class_id === clsId; })
    .sort(function (a, b) { return String(b.given_date || '').localeCompare(String(a.given_date || '')); });
  var statuses = await allCached('cwhw_status');

  var cwHtml;
  if (!entries.length) {
    cwHtml = emptyState('No CW/HW assigned to this class yet.') +
      '<div class="chip-row" style="margin-top:10px"><button class="btn small" data-go="cwhw" data-cls="' + hubAttr(clsId) + '">Open CW / HW to assign</button></div>';
  } else {
    var cols = [
      { label: 'Type', render: function (e) { return chip(String(e.type || 'cw').toUpperCase(), e.type === 'hw' ? 'blue' : 'gray'); } },
      { label: 'Subject', render: function (e) { return esc((L.subjectById[e.subject_id] || {}).name || '—'); } },
      { label: 'Title', render: function (e) { return esc(e.title || '—'); } },
      { label: 'Given', render: function (e) { return esc(e.given_date || '—'); } },
      { label: 'Submit', render: function (e) { return esc(e.submit_date || '—'); } },
      { label: 'Submitted', align: 'right', render: function (e) {
          var st = statuses.filter(function (x) { return x.entry_id === e.id; });
          var done = st.filter(function (x) { return x.status === 'done'; }).length;
          var late = st.filter(function (x) { return x.status === 'late'; }).length;
          var pend = st.filter(function (x) { return x.status === 'pending'; }).length;
          return chip(done + '/' + roster.length + ' done', 'green') +
            (late ? ' ' + chip(late + ' late', 'amber') : '') +
            (pend ? ' ' + chip(pend + ' pending', 'red') : '');
        } },
      { label: '', render: function (e) {
          return '<button class="btn small ghost" data-hub-open-entry="' + hubAttr(e.id) + '">Mark / pick</button>'; } }
    ];
    cwHtml = tableHtml(cols, entries.slice(0, 30), { empty: '' }) +
      (entries.length > 30 ? '<p class="muted">Showing the newest 30 of ' + entries.length + '.</p>' : '');
  }
  var html = card('CW / HW given to ' + clsName(c), cwHtml +
    '<p class="muted" style="margin:10px 0 0">“Mark / pick” opens the CW/HW screen for that entry — marks are entered there, not here.</p>');

  /* ---- attendance: last saved day + 5-day present rate ---- */
  var att = (await allCached('attendance')).filter(function (a) {
    return a.class_id === clsId && a.date && String(a.date) <= today;
  });
  var dateSet = {};
  att.forEach(function (a) { dateSet[a.date] = 1; });
  var dates = Object.keys(dateSet).sort().reverse();

  var attHtml;
  if (!dates.length) {
    attHtml = emptyState('No attendance saved for this class yet.') +
      '<div class="chip-row" style="margin-top:10px"><button class="btn small" data-go="attendance" data-cls="' + hubAttr(clsId) + '">Take attendance</button></div>';
  } else {
    var last = dates[0];
    var lastRows = att.filter(function (a) { return a.date === last; });
    var cnt = { present: 0, absent: 0, late: 0 };
    lastRows.forEach(function (a) { if (cnt[a.status] !== undefined) cnt[a.status]++; });
    var rate = lastRows.length ? Math.round((cnt.present + cnt.late) / lastRows.length * 100) : 0;
    attHtml = '<div class="chip-row" style="margin-bottom:10px">' +
      chip(dayName(last) + ' ' + last, 'blue') + ' ' +
      chip('Present: ' + cnt.present, 'green') + ' ' +
      chip('Absent: ' + cnt.absent, 'red') + ' ' +
      chip('Late: ' + cnt.late, 'amber') + ' ' +
      chip('Not marked: ' + Math.max(0, roster.length - lastRows.length), 'gray') + ' ' +
      chip('In class: ' + rate + '%', 'green') + '</div>';
    var five = dates.slice(0, 5).reverse().map(function (d) {
      var rs = att.filter(function (a) { return a.date === d; });
      var p = rs.filter(function (a) { return a.status === 'present' || a.status === 'late'; }).length;
      var pct = rs.length ? Math.round(p / rs.length * 100) : 0;
      return progressBar(pct, dayName(d).slice(0, 3) + ' ' + d.slice(5) + ' · ' + pct + '%');
    }).join('<div style="height:6px"></div>');
    attHtml += '<div style="max-width:420px">' + five + '</div>' +
      '<div class="chip-row" style="margin-top:10px"><button class="btn small" data-go="attendance" data-cls="' + hubAttr(clsId) + '">Take attendance</button></div>' +
      '<p class="muted" style="margin:8px 0 0">Present rate counts present + late over marked students, last 5 saved days.</p>';
  }
  html += card('Attendance · ' + clsName(c), attHtml);
  return html;
}

/* ============================ 5. Marks & performance ============================

   All totals come from examResults(): a 'total' marks row is authoritative and
   is never added to the part rows. If no total row exists it sums the parts. */

async function hubMarks(L, c, clsId) {
  var withMarks = await hubExamsWithMarks(L, clsId);
  if (!withMarks.length) {
    return card('Marks & performance · ' + clsName(c),
      emptyState('No marks entered for this class yet.') +
      '<div class="chip-row" style="margin-top:10px">' +
      '<button class="btn small" data-go="marks">Marks entry</button>' +
      '<button class="btn small ghost" data-go="exams">Exam manager</button></div>');
  }
  var latest = withMarks[withMarks.length - 1];
  var res = await examResults(latest.id, clsId);
  var rows = res.rows || [];
  if (!rows.length) {
    return card('Marks & performance · ' + clsName(c),
      emptyState('Exam “' + (latest.name || '') + '” has marks rows, but none for a current student of this class.'));
  }

  function sums(r) {
    var o = 0, f = 0;
    r.lines.forEach(function (ln) { o += Number(ln.obtained) || 0; f += Number(ln.full) || 0; });
    return { o: o, f: f };
  }
  var avgSum = 0;
  rows.forEach(function (r) { avgSum += (isFinite(r.pct) ? r.pct : 0); });
  var avg = avgSum / rows.length;
  var pass = rows.filter(function (r) { return !r.failed; }).length;

  var html = '<div class="stats">' +
    statTile(rows.length, 'Students graded', 'blue') +
    statTile(hubPct(avg), 'Class average', 'green') +
    statTile(hubPct(rows[0].pct), 'Top of class', 'green') +
    statTile(pass + '/' + rows.length, 'Pass', pass === rows.length ? 'green' : 'red') +
    '</div>';

  /* score bar tables: top 5 + bottom 5, or the whole class when small */
  function barCols() {
    return [
      { label: '#', render: function (r, i) { return '<b>' + i + '</b>'; } },
      { label: 'Student', render: function (r) {
          return esc(r.student.name) + ' <span class="muted">' + esc(r.student.roll || '') + '</span>'; } },
      { label: 'Marks', align: 'right', render: function (r) {
          var s = sums(r); return esc(s.o) + ' / ' + esc(s.f); } },
      { label: '%', align: 'right', render: function (r) { return hubPct(r.pct); } },
      { label: 'Score', render: function (r) {
          var w = Math.max(0, Math.min(100, isFinite(r.pct) ? r.pct : 0));
          return '<div class="hub-bar"><div class="hub-bar-fill" style="width:' + w.toFixed(1) + '%"></div></div>'; } },
      { label: 'Grade', render: function (r) { return chip(r.grade, hubGradeTone(r.grade)); } }
    ];
  }
  function rankedTable(list, startRank, title) {
    var cols = barCols();
    var i0 = startRank;
    cols[0].render = function (r, i) { return '<b>' + (i0 + i) + '</b>'; };
    return '<h3 class="hub-sub">' + esc(title) + '</h3>' + tableHtml(cols, list, { empty: '—' });
  }
  var perfHtml = chip((latest.name || 'Exam') + (latest.exam_date ? ' · ' + latest.exam_date : ''), 'blue') +
    '<p class="muted" style="margin:6px 0 10px">Total per subject follows the stored marks total row; part rows are only added when no total exists.</p>';
  if (rows.length <= 10) {
    perfHtml += rankedTable(rows, 1, 'All ' + rows.length + ' graded students');
  } else {
    perfHtml += rankedTable(rows.slice(0, 5), 1, 'Top 5') + rankedTable(rows.slice(-5).reverse(), rows.length - 4, 'Bottom 5');
  }
  html += card('Marks · ' + (latest.name || 'most recent marked exam') + ' (newest exam with marks)', perfHtml);

  /* class average across exams, hand-built SVG line chart */
  var points = [];
  for (var i = 0; i < withMarks.length; i++) {
    var ex = withMarks[i];
    var r2 = await examResults(ex.id, clsId);
    if (!r2.rows.length) continue;
    var s2 = 0;
    r2.rows.forEach(function (r) { s2 += (isFinite(r.pct) ? r.pct : 0); });
    points.push({ label: String(ex.name || 'Exam').slice(0, 14), pct: s2 / r2.rows.length, date: ex.exam_date || '' });
  }
  var chartHtml = hubChart(points) +
    '<p class="muted" style="margin:6px 0 0">Class average (%) per exam, oldest left. ' + points.length + ' exam' + (points.length === 1 ? '' : 's') + ' with marks for this class.</p>';
  if (points.length === 1) chartHtml += '<p class="muted" style="margin:4px 0 0">Only one exam has marks so far — the trend line fills in as more exams are marked.</p>';
  html += card('Performance graph', chartHtml);

  html += '<div class="chip-row">' +
    '<button class="btn small" data-go="results" data-exam="' + hubAttr(latest.id) + '" data-cls="' + hubAttr(clsId) + '">Open Results</button>' +
    '<button class="btn small ghost" data-go="marks" data-exam="' + hubAttr(latest.id) + '">Marks entry</button></div>';
  return html;
}

/* hand-built SVG line chart, no chart library */
function hubChart(points) {
  var W = 640, H = 240, padL = 42, padR = 14, padT = 20, padB = 46;
  var iw = W - padL - padR, ih = H - padT - padB;
  var n = points.length;
  function x(i) { return n > 1 ? padL + iw * i / (n - 1) : padL + iw / 2; }
  function y(p) { p = Math.max(0, Math.min(100, p)); return padT + ih * (1 - p / 100); }
  var s = '<svg class="hub-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Class average across exams">';
  [0, 25, 50, 75, 100].forEach(function (g) {
    s += '<line class="hub-grid" x1="' + padL + '" y1="' + y(g) + '" x2="' + (W - padR) + '" y2="' + y(g) + '"/>' +
      '<text class="hub-ax" x="' + (padL - 6) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '</text>';
  });
  s += '<line class="hub-grid" x1="' + padL + '" y1="' + y(40) + '" x2="' + (W - padR) + '" y2="' + y(40) + '" stroke-dasharray="4 4"/>';
  if (n > 1) {
    var pts = points.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p.pct).toFixed(1); }).join(' ');
    s += '<polyline class="hub-line" points="' + pts + '"/>';
  }
  points.forEach(function (p, i) {
    s += '<circle class="hub-dot" cx="' + x(i).toFixed(1) + '" cy="' + y(p.pct).toFixed(1) + '" r="4"/>' +
      '<text class="hub-val" x="' + x(i).toFixed(1) + '" y="' + (y(p.pct) - 9).toFixed(1) + '" text-anchor="middle">' + hubPct(p.pct) + '</text>' +
      '<text class="hub-ax" x="' + x(i).toFixed(1) + '" y="' + (H - padB + 18) + '" text-anchor="middle">' + esc(p.label) + '</text>' +
      (p.date ? '<text class="hub-ax" x="' + x(i).toFixed(1) + '" y="' + (H - padB + 32) + '" text-anchor="middle">' + esc(p.date) + '</text>' : '');
  });
  return s + '</svg>';
}

/* ============================ 6. Reports ============================ */

async function hubReports(L, c, clsId) {
  var roster = await rosterForClass(clsId);
  var classExams = hubClassExamsDesc(L, clsId);
  var anExam = classExams.length ? classExams[0] : null;
  var withMarks = await hubExamsWithMarks(L, clsId);
  var markedExam = withMarks.length ? withMarks[withMarks.length - 1] : null;

  var items = [
    { route: 'results', title: 'Results', note: 'Ranked list with grade sheet' + (markedExam ? ' — opens ' + markedExam.name : ' — no marked exam yet'),
      cls: clsId, exam: markedExam ? markedExam.id : (anExam ? anExam.id : '') },
    { route: 'classreport', title: 'Class report', note: 'Class average, pass/fail and full ranking' + (anExam ? ' — opens ' + anExam.name : ''),
      cls: clsId, exam: anExam ? anExam.id : '' },
    { route: 'chapterperf', title: 'Chapter performance', note: 'How the marks sit against chapter coverage', cls: clsId },
    { route: 'chapterhub', title: 'Chapter Hub', note: 'All chapter data in one view — lesson plans, materials, CW/HW, questions, performance', cls: clsId },
    { route: 'ctr', title: 'Class Teacher Report', note: 'Holistic weekly observations: attendance, punctuality, discipline, academic, homework, behaviour', cls: clsId },
    { route: 'studentreport', title: 'Student report card', note: roster.length
        ? 'Printable per-student card — opens ' + roster[0].name + '; switch student inside the screen'
        : 'Needs students on the roster first', stu: roster.length ? roster[0].id : '' },
    { route: 'seatplan', title: 'Seat plan', note: 'Exam seating layout' + (anExam ? ' — opens ' + anExam.name : ''),
      cls: clsId, exam: anExam ? anExam.id : '' },
    { route: 'supersearch', title: 'Super search', note: 'Search everything about one exam' + (anExam ? ' — opens ' + anExam.name : ''),
      exam: anExam ? anExam.id : '' }
  ];

  var html = '';
  items.forEach(function (it) {
    var attrs = ' data-go="' + hubAttr(it.route) + '"' +
      (it.cls ? ' data-cls="' + hubAttr(it.cls) + '"' : '') +
      (it.exam ? ' data-exam="' + hubAttr(it.exam) + '"' : '') +
      (it.stu ? ' data-stu="' + hubAttr(it.stu) + '"' : '');
    html += '<div class="hub-report"><div><b>' + esc(it.title) + '</b>' +
      '<p class="muted">' + esc(it.note) + '</p></div>' +
      '<button class="btn small ghost"' + attrs + '>Open</button></div>';
  });
  return card('Reports for ' + clsName(c), html +
    '<p class="muted" style="margin:10px 0 0">Every report opens its own screen with this class preselected — nothing is duplicated here.</p>');
}

/* Registered key: classhub */
