/* Smart School — Reports module: student report card, class ranking report,
   chapter performance coverage, and the Class Teacher Report (week-by-week
   criteria scoring). Pattern follows js/screens/overview.js + js/screens/daily.js:
   - register with screen(key, { title, render })
   - read with allCached + filters and the data.js helpers (examResults,
     attendanceSummary, chapterProgress, rosterForClass, getSchool, lookups)
   - write with insertRow / updateRow / deleteRow
   - render only with ui.js helpers (page, card, chip, statTile, tableHtml,
     emptyState, filterBar, modal, confirmBox, formHtml, readForm, selectHtml,
     esc, el, q, qa, on, go, printArea, progressBar).
   params.stu / params.exam / params.cls / params.sub drive the pickers; every
   picker is deep-linkable so Print/Share keeps working.

   Honesty note: the schema has NO per-chapter tag on exams (marks/chapters are
   only linked through subjects), so chapter "coverage" is reported at subject
   level and clearly labelled as such. Nothing here invents numbers — when a
   value is not derivable it renders as an em dash. */

screen('studentreport', { title: 'Student report', render: renderStudentReport });
screen('classreport', { title: 'Class report', render: renderClassReport });
screen('chapterperf', { title: 'Chapter performance', render: renderChapterPerf });
screen('ctr', { title: 'Class Teacher Report', render: renderCtr });

/* ---- shared formatting helpers (module-local, no globals leaked) ---- */
var CRITERIA = ['Attendance', 'Punctuality', 'Discipline', 'Academic', 'Homework', 'Behaviour'];
var SCORE_OPTS = [
  { value: '1', label: '1 · Needs work' },
  { value: '2', label: '2 · Developing' },
  { value: '3', label: '3 · Good' },
  { value: '4', label: '4 · Excellent' }
];

function pctFmt(x) { return (x === null || x === undefined || isNaN(x)) ? '—' : (Math.round(x * 10) / 10) + '%'; }
function gpFmt(x) { return (x === null || x === undefined || isNaN(x)) ? '—' : Number(x).toFixed(2); }

/* tone for a 1..4 class-teacher score chip */
function scoreTone(v) {
  v = Number(v);
  if (v === 1) return 'red';
  if (v === 2) return 'amber';
  if (v === 3) return 'blue';
  if (v === 4) return 'green';
  return 'gray';
}
/* tone for a letter grade chip */
function gradeTone(g) {
  if (!g || g === '-') return 'gray';
  if (g[0] === 'A') return 'green';
  if (g[0] === 'B') return 'blue';
  if (g === 'C') return 'amber';
  if (g === 'D') return 'amber';
  if (g === 'E') return 'red';
  if (g[0] === 'F') return 'red';
  return 'gray';
}

/* pick a sensible default from a list, honouring a wanted id that still belongs */
function defaultId(list, wanted, test) {
  if (wanted && list.some(test || function (x) { return x.id === wanted; })) return wanted;
  return list.length ? list[0].id : '';
}

/* class performance bar chart: horizontal bars for Academic/Attendance/CW-HW on 1-4 scale */
function clsPerfChartSvg(items) {
  var W = 640, H = 180, pad = 40, barH = 30, gap = 15;
  var maxVal = 4;
  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;max-width:640px;height:auto;font-family:Inter,system-ui,sans-serif">';
  svg += '<line x1="' + pad + '" y1="10" x2="' + pad + '" y2="' + (H - 20) + '" stroke="#ddd" stroke-width="1"/>';
  items.forEach(function (item, i) {
    var y = 20 + i * (barH + gap);
    var barW = (item.value / maxVal) * (W - pad - 80);
    var color = item.value >= 3 ? '#0e7a4a' : (item.value >= 2 ? '#d97706' : '#dc2626');
    svg += '<text x="5" y="' + (y + barH / 2 + 4) + '" font-size="12" fill="#6b7280">' + esc(item.label) + '</text>';
    svg += '<rect x="' + pad + '" y="' + y + '" width="' + barW + '" height="' + barH + '" fill="' + color + '" rx="4"/>';
    svg += '<text x="' + (pad + barW + 8) + '" y="' + (y + barH / 2 + 5) + '" font-size="14" font-weight="700" fill="' + color + '">' + item.value.toFixed(1) + '</text>';
  });
  svg += '</svg>';
  return svg;
}

/* =======================================================================
   1) STUDENT REPORT — printable report card across all of a student's exams
   ======================================================================= */
async function renderStudentReport(holder, params) {
  params = params || {};
  bindReportHandlers();
  var L = await lookups();
  var school = await getSchool() || { name: 'My School' };

  var sess = params.sess || (typeof getSession === 'function' ? getSession() : 'all');
  var sessList = (typeof getSessionList === 'function' ? getSessionList() : ['2026', '2027', '2028']);
  var sessOpts = sessList.map(function (y) { return { value: y, label: 'Session ' + y }; })
    .concat([{ value: 'all', label: 'All years' }]);

  var active = L.students.filter(function (s) { return s.status !== 'archived'; });
  active.sort(function (a, b) {
    var ca = (L.classById[a.class_id] || {}).name || '', cb = (L.classById[b.class_id] || {}).name || '';
    return ca.localeCompare(cb) || String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true });
  });
  var stuId = defaultId(active, params.stu);
  var stu = (L.studentById[stuId] && L.studentById[stuId].status !== 'archived') ? L.studentById[stuId] : active[0] || null;

  var picker = filterBar(
    '<label style="margin-right:6px">Student</label>' +
    selectHtml(null, active.map(function (s) {
      var cn = clsName(L.classById[s.class_id]) || '';
      return { value: s.id, label: s.name + (s.roll ? ' (' + s.roll + ')' : '') + (cn ? ' · ' + cn : '') };
    }), stuId, '').replace('<select name="">', '<select data-rs="stu">') +
    '<label style="margin-left:10px;margin-right:6px">Session</label>' +
    selectHtml(null, sessOpts, sess, '').replace('<select name="">', '<select data-rs="stusess">')
  );
  var html = page('Student report', schoolName(school), '<button class="btn" data-print-stu>Print report card</button>');
  html += picker;

  if (!stu) {
    holder.innerHTML = html + emptyState('No students yet. Add them under Students → Roster.');
    return;
  }

  var classId = stu.class_id;
  var clsObj = L.classById[classId] || null;
  var clsLabel = clsName(clsObj) || '—';

  // Exams belonging to this student's class (filtered by session), chronological
  var clsExams = L.exams.filter(function (e) {
    return e.class_id === classId &&
      (typeof rowMatchesSession !== 'function' || rowMatchesSession({ session: e.session, date: e.exam_date }, sess));
  }).sort(function (a, b) { return String(a.exam_date || '').localeCompare(String(b.exam_date || '')); });

  // Attendance + CW/HW (filtered by session)
  var att = await attendanceSummary(stu.id);
  var cwhwEntries = (await allCached('cwhw')).filter(function (e) {
    return e.class_id === classId &&
      (typeof rowMatchesSession !== 'function' || rowMatchesSession({ session: e.session, date: e.given_date }, sess));
  });
  var cwhwEntryIds = {};
  cwhwEntries.forEach(function (e) { cwhwEntryIds[e.id] = true; });
  var cwhw = (await allCached('cwhw_status')).filter(function (x) {
    return x.student_id === stu.id && (sess === 'all' || !cwhwEntries.length || cwhwEntryIds[x.entry_id]);
  });
  var cwDone = cwhw.filter(function (x) { return x.status === 'done' || x.status === 'late'; }).length;
  var cwMissed = cwhw.filter(function (x) { return x.status && x.status !== 'done' && x.status !== 'late'; }).length;
  var cwDonePct = cwhw.length ? Math.round((cwDone / cwhw.length) * 100) : null;
  var cwMissPct = cwhw.length ? Math.round((cwMissed / cwhw.length) * 100) : null;

  // Chapter tests (CA / micro-tests, filtered by session)
  var ctLines = [];
  if (typeof chapterTestsForStudent === 'function') {
    try {
      ctLines = (await chapterTestsForStudent(stu.id)).filter(function (r) {
        return typeof rowMatchesSession !== 'function' || rowMatchesSession(r.test, sess);
      });
    } catch (e) { ctLines = []; }
  }
  var ctAppeared = ctLines.filter(function (r) { return !r.absent && r.pct !== null; });
  var ctAvgPct = ctAppeared.length
    ? Math.round((ctAppeared.reduce(function (s, r) { return s + r.pct; }, 0) / ctAppeared.length) * 10) / 10
    : null;

  // Exam results
  var examRows = [];
  for (var i = 0; classId && i < clsExams.length; i++) {
    var exam = clsExams[i];
    var res = await examResults(exam.id, classId);
    var row = res.rows.filter(function (r) { return r.student.id === stu.id; })[0] || null;
    examRows.push({
      exam: exam, found: !!row,
      pct: row ? row.pct : null, gp: row ? row.gp : null,
      grade: row ? row.grade : '-', failed: row ? row.failed : false,
      lines: row ? row.lines : []
    });
  }
  var gradedExams = examRows.filter(function (r) { return r.found && r.pct !== null; });
  var termAvgPct = gradedExams.length
    ? Math.round((gradedExams.reduce(function (s, r) { return s + r.pct; }, 0) / gradedExams.length) * 10) / 10
    : null;
  var termAvgGp = gradedExams.length
    ? (gradedExams.reduce(function (s, r) { return s + (Number(r.gp) || 0); }, 0) / gradedExams.length)
    : null;

  var ctRule = await gradeRule();
  var sessLabel = (sess && sess !== 'all') ? sess : (school.session || 'All years');
  var statusLabel = String(stu.status || 'active').replace(/^./, function (c) { return c.toUpperCase(); });

  // ---- Compact, Professional Report Card ----
  var rc = '<div class="reportcard rc-pro">';

  // Header
  rc += '<div class="rc-head">' + reportLogos() +
    '<h2>' + esc(schoolName(school)) + '</h2>' +
    '<p class="rc-sub">OFFICIAL STUDENT PROGRESS REPORT · SESSION ' + esc(sessLabel) + '</p>' +
    '</div>';

  // Structured Student Info Grid
  rc += '<table class="rc-info"><tbody>' +
    '<tr>' +
      '<th>Student Name</th><td><b>' + esc(stu.name) + '</b></td>' +
      '<th>Class / Section</th><td>' + esc(clsLabel) + '</td>' +
      '<th>Roll</th><td>' + esc(stu.roll || '—') + '</td>' +
    '</tr>' +
    '<tr>' +
      '<th>Guardian Phone</th><td>' + esc(stu.guardian_phone || '—') + '</td>' +
      '<th>Gender / Status</th><td>' + esc(stu.gender || '—') + ' · ' + esc(statusLabel) + '</td>' +
      '<th>Report Date</th><td>' + esc(ymd()) + '</td>' +
    '</tr>' +
  '</tbody></table>';

  // Compact 4-KPI Summary Strip
  function kpiTone(val, good, warn) {
    if (val === null || val === undefined || isNaN(val)) return 'gray';
    if (val >= good) return 'green';
    if (val >= warn) return 'amber';
    return 'red';
  }
  rc += '<div class="rc-kpis">' +
    '<div class="rc-kpi ' + kpiTone(att.total ? att.rate : null, 85, 70) + '">' +
      '<div class="k-lbl">Attendance</div>' +
      '<div class="k-val">' + (att.total ? att.rate + '%' : '—') + '</div>' +
      '<div class="k-sub">P:' + att.present + ' · L:' + att.late + ' · A:' + att.absent + '</div>' +
    '</div>' +
    '<div class="rc-kpi ' + kpiTone(cwDonePct, 80, 60) + '">' +
      '<div class="k-lbl">CW / HW Done</div>' +
      '<div class="k-val">' + (cwDonePct !== null ? cwDonePct + '%' : '—') + '</div>' +
      '<div class="k-sub">' + (cwhw.length ? cwDone + '/' + cwhw.length + ' · Missed ' + cwMissPct + '%' : 'No entries') + '</div>' +
    '</div>' +
    '<div class="rc-kpi ' + kpiTone(ctAvgPct, 65, 45) + '">' +
      '<div class="k-lbl">CA / CT Avg</div>' +
      '<div class="k-val">' + (ctAvgPct !== null ? ctAvgPct + '%' : '—') + '</div>' +
      '<div class="k-sub">' + ctAppeared.length + ' / ' + ctLines.length + ' test(s)</div>' +
    '</div>' +
    '<div class="rc-kpi ' + kpiTone(termAvgPct, 65, 45) + '">' +
      '<div class="k-lbl">Term Exam Avg</div>' +
      '<div class="k-val">' + (termAvgPct !== null ? termAvgPct + '%' : '—') + '</div>' +
      '<div class="k-sub">' + (termAvgGp !== null ? 'Avg GPA ' + gpFmt(termAvgGp) : gradedExams.length + ' exam(s)') + '</div>' +
    '</div>' +
  '</div>';

  // Section 1: Term Exam Results (Subject Matrix + Compact Summary)
  rc += '<div class="rc-sec">1. Term Examination Performance</div>';
  if (!classId) {
    rc += '<p class="rc-empty">Student is not assigned to a class yet.</p>';
  } else if (!examRows.length) {
    rc += '<p class="rc-empty">No term exams recorded for ' + esc(clsLabel) + (sess !== 'all' ? ' in session ' + esc(sess) : '') + '.</p>';
  } else {
    var subjects = {};
    examRows.forEach(function (r) { r.lines.forEach(function (l) { subjects[l.subject] = true; }); });
    var subjectNames = Object.keys(subjects).sort();

    if (subjectNames.length) {
      rc += '<table class="rc-tbl"><thead><tr><th class="l">Subject</th>' +
        examRows.map(function (r) {
          return '<th class="c">' + esc(r.exam.name) +
            (r.exam.exam_date ? '<div class="th-sub">' + esc(r.exam.exam_date) + '</div>' : '') + '</th>';
        }).join('') +
        '</tr></thead><tbody>';
      subjectNames.forEach(function (sn) {
        rc += '<tr><td class="l"><b>' + esc(sn) + '</b></td>' + examRows.map(function (r) {
          var l = r.lines.filter(function (x) { return x.subject === sn; })[0];
          if (!l) return '<td class="c muted">—</td>';
          var grCls = l.grade === 'F' ? 'bad' : '';
          return '<td class="c ' + grCls + '">' + esc(l.obtained) + '/' + esc(l.full) +
            ' <span class="rc-gr">' + esc(l.grade) + '</span></td>';
        }).join('') + '</tr>';
      });
      rc += '</tbody>' +
        '<tfoot><tr class="rc-sum"><td class="l">Overall % / GPA / Grade</td>' +
          examRows.map(function (r) {
            if (!r.found) return '<td class="c muted">—</td>';
            return '<td class="c">' + pctFmt(r.pct) + ' · ' + gpFmt(r.gp) + ' · <b>' + esc(r.grade) + '</b>' +
              ' <span class="' + (r.failed ? 'bad' : 'ok') + '">(' + (r.failed ? 'Fail' : 'Pass') + ')</span></td>';
          }).join('') +
        '</tr></tfoot></table>';
    } else {
      rc += '<p class="rc-empty">No subject marks entered for these exams yet.</p>';
    }
  }

  // Section 2: Chapter Tests / CA Summary (compact, only up to 12 most recent if very long)
  rc += '<div class="rc-sec">2. Chapter Tests (CA / Micro-Tests)</div>';
  if (!ctLines.length) {
    rc += '<p class="rc-empty">No chapter test marks recorded for this session.</p>';
  } else {
    var shownCt = ctLines.slice(0, 12);
    rc += '<table class="rc-tbl"><thead><tr>' +
      '<th class="l">Date</th><th class="l">Test</th><th class="l">Subject</th>' +
      '<th class="c">Score</th><th class="c">%</th><th class="c">Grade</th>' +
      '</tr></thead><tbody>' +
      shownCt.map(function (r) {
        var subjName = (L.subjectById[r.test.subject_id] || {}).name || '—';
        var scoreTxt = r.absent ? '<span class="bad">Ab</span>' : (esc(Math.round(r.obtained * 100) / 100) + ' / ' + esc(r.full || '—'));
        var pctTxt = (r.absent || r.pct === null) ? '—' : (Math.round(r.pct) + '%');
        var grTxt = (r.absent || r.pct === null) ? '—' : gradeFor(r.pct, ctRule, r.test.pass_pct).grade;
        return '<tr>' +
          '<td class="l">' + esc(r.test.date || '—') + '</td>' +
          '<td class="l"><b>' + esc(ctLabel(r.test)) + '</b></td>' +
          '<td class="l">' + esc(subjName) + '</td>' +
          '<td class="c">' + scoreTxt + '</td>' +
          '<td class="c">' + esc(pctTxt) + '</td>' +
          '<td class="c"><b>' + esc(grTxt) + '</b></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table>';
    if (ctLines.length > shownCt.length) {
      rc += '<p class="rc-note">Showing latest ' + shownCt.length + ' of ' + ctLines.length + ' chapter tests.</p>';
    }
  }

  // Section 2.5: Cross-Class / Year Same-Chapter Comparison (e.g. NINE vs TEN)
  var allStuCt = [];
  if (typeof chapterTestsForStudent === 'function') {
    try { allStuCt = await chapterTestsForStudent(stu.id); } catch (e) { allStuCt = []; }
  }
  if (allStuCt.length) {
    var allChapters = [];
    try { allChapters = await allCached('chapters'); } catch (e) { allChapters = []; }
    var chById = {};
    allChapters.forEach(function (ch) { chById[ch.id] = ch; });

    var cmpMap = {};
    allStuCt.forEach(function (r) {
      if (r.absent || r.pct === null) return;
      var ch = chById[r.test.chapter_id];
      if (!ch || !ch.title) return;
      var subjName = (L.subjectById[r.test.subject_id] || {}).name || '';
      var key = subjName.trim().toLowerCase() + '|' + String(ch.title).trim().toLowerCase().replace(/\s+/g, ' ');
      var cObj = L.classById[r.test.class_id] || {};
      var cLbl = clsWord(cObj.name || '') || clsName(cObj) || 'Class';
      if (!cmpMap[key]) cmpMap[key] = { title: ch.title, subject: subjName || '—', byCls: {} };
      if (!cmpMap[key].byCls[cLbl]) cmpMap[key].byCls[cLbl] = { sum: 0, n: 0, date: r.test.date || '' };
      cmpMap[key].byCls[cLbl].sum += r.pct;
      cmpMap[key].byCls[cLbl].n += 1;
    });

    var cmpRows = Object.keys(cmpMap).map(function (k) { return cmpMap[k]; })
      .filter(function (item) { return Object.keys(item.byCls).length >= 2; });

    if (cmpRows.length) {
      rc += '<div class="rc-sec">3. Same-Chapter Progress Comparison (e.g. NINE vs TEN)</div>' +
        '<table class="rc-tbl"><thead><tr>' +
          '<th class="l">Chapter</th><th class="l">Subject</th>' +
          '<th class="c">Previous Class</th><th class="c">Current Class</th><th class="c">Change</th>' +
        '</tr></thead><tbody>' +
        cmpRows.map(function (item) {
          var labels = Object.keys(item.byCls).sort(function (a, b) {
            return String(item.byCls[a].date || '').localeCompare(String(item.byCls[b].date || ''));
          });
          var prevL = labels[0], curL = labels[labels.length - 1];
          var prevAvg = Math.round((item.byCls[prevL].sum / item.byCls[prevL].n) * 10) / 10;
          var curAvg = Math.round((item.byCls[curL].sum / item.byCls[curL].n) * 10) / 10;
          var diff = Math.round((curAvg - prevAvg) * 10) / 10;
          var diffCls = diff > 0 ? 'ok' : (diff < 0 ? 'bad' : '');
          var diffTxt = (diff > 0 ? '▲ +' : (diff < 0 ? '▼ ' : '')) + diff + '%';
          return '<tr>' +
            '<td class="l"><b>' + esc(item.title) + '</b></td>' +
            '<td class="l">' + esc(item.subject) + '</td>' +
            '<td class="c">' + esc(prevL) + ': <b>' + prevAvg + '%</b></td>' +
            '<td class="c">' + esc(curL) + ': <b>' + curAvg + '%</b></td>' +
            '<td class="c ' + diffCls + '">' + diffTxt + '</td>' +
          '</tr>';
        }).join('') +
        '</tbody></table>';
    }
  }

  // Teacher's Remarks & Signature Lines
  rc += '<div class="rc-remarks"><b>Teacher\'s Remarks:</b>' +
    '<div class="rc-line"></div><div class="rc-line"></div></div>';

  rc += '<div class="rc-sigs">' +
    '<div><span>Subject Teacher</span></div>' +
    '<div><span>Class Teacher</span></div>' +
    '<div><span>Principal / Headmaster</span></div>' +
  '</div>';

  rc += '<p class="rc-foot">Generated ' + esc(ymd()) + ' · ' + esc(gradeScaleText()) + '.</p>';
  rc += '</div>'; /* /reportcard */

  html += rc;
  holder.innerHTML = html;
}

/* =======================================================================
   2) CLASS REPORT — exam ranking table + summary stats, printable
   ======================================================================= */
async function renderClassReport(holder, params) {
  params = params || {};
  bindReportHandlers();
  var L = await lookups();
  if (!L.classes.length) {
    holder.innerHTML = page('Class report', '', '') + emptyState('No classes yet. Add them under Academics → Classes & sections.');
    return;
  }
  var clsList = mineFirst(L.classes);
  var clsId = defaultId(clsList, params.cls);
  var clsExams = L.exams.filter(function (e) { return e.class_id === clsId; })
    .sort(function (a, b) { return String(b.exam_date || '').localeCompare(String(a.exam_date || '')); });
  var examId = defaultId(clsExams, params.exam);

  var html = page('Class report', '', '<button class="btn" data-print-cls>Print ranking</button>');
  html += filterBar(
    selectHtml(null, clsList.map(function (c) { return { value: c.id, label: clsName(c) }; }), clsId, 'Class')
      .replace('<select name="">', '<select data-rs="cls">') +
    (clsExams.length
      ? selectHtml(null, clsExams.map(function (e) { return { value: e.id, label: e.name + (e.exam_date ? ' · ' + e.exam_date : '') }; }), examId, 'Exam')
          .replace('<select name="">', '<select data-rs="exam">')
      : '<label>Exam</label><select disabled><option>No exams for this class</option></select>')
  );

  if (!examId) {
    holder.innerHTML = html + emptyState('No exams exist for this class yet. Create one under Assessment → Exam manager, then enter marks.');
    return;
  }

  var res = await examResults(examId, clsId);
  var rows = res.rows;

  if (!rows.length) {
    holder.innerHTML = html + emptyState('No marks recorded for ' + esc((res.exam || {}).name || 'this exam') + ' yet. Enter them under Assessment → Marks entry.');
    return;
  }

  var sumPct = 0, passCount = 0, failCount = 0;
  rows.forEach(function (r) { sumPct += r.pct; if (r.failed) failCount++; else passCount++; });
  var avgPct = sumPct / rows.length;

  html += '<div class="stats">' +
    statTile(rows.length, 'Students graded', 'blue') +
    statTile(pctFmt(avgPct), 'Class average', 'green') +
    statTile(passCount, 'Pass', 'green') +
    statTile(failCount, 'Fail', failCount ? 'red' : 'gray') +
    '</div>';

  /* 1-4 scale class performance */
  var roster = await rosterForClass(clsId);
  var attAll = await allCached('attendance');
  var cwhwAll = await allCached('cwhw');
  var cwhwStatusAll = await allCached('cwhw_status');

  var attPresent = 0, attTotal = 0;
  roster.forEach(function (s) {
    var att = attAll.filter(function (a) { return a.student_id === s.id; });
    att.forEach(function (a) { attTotal++; if (a.status === 'present' || a.status === 'late') attPresent++; });
  });
  var attRate = attTotal ? (attPresent / attTotal * 100) : 0;

  var cwhwDone = 0, cwhwTotal = 0;
  var classCwhw = cwhwAll.filter(function (e) { return e.class_id === clsId; });
  classCwhw.forEach(function (entry) {
    roster.forEach(function (s) {
      var st = cwhwStatusAll.filter(function (x) { return x.entry_id === entry.id && x.student_id === s.id; })[0];
      if (st) {
        cwhwTotal++;
        if (st.status === 'done') cwhwDone++;
      }
    });
  });
  var cwhwRate = cwhwTotal ? (cwhwDone / cwhwTotal * 100) : 0;

  function pctToScale(pct) {
    if (pct >= 80) return 4;
    if (pct >= 60) return 3;
    if (pct >= 40) return 2;
    return 1;
  }

  var perfAcademic = pctToScale(avgPct);
  var perfAttendance = pctToScale(attRate);
  var perfCwhw = pctToScale(cwhwRate);
  var perfOverall = Math.round((perfAcademic + perfAttendance + perfCwhw) / 3 * 10) / 10;

  html += card('Class performance · 1–4 scale',
    '<div class="stats">' +
    statTile(perfOverall.toFixed(1), 'Overall', perfOverall >= 3 ? 'green' : (perfOverall >= 2 ? 'amber' : 'red')) +
    statTile(perfAcademic, 'Academic (' + pctFmt(avgPct) + ')', perfAcademic >= 3 ? 'green' : (perfAcademic >= 2 ? 'amber' : 'red')) +
    statTile(perfAttendance, 'Attendance (' + Math.round(attRate) + '%)', perfAttendance >= 3 ? 'green' : (perfAttendance >= 2 ? 'amber' : 'red')) +
    statTile(perfCwhw, 'CW/HW (' + Math.round(cwhwRate) + '%)', perfCwhw >= 3 ? 'green' : (perfCwhw >= 2 ? 'amber' : 'red')) +
    '</div>' +
    '<div style="margin-top:12px">' + clsPerfChartSvg([
      { label: 'Academic', value: perfAcademic },
      { label: 'Attendance', value: perfAttendance },
      { label: 'CW/HW', value: perfCwhw }
    ]) + '</div>');

  var cols = [
    { label: '#', render: function (r, i) { return '<b>' + (i + 1) + '</b>'; } },
    { label: 'Student', render: function (r) { return esc(r.student.name) + (r.student.roll ? ' <span class="muted">' + esc(r.student.roll) + '</span>' : ''); } },
    { label: '%', align: 'right', render: function (r) { return pctFmt(r.pct); } },
    { label: 'GPA', align: 'right', render: function (r) { return gpFmt(r.gp); } },
    { label: 'Grade', align: 'right', render: function (r) { return chip(r.grade, gradeTone(r.grade)); } },
    { label: 'Status', render: function (r) { return r.failed ? chip('Fail', 'red') : chip('Pass', 'green'); } }
  ];
  var table = tableHtml(cols, rows, { empty: 'Nothing to show.' });
  html += card((res.exam ? res.exam.name : 'Exam') + ' · ' + esc(clsName(L.classById[clsId]) || '') +
    ' · ' + rows.length + ' students · rule ' + esc(res.rule), '<div class="cls-doc">' + table + '</div>');

  holder.innerHTML = html;
}

/* =======================================================================
   3) CHAPTER PERFORMANCE — coverage per chapter, honestly labelled
   ======================================================================= */
async function renderChapterPerf(holder, params) {
  params = params || {};
  bindReportHandlers();
  var L = await lookups();
  if (!L.classes.length) {
    holder.innerHTML = page('Chapter performance', '', '') + emptyState('No classes yet. Add them under Academics → Classes & sections.');
    return;
  }
  var clsList = mineFirst(L.classes);
  var clsId = defaultId(clsList, params.cls);

  var chapters = (await allCached('chapters')).filter(function (c) { return c.class_id === clsId; });
  // subject options: any subject that has chapters in this class, else all subjects
  var subIds = {};
  chapters.forEach(function (c) { if (c.subject_id) subIds[c.subject_id] = true; });
  var subList = L.subjects.filter(function (s) { return subIds[s.id]; });
  if (!subList.length) subList = L.subjects.slice();
  var subId = defaultId(subList, params.sub);

  var html = page('Chapter performance', 'Coverage of taught chapters vs. assessed subjects');
  html += filterBar(
    selectHtml(null, clsList.map(function (c) { return { value: c.id, label: clsName(c) }; }), clsId, 'Class')
      .replace('<select name="">', '<select data-rs="ccls">') +
    (subList.length
      ? selectHtml(null, subList.map(function (s) { return { value: s.id, label: s.name }; }), subId, 'Subject')
          .replace('<select name="">', '<select data-rs="csub">')
      : '<label>Subject</label><select disabled><option>No subjects</option></select>')
  );

  var prog = await chapterProgress(clsId, subId);
  if (!prog.total) {
    holder.innerHTML = html + emptyState('No chapters tracked for this class & subject. Add them under Academics → Chapters.');
    return;
  }

  // subject-level exam coverage: which exams for this class carry this subject?
  var marks = await allCached('marks');
  var examSubjects = (await allCached('exam_subjects')).filter(function (x) { return x.subject_id === subId; });
  var subjectExamIds = {};
  examSubjects.forEach(function (x) { subjectExamIds[x.exam_id] = true; });
  var rosterIds = {};
  (await rosterForClass(clsId)).forEach(function (s) { rosterIds[s.id] = true; });

  var coverage = []; // {exam, avg (pct|null), n}
  L.exams.filter(function (e) { return e.class_id === clsId && subjectExamIds[e.id]; })
    .sort(function (a, b) { return String(a.exam_date || '').localeCompare(String(b.exam_date || '')); })
    .forEach(function (exam) {
      var byStu = {};
      marks.forEach(function (m) {
        if (m.exam_id !== exam.id || m.subject_id !== subId || !rosterIds[m.student_id]) return;
        var v = byStu[m.student_id] || (byStu[m.student_id] = { partO: 0, partF: 0, tot: null });
        if (m.part === 'total') v.tot = { o: Number(m.obtained) || 0, f: Number(m.full) || 0 };
        else { v.partO += Number(m.obtained) || 0; v.partF += Number(m.full) || 0; }
      });
      /* one score per student: the 'total' row Marks entry writes, else the parts */
      var pcts = [];
      Object.keys(byStu).forEach(function (sid) {
        var v = byStu[sid];
        var p = (v.tot && (v.tot.f > 0 || !v.partF)) ? v.tot : { o: v.partO, f: v.partF };
        if (p.f > 0) pcts.push(p.o / p.f * 100);
      });
      var avg = pcts.length ? pcts.reduce(function (a, b) { return a + b; }, 0) / pcts.length : null;
      coverage.push({ exam: exam, avg: avg, n: pcts.length });
    });

  var coveredCount = coverage.length;
  var covAvgs = coverage.map(function (c) { return c.avg; }).filter(function (a) { return a !== null; });
  var covAvg = covAvgs.length ? covAvgs.reduce(function (a, b) { return a + b; }, 0) / covAvgs.length : null;

  // overall completion progress
  html += '<div class="stats">' +
    statTile(prog.done + '/' + prog.total, 'Chapters done', 'green') +
    statTile(coveredCount, 'Exams covering this subject', 'blue') +
    statTile(covAvg === null ? '—' : pctFmt(covAvg), 'Avg % on subject', '') +
    '</div>';
  html += card('Curriculum completion', progressBar(prog.pct, prog.done + ' of ' + prog.total + ' chapters (' + prog.pct + '%)'));

  // per-chapter table (coverage is subject-level, clearly noted)
  var tone = { planned: 'gray', ongoing: 'amber', done: 'green' };
  var cols = [
    { label: '#', render: function (c, i) { return esc(c.order_no != null ? c.order_no : i + 1); } },
    { label: 'Chapter', render: function (c) { return esc(c.title || 'Untitled'); } },
    { label: 'Status', render: function (c) { return chip(c.status || 'planned', tone[c.status] || 'gray'); } },
    { label: 'Start', render: function (c) { return c.start_date ? esc(c.start_date) : '—'; } },
    { label: 'End', render: function (c) { return c.end_date ? esc(c.end_date) : '—'; } },
    { label: 'Tests', align: 'right', render: function () { return coveredCount ? chip(coveredCount + ' exam' + (coveredCount > 1 ? 's' : ''), 'blue') : '—'; } },
    { label: 'Class avg', align: 'right', render: function () { return covAvg === null ? '—' : pctFmt(covAvg); } }
  ];
  html += card('Chapters · ' + esc((L.subjectById[subId] || {}).name || '') + ' (' + prog.total + ')',
    '<div class="perf-doc">' + tableHtml(cols, prog.list, { empty: 'No chapters for this subject.' }) + '</div>' +
    '<p class="muted" style="font-size:12px;margin:10px 0 0">' +
    'Tests and class average reflect exams that carry this <b>subject</b>. Chapters are not individually ' +
    'tagged to exams in the data model, so a per-chapter score is not computable and is shown as "—".</p>');

  // coverage detail table (real numbers where available)
  if (coveredCount) {
    var ccols = [
      { label: 'Exam', render: function (c) { return esc(c.exam.name) + (c.exam.exam_date ? ' <span class="muted">' + esc(c.exam.exam_date) + '</span>' : ''); } },
      { label: 'Graded', align: 'right', render: function (c) { return c.n ? esc(c.n) + ' student' + (c.n > 1 ? 's' : '') : '—'; } },
      { label: 'Avg %', align: 'right', render: function (c) { return c.avg === null ? '—' : pctFmt(c.avg); } },
      { label: 'Status', render: function (c) { return c.avg === null ? chip('No marks', 'gray') : chip('Recorded', 'green'); } }
    ];
    html += card('Subject exam coverage detail', tableHtml(ccols, coverage, { empty: 'No exams carry this subject.' }));
  }

  holder.innerHTML = html;
}

/* =======================================================================
   4) CLASS TEACHER REPORT — week-by-week criteria scoring (1..4), editable
   ======================================================================= */
var CTR_STATE = { handlersReady: false };

function ctrWeeksOf(rows, classId) {
  return rows.filter(function (r) { return r.class_id === classId; })
    .sort(function (a, b) { return String(a.week_start || '').localeCompare(String(b.week_start || '')); });
}

function ctrScoreChip(v) {
  if (v === null || v === undefined || v === '' || isNaN(Number(v))) return '—';
  var n = Number(v);
  return chip(String(n), scoreTone(n));
}

function ctrModal(classId, row) {
  row = row || null;
  var c = (row && row.criteria) || {};
  var body = '<div class="field"><label>Week start</label><input name="wk" type="date" value="' +
    esc((row && row.week_start) || ymd()) + '"></div><div class="grid cols-2">';
  CRITERIA.forEach(function (label) {
    var cur = c[label] != null ? String(c[label]) : '';
    body += '<div class="field"><label>' + esc(label) + '</label>' + selectHtml('crit_' + label, SCORE_OPTS, cur) + '</div>';
  });
  body += '</div>';

  modal(row ? 'Edit week' : 'Add week', body, async function (bg) {
    var wk = q('[name="wk"]', bg).value;
    if (!wk) throw new Error('Pick the week start date.');
    var criteria = {};
    for (var i = 0; i < CRITERIA.length; i++) {
      var lab = CRITERIA[i];
      var inp = q('[name="crit_' + lab + '"]', bg);
      var v = inp ? inp.value : '';
      if (v === '' || isNaN(Number(v))) throw new Error('Score every criterion (1–4). Missing: ' + lab + '.');
      criteria[lab] = Number(v);
    }
    if (row) await updateRow('ctr', row.id, { week_start: wk, criteria: criteria });
    else await insertRow('ctr', { class_id: classId, week_start: wk, criteria: criteria });
  }, row ? 'Save' : 'Add');
}

async function renderCtr(holder, params) {
  params = params || {};
  bindReportHandlers();
  var L = await lookups();
  if (!L.classes.length) {
    holder.innerHTML = page('Class Teacher Report', '', '') + emptyState('No classes yet. Add them under Academics → Classes & sections.');
    return;
  }
  var clsList = mineFirst(L.classes);
  var clsId = defaultId(clsList, params.cls);
  var clsLabel = clsName(L.classById[clsId]) || '—';

  var rows = await allCached('ctr');
  var weeks = ctrWeeksOf(rows, clsId);

  var html = page('Class Teacher Report', clsLabel + ' · criteria scored 1 (needs work) to 4 (excellent)',
    '<button class="btn ghost" data-print-ctr>Print</button>' +
    '<button class="btn" data-ctr-add>+ Add week</button>');
  html += filterBar(
    selectHtml(null, clsList.map(function (c) { return { value: c.id, label: clsName(c) }; }), clsId, 'Class')
      .replace('<select name="">', '<select data-rs="tcls">')
  );

  // average per criterion across weeks that scored it
  var avg = {};
  CRITERIA.forEach(function (lab) {
    var vals = weeks.map(function (w) { return w.criteria && w.criteria[lab] != null ? Number(w.criteria[lab]) : null; })
      .filter(function (v) { return v !== null && !isNaN(v); });
    avg[lab] = vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : null;
  });

  if (!weeks.length) {
    html += card('Weekly scoring', emptyState('No weeks recorded for ' + clsLabel + ' yet. Press "+ Add week" to start the term log.'));
    holder.innerHTML = html;
    return;
  }

  // manual table so we can add an average footer row + action column
  var t = '<div class="tablewrap"><table class="table ctr-doc"><thead><tr><th>Week</th>' +
    CRITERIA.map(function (l) { return '<th class="r">' + esc(l) + '</th>'; }).join('') +
    '<th></th></tr></thead><tbody>';
  weeks.forEach(function (w) {
    var crit = w.criteria || {};
    t += '<tr><td><b>' + esc(w.week_start || '—') + '</b>' +
      (w.week_start ? ' <span class="muted">' + esc(dayName(w.week_start)) + '</span>' : '') + '</td>' +
      CRITERIA.map(function (l) { return '<td class="r">' + ctrScoreChip(crit[l]) + '</td>'; }).join('') +
      '<td><div class="chip-row">' +
      '<button class="btn small ghost" data-ctr-edit="' + esc(w.id) + '">Edit</button>' +
      '<button class="btn small ghost" data-ctr-del="' + esc(w.id) + '">Delete</button>' +
      '</div></td></tr>';
  });
  t += '</tbody><tfoot><tr><td><b>Average</b></td>' +
    CRITERIA.map(function (l) {
      var a = avg[l];
      return '<td class="r">' + (a === null ? '—' : chip(a.toFixed(1), scoreTone(Math.round(a)))) + '</td>';
    }).join('') + '<td></td></tr></tfoot></table></div>';

  html += card(clsLabel + ' · ' + weeks.length + ' week' + (weeks.length > 1 ? 's' : ''), t);
  holder.innerHTML = html;
}

/* ============ COMPREHENSIVE CLASS REPORT (auto-backup style) ============ */
screen('fullclassreport', { title: 'Full Class Report', render: renderFullClassReport });

async function renderFullClassReport(holder, params) {
  params = params || {};
  var L = await lookups();
  if (!L.classes.length) {
    holder.innerHTML = page('Full Class Report', '', '') + emptyState('No classes yet.');
    return;
  }
  var clsList = mineFirst(L.classes);
  var clsId = defaultId(clsList, params.cls);
  var cls = L.classById[clsId];
  if (!cls) {
    holder.innerHTML = page('Full Class Report', '', '') + emptyState('Class not found.');
    return;
  }

  var html = page('Full Class Report', clsName(cls) + ' · Complete class summary',
    '<button class="btn gold" data-print-full>Print / Save as PDF</button>');
  html += filterBar(
    selectHtml(null, clsList.map(function (c) { return { value: c.id, label: clsName(c) }; }), clsId, 'Class')
      .replace('<select name="">', '<select data-rs="fcls">')
  );

  var students = L.students.filter(function (s) { return s.class_id === clsId && s.status !== 'archived'; })
    .sort(function (a, b) { return String(a.roll || '').localeCompare(String(b.roll || '')) || a.name.localeCompare(b.name); });

  var subjects = L.subjects.filter(function (s) { return s.class_id === clsId; });
  var teacher = L.teachers.filter(function (t) { return t.id === cls.teacher_id; })[0];

  html += '<div class="full-report-doc">';

  // Header section
  html += '<div class="fr-section"><h2>Class Overview</h2>' +
    '<div class="fr-grid">' +
    '<div class="fr-item"><label>Class</label><span>' + esc(clsName(cls)) + '</span></div>' +
    '<div class="fr-item"><label>Class Teacher</label><span>' + esc(teacher ? teacher.name : 'Not assigned') + '</span></div>' +
    '<div class="fr-item"><label>Total Students</label><span>' + students.length + '</span></div>' +
    '<div class="fr-item"><label>Subjects</label><span>' + subjects.length + '</span></div>' +
    '</div></div>';

  // Attendance summary
  var attAll = await allCached('attendance');
  var attStats = { present: 0, absent: 0, late: 0, total: 0 };
  students.forEach(function (s) {
    var mine = attAll.filter(function (a) { return a.student_id === s.id; });
    mine.forEach(function (a) {
      attStats.total++;
      if (a.status === 'present') attStats.present++;
      else if (a.status === 'absent') attStats.absent++;
      else if (a.status === 'late') attStats.late++;
    });
  });
  var attRate = attStats.total ? Math.round(attStats.present / attStats.total * 100) : 0;
  html += '<div class="fr-section"><h2>Attendance Summary</h2>' +
    '<div class="fr-stats">' +
    '<div class="fr-stat green"><b>' + attStats.present + '</b><span>Present</span></div>' +
    '<div class="fr-stat red"><b>' + attStats.absent + '</b><span>Absent</span></div>' +
    '<div class="fr-stat amber"><b>' + attStats.late + '</b><span>Late</span></div>' +
    '<div class="fr-stat blue"><b>' + attRate + '%</b><span>Attendance Rate</span></div>' +
    '</div></div>';

  // CW/HW summary
  var cwhwAll = await allCached('cwhw');
  var cwhwStatus = await allCached('cwhw_status');
  var classCwhw = cwhwAll.filter(function (e) { return e.class_id === clsId; });
  var cwStats = { done: 0, pending: 0, late: 0, total: 0 };
  classCwhw.forEach(function (e) {
    var statuses = cwhwStatus.filter(function (s) { return s.entry_id === e.id; });
    statuses.forEach(function (s) {
      cwStats.total++;
      if (s.status === 'done') cwStats.done++;
      else if (s.status === 'pending') cwStats.pending++;
      else if (s.status === 'late') cwStats.late++;
    });
  });
  var cwRate = cwStats.total ? Math.round(cwStats.done / cwStats.total * 100) : 0;
  html += '<div class="fr-section"><h2>CW / HW Completion</h2>' +
    '<div class="fr-stats">' +
    '<div class="fr-stat green"><b>' + cwStats.done + '</b><span>Done</span></div>' +
    '<div class="fr-stat red"><b>' + cwStats.pending + '</b><span>Pending</span></div>' +
    '<div class="fr-stat amber"><b>' + cwStats.late + '</b><span>Late</span></div>' +
    '<div class="fr-stat blue"><b>' + cwRate + '%</b><span>Completion Rate</span></div>' +
    '</div></div>';

  // Class session performance (new feature)
  var sessions = (await allCached('class_sessions')).filter(function (s) { return s.class_id === clsId; })
    .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  if (sessions.length) {
    var avgResp = 0, avgCw = 0, avgHw = 0, avgPerf = 0;
    sessions.forEach(function (s) {
      if (s.response_level) avgResp += s.response_level;
      if (s.cw_level) avgCw += s.cw_level;
      if (s.hw_level) avgHw += s.hw_level;
      if (s.performance_level) avgPerf += s.performance_level;
    });
    avgResp = sessions.length ? (avgResp / sessions.length).toFixed(1) : '—';
    avgCw = sessions.length ? (avgCw / sessions.length).toFixed(1) : '—';
    avgHw = sessions.length ? (avgHw / sessions.length).toFixed(1) : '—';
    avgPerf = sessions.length ? (avgPerf / sessions.length).toFixed(1) : '—';
    html += '<div class="fr-section"><h2>Class Session Ratings (' + sessions.length + ' sessions)</h2>' +
      '<div class="fr-stats">' +
      '<div class="fr-stat"><b>' + avgResp + '</b><span>Avg Response</span></div>' +
      '<div class="fr-stat"><b>' + avgCw + '</b><span>Avg CW Level</span></div>' +
      '<div class="fr-stat"><b>' + avgHw + '</b><span>Avg HW Level</span></div>' +
      '<div class="fr-stat"><b>' + avgPerf + '</b><span>Avg Performance</span></div>' +
      '</div></div>';
  }

  // CTR weekly scores
  var ctrRows = (await allCached('ctr')).filter(function (r) { return r.class_id === clsId; })
    .sort(function (a, b) { return String(b.week_start).localeCompare(String(a.week_start)); });
  if (ctrRows.length) {
    html += '<div class="fr-section"><h2>Class Teacher Report (' + ctrRows.length + ' weeks)</h2>';
    ctrRows.slice(0, 5).forEach(function (w) {
      var crit = w.criteria || {};
      html += '<div class="fr-week"><b>' + esc(w.week_start || 'Week') + '</b> ';
      CRITERIA.forEach(function (lab) {
        if (crit[lab] != null) html += chip(lab + ': ' + crit[lab], scoreTone(Number(crit[lab]))) + ' ';
      });
      html += '</div>';
    });
    html += '</div>';
  }

  // Individual student summaries
  html += '<div class="fr-section"><h2>Student Summaries</h2>';
  for (var i = 0; i < students.length; i++) {
    var stu = students[i];
    var stuAtt = attAll.filter(function (a) { return a.student_id === stu.id; });
    var stuPresent = stuAtt.filter(function (a) { return a.status === 'present'; }).length;
    var stuAttRate = stuAtt.length ? Math.round(stuPresent / stuAtt.length * 100) : 0;

    var stuCwhw = cwhwStatus.filter(function (s) { return s.student_id === stu.id; });
    var stuDone = stuCwhw.filter(function (s) { return s.status === 'done'; }).length;
    var stuCwhwRate = stuCwhw.length ? Math.round(stuDone / stuCwhw.length * 100) : 0;

    html += '<div class="fr-student">' +
      '<div class="fr-stu-head"><b>' + esc(stu.roll || '—') + '</b> ' + esc(stu.name) + '</div>' +
      '<div class="fr-stu-stats">' +
      '<span>Attendance: ' + stuAttRate + '%</span>' +
      '<span>CW/HW: ' + stuCwhwRate + '%</span>' +
      '</div></div>';
  }
  html += '</div>';

  html += '</div>';

  holder.innerHTML = html;

  // Print handler
  q('[data-print-full]', holder).onclick = function () {
    var doc = q('.full-report-doc', holder);
    if (doc) printFullReport(doc, clsName(cls));
  };
}

function printFullReport(doc, clsName) {
  var base = appBaseUrl();
  var css = '<link rel="stylesheet" href="' + base + 'style.css">';
  var w = window.open('', '_blank');
  var html = '<!DOCTYPE html><html><head><title>' + esc(clsName) + ' - Full Report</title>' + css +
    '<style>' +
    'body{background:#fff;padding:20px;font-family:Inter,sans-serif;max-width:800px;margin:0 auto}' +
    '@page{size:A4;margin:15mm}' +
    '.fr-section{margin-bottom:24px;page-break-inside:avoid}' +
    '.fr-section h2{font-size:18px;color:var(--green-deep);border-bottom:2px solid var(--line);padding-bottom:8px;margin-bottom:12px}' +
    '.fr-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}' +
    '.fr-item{padding:12px;background:#fafbfa;border-radius:6px;border:1px solid var(--line)}' +
    '.fr-item label{display:block;font-size:12px;color:var(--muted);margin-bottom:4px}' +
    '.fr-item span{font-size:16px;font-weight:600}' +
    '.fr-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}' +
    '.fr-stat{padding:16px;border:1px solid var(--line);border-radius:8px;text-align:center;background:#fff}' +
    '.fr-stat b{display:block;font-size:28px;font-weight:700;margin-bottom:4px}' +
    '.fr-stat span{font-size:12px;color:var(--muted)}' +
    '.fr-stat.green b{color:var(--green-deep)}' +
    '.fr-stat.red b{color:#991b1b}' +
    '.fr-stat.amber b{color:#92400e}' +
    '.fr-stat.blue b{color:#1e40af}' +
    '.fr-week{padding:8px 12px;background:#fafbfa;border-radius:6px;margin-bottom:6px}' +
    '.fr-student{padding:10px 14px;border:1px solid var(--line);border-radius:6px;margin-bottom:8px;background:#fff}' +
    '.fr-stu-head{font-size:14px;margin-bottom:6px}' +
    '.fr-stu-stats{display:flex;gap:16px;font-size:12px;color:var(--muted)}' +
    '.chip{display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600;margin-right:4px}' +
    'h1{margin-bottom:4px}' +
    '.muted{color:#666;font-size:12px}' +
    '</style></head><body>';
  html += '<h1>' + esc(clsName) + '</h1>';
  html += '<p class="muted">Full Class Report · Generated ' + new Date().toLocaleDateString() + '</p>';
  html += doc.outerHTML;
  html += '</body></html>';
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(function() { w.print(); }, 400);
}

/* Delegated handlers shared by every report screen: pickers, print buttons,
   and the ctr row actions. Bound once (guarded by CTR_STATE.handlersReady); the
   #screen node persists across re-renders so this is safe to call from any
   report render function. */
function bindReportHandlers() {
  if (CTR_STATE.handlersReady) return;
  CTR_STATE.handlersReady = true;

  // pickers (all screens) — single delegated change handler, bound once
  on('change', '[data-rs]', function (e, t) {
    var kind = t.dataset.rs;
    if (kind === 'stu') return go('studentreport', { stu: t.value, sess: (q('[data-rs=stusess]') || {}).value });
    if (kind === 'stusess') return go('studentreport', { stu: (q('[data-rs=stu]') || {}).value, sess: t.value });
    if (kind === 'cls') return go('classreport', { cls: t.value });           // exam resets to first of class
    if (kind === 'exam') return go('classreport', { cls: (q('[data-rs=cls]') || {}).value, exam: t.value });
    if (kind === 'ccls') return go('chapterperf', { cls: t.value });          // subject resets
    if (kind === 'csub') return go('chapterperf', { cls: (q('[data-rs=ccls]') || {}).value, sub: t.value });
    if (kind === 'tcls') return go('ctr', { cls: t.value });
    if (kind === 'fcls') return go('fullclassreport', { cls: t.value });
  });

  // print buttons
  on('click', '[data-print-stu]', function () { var n = q('.reportcard'); if (n) printArea(n); });
  on('click', '[data-print-cls]', function () { var n = q('.cls-doc'); if (n) printArea(n); });
  on('click', '[data-print-ctr]', function () { var n = q('.ctr-doc'); if (n) printArea(n); });

  // ctr add/edit/delete (modal()/confirmBox() re-render the route after saving)
  on('click', '[data-ctr-add]', function () {
    var sel = q('[data-rs=tcls]');
    var clsId = (sel && sel.value) || currentRoute().params.cls;
    if (!clsId) return;
    ctrModal(clsId, null);
  });
  on('click', '[data-ctr-edit]', async function (e, t) {
    var rows = await allCached('ctr');
    var row = rows.filter(function (x) { return x.id === t.dataset.ctrEdit; })[0];
    if (row) ctrModal(row.class_id, row);
  });
  on('click', '[data-ctr-del]', async function (e, t) {
    var rows = await allCached('ctr');
    var row = rows.filter(function (x) { return x.id === t.dataset.ctrDel; })[0];
    if (!row) return render('ctr');
    confirmBox('Delete the week of ' + (row.week_start || '?') + '?', async function () {
      await deleteRow('ctr', row.id);
    });
  });
}

/* Registered screen keys in this file: studentreport, classreport, chapterperf, ctr */
