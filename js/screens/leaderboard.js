/* js/screens/leaderboard.js — Smart School — Official MCQ Leaderboard
   (class/section/subject/tournament/phase filters, live ticker, public link,
   CSV export, printable board) + Spin Wheel random student picker.

   Reads only: quizzes, quiz_scores, exams, marks (part 'mcq'), attendance,
   classes, subjects, students, schools. Writes nothing — this screen has no
   table of its own, and the teacher never asked for a spin log.
   Routes owned here: 'leaderboard', 'spinwheel' (quiz.js keeps 'quiz'). */

screen('leaderboard', { title: 'MCQ Leaderboard', render: function (holder, params) { return LbRenderBoard(holder, params || {}); } });
screen('spinwheel', { title: 'Spin Wheel', render: function (holder, params) { return LbRenderSpin(holder, params || {}); } });

/* ---------- module state ---------- */

var LbTickTimer = null;   /* live ticker line cycle */
var LbLiveTimer = null;   /* public board auto refresh */
var LbSpinState = { removed: {}, picks: [], angle: 0, spinning: false, winner: '' };

function LbClearTimers() {
  if (LbTickTimer) { clearTimeout(LbTickTimer); LbTickTimer = null; }
  if (LbLiveTimer) { clearTimeout(LbLiveTimer); LbLiveTimer = null; }
}

/* ---------- small helpers ---------- */

function LbNum(v) { var n = Number(v); return isNaN(n) ? 0 : n; }
function LbRound2(v) { return Math.round(LbNum(v) * 100) / 100; }
function LbPctOf(a, b) { b = LbNum(b); return b > 0 ? Math.round(LbNum(a) / b * 1000) / 10 : null; }
function LbFirstWord(s) { var p = String(s === null || s === undefined ? '' : s).trim().split(/\s+/); return p[0] || ''; }

var LbMonthShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function LbParam(v) {
  var s = String(v === null || v === undefined ? '' : v);
  try { s = decodeURIComponent(s); } catch (e) { /* raw value is fine */ }
  return s.replace(/_/g, ' ');
}
function LbToHash(v) { return String(v === null || v === undefined ? '' : v).replace(/\s+/g, '_'); }
function LbMonthLabel(mm) {
  var p = String(mm || '').split('-');
  if (p.length < 2 || !p[1]) return String(mm || '');
  return (LbMonthShort[Number(p[1]) - 1] || p[1]) + ' ' + p[0];
}
function LbDateLabel(d) {
  var p = String(d || '').split('-');
  if (p.length < 3 || !p[2]) return String(d || '');
  return Number(p[2]) + ' ' + (LbMonthShort[Number(p[1]) - 1] || p[1]);
}
function LbSlug(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'board';
}
function LbSortClassList(arr) {
  return arr.slice().sort(function (a, b) {
    var an = String((a && a.name) || ''), bn = String((b && b.name) || '');
    var as = String((a && a.section) || ''), bs = String((b && b.section) || '');
    return an.localeCompare(bn, undefined, { numeric: true }) || as.localeCompare(bs);
  });
}
function LbClassNames(L) {
  var seen = {}, out = [];
  LbSortClassList(L.classes).forEach(function (c) {
    var n = String(c.name || '');
    if (!n || seen[n]) return;
    seen[n] = 1; out.push(n);
  });
  return out;
}
function LbSectionsFor(L, clsTitle) {
  var seen = {}, out = [];
  LbSortClassList(L.classes).forEach(function (c) {
    if (clsTitle && String(c.name) !== String(clsTitle)) return;
    var s = String(c.section || '');
    if (!s || seen[s]) return;
    seen[s] = 1; out.push(s);
  });
  return out;
}
function LbClassIdSet(L, clsTitle, sec) {
  if (!clsTitle && !sec) return null;
  var set = {};
  L.classes.forEach(function (c) {
    if (clsTitle && String(c.name) !== String(clsTitle)) return;
    if (sec && String(c.section || '') !== String(sec)) return;
    set[c.id] = 1;
  });
  return set;
}
function LbSubjectNames(L) {
  var seen = {}, out = [];
  L.subjects.forEach(function (s) {
    var n = String(s.name || '');
    if (!n || seen[n]) return;
    seen[n] = 1; out.push(n);
  });
  return out.sort();
}

/* =========================================================
   SCREEN 1 — Official MCQ Leaderboard
   ========================================================= */

async function LbRenderBoard(holder, params) {
  LbClearTimers();

  var L = await lookups();
  var school = await getSchool();
  var schoolLabel = schoolName(school) || 'School';
  var quizzes = await allCached('quizzes');
  var scores = await allCached('quiz_scores');
  var exams = await allCached('exams');
  var marks = await allCached('marks');

  var pub = !!params.public && params.public !== '0';
  var F = {
    src: params.src === 'exam' ? 'exam' : 'quiz',
    cls: LbParam(params.cls),
    sec: LbParam(params.sec),
    sub: LbParam(params.sub),
    tour: '',
    phase: /^\d{4}-\d{2}$/.test(String(params.phase || '')) ? String(params.phase) : '',
    top: ['10', '25', '50'].indexOf(String(params.top)) >= 0 ? String(params.top) : 'all'
  };
  var tourRaw = LbParam(params.tour);
  var poolIds = LbTourPool(L, F.src, quizzes, exams);
  F.tour = (tourRaw && tourRaw !== 'all' && poolIds[tourRaw]) ? tourRaw : '';

  var data = LbBuildData(L, F, quizzes, scores, exams, marks);
  var ranked = data.ranked;
  var shown = F.top === 'all' ? ranked : ranked.slice(0, Number(F.top));

  var tourLabel = F.tour ? String(data.tourName || '') : '';
  var html = '';

  if (pub) {
    html += '<div class="lb-pub-head"><div class="lb-pub-school">' + esc(schoolLabel) + '</div>' +
      '<div class="lb-pub-title">MCQ Leaderboard</div>' +
      '<div class="lb-pub-filters">' + esc(LbFilterLine(F, tourLabel)) + '</div></div>';
  } else {
    html += page('MCQ Leaderboard', LbFilterLine(F, tourLabel) || (F.src === 'exam'
      ? 'Ranked by the MCQ part of exam marks'
      : 'Ranked by MCQ quiz scores'),
      '<div class="lb-actions noprint">' +
      '<button class="btn ghost" data-act="link">Copy public link</button>' +
      '<button class="btn" data-act="csv-all">Export All</button>' +
      '<button class="btn" data-act="csv-top">Export Top 10</button>' +
      '<button class="btn ghost" data-act="print">Print board</button>' +
      (!ranked.length ? '<button class="btn ghost" data-go="quiz">Open Quizzes</button>' : '') +
      '</div>');
    html += '<div id="lb-link-note"></div>';
  }

  /* live ticker — one line, cycles recent score entries */
  var lines = LbTickerLines(L, F.src, quizzes, scores, exams, marks);
  html += '<div class="lb-ticker' + (pub ? '' : ' noprint') + '"><span class="lb-ticker-tag">Live</span>' +
    '<span class="lb-ticker-line" id="lb-ticker-line">' +
    esc(lines.length ? lines[0] : 'No recent MCQ updates yet.') + '</span></div>';

  if (!pub) {
    html += '<div class="lb-filters">' + filterBar(
      '<label>Class</label>' + selectHtml('f_cls', [{ value: '', label: 'All classes' }].concat(LbClassNames(L).map(function (n) { return { value: n, label: clsWord(n) }; })), F.cls) +
      '<label>Section</label>' + selectHtml('f_sec', [{ value: '', label: 'All sections' }].concat(LbSectionsFor(L, F.cls).map(function (s) { return { value: s, label: s }; })), F.sec) +
      '<label>Subject</label>' + selectHtml('f_sub', [{ value: '', label: 'All subjects' }].concat(LbSubjectNames(L).map(function (s) { return { value: s, label: s }; })), F.sub) +
      '<label>' + (F.src === 'exam' ? 'Exam' : 'Tournament') + '</label>' +
        selectHtml('f_tour', [{ value: '', label: F.src === 'exam' ? 'All exams' : 'All quizzes' }].concat(data.tourOpts), F.tour) +
      (F.src === 'quiz'
        ? '<label>Phase (month)</label>' + selectHtml('f_phase', [{ value: '', label: 'All phases' }].concat(data.phaseOpts), F.phase)
        : '') +
      '<label>Top</label>' + selectHtml('f_top', [{ value: '10', label: 'Top 10' }, { value: '25', label: 'Top 25' },
        { value: '50', label: 'Top 50' }, { value: 'all', label: 'All' }], F.top) +
      '<button class="btn ghost small noprint" data-act="clear">Clear filters</button>') + '</div>';
    html += tabsHtml([{ key: 'quiz', label: 'Quiz scores' }, { key: 'exam', label: 'Exam MCQ part' }], F.src);
    html += '<input id="lb-link" class="lb-link noprint" type="text" readonly placeholder="Public link shows up here">';
  }

  /* stat tiles above the board */
  if (ranked.length) {
    var accList = ranked.filter(function (r) { return r.acc !== null && r.acc !== undefined; });
    var avgAcc = accList.length
      ? Math.round(accList.reduce(function (a, r) { return a + LbNum(r.acc); }, 0) / accList.length)
      : null;
    var topVal = F.src === 'exam'
      ? LbRound2(ranked[0].value) + '%'
      : LbRound2(ranked[0].value) + (data.possible ? ' / ' + LbRound2(data.possible) : '');
    html += '<div class="stats lb-stats">' +
      statTile(ranked.length, 'Students ranked', 'blue') +
      statTile(topVal, 'Best score', 'green') +
      statTile(avgAcc === null ? '—' : avgAcc + '%', 'Average accuracy', 'amber') +
      statTile(ranked[0].name, 'Leading student', '') +
      '</div>';
  }

  var subLabel = (F.src === 'exam' ? 'MCQ part score' : 'Score') + (data.possible ? ' / ' + LbRound2(data.possible) : '');
  var cols = [
    { label: 'Rank', render: function (r, i) {
        if (i === 0) return chip('1 · Gold', 'amber');
        if (i === 1) return chip('2 · Silver', 'gray');
        if (i === 2) return chip('3 · Bronze', 'red');
        return esc(String(i + 1));
      } },
    { label: 'Roll', render: function (r) { return esc(r.roll || '—'); } },
    { label: 'Student', render: function (r) { return '<b>' + esc(r.name) + '</b>'; } },
    { label: 'Class', render: function (r) { return esc(r.clsLabel || '—'); } },
    { label: subLabel, align: 'right', render: function (r) { return '<b>' + esc(LbRound2(r.value) + (F.src === 'exam' ? '%' : '')) + '</b>'; } },
    { label: 'Correct', align: 'right', render: function (r) { return r.correct === null ? '—' : esc(String(r.correct)); } },
    { label: 'Wrong', align: 'right', render: function (r) { return r.wrong === null ? '—' : esc(String(r.wrong)); } },
    { label: 'Accuracy', align: 'right', render: function (r) { return r.acc === null || r.acc === undefined ? '—' : esc(LbRound2(r.acc) + '%'); } },
    { label: 'Streak', align: 'right', render: function (r) {
        return r.streak >= 2 ? chip(r.streak + ' in a row', 'blue') : '—';
      } }
  ];

  var emptyMsg;
  if (F.src === 'exam' && !exams.length) {
    emptyMsg = 'No exams recorded yet. Create one under Exam Manager → Exam manager, then enter marks.';
  } else if (F.src === 'exam' && !LbMcqMarks(marks).length) {
    emptyMsg = 'No MCQ marks recorded yet. Enter the MCQ part under Exam Manager → Marks entry.';
  } else if (F.src === 'quiz' && !quizzes.length) {
    emptyMsg = 'No quizzes recorded yet. Add scores under MCQ & Leaderboard → Quizzes.';
  } else if (F.src === 'quiz' && !scores.length) {
    emptyMsg = 'No quiz scores yet. Add scores under MCQ & Leaderboard → Quizzes.';
  } else if (!ranked.length) {
    emptyMsg = 'No scores match your filters: ' + LbFilterLine(F, tourLabel) + '.';
  } else {
    emptyMsg = 'No scores yet.';
  }

  html += card(pub ? '' : 'Board',
    (shown.length && shown.length < ranked.length && !pub
      ? '<p class="sub lb-shown">Showing top ' + esc(shown.length) + ' of ' + esc(ranked.length) + ' ranked students.</p>'
      : '') +
    tableHtml(cols, shown, {
      empty: emptyMsg,
      rowAttrs: function (r, i) { return i < 3 ? ' class="lb-top lb-top-' + (i + 1) + '"' : ''; }
    }),
    pub ? 'lb-board lb-board-pub' : 'lb-board');

  holder.innerHTML = html;

  if (!pub) LbWireBoard(holder, L, F, data, ranked, tourLabel, schoolLabel);
  LbTickerStart(lines);
  if (pub) {
    LbLiveTimer = setTimeout(function () {
      LbLiveTimer = null;
      var cur = (typeof currentRoute === 'function') ? currentRoute().route : 'leaderboard';
      if (cur === 'leaderboard') render('leaderboard', params);   /* keep him on the board he is watching */
    }, 60000);
  }
}

/* current-route params rebuilt from a filter state (public mode preserved) */
function LbBoardBase(F) {
  return { src: F.src, cls: LbToHash(F.cls), sec: LbToHash(F.sec), sub: LbToHash(F.sub),
    tour: F.tour, phase: F.phase, top: F.top === 'all' ? '' : F.top };
}

function LbTourPool(L, src, quizzes, exams) {
  var out = {};
  (src === 'exam' ? exams : quizzes).forEach(function (x) { out[x.id] = 1; });
  return out;
}

function LbMcqMarks(marks) {
  return (marks || []).filter(function (m) { return m.part === 'mcq'; });
}

/* ---------- filter line text ---------- */

function LbFilterLine(F, tourLabel) {
  var bits = [];
  if (F.src === 'exam') bits.push('Exam MCQ part');
  if (F.cls) bits.push('Class ' + F.cls);
  if (F.sec) bits.push('Section ' + F.sec);
  if (F.sub) bits.push(F.sub);
  if (tourLabel) bits.push(tourLabel);
  if (F.phase) bits.push('Phase ' + LbMonthLabel(F.phase));
  if (F.top !== 'all') bits.push('Top ' + F.top);
  return bits.join(' · ');
}

/* ---------- ranking data ---------- */

function LbBuildData(L, F, quizzes, scores, exams, marks) {
  var out = { ranked: [], possible: 0, tourOpts: [], phaseOpts: [], tourName: '' };
  var set = LbClassIdSet(L, F.cls, F.sec);
  var i;

  if (F.src === 'exam') {
    var exList = exams.slice().sort(function (a, b) { return String(a.exam_date || '').localeCompare(String(b.exam_date || '')); });
    out.tourOpts = exList.map(function (e) {
      return { value: e.id, label: String(e.name || 'Exam') + ' · ' + (clsName(L.classById[e.class_id]) || '—') };
    });
    var useExams = F.tour ? exList.filter(function (e) { return e.id === F.tour; }) : exList;
    var exIds = {};
    useExams.forEach(function (e) { exIds[e.id] = 1; });
    out.tourName = F.tour ? String(((L.examById[F.tour] || {}).name) || 'Exam') : '';

    var aggE = {};
    LbMcqMarks(marks).forEach(function (m) {
      if (!exIds[m.exam_id]) return;
      var st = L.studentById[m.student_id];
      if (!st) return;
      if (set && !set[st.class_id]) return;
      if (F.sub && (L.subjectById[m.subject_id] || {}).name !== F.sub) return;
      var a = aggE[st.id] || (aggE[st.id] = { student: st, obtained: 0, full: 0, ev: {}, perEv: {} });
      a.obtained += LbNum(m.obtained);
      a.full += LbNum(m.full);
      a.perEv[m.exam_id] = a.perEv[m.exam_id] || { o: 0, f: 0 };
      a.perEv[m.exam_id].o += LbNum(m.obtained);
      a.perEv[m.exam_id].f += LbNum(m.full);
      a.ev[m.exam_id] = 1;
    });
    var entriesE = [];
    Object.keys(aggE).forEach(function (id) {
      var a = aggE[id];
      Object.keys(a.perEv).forEach(function (eid) {
        entriesE.push({ eventId: eid, studentId: id,
          value: a.perEv[eid].f > 0 ? a.perEv[eid].o / a.perEv[eid].f * 100 : 0 });
      });
    });
    var evListE = useExams.map(function (e) { return { id: e.id, date: String(e.exam_date || '') }; });
    out.ranked = LbAssemble(L, F, aggE, entriesE, evListE, function (a) { return LbPctOf(a.obtained, a.full); });
    return out;
  }

  /* quiz source */
  var pool = quizzes.filter(function (z) {
    if (set && !set[z.class_id]) return false;
    if (F.sub && (L.subjectById[z.subject_id] || {}).name !== F.sub) return false;
    if (F.tour && z.id !== F.tour) return false;
    if (F.phase && String(z.date || '').slice(0, 7) !== F.phase) return false;
    return true;
  }).sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });

  var phaseSeen = {}, phaseList = [];
  quizzes.forEach(function (z) {
    if (set && !set[z.class_id]) return;
    if (F.sub && (L.subjectById[z.subject_id] || {}).name !== F.sub) return;
    if (F.tour && z.id !== F.tour) return;
    var mm = String(z.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(mm) || phaseSeen[mm]) return;
    phaseSeen[mm] = 1; phaseList.push(mm);
  });
  phaseList.sort();
  out.phaseOpts = phaseList.map(function (m) { return { value: m, label: LbMonthLabel(m) }; });

  var tourPool = pool.length ? pool : quizzes.filter(function (z) {
    if (set && !set[z.class_id]) return false;
    if (F.sub && (L.subjectById[z.subject_id] || {}).name !== F.sub) return false;
    return true;
  });
  out.tourOpts = tourPool.slice().sort(function (a, b) {
    return String(b.date || '').localeCompare(String(a.date || '')) || String(a.title || '').localeCompare(String(b.title || ''));
  }).map(function (z) {
    return { value: z.id, label: String(z.title || 'Quiz') + ' · ' + (clsName(L.classById[z.class_id]) || '—') + ' · ' + (z.date || '') };
  });
  out.tourName = F.tour ? String(((quizzes.filter(function (z) { return z.id === F.tour; })[0] || {}).title) || 'Quiz') : '';

  var ids = {};
  for (i = 0; i < pool.length; i++) ids[pool[i].id] = 1;
  var possible = 0;
  for (i = 0; i < pool.length; i++) possible += LbNum(pool[i].total_mcq);
  out.possible = possible;

  var aggQ = {};
  scores.forEach(function (s) {
    if (!ids[s.quiz_id]) return;
    var st = L.studentById[s.student_id];
    if (!st) return;
    var a = aggQ[st.id] || (aggQ[st.id] = { student: st, score: 0, correct: 0, wrong: 0, ev: {} });
    a.score += s.score === undefined || s.score === null || s.score === '' ? LbNum(s.correct) : LbNum(s.score);
    a.correct += LbNum(s.correct);
    a.wrong += LbNum(s.wrong);
    a.ev[s.quiz_id] = 1;
  });
  var entriesQ = [];
  scores.forEach(function (s) {
    if (!ids[s.quiz_id] || !aggQ[s.student_id]) return;
    entriesQ.push({ eventId: s.quiz_id, studentId: s.student_id,
      value: s.score === undefined || s.score === null || s.score === '' ? LbNum(s.correct) : LbNum(s.score) });
  });
  var evListQ = pool.map(function (z) { return { id: z.id, date: String(z.date || '') }; });
  out.ranked = LbAssemble(L, F, aggQ, entriesQ, evListQ, null);
  return out;
}

function LbAssemble(L, F, agg, entries, events, valueFn) {
  var top = LbTop3ByEvent(entries);
  var order = events.map(function (e) { return e.id; });
  var rows = [];
  Object.keys(agg).forEach(function (id) {
    var a = agg[id], st = a.student;
    var cls = L.classById[st.class_id] || {};
    var value = valueFn ? valueFn(a) : LbRound2(a.score);
    if (value === null || value === undefined || isNaN(value)) return;
    rows.push({
      id: id,
      name: String(st.name || '—'),
      roll: st.roll === undefined || st.roll === null ? '' : String(st.roll),
      clsLabel: clsName(cls) || '—',
      clsTitle: String(cls.name || '—'),
      section: String(cls.section || ''),
      value: value,
      obtained: a.obtained === undefined ? null : LbRound2(a.obtained),
      full: a.full === undefined ? null : LbRound2(a.full),
      correct: a.correct === undefined ? null : LbRound2(a.correct),
      wrong: a.wrong === undefined ? null : LbRound2(a.wrong),
      acc: F.src === 'exam' ? (a.full > 0 ? LbPctOf(a.obtained, a.full) : null)
        : LbPctOf(a.correct, LbNum(a.correct) + LbNum(a.wrong)),
      streak: LbStreakOf(order.filter(function (eid) { return a.ev[eid]; }), top, id)
    });
  });
  rows.sort(function (a, b) {
    return (b.value - a.value) || (LbNum(b.correct) - LbNum(a.correct)) || String(a.name).localeCompare(String(b.name));
  });
  return rows;
}

function LbTop3ByEvent(entries) {
  var byEvent = {};
  entries.forEach(function (en) {
    if (!en.studentId) return;
    var list = byEvent[en.eventId] || (byEvent[en.eventId] = []);
    list.push(en);
  });
  var out = {};
  Object.keys(byEvent).forEach(function (eid) {
    var list = byEvent[eid].slice().sort(function (a, b) { return b.value - a.value; });
    var m = {};
    list.slice(0, 3).forEach(function (x) { m[x.studentId] = 1; });
    out[eid] = m;
  });
  return out;
}

/* consecutive top-3 finishes, counted backwards over the quizzes/exams the
   student actually sat. Returns 0/1 when there is not enough data. */
function LbStreakOf(seqIds, top, studentId) {
  var n = 0;
  for (var i = seqIds.length - 1; i >= 0; i--) {
    var m = top[seqIds[i]];
    if (m && m[studentId]) n++;
    else break;
  }
  return n;
}

/* ---------- live ticker ---------- */

function LbTickerLines(L, src, quizzes, scores, exams, marks) {
  var out = [];
  var seen = {};
  function push(name, valueText, cls, date) {
    var key = name + '|' + valueText;
    if (seen[key] || out.length >= 12) return;
    seen[key] = 1;
    out.push(name + ' ' + valueText + ' · ' + cls + (date ? ' · ' + LbDateLabel(date) : ''));
  }
  if (src === 'exam') {
    var exSorted = exams.slice().sort(function (a, b) { return String(b.exam_date || '').localeCompare(String(a.exam_date || '')); });
    var byExam = {};
    LbMcqMarks(marks).forEach(function (m) {
      if (!m.student_id) return;
      var p = byExam[m.exam_id + '|' + m.student_id] || (byExam[m.exam_id + '|' + m.student_id] = { o: 0, f: 0 });
      p.o += LbNum(m.obtained); p.f += LbNum(m.full);
    });
    exSorted.forEach(function (e) {
      var list = [];
      Object.keys(byExam).forEach(function (k) {
        if (k.split('|')[0] !== e.id) return;
        list.push({ id: k.split('|')[1], p: byExam[k] });
      });
      list.sort(function (a, b) { return LbPctOf(b.p.o, b.p.f) - LbPctOf(a.p.o, a.p.f); });
      list.slice(0, 3).forEach(function (x) {
        var st = L.studentById[x.id];
        if (!st) return;
        var c = L.classById[st.class_id] || {};
        push(LbFirstWord(st.name) || st.name, LbPctOf(x.p.o, x.p.f) + '%',
          clsName(c), e.exam_date);
      });
    });
    return out;
  }
  var qSorted = quizzes.slice().sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
  var byQuiz = {};
  scores.forEach(function (s) {
    var list = byQuiz[s.quiz_id] || (byQuiz[s.quiz_id] = []);
    list.push(s);
  });
  qSorted.forEach(function (z) {
    var list = (byQuiz[z.id] || []).slice().sort(function (a, b) {
      return (LbNum(b.score) - LbNum(a.score)) || (LbNum(b.correct) - LbNum(a.correct));
    });
    list.slice(0, 3).forEach(function (s) {
      var st = L.studentById[s.student_id];
      if (!st) return;
      var c = L.classById[st.class_id] || {};
      push(LbFirstWord(st.name) || st.name, '+' + LbRound2(s.score === '' || s.score === null || s.score === undefined ? s.correct : s.score),
        clsName(c), z.date);
    });
  });
  return out;
}

function LbTickerStart(lines) {
  if (!lines.length) return;
  var i = 0;
  function step() {
    var node = q('#lb-ticker-line');
    if (!node) { LbTickTimer = null; return; }
    try { node.textContent = lines[i % lines.length]; } catch (e) { LbTickTimer = null; return; }
    i++;
    LbTickTimer = setTimeout(step, 3500);
  }
  step();
}

/* ---------- public link ---------- */

function LbPublicLink(F) {
  var parts = ['leaderboard'];
  var kv = LbBoardBase(F);
  kv.public = '1';
  Object.keys(kv).forEach(function (k) {
    if (!kv[k] || (k === 'src' && kv[k] === 'quiz')) return;
    parts.push(k);
    parts.push(encodeURIComponent(kv[k]));
  });
  var base = '';
  try { base = String(location.href).split('#')[0]; } catch (e) { base = ''; }
  return base + '#' + parts.join('/');
}

/* ---------- CSV / print ---------- */

function LbCsvCell(v) {
  var s = String(v === null || v === undefined ? '' : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function LbCsvText(rows, src) {
  var head = ['Rank', 'Roll', 'Student', 'Class', 'Section', 'Score', 'Correct', 'Wrong', 'Accuracy %', 'Streak'];
  var lines = [head.join(',')];
  rows.forEach(function (r, i) {
    var score = src === 'exam' ? (r.obtained === null ? r.value : r.obtained) : r.value;
    lines.push([i + 1, r.roll, r.name, r.clsTitle, r.section, score,
      r.correct === null ? '' : r.correct, r.wrong === null ? '' : r.wrong,
      r.acc === null || r.acc === undefined ? '' : LbRound2(r.acc),
      r.streak >= 2 ? r.streak : ''].map(LbCsvCell).join(','));
  });
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function LbBoardTableHtml(rows, src, possible) {
  var head = ['Rank', 'Roll', 'Student', 'Class', src === 'exam' ? 'MCQ score' : 'Score',
    'Correct', 'Wrong', 'Accuracy', 'Streak'];
  var body = rows.map(function (r, i) {
    return '<tr><td>' + esc(String(i + 1)) + '</td><td>' + esc(r.roll || '—') + '</td><td>' + esc(r.name) + '</td>' +
      '<td>' + esc(r.clsLabel) + '</td><td>' + esc(LbRound2(r.value) + (src === 'exam' ? '%' : '') +
        (src === 'quiz' && possible ? ' / ' + LbRound2(possible) : '')) + '</td>' +
      '<td>' + (r.correct === null ? '—' : esc(String(r.correct))) + '</td>' +
      '<td>' + (r.wrong === null ? '—' : esc(String(r.wrong))) + '</td>' +
      '<td>' + (r.acc === null || r.acc === undefined ? '—' : esc(LbRound2(r.acc) + '%')) + '</td>' +
      '<td>' + (r.streak >= 2 ? esc(r.streak + ' in a row') : '—') + '</td></tr>';
  }).join('');
  return '<table class="table"><thead><tr>' + head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') +
    '</tr></thead><tbody>' + body + '</tbody></table>';
}

function LbPrintNode(schoolLabel, F, tourLabel, rows, src, possible) {
  var line = LbFilterLine(F, tourLabel);
  return el('<div class="reportcard lb-print">' +
    '<div class="rc-head">' + reportLogos() + '<h2 style="margin:0 0 4px;font-size:20px;text-transform:uppercase">' + esc(schoolLabel) + '</h2>' +
    '<div style="font-size:17px;font-weight:700;margin-top:6px">MCQ Leaderboard</div>' +
    '<div style="font-size:13px;color:#444;margin-top:4px">' + esc(line || (src === 'exam' ? 'Exam MCQ part' : 'Quiz scores')) + '</div>' +
    '<div style="font-size:12px;color:#666">Printed ' + esc(ymd()) + '</div></div>' +
    (rows.length ? LbBoardTableHtml(rows, src, possible) : '<p>No students on this board.</p>') +
    '<div style="display:flex;justify-content:flex-end;margin-top:48px">' +
    '<div style="border-top:1px solid #333;padding-top:5px;min-width:200px;text-align:center;font-size:13px">Certified by</div>' +
    '</div></div>');
}

function LbPrintBoard(schoolLabel, F, tourLabel, rows, src, possible) {
  printArea(LbPrintNode(schoolLabel, F, tourLabel, rows, src, possible));
}

function LbCsvDownload(rows, src, filename, schoolLabel, F, tourLabel, possible) {
  var hasBlob = (typeof Blob !== 'undefined');
  var hasUrl = (typeof URL !== 'undefined' && URL && URL.createObjectURL);
  if (!hasBlob || !hasUrl) {
    printArea(LbPrintNode(schoolLabel, F, tourLabel, rows, src, possible));
    return false;
  }
  var blob = new Blob([LbCsvText(rows, src)], { type: 'text/csv;charset=utf-8;' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { if (URL.revokeObjectURL) URL.revokeObjectURL(url); }, 2000);
  return true;
}

/* ---------- wiring ---------- */

function LbWireBoard(holder, L, F, data, ranked, tourLabel, schoolLabel) {
  var possible = data.possible;

  qa('[data-tab]', holder).forEach(function (b) {
    b.onclick = function () {
      var base = LbBoardBase(F);
      go('leaderboard', { src: b.dataset.tab, cls: base.cls, sec: base.sec, sub: base.sub, top: base.top });
    };
  });

  var map = { f_cls: 'cls', f_sec: 'sec', f_sub: 'sub', f_tour: 'tour', f_phase: 'phase', f_top: 'top' };
  Object.keys(map).forEach(function (name) {
    var sel = q('[name="' + name + '"]', holder);
    if (!sel) return;
    sel.onchange = function () {
      var key = map[name];
      var v = key === 'tour' ? sel.value : LbParam(sel.value);
      var np = LbBoardBase(F);
      np[key] = v;
      if (key === 'cls') { np.sec = ''; np.tour = ''; np.phase = ''; }
      if (key === 'sec' || key === 'sub') { np.tour = ''; np.phase = ''; }
      go('leaderboard', np);
    };
  });

  qa('[data-act]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var act = btn.dataset.act;
      if (act === 'clear') {
        return go('leaderboard', F.src === 'exam' ? { src: 'exam' } : {});
      }
      if (act === 'link') {
        return guard(async function () { await LbCopyLink(F, holder); });
      }
      if (act === 'csv-all' || act === 'csv-top' || act === 'print') {
        return guard(async function () {
          var rows = act === 'csv-top' ? ranked.slice(0, 10) : ranked;
          if (!rows.length) throw new Error('Nothing to export yet — this board has no ranked students.');
          if (act === 'print') {
            LbPrintBoard(schoolLabel, F, tourLabel, rows, F.src, possible);
            return;
          }
          var name = 'mcq-leaderboard-' + LbSlug(tourLabel || (F.src === 'exam' ? 'all-exams' : 'all-quizzes')) + '-' + ymd() + '.csv';
          var ok = LbCsvDownload(rows, F.src, name, schoolLabel, F, tourLabel, possible);
          var note = q('#lb-link-note', holder);
          if (note) {
            note.innerHTML = ok
              ? '<div class="okbox">' + esc(name) + ' was saved to your downloads (' + esc(rows.length) + ' rows, Bangla names open fine in Excel).</div>'
              : '<div class="okbox">Direct download is blocked here, so the printable list opened — use its Save-as-PDF / copy option.</div>';
          }
        });
      }
    };
  });
}

async function LbCopyLink(F, holder) {
  var link = LbPublicLink(F);
  var input = q('#lb-link', holder);
  if (input) input.value = link;
  var note = q('#lb-link-note', holder);
  var nav = (typeof navigator !== 'undefined') ? navigator : null;
  var copied = false;
  if (nav && nav.clipboard && nav.clipboard.writeText) {
    try {
      await nav.clipboard.writeText(link);
      copied = true;
    } catch (e) { copied = false; }
  }
  if (input) {
    try { input.focus(); input.select(); if (input.setSelectionRange) input.setSelectionRange(0, String(link).length); } catch (e2) { /* not fatal */ }
  }
  if (note) {
    note.innerHTML = copied
      ? '<div class="okbox">Public link copied — open it on a phone or TV for the clean live board. <span class="lb-link-inline">' + esc(link) + '</span></div>'
      : '<div class="okbox">Clipboard is blocked on this page, so the link is selected below — press Ctrl+C to copy it.</div>';
  }
  return link;
}

/* =========================================================
   SCREEN 2 — Spin Wheel
   ========================================================= */

var LbWheelColors = ['#0e7a4a', '#1d4ed8', '#d97706', '#dc2626', '#6f42c1', '#0d9488', '#b45309', '#475569'];

async function LbRenderSpin(holder, params) {
  LbClearTimers();

  var L = await lookups();
  var attendance = await allCached('attendance');
  var clsTitle = LbParam(params.cls);
  var sec = LbParam(params.sec);
  var pickMode = params.mode === 'absent' ? 'absent' : 'all';

  var names = LbClassNames(L);
  if (!names.length) LbSpinState.winner = '';

  var pool = [];
  if (clsTitle) {
    var set = LbClassIdSet(L, clsTitle, sec);
    var absentIds = {};
    var today = ymd();
    attendance.forEach(function (a) {
      if (String(a.date || '') === today && a.status === 'absent') absentIds[a.student_id] = 1;
    });
    pool = L.students.filter(function (s) {
      if (s.status === 'archived') return false;
      if (set && !set[s.class_id]) return false;
      if (pickMode === 'absent' && !absentIds[s.id]) return false;
      return !LbSpinState.removed[s.id];
    }).sort(function (a, b) {
      return String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true }) ||
        String(a.name).localeCompare(String(b.name));
    });
  }

  var slices = pool.map(function (s) {
    return { id: s.id, name: s.name, label: LbFirstWord(s.name) || s.name, roll: s.roll || '' };
  });
  LbSpinState.slices = slices;

  var winner = LbSpinState.winner ? L.studentById[LbSpinState.winner] : null;
  var wcls = winner ? (L.classById[winner.class_id] || {}) : {};

  var html = page('Spin Wheel', 'Pick a student at random — the wheel leaves the class roster untouched',
    '<div class="lb-actions noprint">' +
    (Object.keys(LbSpinState.removed).length ? '<button class="btn ghost" data-act="reset">Reset wheel</button>' : '') +
    '</div>');

  html += '<div class="sp-filters">' + filterBar(
    '<label>Class</label>' + selectHtml('w_cls', [{ value: '', label: '— pick a class —' }].concat(names.map(function (n) { return { value: n, label: clsWord(n) }; })), clsTitle) +
    '<label>Section</label>' + selectHtml('w_sec', [{ value: '', label: 'All sections' }].concat(LbSectionsFor(L, clsTitle).map(function (s) { return { value: s, label: s }; })), sec) +
    '<label>Mode</label>' + selectHtml('w_mode', [{ value: 'all', label: 'All students' }, { value: 'absent', label: 'Absent students today' }], pickMode) +
    chip(slices.length + ' in the wheel', slices.length ? 'green' : 'gray')) + '</div>';

  if (winner) {
    html += '<div class="sp-winner"><div class="sp-winner-tag">Well done!</div>' +
      '<div class="sp-winner-name">' + esc(winner.name) + '</div>' +
      '<div class="sp-winner-sub">Roll ' + esc(winner.roll || '—') + ' · ' +
      esc(clsName(wcls)) + '</div>' +
      '<div class="sp-winner-actions noprint">' +
      '<button class="btn" data-act="spin">Again</button>' +
      '<button class="btn ghost" data-act="drop">Remove from wheel</button></div></div>';
  }

  var body;
  if (!names.length) {
    body = emptyState('No classes yet. Add them under Academics → Classes & sections.');
  } else if (!clsTitle) {
    body = emptyState('Pick a class above to build the wheel.');
  } else if (!pool.length) {
    body = emptyState(LbSpinEmpty(L, clsTitle, sec, pickMode));
  } else {
    body = '<div class="sp-grid">' +
      '<div class="sp-wheel-col">' +
      '<div class="sp-wheel-wrap"><canvas id="sp-canvas" class="sp-canvas noprint" width="440" height="440"></canvas>' +
      '<div class="sp-pointer"></div></div>' +
      '<div class="sp-wheel-note" id="sp-note"></div>' +
      '<div class="sp-spin-row noprint"><button class="btn sp-spin" data-act="spin"' + (LbSpinState.spinning ? ' disabled' : '') + '>Spin</button></div>' +
      '</div>' +
      '<div class="sp-roster-col">' + card('Wheel roster', LbSpinRosterHtml(slices)) + '</div>' +
      '</div>';
  }
  html += card('', body, 'sp-card');

  var picks = LbSpinState.picks;
  html += card('Recent picks', picks.length
    ? picks.map(function (p) {
        return '<div class="list-row"><span><b>' + esc(p.name) + '</b>' + (p.roll ? ' <span class="sub">' + esc(p.roll) + '</span>' : '') +
          '</span><span>' + chip(p.time, 'gray') + '</span></div>';
      }).join('') + '<div class="noprint" style="margin-top:10px"><button class="btn ghost small" data-act="clearpicks">Clear</button></div>'
    : emptyState('No spins yet this session.'), 'sp-picks');

  holder.innerHTML = html;

  if (pool.length) {
    var cv = q('#sp-canvas', holder);
    if (cv && cv.getContext) {
      LbSpinDraw(cv, slices, LbSpinState.angle);
    } else {
      var wrap = q('.sp-wheel-wrap', holder);
      if (wrap) wrap.innerHTML = '<div class="sp-names">' + slices.map(function (s) {
        return '<span class="chip gray">' + esc(s.name) + '</span>';
      }).join(' ') + '</div>';
      var noteEl = q('#sp-note', holder);
      if (noteEl) noteEl.textContent = 'Wheel drawing is not available in this browser — names listed above.';
    }
  }

  LbWireSpin(holder, L, clsTitle, sec, pickMode, slices);
}

function LbSpinEmpty(L, clsTitle, sec, pickMode) {
  if (pickMode === 'absent') {
    return 'No absent students recorded for today' + (sec ? ' in ' + clsWord(clsTitle) + ' ' + sec : ' in ' + clsWord(clsTitle)) +
      '. Take attendance under Students → Attendance.';
  }
  return 'No students in this class yet. Add them under Students → Roster.';
}

function LbSpinRosterHtml(slices) {
  var labelNote = slices.length > 14
    ? '<p class="sub">Wheel labels are shown for the first 14 names — every one of the ' + esc(slices.length) + ' can still win.</p>'
    : '';
  var list = slices.slice(0, 30).map(function (s, i) {
    return '<div class="list-row"><span><b>' + esc(s.name) + '</b>' + (s.roll ? ' <span class="sub">Roll ' + esc(s.roll) + '</span>' : '') +
      '</span><span class="sub">' + esc(String(i + 1)) + '</span></div>';
  }).join('');
  var more = slices.length > 30 ? '<p class="sub">…and ' + esc(slices.length - 30) + ' more.</p>' : '';
  return labelNote + list + more;
}

function LbSpinDraw(cv, slices, angle) {
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d');
  if (!ctx) return;
  var w = cv.width || 440, h = cv.height || 440;
  var cx = w / 2, cy = h / 2, r = Math.min(cx, cy) - 6;
  var n = slices.length;
  ctx.clearRect(0, 0, w, h);

  if (!n) {
    ctx.fillStyle = '#eef0ef';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b7280';
    ctx.font = 'bold 18px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('Everyone has been picked', cx, cy);
    return;
  }

  var arc = Math.PI * 2 / n;
  var labelCap = 14;
  var fs = Math.max(9, Math.min(17, Math.round(240 / n)));
  for (var i = 0; i < n; i++) {
    var a0 = angle + i * arc, a1 = a0 + arc;
    ctx.beginPath();
    ctx.fillStyle = LbWheelColors[i % LbWheelColors.length];
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a0, a1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (i < labelCap) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a0 + arc / 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold ' + fs + 'px Arial';
      ctx.fillText(String(slices[i].label).slice(0, 12), r - 12, fs / 2);
      ctx.restore();
    }
  }
  ctx.beginPath();
  ctx.fillStyle = '#ffffff';
  ctx.arc(cx, cy, Math.max(16, r * 0.14), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e5e7eb';
  ctx.stroke();
}

function LbSpinWinnerIndex(slices, angle) {
  var n = slices.length;
  if (!n) return -1;
  var arc = Math.PI * 2 / n;
  var pointer = -Math.PI / 2;   /* pointer sits at the top of the wheel */
  var rel = ((pointer - angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  return Math.floor(rel / arc) % n;
}

function LbSpinAnimate(cv, slices, done) {
  var raf = (typeof requestAnimationFrame === 'function') ? requestAnimationFrame : null;
  if (!raf || !cv || !cv.getContext) {
    done(Math.floor(Math.random() * slices.length));
    return;
  }
  var start = LbSpinState.angle;
  var total = Math.PI * 2 * (4 + Math.floor(Math.random() * 3)) + Math.random() * Math.PI * 2;
  var dur = 3500;
  var t0 = null;
  function frame(ts) {
    if (t0 === null) t0 = ts;
    var p = Math.min(1, (ts - t0) / dur);
    var ease = 1 - Math.pow(1 - p, 3);
    LbSpinState.angle = start + total * ease;
    LbSpinDraw(cv, slices, LbSpinState.angle);
    if (p < 1) raf(frame);
    else done(LbSpinWinnerIndex(slices, LbSpinState.angle));
  }
  raf(frame);
}

function LbWireSpin(holder, L, clsTitle, sec, pickMode, slices) {
  var np = { cls: LbToHash(clsTitle), sec: LbToHash(sec), mode: pickMode === 'absent' ? 'absent' : '' };

  var selCls = q('[name="w_cls"]', holder);
  if (selCls) selCls.onchange = function () {
    go('spinwheel', { cls: LbToHash(LbParam(selCls.value)), mode: np.mode });
  };
  var selSec = q('[name="w_sec"]', holder);
  if (selSec) selSec.onchange = function () {
    go('spinwheel', { cls: np.cls, sec: LbToHash(LbParam(selSec.value)), mode: np.mode });
  };
  var selMode = q('[name="w_mode"]', holder);
  if (selMode) selMode.onchange = function () {
    go('spinwheel', { cls: np.cls, sec: np.sec, mode: selMode.value === 'absent' ? 'absent' : '' });
  };

  qa('[data-act]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var act = btn.dataset.act;
      if (act === 'spin') {
        if (!slices.length) return;
        if (typeof LbSpinState.spinning !== 'undefined' && LbSpinState.spinning) return;
        var cv = q('#sp-canvas', holder);
        LbSpinState.spinning = true;
        qa('[data-act="spin"]', holder).forEach(function (b) { b.disabled = true; });
        var note = q('#sp-note', holder);
        if (note) note.textContent = 'Spinning...';
        LbSpinAnimate(cv, slices, function (idx) {
          LbSpinState.spinning = false;
          if (note) note.textContent = '';
          var win = slices[idx >= 0 && idx < slices.length ? idx : 0];
          if (!win) return;
          LbSpinState.winner = win.id;
          LbSpinState.picks.unshift({ name: win.name, roll: win.roll, time: hhmm() });
          if (LbSpinState.picks.length > 12) LbSpinState.picks.length = 12;
          render('spinwheel');
        });
        return;
      }
      if (act === 'drop') {
        if (LbSpinState.winner) {
          LbSpinState.removed[LbSpinState.winner] = 1;
          LbSpinState.winner = '';
        }
        return render('spinwheel');
      }
      if (act === 'reset') {
        return confirmBox('Put every picked student back on the wheel?', async function () {
          LbSpinState.removed = {};
          LbSpinState.winner = '';
        });
      }
      if (act === 'clearpicks') {
        return confirmBox('Clear the recent picks list?', async function () {
          LbSpinState.picks = [];
        });
      }
    };
  });
}

/* Registered screen keys: 'leaderboard' (MCQ Leaderboard), 'spinwheel' (Spin Wheel) */
