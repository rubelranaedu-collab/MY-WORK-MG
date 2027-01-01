/* Smart School — Today module: my home page + my classes.
   Screen modules follow this pattern:
   - call screen(key, { title, render }) to register
   - render(holder, params) is async, fills holder.innerHTML / appends nodes
   - helpers come from ui.js (page, card, chip, statTile, tableHtml, tabsHtml,
     filterBar, progressBar, modal, formHtml, readForm, go, esc, el, q, qa)
     and data.js (allCached, lookups, todayClasses, meTeacher, myClassIds,
     mineFirst, clsName, schoolName, getSchool, chapterProgress, ymd, dayName, hhmm)
*/

screen('dashboard', { title: 'Dashboard', render: renderDashboard });
screen('myclasses', { title: 'My Classes', render: renderMyClasses });

/* '09:15' -> 555 minutes; anything unparseable is null */
function toMin(hm) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function minsText(n) {
  if (n === null || isNaN(n)) return '';
  n = Math.max(0, Math.round(n));
  if (n < 60) return n + ' min';
  return Math.floor(n / 60) + ' h ' + (n % 60) + ' min';
}
function clockHM(date) { return date.getHours() * 60 + date.getMinutes(); }

/* label a todayClasses() row's class, even if the class row was removed */
function rowClsLabel(L, row) {
  var c = L.classById[row.classId];
  return c ? clsName(c) : String(row.class || '') + (row.section ? ' (' + row.section + ')' : '');
}

/* ---- home page tile helpers ---- */

/* 'YYYY-MM-DD' -> 'DD/MM' so a date fits in a small stat tile */
function dmy(dateStr) {
  var p = String(dateStr || '').split('-');
  return p.length === 3 ? p[2] + '/' + p[1] : String(dateStr || '');
}

/* one CW/HW status cell from daily_cwhw, scored: 1 done, 0 not submitted,
   null skip (blank, absent, or free task text that says neither). Matches
   the yes/no/no cw/no hw/absent words the CW/HW screens store. */
function cwhwPoint(v) {
  var s = String(v || '').trim().toLowerCase();
  if (!s || /^absent\b/.test(s)) return null;
  if (/^(yes|y|done|submitted|submit|completed|complete|ok|checked)\b/.test(s)) return 1;
  if (/^(no|not|pending|incomplete|missing|zero)\b/.test(s) || s === '-' || s === '/') return 0;
  return null;
}

/* performance_level / response_level 1-4 turned into 0..1; anything else skipped */
function levelPoint(v) {
  var n = Number(v);
  return n >= 1 && n <= 4 ? (n - 1) / 3 : null;
}

/* score every student's last-week daily_cwhw marks (my classes only).
   Each marked bit (CW? HW? levels?) is 0..1; a student's score is the
   average over their own marks, so one lucky tick cannot beat a steady week.
   Returns students with at least 2 marks first, so a barely-marked child
   is not automatically "best" or "weakest". */
async function weekCwhwStars(L, today, weekFrom) {
  var logs = [];
  try { logs = await allCached('daily_cwhw'); } catch (e) { logs = []; }
  var byStu = {};
  (logs || []).forEach(function (r) {
    if (!r.date || r.date < weekFrom || r.date > today) return;
    if (!inScopeClass(r.class_id)) return;
    var stu = L.studentById[r.student_id];
    if (!stu || stu.status === 'archived') return;
    var sum = 0, n = 0;
    [cwhwPoint(r.cw_status), cwhwPoint(r.hw_status),
      levelPoint(r.performance_level), levelPoint(r.response_level)].forEach(function (b) {
        if (b !== null) { sum += b; n++; }
      });
    if (!n) return;
    var s = byStu[r.student_id] || (byStu[r.student_id] = { pts: 0, n: 0 });
    s.pts += sum; s.n += n;
  });
  var ranked = Object.keys(byStu).map(function (id) {
    return { id: id, avg: byStu[id].pts / byStu[id].n, n: byStu[id].n };
  }).sort(function (a, b) {
    return b.avg - a.avg || b.n - a.n || String(a.id).localeCompare(String(b.id));
  });
  var pool = ranked.filter(function (r) { return r.n >= 2; });
  if (!pool.length) pool = ranked;
  return pool;
}

/* the soonest chapter test in my classes, today counts. A real test row wins;
   if he has not made one yet the soonest chapter end_date is the next best hint. */
async function nextChapterTest(chapters, today) {
  var tests = [];
  try { tests = await chapterTestsAll(); } catch (e) { tests = []; }
  var t = tests.filter(function (x) {
    return x.date && x.date >= today && inScopeClass(x.class_id);
  }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); })[0];
  if (t) return { kind: 'test', test: t, date: t.date, class_id: t.class_id, title: ctLabel(t) };

  var ch = (chapters || []).filter(function (c) {
    return c.end_date && c.end_date >= today && inScopeClass(c.class_id);
  }).sort(function (a, b) {
    return String(a.end_date).localeCompare(String(b.end_date));
  })[0];
  if (!ch) return null;
  return { kind: 'chapter', date: ch.end_date, class_id: ch.class_id, title: ch.title || ('Chapter ' + (ch.order_no || '?')) };
}

/* score text like 0.75 for a tile label */
function scoreText(x) { return String(Math.round(x * 100) / 100); }

async function renderDashboard(holder, params) {
  params = params || {};
  var L = await lookups();
  var name = schoolName(await getSchool());
  var me = await meTeacher();
  var now = new Date();
  var today = params.date || ymd();
  var todayDay = dayName(today);
  var cur = clockHM(now);

  var allToday = await todayClasses(today);
  var mine = me ? allToday.filter(function (c) { return c.teacherId === me.id; }) : [];
  mine.sort(function (a, b) {
    var ta = toMin(a.start), tb = toMin(b.start);
    return (ta === null ? 1e9 : ta) - (tb === null ? 1e9 : tb) || (a.period || 0) - (b.period || 0);
  });

  /* where I am in my day */
  var current = null, nextIdx = -1;
  for (var i = 0; i < mine.length; i++) {
    var s = toMin(mine[i].start), e = toMin(mine[i].end);
    if (s !== null && e !== null && cur >= s && cur <= e) { current = mine[i]; nextIdx = i + 1; break; }
    if (s !== null && s > cur) { nextIdx = i; break; }
  }
  if (!current && nextIdx === -1) nextIdx = mine.length;
  var next = nextIdx < mine.length ? mine[nextIdx] : null;

  var hour = now.getHours();
  var greeting = hour < 12 ? 'Good morning' : (hour < 17 ? 'Good afternoon' : 'Good evening');

  /* ---- off day check ---- */
  var isOffDay = (todayDay === 'Friday' || todayDay === 'Saturday');
  var holidays = [];
  try { holidays = (await allCached('holidays')).filter(function (h) { return h.date === today; }); } catch (e) { holidays = []; }
  var isHoliday = holidays.length > 0;

  var html = '';

  if (isOffDay || isHoliday) {
    var offReason = isHoliday ? (holidays[0].name || 'School holiday') : (todayDay + ' — weekly off');
    html += '<div class="offday-banner"><span class="offday-icon">' + (isHoliday ? '&#127873;' : '&#127769;') + '</span>' +
      '<div><b>' + (isHoliday ? 'Holiday today' : 'Off day') + '</b><span>' + esc(offReason) + '</span></div>' +
      '<div class="chip-row">' + chip(mine.length + ' periods scheduled', 'gray') + '</div></div>';
  }

  html += '<div class="hero"><div>' +
    '<p class="h-kicker">' + esc(schoolShort({ name: name })) + '</p>' +
    '<h1>' + esc(greeting) + ', ' + esc((me ? String(me.name).split(' ')[0] : 'there')) + '</h1>' +
    '<p class="h-sub">' + esc(todayDay) + ' · ' + esc(today) + ' · ' + esc(hhmm(now)) +
    ' · ' + mine.length + (mine.length === 1 ? ' period' : ' periods') + ' for you today</p>' +
    '</div><div class="h-right">' +
    '<input type="date" id="dash-date" value="' + esc(today) + '" style="height:34px;border-radius:8px;border:1px solid rgba(255,255,255,.35);padding:0 8px;font-size:13px">' +
    (today !== ymd() ? '<button class="btn ghost" id="dash-today">Today</button>' : '') +
    '<button class="btn ghost" data-go="teacherprofile">My profile</button>' +
    '<button class="btn ghost" data-go="routine">My routine</button>' +
    '<button class="btn gold" data-go="tasks">+ Task</button>' +
    '</div></div>';

  /* ---- the one thing he wants on the home page: what is happening now ---- */
  var nowHtml;
  if (!me) {
    nowHtml = '<div class="nc-tag">Not set up yet</div><div class="nc-title">The app does not know which teacher you are</div>' +
      '<p class="nc-meta">Pick yourself in Tools &amp; Admin → Settings → Who am I?, and this page fills with your day.</p>';
  } else if (current) {
    var left = toMin(current.end) === null ? null : toMin(current.end) - cur;
    var cs = toMin(current.start), ce = toMin(current.end);
    var pct = (cs !== null && ce !== null && ce > cs) ? Math.max(0, Math.min(100, Math.round((cur - cs) / (ce - cs) * 100))) : null;
    nowHtml = '<div class="nc-tag">Happening now</div>' +
      '<div class="nc-title">' + esc(rowClsLabel(L, current)) + ' · ' + esc(current.subject || 'no subject') + '</div>' +
      '<p class="nc-meta">Period ' + esc(current.period) + ' · ' + esc(current.start || '?') + ' – ' + esc(current.end || '?') +
      (left !== null ? ' · ' + esc(minsText(left)) + ' left' : '') + '</p>' +
      (pct !== null ? '<div class="nc-prog" title="' + pct + '% of the period done"><i style="width:' + pct + '%"></i></div>' : '') +
      '<div class="chip-row" style="margin-top:10px">' +
      '<button class="btn small" data-go="attendance" data-cls="' + esc(current.classId) + '">Take attendance</button>' +
      '<button class="btn small ghost" data-go="dailysubmission" data-cls="' + esc(current.classId) + '">CW / HW</button>' +
      '<button class="btn small ghost" data-go="lessonplans" data-cls="' + esc(current.classId) + '">Lesson plan</button>' +
      '<button class="btn small ghost" data-go="classsession" data-cls="' + esc(current.classId) + '">Rate class</button>' +
      '</div>';
  } else if (mine.length) {
    var until = next ? (toMin(next.start) === null ? null : toMin(next.start) - cur) : null;
    nowHtml = '<div class="nc-tag">' + (next ? 'Between periods' : 'My day is done') + '</div>' +
      '<div class="nc-title">' + (next ? 'Next up: ' + esc(rowClsLabel(L, next)) + ' · ' + esc(next.subject || 'no subject') : 'No more periods today') + '</div>' +
      '<p class="nc-meta">' + (next ? esc(next.start || '?') + ' – ' + esc(next.end || '?') + (until !== null ? ' · in ' + esc(minsText(until)) : '') : 'Enjoy the rest of ' + esc(todayDay) + '.') + '</p>' +
      (next ? '<div class="chip-row" style="margin-top:10px"><button class="btn small" data-go="attendance" data-cls="' + esc(next.classId) + '">Take attendance</button></div>' : '');
  } else {
    nowHtml = '<div class="nc-tag">Nothing scheduled</div>' +
      '<div class="nc-title">No periods for you on ' + esc(todayDay) + '</div>' +
      '<p class="nc-meta">' + (allToday.length ? 'The school has classes running today, but none of them are yours.' : 'Nothing is scheduled for the school on ' + esc(todayDay) + ' either.') +
      ' Change it in Academics → Edit Routine.</p>';
  }
  html += '<div class="nowcard' + (current ? '' : ' idle') + '" style="border-left-color:' + (current ? 'var(--gold)' : 'var(--line)') + '">' + nowHtml + '</div>';

  /* ---- quick stats row ---- */
  var myIds = await myClassIds();
  var allStudents = L.students.filter(function (s) { return myIds.indexOf(s.class_id) >= 0 && s.status !== 'archived'; });
  var allTasks = await allCached('tasks');
  var openTasks = allTasks.filter(function (t) { return !t.done && t.kind !== 'notice'; });
  var overdueTasks = openTasks.filter(function (t) { return t.date && t.date < today; });
  var allExams = L.exams.filter(function (e) {
    return e.exam_date && daysBetween(today, e.exam_date) >= 0 && daysBetween(today, e.exam_date) <= 7 &&
      (!e.class_id || myIds.indexOf(e.class_id) >= 0);
  });
  var weekStart = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()));
  var weekEnd = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + 6));
  var weekPlans = (await allCached('lesson_plans')).filter(function (p) {
    return p.date >= weekStart && p.date <= weekEnd && myIds.indexOf(p.class_id) >= 0;
  });
  var todayAttendance = 0, todayPresent = 0;
  var allAttendance = await allCached('attendance');
  var todayAtt = allAttendance.filter(function (a) { return a.date === today; });
  if (todayAtt.length) {
    todayAttendance = todayAtt.length;
    todayPresent = todayAtt.filter(function (a) { return a.status === 'present' || a.status === 'P'; }).length;
  }

  /* next chapter test across my classes, and the tests still waiting for marks */
  var chaptersAll = [];
  try { chaptersAll = await allCached('chapters'); } catch (e) { chaptersAll = []; }
  var nextTest = await nextChapterTest(chaptersAll, today);
  var testTile;
  if (nextTest) {
    var tCls = L.classById[nextTest.class_id];
    testTile = statTile(dmy(nextTest.date),
      (nextTest.kind === 'test' ? 'Next chapter test · ' : 'Test date from chapters · ') +
      nextTest.title + (tCls ? ', ' + clsName(tCls) : ''),
      'amber', 'chaptertest');
  } else {
    testTile = statTile('—', 'No chapter test scheduled', 'gray', 'chaptertest');
  }

  var waitingTile = statTile('—', 'Chapter tests', 'gray', 'chaptertest');
  try {
    var ctAll = await chapterTestsAll();
    var ctMarksAll = await chapterTestMarksAll();
    var mineTests = ctAll.filter(function (t) { return inScopeClass(t.class_id); });
    var waiting = mineTests.filter(function (t) {
      var n = ctMarksAll.filter(function (m) { return m.test_id === t.id; }).length;
      return n < L.students.filter(function (s) { return s.status !== 'archived' && s.class_id === t.class_id; }).length;
    }).length;
    waitingTile = statTile(waiting, waiting ? 'Tests waiting for marks' : 'Tests, all marked',
      waiting ? 'red' : 'green', 'chaptertest');
  } catch (e) { /* the tile stays as a plain link */ }

  /* best / weakest student by this week's CW/HW marks */
  var weekFrom = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  var stars = await weekCwhwStars(L, today, weekFrom);
  var bestTile, weakTile;
  if (stars.length) {
    var best = stars[0];
    bestTile = statTile(L.studentById[best.id].name,
      'Best this week · score ' + scoreText(best.avg) + ' · ' + best.n + ' marks', 'green', 'students');
    if (stars.length >= 2) {
      var weakest = stars[stars.length - 1];
      stars.forEach(function (s) {
        if (s.avg < weakest.avg || (s.avg === weakest.avg && s.n > weakest.n)) weakest = s;
      });
      weakTile = statTile(L.studentById[weakest.id].name,
        'Needs follow-up · score ' + scoreText(weakest.avg) + ' · ' + weakest.n + ' marks', 'red', 'students');
    } else {
      weakTile = statTile('—', 'Only one student marked this week', 'gray', 'students');
    }
  } else {
    bestTile = statTile('—', 'No CW/HW marks yet this week', 'gray', 'students');
    weakTile = statTile('—', 'No CW/HW marks yet this week', 'gray', 'students');
  }

  html += '<div class="dash-stats">' +
    testTile + waitingTile + bestTile + weakTile +
    statTile(myIds.length, 'My classes', 'green', 'myclasses') +
    statTile(allStudents.length, 'My students', 'blue', 'students') +
    statTile(mine.length, 'Periods today', 'gold', 'myclasses') +
    statTile(openTasks.length, 'Open tasks', overdueTasks.length ? 'red' : 'gray', 'tasks') +
    statTile(allExams.length, 'Exams this week', allExams.length ? 'amber' : 'gray', 'exams') +
    statTile(weekPlans.length, 'Plans this week', weekPlans.length ? 'green' : 'gray', 'lessonplans') +
    '</div>';

  /* ---- my day, period by period ---- */
  var tl;
  var todayPlans = [];
  var chaptersToday = [];
  try { todayPlans = (await allCached('lesson_plans', { force: true })).filter(function (p) { return String(p.date || '').slice(0, 10) === today; }); } catch (e) { todayPlans = []; }
  try { chaptersToday = await allCached('chapters'); } catch (e) { chaptersToday = []; }
  if (!mine.length) {
    tl = emptyState('Your ' + todayDay + ' is empty.');
  } else {
    // Load missed sessions for today
    var todaySessions = (await allCached('class_sessions')).filter(function (s) { return s.date === today && s.status === 'missed'; });
    var missedMap = {};
    todaySessions.forEach(function (s) { missedMap[s.class_id + '_' + s.period] = s; });
    
    tl = '<div class="class-grid">' + mine.map(function (c) {
      var s = toMin(c.start), e = toMin(c.end);
      var missed = missedMap[c.classId + '_' + c.period] || null;
      var state = missed ? 'missed' : (c === current ? 'now' : (c === next ? 'next' : (s !== null && e !== null && e < cur ? 'done' : 'up')));
      var labelMap = { now: ['Now', 'green'], next: ['Next', 'amber'], done: ['Done', 'gray'], missed: ['Missed', 'red'], up: ['Upcoming', 'blue'] };
      var lab = labelMap[state];

      /* lesson plan strip — same info as the old app showed on each class card */
      var planCands = todayPlans.filter(function (p) {
        return p.class_id === c.classId && p.subject_id === c.subjectId;
      });
      var plan = null;
      for (var pi = 0; pi < planCands.length; pi++) {
        if (Number(planCands[pi].period) === Number(c.period)) { plan = planCands[pi]; break; }
      }
      if (!plan && planCands.length) plan = planCands[0];
      var planHtml;
      if (plan && (plan.topic || plan.chapter_id)) {
        var planCh = null;
        for (var pci = 0; pci < chaptersToday.length; pci++) { if (chaptersToday[pci].id === plan.chapter_id) { planCh = chaptersToday[pci]; break; } }
        planHtml = '<div class="cc-plan" data-go="lessonplans" data-cls="' + esc(c.classId) + '" title="Open lesson plan">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">' +
            (planCh ? '<span class="muted" style="font-size:11px">' + esc(planCh.title) + '</span>' : '<span></span>') +
            (plan.day_no ? chip('Day-' + plan.day_no, 'blue') : '') +
          '</div>' +
          (plan.topic ? '<div style="margin-top:2px"><b>' + esc(plan.topic) + '</b></div>' : '') +
          '</div>';
      } else if (plan) {
        planHtml = '';
      } else {
        planHtml = '<div class="cc-plan empty" data-go="lessonplans" data-cls="' + esc(c.classId) + '">+ Add lesson plan</div>';
      }

      /* today's CW and HW, imported from the lesson plan */
      var cwhwHtml;
      if (!plan) {
        cwhwHtml = '<div class="cwhw-mini"><div class="none">No plan for this class yet</div></div>';
      } else if (!plan.cw && !plan.hw) {
        cwhwHtml = '<div class="cwhw-mini"><div class="none">No CW or HW in this plan yet</div></div>';
      } else {
        cwhwHtml = '<div class="cwhw-mini">' +
          (plan.cw ? '<div><b>CW</b><span>' + esc(plan.cw) + '</span></div>'
                   : '<div class="none">No CW in this plan yet</div>') +
          (plan.hw ? '<div class="hw"><b>HW</b><span>' + esc(plan.hw) + '</span></div>'
                   : '<div class="none">No HW in this plan yet</div>') +
          '</div>';
      }

      var actions = state === 'missed'
        ? '<div class="cc-actions"><button class="btn small ghost" data-undo="' + esc(missed.id) + '">Undo missed</button></div>'
        : '<div class="cc-actions">' +
          '<button class="btn small" data-go="attendance" data-cls="' + esc(c.classId) + '">Attendance</button>' +
          '<button class="btn small ghost" data-go="dailysubmission" data-cls="' + esc(c.classId) + '" data-subj="' + esc(c.subjectId || '') + '">CW/HW</button>' +
          '<button class="btn small ghost" data-go="classsession" data-cls="' + esc(c.classId) + '">Rate</button>' +
          '<button class="btn small ghost" onclick="markMissed(\'' + esc(c.id) + '\',\'' + esc(c.classId) + '\',\'' + esc(c.subjectId || '') + '\',' + esc(c.period) + ',\'' + esc(rowClsLabel(L, c)) + '\')">Missed</button>' +
          '<button class="btn small ghost" onclick="moveClassModal(\'' + esc(c.id) + '\',' + esc(c.period) + ',\'' + esc(rowClsLabel(L, c)) + '\')">Move</button>' +
          '</div>';

      return '<div class="ccard ' + state + '">' +
        '<div class="cc-head"><b class="cc-time">' + esc(c.start ? c.start + ' – ' + (c.end || '') : 'Period ' + c.period) + '</b>' + chip(lab[0], lab[1]) + '</div>' +
        '<div class="cc-class" data-go="classhub" data-cls="' + esc(c.classId) + '">' + esc(rowClsLabel(L, c)) + '</div>' +
        '<div class="cc-meta">' + esc(c.subject || 'no subject') + ' · P' + esc(c.period) + (c.room ? ' · Room ' + esc(c.room) : '') + '</div>' +
        planHtml + cwhwHtml + actions +
        '</div>';
    }).join('') + '</div>';
  }
  html += card('My day', tl);

  /* ---- Today's Lesson Plan snapshot (avoids opening PDFs) ---- */
  var myClassIdsToday = {};
  mine.forEach(function (c) { myClassIdsToday[c.classId] = true; });
  var myTodayPlans = (todayPlans || []).filter(function (p) { return myClassIdsToday[p.class_id] || inScopePlan(p); })
    .sort(function (a, b) { return (Number(a.period) || 0) - (Number(b.period) || 0); });
  if (myTodayPlans.length) {
    var lpCards = myTodayPlans.map(function (p) {
      var pc = L.classById[p.class_id] || {};
      var ps = L.subjectById[p.subject_id] || {};
      var pch = chaptersToday.find(function (x) { return x.id === p.chapter_id; });
      return '<div class="list-row" style="align-items:flex-start;gap:12px">' +
        '<div style="flex:1">' +
          '<div><b>' + esc(clsName(pc) || 'Class') + ' · ' + esc(ps.name || '—') + '</b>' +
            (p.day_no ? ' ' + chip('Day-' + p.day_no, 'blue') : '') +
            (p.period ? ' <span class="muted">· P' + esc(p.period) + '</span>' : '') +
            (pch ? ' <span class="muted">· ' + esc(pch.title) + '</span>' : '') + '</div>' +
          (p.topic ? '<div style="font-size:13px;margin-top:2px"><b>Topic:</b> ' + esc(p.topic) + '</div>' : '') +
          (p.outcomes ? '<div class="muted" style="font-size:12px"><b>Outcomes:</b> ' + esc(p.outcomes) + '</div>' : '') +
          ((p.cw || p.hw) ? '<div style="font-size:12px;margin-top:2px">' +
            (p.cw ? '<span style="color:#1d4ed8"><b>CW:</b> ' + esc(p.cw) + '</span> &nbsp; ' : '') +
            (p.hw ? '<span style="color:#b91c1c"><b>HW:</b> ' + esc(p.hw) + '</span>' : '') +
          '</div>' : '') +
        '</div>' +
        '<div class="chip-row">' +
          '<button class="btn small" type="button" data-full-lp="' + esc(p.id) + '">Full plan</button>' +
          '<button class="btn small ghost" data-go="dailysubmission" data-cls="' + esc(p.class_id) + '" data-subj="' + esc(p.subject_id || '') + '">CW/HW</button>' +
          '<button class="btn small ghost" data-go="lessonplans" data-cls="' + esc(p.class_id) + '">Edit</button>' +
        '</div>' +
      '</div>';
    }).join('');
    html += card("Today's Lesson Plan (" + myTodayPlans.length + ')', lpCards);
  }

  /* ---- notices + upcoming work ---- */
  var notices = [];
  try { notices = (typeof latestNotices === 'function') ? (await latestNotices(5)) : []; } catch (e) { notices = []; }
  var noticeHtml = notices.length ? notices.map(function (n, idx) {
    var bodyTxt = typeof ntFormatBody === 'function' ? ntFormatBody(n.detail) : esc(n.detail);
    var meta = typeof ntParseMeta === 'function' ? ntParseMeta(n.detail) : { tag: '', deadline: '' };
    var badges = (idx === 0 ? chip('Latest', 'green') + ' ' : '') +
      (meta.tag === 'urgent' ? chip('Urgent', 'red') + ' ' : (meta.tag === 'guardian' ? chip('Guardian Only', 'blue') + ' ' : '')) +
      (meta.deadline ? chip('Deadline: ' + meta.deadline, 'amber') : '');
    return '<div class="notice-item" style="border-left:3px solid ' + (meta.tag === 'urgent' ? '#dc2626' : (meta.tag === 'guardian' ? '#2563eb' : '#0e6f4a')) + ';padding-left:10px">' +
      '<div class="n-title">' + esc(n.title) + (badges ? ' <span class="chip-row" style="display:inline-flex;margin-left:6px">' + badges + '</span>' : '') + '</div>' +
      '<div class="n-date">' + esc(n.date ? dayName(n.date) + ' · ' + n.date : '') + '</div>' +
      (n.detail ? '<div class="n-body">' + bodyTxt + '</div>' : '') + '</div>';
  }).join('') : emptyState('No notices yet. Post one on the Notice board.');
  noticeHtml += '<p class="muted" style="margin:10px 0 0"><a href="#notices">Open notice board</a></p>';

  openTasks.sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });
  var soonExams = L.exams.filter(function (e) {
    return e.exam_date && daysBetween(today, e.exam_date) >= 0 && daysBetween(today, e.exam_date) <= 21 &&
      (!e.class_id || myIds.indexOf(e.class_id) >= 0);
  }).sort(function (a, b) { return String(a.exam_date).localeCompare(String(b.exam_date)); }).slice(0, 5);

  var workHtml =
    (openTasks.length ? openTasks.slice(0, 6).map(function (t) {
      var late = t.date && t.date < today;
      return '<div class="list-row"><span>' + esc(t.title) + '</span>' +
        chip(late ? 'overdue' : (t.date === today ? 'today' : t.kind || 'task'), late ? 'red' : 'gray') + '</div>';
    }).join('') : '<p class="muted" style="margin:0 0 10px">No open tasks.</p>') +
    (soonExams.length ? '<h3 style="font-size:13px;margin:14px 0 4px;color:var(--muted)">Exams in my classes</h3>' + soonExams.map(function (e) {
      var d = daysBetween(today, e.exam_date);
      return '<div class="list-row"><span>' + esc(e.name) + ' · ' + esc(e.class_id ? clsName(L.classById[e.class_id]) || 'Whole school' : 'Whole school') + '</span>' +
        '<span class="chip-row">' + chip(e.exam_date, d <= 7 ? 'amber' : 'gray') + chip(d + 'd', 'blue') + '</span></div>';
    }).join('') : '');
  workHtml += '<p class="muted" style="margin:10px 0 0"><a href="#tasks">Open daily tasks</a></p>';

  html += '<div class="grid cols-2">' + card('Notice board', noticeHtml) + card('Upcoming work', workHtml) + '</div>';

  /* ---- Today's CW / HW Table (Class | Section | Subject | CW | HW) ---- */
  var cwHwTableRows = (todayPlans || []).slice().sort(function (a, b) {
    var ca = clsName(L.classById[a.class_id]) || '', cb = clsName(L.classById[b.class_id]) || '';
    return ca.localeCompare(cb) || (Number(a.period) || 0) - (Number(b.period) || 0);
  });
  var cwHwTableHtml = cwHwTableRows.length
    ? '<div class="tablewrap"><table class="table" style="font-size:13px">' +
        '<thead><tr><th>Class</th><th>Section</th><th>Subject</th><th>CW</th><th>HW</th><th></th></tr></thead><tbody>' +
        cwHwTableRows.map(function (p) {
          var c = L.classById[p.class_id] || {};
          var s = L.subjectById[p.subject_id] || {};
          return '<tr>' +
            '<td><b>' + esc(clsWord(c.name || '') || c.name || '—') + '</b></td>' +
            '<td>' + esc(c.section || '—') + '</td>' +
            '<td>' + esc(s.name || '—') + '</td>' +
            '<td>' + esc(p.cw || '—') + '</td>' +
            '<td>' + esc(p.hw || '—') + '</td>' +
            '<td style="white-space:nowrap">' +
              '<button class="btn small ghost" type="button" data-full-lp="' + esc(p.id) + '">Full plan</button> ' +
              '<button class="btn small ghost" data-go="dailysubmission" data-cls="' + esc(p.class_id) + '" data-subj="' + esc(p.subject_id || '') + '">CW/HW</button>' +
            '</td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>'
    : emptyState('No lesson plans / CW / HW scheduled for ' + esc(today) + '.');
  html += card("Today's CW / HW (All Classes · " + esc(today) + ')', cwHwTableHtml);

  /* ---- quick links: the things he taps every day ---- */
  html += card('Jump to', '<div class="quick">' +
    '<a href="#attendance"><b>Attendance</b><span>One tap per student</span></a>' +
    '<a href="#marks"><b>Marks entry</b><span>CT, term, practical</span></a>' +
    '<a href="#lessonplans"><b>Lesson plans</b><span>Plan and review a class</span></a>' +
    '<a href="#cwhw"><b>CW / HW</b><span>Assign and check</span></a>' +
    '<a href="#students"><b>My students</b><span>Roster and profiles</span></a>' +
    '<a href="#results"><b>Results</b><span>Ranking and grade sheet</span></a>' +
    '<a href="#freeteachers"><b>Free teachers</b><span>Who is free this period</span></a>' +
    '<a href="#manual"><b>Manual</b><span>Find any option, fast</span></a>' +
    '</div>');

  holder.innerHTML = html;

  var dashDate = q('#dash-date', holder);
  if (dashDate) dashDate.onchange = function () { go('dashboard', { date: this.value || ymd() }); };
  var dashToday = q('#dash-today', holder);
  if (dashToday) dashToday.onclick = function () { go('dashboard', {}); };

  qa('[data-full-lp]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var p = (todayPlans || []).find(function (x) { return x.id === btn.dataset.fullLp; });
      if (!p) return;
      var pc = L.classById[p.class_id] || {};
      var ps = L.subjectById[p.subject_id] || {};
      var pch = chaptersToday.find(function (x) { return x.id === p.chapter_id; });
      function row(lbl, val) {
        return val ? '<div style="margin-bottom:6px"><b>' + lbl + ':</b> ' + esc(val).replace(/\n/g, '<br>') + '</div>' : '';
      }
      var body = '<div class="muted" style="font-size:12.5px;margin-bottom:10px">' +
        esc(clsName(pc) || '') + ' · ' + esc(ps.name || '') + (p.period ? ' · Period ' + esc(p.period) : '') +
        (pch ? ' · ' + esc(pch.title) : '') + ' · ' + esc(p.date || '') + '</div>' +
        row('Topic', p.topic) + row('Outcomes', p.outcomes) + row('Success criteria', p.success_criteria) +
        row('Starter', p.starter) + row('Main teaching', p.main_flow) + row('Group / pair work', p.group_work) +
        row('Wrap-up', p.wrapup) + row('Materials', p.materials) + row('Differentiation', p.differentiation) +
        '<div style="margin-top:8px;padding:8px;background:#f0fdf4;border-radius:6px">' +
          row('CW (Class Work)', p.cw) + row('HW (Home Work)', p.hw) +
        '</div>';
      modal('Full Lesson Plan', body, function () {}, 'Close');
    };
  });
}

async function renderMyClasses(holder, params) {
  params = params || {};
  var L = await lookups();
  var today = ymd();
  var allToday = await todayClasses(today);
  var me = await meTeacher();

  var mineIds = await myClassIds();
  var showAll = params.all === '1';
  var ids = showAll ? mineFirst(L.classes).map(function (c) { return c.id; }) : mineFirst(mineIds.map(function (id) { return L.classById[id]; }).filter(Boolean)).map(function (c) { return c.id; });

  var html = page('My Classes', (me ? me.name + ' · ' : '') +
    (showAll ? 'Every class in the school' : 'The classes I teach, with chapter progress and today’s plan'));

  if (!L.classes.length) { holder.innerHTML = html + emptyState('No classes yet. Add them under Academics → Classes & sections.'); return; }

  html += '<p class="muted" style="margin:0 0 12px">' +
    (showAll
      ? 'Showing all ' + L.classes.length + ' school classes. <a href="#myclasses">Back to my classes</a>'
      : 'Showing the ' + ids.length + ' classes I teach. ' +
        (L.classes.length > ids.length ? '<a href="#myclasses/all/1">Show all school classes</a>' : '')) +
    '</p>';

  if (!ids.length) {
    holder.innerHTML = html + emptyState('No classes are linked to you yet. Open Academics → My Routine to set who you are, or add yourself as the teacher of a class under Academics → Classes & sections.');
    return;
  }

  html += '<div class="grid">';
  for (var i = 0; i < ids.length; i++) {
    var c = L.classById[ids[i]];
    if (!c) continue;
    var prog = await chapterProgress(c.id);
    var todays = allToday.filter(function (r) {
      return r.classId === c.id && (showAll || !me || r.teacherId === me.id);
    });
    var plans = (await allCached('lesson_plans')).filter(function (p) { return p.class_id === c.id && p.date === today; });
    html += '<div class="tile"><div class="t-head"><span class="t-title">' + esc(clsName(c)) + '</span>' +
      chip(rosterCount(L, c.id) + ' students', 'gray') + '</div>';
    html += '<div class="t-sub">' + (prog.total ? 'Chapters ' + prog.done + '/' + prog.total : 'No chapters yet') + '</div>';
    if (prog.total) html += '<div style="margin:8px 0">' + progressBar(prog.pct) + '</div>';
    if (prog.current) html += '<div style="margin-bottom:6px">' + chip('Now: ' + prog.current.title, 'green') + '</div>';
    if (todays.length) html += '<div class="t-sub">' + (showAll ? 'Today: ' : 'My periods today: ') + todays.map(function (t) { return esc(t.subject || '—') + ' (P' + t.period + ')'; }).join(', ') + '</div>';
    else if (!showAll) html += '<div class="t-sub">No period of mine today.</div>';
    if (plans.length) html += '<div class="t-sub">Plan: ' + plans.map(function (p) { return esc(p.topic || '—'); }).join(', ') + '</div>';
    html += '<div class="chip-row" style="margin-top:10px">' +
      '<button class="btn small ghost" onclick="go(\'attendance\',{cls:\'' + c.id + '\'})">Attendance</button>' +
      '<button class="btn small ghost" onclick="go(\'dailysubmission\',{cls:\'' + c.id + '\'})">CW / HW</button>' +
      '<button class="btn small ghost" onclick="go(\'classsession\',{cls:\'' + c.id + '\',d:\'' + today + '\'})">Rate class</button>' +
      '<button class="btn small ghost" onclick="go(\'classhub\',{cls:\'' + c.id + '\'})">Class note</button>' +
      '<button class="btn small ghost" onclick="go(\'lessonplans\',{cls:\'' + c.id + '\'})">Lesson plan</button>' +
      '<button class="btn small ghost" onclick="go(\'chapters\',{cls:\'' + c.id + '\'})">Chapters</button>' +
      '<button class="btn small ghost" onclick="go(\'students\',{cls:\'' + c.id + '\'})">Students</button>' +
      '</div></div>';
  }
  html += '</div>';
  holder.innerHTML = html;

  var dashDate = q('#dash-date', holder);
  if (dashDate) dashDate.onchange = function () { go('dashboard', { date: this.value || ymd() }); };
  var dashToday = q('#dash-today', holder);
  if (dashToday) dashToday.onclick = function () { go('dashboard', {}); };

  qa('[data-full-lp]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var p = (todayPlans || []).find(function (x) { return x.id === btn.dataset.fullLp; });
      if (!p) return;
      var pc = L.classById[p.class_id] || {};
      var ps = L.subjectById[p.subject_id] || {};
      var pch = chaptersToday.find(function (x) { return x.id === p.chapter_id; });
      function row(lbl, val) {
        return val ? '<div style="margin-bottom:6px"><b>' + lbl + ':</b> ' + esc(val).replace(/\n/g, '<br>') + '</div>' : '';
      }
      var body = '<div class="muted" style="font-size:12.5px;margin-bottom:10px">' +
        esc(clsName(pc) || '') + ' · ' + esc(ps.name || '') + (p.period ? ' · Period ' + esc(p.period) : '') +
        (pch ? ' · ' + esc(pch.title) : '') + ' · ' + esc(p.date || '') + '</div>' +
        row('Topic', p.topic) + row('Outcomes', p.outcomes) + row('Success criteria', p.success_criteria) +
        row('Starter', p.starter) + row('Main teaching', p.main_flow) + row('Group / pair work', p.group_work) +
        row('Wrap-up', p.wrapup) + row('Materials', p.materials) + row('Differentiation', p.differentiation) +
        '<div style="margin-top:8px;padding:8px;background:#f0fdf4;border-radius:6px">' +
          row('CW (Class Work)', p.cw) + row('HW (Home Work)', p.hw) +
        '</div>';
      modal('Full Lesson Plan', body, function () {}, 'Close');
    };
  });
}

function rosterCount(L, classId) {
  return L.students.filter(function (s) { return s.class_id === classId && s.status !== 'archived'; }).length;
}

/* ---- move class to a different period ---- */
function moveClassModal(routineId, currentPeriod, classLabel) {
  var periodOpts = [];
  for (var i = 1; i <= 10; i++) {
    periodOpts.push({ value: String(i), label: 'Period ' + i });
  }
  var fields = [
    { name: 'period', label: 'Move to period', options: periodOpts, default: String(currentPeriod || 1) }
  ];
  var html = '<p>Change the period for <b>' + esc(classLabel) + '</b>.</p>' +
    '<p class="muted" style="font-size:13px">This updates the weekly routine for this day.</p>' +
    formHtml(fields, { period: String(currentPeriod || 1) });
  modal('Move class', html, async function (bg) {
    var v = readForm(bg, fields);
    var newPeriod = Number(v.period) || currentPeriod;
    if (newPeriod === currentPeriod) return;
    await updateRow('routine', routineId, { period: newPeriod });
  }, 'Save');
}

/* ---- mark a class as missed (no class taken) ---- */
async function markMissed(routineId, classId, subjectId, period, classLabel) {
  var today = ymd();
  var html = '<p>Mark <b>' + esc(classLabel) + '</b> (Period ' + esc(period) + ') as <b>missed</b>?</p>' +
    '<p class="muted" style="font-size:13px">This records that no class was taken today. All students will be marked absent for this period.</p>' +
    '<div class="field"><label>Reason (optional)</label>' +
    '<select name="reason"><option value="">Select reason</option>' +
    '<option value="teacher_absent">Teacher absent</option>' +
    '<option value="holiday">Holiday</option>' +
    '<option value="event">School event</option>' +
    '<option value="weather">Weather</option>' +
    '<option value="other">Other</option></select></div>';
  modal('Mark class missed', html, async function (bg) {
    var reason = bg.querySelector('[name="reason"]').value;
    var sessionData = {
      date: today,
      class_id: classId,
      subject_id: subjectId || null,
      period: period,
      status: 'missed',
      reason: reason || null,
      observation: 'No class taken — marked from dashboard'
    };
    await insertRow('class_sessions', sessionData);

    var roster = await attendanceRoster(classId);
    var attRows = roster.map(function (s) {
      return { id: newId(), date: today, student_id: s.id, class_id: classId, status: 'absent', note: 'class_missed' };
    });
    if (attRows.length) {
      await deleteWhere('attendance', function (a) { return a.date === today && a.class_id === classId; });
      await insertMany('attendance', attRows);
    }
    await render('dashboard', {});
  }, 'Mark missed');
}

/* ---- undo a missed mark on a card ---- */
async function undoMissed(sessionId) {
  await deleteWhere('class_sessions', function (s) { return s.id === sessionId; });
  showToast('Missed mark removed. Re-take attendance for that period if needed.', 'success');
  await render('dashboard', {});
}
