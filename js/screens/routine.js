/* js/screens/routine.js — Smart School — weekly class routine grid (days as rows,
   periods as columns) with a view screen and a shared edit panel, rebuilt from the
   legacy routine.html for the Supabase data model. Replaces the Google Apps Script
   screen; all reads/writes go through js/data.js, all markup through js/ui.js helpers.

   Routes: routine (view), routineedit (edit). State (class + selected day/period) is
   kept in the URL hash via go() so Back / reload / modal re-render all keep it.
   Every top-level identifier is prefixed with "Rt". */

screen('routine', { title: 'My Routine', render: renderMyRoutine });
screen('schoolroutine', { title: 'School Routine', render: renderRoutine });
screen('routineedit', { title: 'Edit Routine', render: renderRoutineEdit });

/* ---- constants ---- */
var RtDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/* ---- small pure helpers ---- */
function RtFind(arr, id) { for (var i = 0; i < (arr || []).length; i++) { if (arr[i].id === id) return arr[i]; } return null; }
function RtDayIdx(d) { return RtDAYS.indexOf(d); }
function RtNum(v) { return Number(v) || 0; }

function RtSortedClasses(L) {
  return mineFirst(L.classes || []);
}
function RtClassLabel(c) { return c ? clsName(c) : ''; }
function RtClassOptions(L) {
  return RtSortedClasses(L).map(function (c) { return { value: c.id, label: RtClassLabel(c) }; });
}
function RtOptionsHtml(options, value) {
  return options.map(function (o) {
    return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(value || '') ? ' selected' : '') + '>' + esc(o.label) + '</option>';
  }).join('');
}
function RtTeacherName(L, id) { var t = (L.teachers || []).filter(function (x) { return x.id === id; })[0]; return t ? t.name : ''; }
function RtTeacherOptions(L) {
  return [{ value: '', label: '— No teacher —' }].concat((L.teachers || []).map(function (t) {
    return { value: t.id, label: t.name + (t.subject ? ' · ' + t.subject : '') };
  }));
}
/* subjects of this class, plus any general subject with no class_id (deduplicated by name) */
function RtSubjectOptions(L, cls) {
  var clsSubs = (L.subjects || []).filter(function (s) { return s.class_id === cls; });
  var genSubs = (L.subjects || []).filter(function (s) { return !s.class_id; });
  var seen = {};
  var merged = [];
  clsSubs.concat(genSubs).forEach(function (s) {
    var k = String(s.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!k || seen[k]) return;
    seen[k] = true;
    merged.push(s);
  });
  merged.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  return [{ value: '', label: '— No subject —' }].concat(merged.map(function (s) {
    return { value: s.id, label: s.name + (s.short_code ? ' [' + s.short_code + ']' : '') + (s.class_id ? '' : ' · general') };
  }));
}

/* highest period number used by this class, at least 8 */
function RtMaxPeriod(rowsForCls) {
  var n = 8;
  rowsForCls.forEach(function (r) { var p = RtNum(r.period); if (p > n) n = p; });
  return n;
}

/* the cell happening right now for this class (today + active period), or null */
function RtNowCell(rowsForCls) {
  var day = dayName(ymd());
  var cur = hhmm();
  for (var i = 0; i < rowsForCls.length; i++) {
    var r = rowsForCls[i];
    if (r.day !== day) continue;
    if (r.start_time && r.end_time && cur >= r.start_time && cur < r.end_time) {
      return { day: day, period: RtNum(r.period) };
    }
  }
  return null;
}

function RtCellBody(rows, L) {
  if (!rows.length) return '<span class="rt-empty">·</span>';
  return rows.map(function (r) {
    var s = L.subjectById[r.subject_id];
    var t = RtTeacherName(L, r.teacher_id);
    var html = '<span class="rt-cell-sub">' + esc(s ? s.name : '(no subject)') + '</span>';
    if (t) html += '<span class="rt-cell-teacher">' + esc(t) + '</span>';
    if (r.start_time && r.end_time) html += '<span class="rt-cell-time">' + esc(r.start_time) + '–' + esc(r.end_time) + '</span>';
    return html;
  }).join('');
}

/* the weekly grid as a <table>. opts: {today, now:{day,period}, sel:{day,period}} */
function RtGridHtml(rowsForCls, L, N, opts) {
  opts = opts || {};
  var head = '<th class="rt-corner">Day / Period</th>';
  for (var p = 1; p <= N; p++) {
    var times = {};
    rowsForCls.forEach(function (r) {
      if (RtNum(r.period) === p && r.start_time && r.end_time) times[r.start_time + '–' + r.end_time] = 1;
    });
    var keys = Object.keys(times);
    head += '<th class="rt-per">' + p + (keys.length === 1 ? '<span class="rt-per-time">' + esc(keys[0]) + '</span>' : '') + '</th>';
  }

  var body = '';
  for (var d = 0; d < RtDAYS.length; d++) {
    var day = RtDAYS[d];
    var isToday = opts.today && day === opts.today;
    body += '<tr' + (isToday ? ' class="rt-today"' : '') + '><th class="rt-day">' + esc(day) + (isToday ? '<span class="rt-today-tag">today</span>' : '') + '</th>';
    for (var p2 = 1; p2 <= N; p2++) {
      var cellRows = rowsForCls.filter(function (r) { return r.day === day && RtNum(r.period) === p2; });
      var isNow = opts.now && opts.now.day === day && opts.now.period === p2 && cellRows.length;
      var isSel = opts.sel && opts.sel.day === day && RtNum(opts.sel.period) === p2;
      var cls = 'Rt';
      if (isNow) cls += ' now';
      if (isSel) cls += ' sel';
      body += '<td class="' + cls + '" data-day="' + esc(day) + '" data-period="' + esc(p2) + '">' +
        (isNow ? '<span class="chip green rt-now-chip">Now</span>' : '') +
        RtCellBody(cellRows, L) + '</td>';
    }
    body += '</tr>';
  }
  return '<table class="table rt-grid"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
}

function RtSummaryHtml(rowsForCls, L, cls) {
  var used = {};
  rowsForCls.forEach(function (r) { if (r.subject_id) used[r.subject_id] = 1; });
  var gaps = (L.subjects || []).filter(function (s) { return s.class_id === cls && !used[s.id]; })
    .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  var html = '<div class="chip-row">' + chip(rowsForCls.length + ' periods scheduled', 'blue');
  if (!gaps.length && rowsForCls.length) {
    html += chip('All subjects have a period', 'green');
  } else if (gaps.length) {
    html += '</div><div class="rt-gaps"><span class="rt-gaps-label">No period yet:</span> ' +
      gaps.map(function (s) { return chip(s.name, 'amber'); }).join(' ') + '</div>';
  } else {
    html += '</div>';
  }
  return html;
}

/* ============================ 1. My Routine — this teacher's own periods ============================ */

function RtWhoHtml(L) {
  var opts = (L.teachers || []).slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); })
    .map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + (t.subject ? ' · ' + esc(t.subject) : '') + '</option>'; });
  if (!opts.length) return emptyState('No teachers yet. Add yourself under Tools & Admin → Teachers, then come back here.');
  return '<p class="muted">This app is your own workspace, so “My …” screens show only your periods and your classes. ' +
    'Tell it which teacher is you:</p>' +
    '<div class="field" style="max-width:320px"><label>I am</label><select id="RtMe"><option value="">— choose —</option>' + opts.join('') + '</select></div>' +
    '<div class="chip-row"><button class="btn" data-mewho>Save</button></div>';
}

/* one cell of the personal grid: which class, which paper, when */
function RtMyCellHtml(cellRows, L) {
  if (!cellRows.length) return '<span class="rt-empty">·</span>';
  return cellRows.map(function (r) {
    var c = L.classById[r.class_id] || {};
    var s = L.subjectById[r.subject_id] || {};
    var html = '<span class="rt-cell-sub">' + esc((clsName(c) || '?')) + '</span>';
    html += '<span class="rt-cell-teacher">' + esc(s.name || '(no subject)') + '</span>';
    if (r.start_time && r.end_time) html += '<span class="rt-cell-time">' + esc(r.start_time + '–' + r.end_time) + '</span>';
    return html;
  }).join('');
}

function RtMyGridHtml(rows, L, N, opts) {
  opts = opts || {};
  var head = '<th class="rt-corner">Day / Period</th>';
  for (var p = 1; p <= N; p++) {
    var times = {};
    rows.forEach(function (r) { if (RtNum(r.period) === p && r.start_time && r.end_time) times[r.start_time + '–' + r.end_time] = 1; });
    var keys = Object.keys(times);
    head += '<th class="rt-per">' + p + (keys.length === 1 ? '<span class="rt-per-time">' + esc(keys[0]) + '</span>' : '') + '</th>';
  }
  var body = '';
  for (var d = 0; d < RtDAYS.length; d++) {
    var day = RtDAYS[d];
    var dayRows = rows.filter(function (r) { return r.day === day; });
    if (!dayRows.length && opts.hideEmptyDays) continue;
    var isToday = opts.today && day === opts.today;
    body += '<tr' + (isToday ? ' class="rt-today"' : '') + '><th class="rt-day">' + esc(day) + (isToday ? '<span class="rt-today-tag">today</span>' : '') + '</th>';
    for (var p2 = 1; p2 <= N; p2++) {
      var cellRows = dayRows.filter(function (r) { return RtNum(r.period) === p2; });
      body += '<td class="Rt" data-day="' + esc(day) + '" data-period="' + esc(p2) + '">' +
        (opts.now && opts.now.day === day && opts.now.period === p2 && cellRows.length ? '<span class="chip green rt-now-chip">Now</span>' : '') +
        RtMyCellHtml(cellRows, L) + '</td>';
    }
    body += '</tr>';
  }
  return '<table class="table rt-grid"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
}

async function renderMyRoutine(holder, params) {
  params = params || {};
  var L = await lookups();
  var me = await meTeacher();
  var today = ymd(), todayDay = dayName(today), cur = hhmm();

  var html = page('My Routine', (me ? me.name + ' · ' : '') + todayDay + ' · ' + today,
    '<button class="btn ghost" data-my-add>+ Add my period</button>' +
    '<button class="btn ghost" data-my-import>Import JSON</button>' +
    '<button class="btn ghost" data-pr>Print</button>' +
    '<button class="btn ghost" data-png>Save PNG</button>' +
    '<button class="btn ghost" data-wa>WhatsApp</button>' +
    '<button class="btn ghost" data-school>School routine</button>' +
    '<button class="btn" data-edit>Edit routine</button>');

  var wireCommon = function (clsForEdit) {
    var sb = q('[data-school]', holder); if (sb) sb.onclick = function () { go('schoolroutine', {}); };
    var eb = q('[data-edit]', holder); if (eb) eb.onclick = function () { go('routineedit', clsForEdit ? { cls: clsForEdit } : {}); };
    var ab = q('[data-my-add]', holder); if (ab && me) ab.onclick = function () { RtOpenMyPeriodModal(L, me, function () { go('routine', {}); }); };
    var ib = q('[data-my-import]', holder); if (ib && me) ib.onclick = function () { RtOpenMyJsonImportModal(L, me, function () { go('routine', {}); }); };
  };

  if (!me) {
    holder.innerHTML = html + card('Who are you?', RtWhoHtml(L));
    wireCommon('');
    q('[data-mewho]', holder).onclick = function () {
      guard(async function () {
        var id = ((q('#RtMe', holder) || {}).value) || '';
        if (!id) throw new Error('Pick your name from the list first.');
        await settingSet(ME_KEY, id);
        go('routine', {});
      });
    };
    return;
  }

  var rows = (await allCached('routine')).filter(function (r) { return r.teacher_id === me.id; });
  if (!rows.length) {
    holder.innerHTML = html + card('Nothing scheduled for you yet',
      emptyState('No period in the school routine names ' + me.name + ' as its teacher. Open School routine to set a class, or press “Edit routine”.'));
    wireCommon('');
    return;
  }

  var N = RtMaxPeriod(rows);
  var mine = rows.filter(function (r) { return r.day === todayDay; })
    .sort(function (a, b) { return RtNum(a.period) - RtNum(b.period); });

  /* today's run sheet — what I am teaching right now */
  var current = null, next = null;
  mine.forEach(function (r) {
    if (!r.start_time || !r.end_time) return;
    if (cur >= r.start_time && cur < r.end_time) current = r;
    else if (!next && cur < r.start_time) next = r;
  });
  var todayHtml;
  if (!mine.length) {
    todayHtml = emptyState('No periods for you on ' + todayDay + '.');
  } else {
    todayHtml = '<div class="list-row-wrap">' + mine.map(function (r) {
      var c = L.classById[r.class_id] || {}, s = L.subjectById[r.subject_id] || {};
      var tone = r === current ? 'green' : (r === next ? 'amber' : 'gray');
      return '<div class="list-row"><span><b>' + esc((clsName(c) || '?')) + '</b> · ' +
        esc(s.name || '(no subject)') + '</span><span class="chip-row">' +
        chip('P' + RtNum(r.period) + (r.start_time ? ' · ' + r.start_time + '–' + r.end_time : ''), tone) +
        (r === current ? chip('Now', 'green') : '') + '</span></div>';
    }).join('') + '</div>';
  }
  html += card('Today · ' + todayDay, todayHtml);

  /* the week grid */
  var grid = RtMyGridHtml(rows, L, N, { today: todayDay, now: current ? { day: todayDay, period: RtNum(current.period) } : null });
  html += card('My week — ' + rows.length + ' periods', '<div class="tablewrap">' + grid + '</div>');

  /* where I teach */
  var byClass = {};
  rows.forEach(function (r) { byClass[r.class_id] = (byClass[r.class_id] || 0) + 1; });
  var clsCols = [
    { label: 'Class', render: function (r) { var c = L.classById[r.class_id] || {}; return esc((clsName(c) || '?')); } },
    { label: 'Periods / week', align: 'right', render: function (r) { return esc(r.n); } },
    { label: 'Papers', render: function (r) { return esc(r.subs.join(', ') || '—'); } },
    { label: 'Open', render: function (r) {
      return '<span style="white-space:nowrap">' +
        '<button class="btn small ghost" data-clsroutine data-cls="' + esc(r.class_id) + '">Routine</button> ' +
        '<button class="btn small ghost" data-gochapters data-cls="' + esc(r.class_id) + '">Chapters</button> ' +
        '<button class="btn small ghost" data-gostudents data-cls="' + esc(r.class_id) + '">Students</button></span>';
    } }
  ];
  var byClassRows = Object.keys(byClass).map(function (id) {
    var subs = {};
    rows.forEach(function (r) { if (r.class_id === id && L.subjectById[r.subject_id]) subs[L.subjectById[r.subject_id].name] = 1; });
    return { class_id: id, n: byClass[id], subs: Object.keys(subs) };
  }).sort(function (a, b) {
    var ca = L.classById[a.class_id] || {}, cb = L.classById[b.class_id] || {};
    return (RtNum(ca.order_no) - RtNum(cb.order_no)) || String(ca.name).localeCompare(String(cb.name));
  });
  html += card('Where I teach', tableHtml(clsCols, byClassRows, { empty: 'No classes yet.' }));

  holder.innerHTML = html;
  wireCommon(byClassRows.length ? byClassRows[0].class_id : '');

  qa('.rt-grid td.Rt', holder).forEach(function (td) {
    td.onclick = function () {
      var r = rows.filter(function (x) { return x.day === td.dataset.day && RtNum(x.period) === RtNum(td.dataset.period); })[0];
      go('routineedit', r ? { cls: r.class_id, day: r.day, period: RtNum(r.period) } : { cls: (byClassRows[0] || {}).class_id });
    };
  });
  qa('[data-clsroutine]', holder).forEach(function (b) { b.onclick = function () { go('schoolroutine', { cls: b.dataset.cls }); }; });
  qa('[data-gochapters]', holder).forEach(function (b) { b.onclick = function () { go('chapters', { cls: b.dataset.cls }); }; });
  qa('[data-gostudents]', holder).forEach(function (b) { b.onclick = function () { go('students', { cls: b.dataset.cls }); }; });

  var pr = q('[data-pr]', holder);
  if (pr) pr.onclick = function () {
    guard(async function () {
      var school = await getSchool() || { name: 'My School' };
      var node = el('<div class="reportcard"><div class="rc-head">' + reportLogos() + '<h2>' + esc(schoolName(school)) + '</h2>' +
        '<p>' + esc(me.name) + ' — My Routine</p></div><div class="tablewrap">' +
        RtMyGridHtml(rows, L, N, {}) + '</div></div>');
      printArea(node);
    });
  };

  var pngBtn = q('[data-png]', holder);
  if (pngBtn) pngBtn.onclick = function () {
    guard(async function () {
      if (typeof html2canvas === 'undefined') throw new Error('PNG export is loading, please try again in a moment.');
      var school = await getSchool() || { name: 'My School' };
      var node = el('<div class="reportcard" style="background:#fff;padding:22px 26px"><div class="rc-head">' + reportLogos() +
        '<h2>' + esc(schoolName(school)) + '</h2><p>' + esc(me.name) + ' — My Routine</p></div>' +
        '<div class="tablewrap">' + RtMyGridHtml(rows, L, N, {}) + '</div></div>');
      document.body.appendChild(node);
      try {
        var canvas = await html2canvas(node, { backgroundColor: '#fff', scale: 2 });
        var link = document.createElement('a');
        link.download = 'my-routine-' + ymd() + '.png';
        link.href = canvas.toDataURL('image/png');
        link.click();
      } finally {
        document.body.removeChild(node);
      }
    });
  };

  var waBtn = q('[data-wa]', holder);
  if (waBtn) waBtn.onclick = function () {
    var lines = ['*My Routine — ' + (me ? me.name : 'Teacher') + '*', ''];
    var byDay = {};
    rows.forEach(function (r) {
      var day = r.day || '';
      if (!byDay[day]) byDay[day] = [];
      var c = L.classById[r.class_id] || {};
      var s = L.subjectById[r.subject_id] || {};
      byDay[day].push('P' + RtNum(r.period) + (r.start_time ? ' ' + r.start_time + '–' + r.end_time : '') +
        ': ' + (clsName(c) || '?') + ' · ' + (s.name || ''));
    });
    ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].forEach(function (d) {
      if (byDay[d] && byDay[d].length) {
        lines.push('*' + d + '*');
        byDay[d].forEach(function (l) { lines.push(l); });
        lines.push('');
      }
    });
    var text = lines.join('\n');
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  };
}

/* ============================ 2. School Routine — any class in the school ============================ */

async function renderRoutine(holder, params) {
  params = params || {};
  var L = await lookups();
  var classes = RtSortedClasses(L);

  var html = page('School Routine', 'Every class in the school · ' + dayName(ymd()) + ' · ' + ymd(),
    '<button class="btn ghost" data-rt-setup>Routine setup</button>' +
    '<button class="btn ghost" data-rt-adv>Versions &amp; Import</button>' +
    '<button class="btn ghost" data-rt-overlap>Overlap rules</button>' +
    '<button class="btn ghost" data-pr>Print</button>' +
    '<button class="btn ghost" data-png>Save PNG</button>' +
    '<button class="btn ghost" data-myroutine>My Routine</button>' +
    '<button class="btn" data-edit>Edit routine</button>');

  if (!classes.length) {
    holder.innerHTML = html + emptyState('No classes yet. Add one under Academics → Classes & sections, then set its routine here.');
    return;
  }

  var cls = params.cls;
  if (!cls || !RtFind(classes, cls)) cls = classes[0].id;
  var c = RtFind(classes, cls);
  var rows = await allCached('routine');
  var rowsForCls = rows.filter(function (r) { return r.class_id === cls; });
  var N = RtMaxPeriod(rowsForCls);

  var mineIds = await myClassIds();
  var clsOpts = RtClassOptions(L).map(function (o) {
    return { value: o.value, label: o.label + (mineIds.indexOf(o.value) >= 0 ? ' · mine' : '') };
  });
  html += filterBar(
    clsSectionFilterHtml(classes, cls, { single: true })
  );

  var grid = RtGridHtml(rowsForCls, L, N, { today: dayName(ymd()), now: RtNowCell(rowsForCls) });
  var inner = rowsForCls.length
    ? '<div class="tablewrap">' + grid + '</div>'
    : emptyState('No routine set for ' + RtClassLabel(c) + ' yet. Press “Edit routine” to fill the grid.');
  html += card('Weekly grid · ' + RtClassLabel(c), inner);
  html += card('Summary', RtSummaryHtml(rowsForCls, L, cls));

  holder.innerHTML = html;

  /* ---- wiring (bound to this fresh holder, never to #screen) ---- */
  wireClsSectionFilter(holder, function (v) { go('schoolroutine', { cls: v }); });

  var myBtn = q('[data-myroutine]', holder);
  if (myBtn) myBtn.onclick = function () { go('routine', {}); };

  var advBtn = q('[data-rt-adv]', holder);
  if (advBtn) advBtn.onclick = function () { RtOpenVersionsModal(L, rows, function () { go('schoolroutine', { cls: cls }); }); };

  var setupBtn = q('[data-rt-setup]', holder);
  if (setupBtn) setupBtn.onclick = function () { RtOpenSetupModal(L, rows, function () { go('schoolroutine', { cls: cls }); }); };

  var ovBtn = q('[data-rt-overlap]', holder);
  if (ovBtn) ovBtn.onclick = function () { RtOpenOverlapModal(L); };

  var editBtn = q('[data-edit]', holder);
  if (editBtn) editBtn.onclick = function () { go('routineedit', { cls: cls }); };

  var prBtn = q('[data-pr]', holder);
  if (prBtn) prBtn.onclick = function () {
    guard(async function () {
      var school = await getSchool() || { name: 'My School' };
      var printGrid = RtGridHtml(rowsForCls, L, N, {});
      var node = el('<div class="reportcard"><div class="rc-head">' + reportLogos() + '<h2>' + esc(schoolName(school)) + '</h2>' +
        '<p>' + esc(RtClassLabel(c)) + ' — School Routine</p></div>' +
        '<div class="tablewrap">' + printGrid + '</div></div>');
      printArea(node);
    });
  };

  var pngBtn = q('[data-png]', holder);
  if (pngBtn) pngBtn.onclick = function () {
    guard(async function () {
      if (typeof html2canvas === 'undefined') throw new Error('PNG export is loading, please try again in a moment.');
      var school = await getSchool() || { name: 'My School' };
      var pngGrid = RtGridHtml(rowsForCls, L, N, {});
      var node = el('<div class="reportcard" style="background:#fff;padding:22px 26px"><div class="rc-head">' + reportLogos() +
        '<h2>' + esc(schoolName(school)) + '</h2><p>' + esc(RtClassLabel(c)) + ' — School Routine</p></div>' +
        '<div class="tablewrap">' + pngGrid + '</div></div>');
      document.body.appendChild(node);
      try {
        var canvas = await html2canvas(node, { backgroundColor: '#fff', scale: 2 });
        var link = document.createElement('a');
        link.download = 'routine-' + (clsName(c) || 'class') + '-' + ymd() + '.png';
        link.href = canvas.toDataURL('image/png');
        link.click();
      } finally {
        document.body.removeChild(node);
      }
    });
  };

  qa('.rt-grid td.Rt', holder).forEach(function (td) {
    td.onclick = function () { go('routineedit', { cls: cls, day: td.dataset.day, period: td.dataset.period }); };
  });
}

/* ============================ 2. Edit Routine ============================ */

async function renderRoutineEdit(holder, params) {
  params = params || {};
  var L = await lookups();
  var classes = RtSortedClasses(L);

  var html = page('Edit Routine', 'Select Subject & Teacher directly inside any cell — saves automatically',
    '<button class="btn ghost" data-rt-setup>Routine setup</button>' +
    '<button class="btn ghost" data-rt-adv>Versions &amp; Import</button>' +
    '<button class="btn ghost" data-rt-overlap>Overlap rules</button>' +
    '<button class="btn danger" data-clear-school>Clear full school</button>' +
    '<button class="btn ghost" data-view>View routine</button>');

  if (!classes.length) {
    holder.innerHTML = html + emptyState('No classes yet. Add one under Academics → Classes & sections, then set its routine here.');
    return;
  }

  var cls = params.cls;
  if (!cls || !RtFind(classes, cls)) cls = classes[0].id;
  var c = RtFind(classes, cls);

  var day = (RtDayIdx(params.day) >= 0) ? params.day : '';
  var period = (RtNum(params.period) >= 1 && RtNum(params.period) <= 12) ? RtNum(params.period) : '';

  var rows = await allCached('routine');
  var rowsForCls = rows.filter(function (r) { return r.class_id === cls; });
  var setup = RtLoadSetup();
  var N = Math.max(RtMaxPeriod(rowsForCls), Number(setup.periods) || 7);
  var sel = (day && period) ? { day: day, period: period } : null;
  var row = sel ? (rowsForCls.filter(function (r) { return r.day === sel.day && RtNum(r.period) === sel.period; })[0] || null) : null;

  html += filterBar(
    clsSectionFilterHtml(classes, cls, { single: true })
  );

  var inlineGrid = RtInlineEditGridHtml(rowsForCls, L, cls, N, setup);
  html += card('Weekly grid · ' + RtClassLabel(c) + ' — pick Subject & Teacher in each cell (auto-saves)', '<div class="tablewrap">' + inlineGrid + '</div>');

  html += card('Edit cell', RtPanelHtml(L, cls, row, day, period));
  html += card('Bulk tools', RtBulkHtml(day));
  html += card('Quick add · scheduled periods', RtQuickAddHtml(rowsForCls, L));

  holder.innerHTML = html;

  /* ---- wiring ---- */
  wireClsSectionFilter(holder, function (v) { go('routineedit', { cls: v }); });

  var viewBtn = q('[data-view]', holder);
  if (viewBtn) viewBtn.onclick = function () { go('routine', { cls: cls }); };

  qa('.rt-grid td.Rt', holder).forEach(function (td) {
    td.onclick = function () { go('routineedit', { cls: cls, day: td.dataset.day, period: td.dataset.period }); };
  });

  var editSetupBtn = q('[data-rt-setup]', holder);
  if (editSetupBtn) editSetupBtn.onclick = function () { RtOpenSetupModal(L, rows, function () { go('routineedit', { cls: cls }); }); };

  /* Inline Subject + Teacher dropdown auto-save */
  RtWireInlineGrid(holder, L, cls, rows, rowsForCls, setup);

  var saveBtn = q('[data-save-cell]', holder);
  if (saveBtn) saveBtn.onclick = function () {
    guard(async function () {
      var v = RtReadPanel(holder);
      if (!v.day) throw new Error('Choose a day.');
      if (!(v.period >= 1 && v.period <= 12)) throw new Error('Set a period between 1 and 12.');
      var existing = rowsForCls.filter(function (r) { return r.day === v.day && RtNum(r.period) === v.period; })[0];
      if (existing) {
        await updateRow('routine', existing.id, { subject_id: v.subject_id, teacher_id: v.teacher_id, start_time: v.start_time, end_time: v.end_time });
      } else {
        await insertRow('routine', { class_id: cls, day: v.day, period: v.period, subject_id: v.subject_id, teacher_id: v.teacher_id, start_time: v.start_time, end_time: v.end_time });
      }
      go('routineedit', { cls: cls, day: v.day, period: v.period });
    });
  };

  var clearBtn = q('[data-clear-cell]', holder);
  if (clearBtn) clearBtn.onclick = function () {
    var v = RtReadPanel(holder);
    if (!v.day || !(v.period >= 1 && v.period <= 12)) { guard(async function () { throw new Error('Pick a day and period first.'); }); return; }
    confirmBox('Clear ' + v.day + ' period ' + v.period + ' for ' + RtClassLabel(c) + '?', async function () {
      await deleteWhere('routine', function (r) { return r.class_id === cls && r.day === v.day && RtNum(r.period) === v.period; });
      go('routineedit', { cls: cls, day: v.day, period: v.period });
    });
  };

  var cancelBtn = q('[data-cancel]', holder);
  if (cancelBtn) cancelBtn.onclick = function () { go('routineedit', { cls: cls }); };

  /* Bulk: copy a day */
  var copyBtn = q('[data-copy-day]', holder);
  if (copyBtn) copyBtn.onclick = function () {
    var src = q('#RtSrcDay', holder).value, tgt = q('#RtTgtDay', holder).value;
    if (RtDayIdx(src) < 0 || RtDayIdx(tgt) < 0) { guard(async function () { throw new Error('Choose both a source and a target day.'); }); return; }
    if (src === tgt) { guard(async function () { throw new Error('Source and target day are the same.'); }); return; }
    confirmBox('Replace every period on ' + tgt + ' with ' + src + '? ' + tgt + ' will be overwritten.', async function () {
      await deleteWhere('routine', function (r) { return r.class_id === cls && r.day === tgt; });
      var srcRows = (await allCached('routine', { force: true, reload: true })).filter(function (r) { return r.class_id === cls && r.day === src; });
      var clones = srcRows.map(function (r) {
        return { class_id: cls, day: tgt, period: RtNum(r.period), subject_id: r.subject_id || null, teacher_id: r.teacher_id || null, start_time: r.start_time || '', end_time: r.end_time || '' };
      });
      await insertMany('routine', clones);
    });
  };

  /* Bulk: auto-fill times */
  var autoBtn = q('[data-autofill]', holder);
  if (autoBtn) autoBtn.onclick = function () {
    var base = q('#RtBaseTime', holder).value, len = RtNum(q('#RtLenMin', holder).value);
    if (!base) { guard(async function () { throw new Error('Enter a first start time.'); }); return; }
    if (len < 1) { guard(async function () { throw new Error('Enter a period length in minutes.'); }); return; }
    confirmBox('Auto-fill start/end times for every period of ' + RtClassLabel(c) + '? Existing times will be overwritten.', async function () {
      var maxP = RtMaxPeriod((await allCached('routine', { force: true, reload: true })).filter(function (r) { return r.class_id === cls; }));
      var ranges = RtTimeRanges(base, len, maxP);
      var all = await allCached('routine');
      var mine = all.filter(function (r) { return r.class_id === cls; });
      for (var i = 0; i < mine.length; i++) {
        var rg = ranges[RtNum(mine[i].period)];
        if (rg) await updateRow('routine', mine[i].id, { start_time: rg.start, end_time: rg.end });
      }
    });
  };

  /* Bulk: clear class routine */
  var clearAllBtn = q('[data-clear-class]', holder);
  if (clearAllBtn) clearAllBtn.onclick = function () {
    confirmBox('Delete the whole routine for ' + RtClassLabel(c) + '? This cannot be undone.', async function () {
      await deleteWhere('routine', function (r) { return r.class_id === cls; });
    });
  };

  /* Bulk: clear full school routine for active session only */
  var clearSchoolBtn = q('[data-clear-school]', holder);
  if (clearSchoolBtn) clearSchoolBtn.onclick = function () {
    var sess = typeof getSession === 'function' ? getSession() : 'all';
    var lbl = (!sess || sess === 'all') ? 'ALL sessions' : 'session ' + sess;
    confirmBox('Clear the FULL SCHOOL routine (all sections) for ' + lbl + '? Save a version first if you want a backup.', async function () {
      var allR = await allCached('routine');
      var toDelete = allR.filter(function (r) {
        if (!sess || sess === 'all') return true;
        return typeof rowMatchesSession === 'function' ? rowMatchesSession(r, sess) : true;
      });
      await deleteWhere('routine', function (r) {
        return toDelete.some(function (x) { return x.id === r.id; });
      });
      showToast('Cleared ' + toDelete.length + ' routine entries for ' + lbl + '.');
      go('routineedit', { cls: cls });
    });
  };

  var editAdvBtn = q('[data-rt-adv]', holder);
  if (editAdvBtn) editAdvBtn.onclick = async function () {
    var allR = await allCached('routine');
    RtOpenVersionsModal(L, allR, function () { go('routineedit', { cls: cls }); });
  };
  var editOvBtn = q('[data-rt-overlap]', holder);
  if (editOvBtn) editOvBtn.onclick = function () { RtOpenOverlapModal(L); };

  /* Quick add: edit + delete */
  qa('[data-qedit]', holder).forEach(function (b) {
    b.onclick = function () { go('routineedit', { cls: cls, day: b.dataset.day, period: b.dataset.period }); };
  });
  qa('[data-qdel]', holder).forEach(function (b) {
    b.onclick = function () {
      confirmBox('Delete this period (' + b.dataset.day + ' ' + b.dataset.period + ')?', async function () {
        await deleteRow('routine', b.dataset.id);
      });
    };
  });
}

/* ---- edit panel markup ---- */
function RtPanelHtml(L, cls, row, day, period) {
  var d = day || '', p = period || '';
  var head = '<div class="rt-slot">' + (d && p ? ('Editing ' + esc(d) + ' — period ' + esc(p)) : 'Select a cell above to start editing') + '</div>';
  var body = '<div class="row">' +
    '<div class="field"><label>Day</label><select name="RtDay">' +
      '<option value="">— choose —</option>' +
      RtDAYS.map(function (x) { return '<option value="' + esc(x) + '"' + (x === d ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') +
    '</select></div>' +
    '<div class="field"><label>Period (1–12)</label><input name="RtPeriod" type="number" min="1" max="12" value="' + esc(p) + '"></div>' +
    '<div class="field"><label>Subject</label><select name="RtSubject">' + RtOptionsHtml(RtSubjectOptions(L, cls), row ? row.subject_id : '') + '</select></div>' +
    '<div class="field"><label>Teacher</label><select name="RtTeacher">' + RtOptionsHtml(RtTeacherOptions(L), row ? row.teacher_id : '') + '</select></div>' +
    '<div class="field"><label>Start time</label><input name="RtStart" type="time" value="' + esc(row ? row.start_time : '') + '"></div>' +
    '<div class="field"><label>End time</label><input name="RtEnd" type="time" value="' + esc(row ? row.end_time : '') + '"></div>' +
    '</div>' +
    '<div class="rt-panel-actions">' +
    '<button class="btn" data-save-cell>Save cell</button>' +
    '<button class="btn danger" data-clear-cell>Clear cell</button>' +
    '<button class="btn ghost" data-cancel>Cancel</button>' +
    '</div>';
  return head + body;
}

function RtReadPanel(holder) {
  var day = (q('[name=RtDay]', holder) || {}).value || '';
  var periodEl = q('[name=RtPeriod]', holder);
  var subjectEl = q('[name=RtSubject]', holder);
  var teacherEl = q('[name=RtTeacher]', holder);
  var startEl = q('[name=RtStart]', holder);
  var endEl = q('[name=RtEnd]', holder);
  return {
    day: day,
    period: RtNum((periodEl || {}).value),
    subject_id: (subjectEl || {}).value ? subjectEl.value : null,
    teacher_id: (teacherEl || {}).value ? teacherEl.value : null,
    start_time: ((startEl || {}).value || '').trim(),
    end_time: ((endEl || {}).value || '').trim()
  };
}

/* ---- bulk tools markup ---- */
function RtBulkHtml(currentDay) {
  var dayOpts = '<option value="">— day —</option>' + RtDAYS.map(function (x) {
    return '<option value="' + esc(x) + '"' + (x === currentDay ? ' selected' : '') + '>' + esc(x) + '</option>';
  }).join('');
  return '<div class="rt-tools noprint">' +
    '<div class="rt-tool">' +
      '<div class="rt-tool-title">Copy a day</div>' +
      '<div class="rt-tool-row"><label>From</label><select id="RtSrcDay">' + dayOpts + '</select>' +
      '<label>To</label><select id="RtTgtDay">' + dayOpts + '</select></div>' +
      '<button class="btn small" data-copy-day>Copy day</button>' +
    '</div>' +
    '<div class="rt-tool">' +
      '<div class="rt-tool-title">Auto-fill times</div>' +
      '<div class="rt-tool-row"><label>First start</label><input id="RtBaseTime" type="time" value="08:00">' +
      '<label>Minutes each</label><input id="RtLenMin" type="number" min="1" value="40"></div>' +
      '<button class="btn small" data-autofill>Auto-fill times</button>' +
    '</div>' +
    '<div class="rt-tool">' +
      '<div class="rt-tool-title">Reset</div>' +
      '<button class="btn small danger" data-clear-class>Clear class routine</button>' +
    '</div>' +
    '</div>' +
    '<p class="muted rt-tool-note">These overwrite what you have typed. Each one asks you to confirm first.</p>';
}

/* sequential period time ranges from a base 'HH:MM' and length minutes */
function RtTimeRanges(base, minutes, count) {
  var parts = String(base).split(':');
  var mins = (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
  var out = {};
  for (var i = 1; i <= count; i++) {
    out[i] = { start: RtFmt(mins), end: RtFmt(mins + minutes) };
    mins += minutes;
  }
  return out;
}
function RtFmt(total) {
  var h = Math.floor(total / 60) % 24, m = total % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

/* ---- quick add list ---- */
function RtQuickAddHtml(rowsForCls, L) {
  var sorted = rowsForCls.slice().sort(function (a, b) {
    return (RtDayIdx(a.day) - RtDayIdx(b.day)) || (RtNum(a.period) - RtNum(b.period));
  });
  if (!sorted.length) {
    return emptyState('Nothing scheduled for this class yet. Select a cell above and press “Save cell”.');
  }
  var cols = [
    { label: 'Day', render: function (r) { return esc(r.day); } },
    { label: 'P', align: 'right', render: function (r) { return esc(RtNum(r.period)); } },
    { label: 'Subject', render: function (r) { var s = L.subjectById[r.subject_id]; return s ? esc(s.name) : '—'; } },
    { label: 'Teacher', render: function (r) { var t = RtTeacherName(L, r.teacher_id); return t ? esc(t) : '—'; } },
    { label: 'Time', render: function (r) { return (r.start_time && r.end_time) ? esc(r.start_time + '–' + r.end_time) : '—'; } },
    { label: 'Actions', render: function (r) {
      return '<button class="btn small ghost" data-qedit data-day="' + esc(r.day) + '" data-period="' + esc(RtNum(r.period)) + '">Edit</button> ' +
        '<button class="btn small danger" data-qdel data-id="' + esc(r.id) + '" data-day="' + esc(r.day) + '" data-period="' + esc(RtNum(r.period)) + '">Delete</button>';
    } }
  ];
  return tableHtml(cols, sorted, { empty: 'Nothing scheduled for this class yet.' });
}

/* Registered screen keys in this file: routine, routineedit */

/* ============================================================================
   ROUTINE VERSIONS (Draft / Publish / Rename / Restore), OVERLAP RULES
   (Class NINE/TEN same-group & Club), AND FULL SCHOOL CSV/JSON IMPORT/EXPORT
   Saved per active session via localStorage + Supabase settings backup.
   ============================================================================ */

function RtCurSession() {
  var s = typeof getSession === 'function' ? getSession() : '2026';
  return (!s || s === 'all') ? '2026' : String(s);
}
function RtVerKey() { return 'ss_routine_versions_' + RtCurSession(); }
function RtOvKey()  { return 'ss_routine_overlap_' + RtCurSession(); }

function RtLoadVersions() {
  try {
    var v = JSON.parse(localStorage.getItem(RtVerKey()) || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}
function RtSaveVersions(list) {
  try { localStorage.setItem(RtVerKey(), JSON.stringify(list || [])); } catch (e) {}
  try {
    if (typeof updateSetting === 'function') updateSetting(RtVerKey(), JSON.stringify(list || []));
  } catch (e) {}
}

function RtDefaultOverlapRules() {
  return [
    { id: 'ov_nt', name: 'NINE / TEN Combined Group', classes: 'NINE, TEN', subjects: 'Physics, Chemistry, Biology, Higher Math, Accounting, Finance, Business Ent., History, Geography, Civics, ICT, Club' },
    { id: 'ov_club', name: 'Club Period (Any Section)', classes: '*', subjects: 'Club' }
  ];
}
function RtLoadOverlapRules() {
  try {
    var r = JSON.parse(localStorage.getItem(RtOvKey()) || 'null');
    return Array.isArray(r) ? r : RtDefaultOverlapRules();
  } catch (e) { return RtDefaultOverlapRules(); }
}
function RtSaveOverlapRules(list) {
  try { localStorage.setItem(RtOvKey(), JSON.stringify(list || [])); } catch (e) {}
  try {
    if (typeof updateSetting === 'function') updateSetting(RtOvKey(), JSON.stringify(list || []));
  } catch (e) {}
}

function RtIsAllowedOverlap(rowA, rowB, L, rules) {
  rules = rules || RtLoadOverlapRules();
  var cA = L.classById[rowA.class_id] || {}, cB = L.classById[rowB.class_id] || {};
  var sA = String((L.subjectById[rowA.subject_id] || {}).name || rowA.subject || '').trim().toLowerCase();
  var sB = String((L.subjectById[rowB.subject_id] || {}).name || rowB.subject || '').trim().toLowerCase();
  var nA = String(cA.name || '').trim().toLowerCase();
  var nB = String(cB.name || '').trim().toLowerCase();
  var fA = String(clsName(cA) || '').trim().toLowerCase();
  var fB = String(clsName(cB) || '').trim().toLowerCase();

  for (var i = 0; i < rules.length; i++) {
    var r = rules[i];
    var clsList = String(r.classes || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    var subList = String(r.subjects || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    var clsMatch = clsList.indexOf('*') >= 0 || (
      clsList.some(function (c) { return nA === c || fA === c || nA.indexOf(c) >= 0; }) &&
      clsList.some(function (c) { return nB === c || fB === c || nB.indexOf(c) >= 0; })
    );
    var subMatch = subList.indexOf('*') >= 0 || (subList.indexOf(sA) >= 0 && subList.indexOf(sB) >= 0);
    if (clsMatch && subMatch) return true;
  }
  return false;
}

function RtFindOverlaps(rows, L) {
  var rules = RtLoadOverlapRules();
  var conflicts = [];
  for (var i = 0; i < rows.length; i++) {
    for (var j = i + 1; j < rows.length; j++) {
      var a = rows[i], b = rows[j];
      if (!a.teacher_id || a.teacher_id !== b.teacher_id) continue;
      if (a.day !== b.day || Number(a.period) !== Number(b.period)) continue;
      if (a.class_id === b.class_id) continue;
      if (RtIsAllowedOverlap(a, b, L, rules)) continue;
      var t = (L.teacherById[a.teacher_id] || {}).name || 'Teacher';
      conflicts.push(t + ' on ' + a.day + ' P' + a.period + ': ' +
        clsName(L.classById[a.class_id]) + ' & ' + clsName(L.classById[b.class_id]));
    }
  }
  return conflicts;
}

function RtDownloadFile(filename, content, mime) {
  var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); document.body.removeChild(a); }, 250);
}

function RtRowsToObjects(rows, L) {
  return rows.map(function (r) {
    var c = L.classById[r.class_id] || {};
    var s = L.subjectById[r.subject_id] || {};
    var t = L.teacherById[r.teacher_id] || {};
    return {
      class: c.name || '',
      section: c.section || '',
      day: r.day || '',
      period: Number(r.period) || 1,
      subject: s.name || '',
      teacher: t.name || '',
      start_time: r.start_time || '',
      end_time: r.end_time || ''
    };
  });
}

function RtObjectsToCsv(objs) {
  var cols = ['class', 'section', 'day', 'period', 'subject', 'teacher', 'start_time', 'end_time'];
  function escCsv(v) {
    v = String(v == null ? '' : v);
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  return cols.join(',') + '\n' + objs.map(function (o) {
    return cols.map(function (k) { return escCsv(o[k]); }).join(',');
  }).join('\n');
}

function RtParseCsv(text) {
  var lines = String(text || '').replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); });
  if (lines.length < 2) return [];
  function splitLine(line) {
    var out = [], cur = '', inQ = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else { inQ = !inQ; }
      } else if (ch === ',' && !inQ) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }
  var headers = splitLine(lines[0]).map(function (h) { return h.toLowerCase().trim(); });
  return lines.slice(1).map(function (line) {
    var vals = splitLine(line);
    var obj = {};
    headers.forEach(function (h, i) { obj[h] = vals[i] || ''; });
    return obj;
  });
}

function RtResolveImportedRows(objs, L) {
  var rows = [], errors = [];
  var sess = RtCurSession();
  objs.forEach(function (o, idx) {
    var rowNo = idx + 1;
    var cName = String(o.class || o.class_name || '').trim().toLowerCase();
    var cSec = String(o.section || '').trim().toLowerCase();
    var cls = L.classes.find(function (c) {
      var rawN = String(c.name || '').trim().toLowerCase();
      var wordN = String((typeof clsWord === 'function' ? clsWord(c.name) : c.name) || '').trim().toLowerCase();
      return (rawN === cName || wordN === cName) &&
        (!cSec || String(c.section || '').trim().toLowerCase() === cSec);
    }) || L.classes.find(function (c) {
      return String(clsName(c) || '').trim().toLowerCase() === cName;
    });
    if (!cls) {
      var sameCls = L.classes.filter(function (c) {
        var rawN = String(c.name || '').trim().toLowerCase();
        var wordN = String((typeof clsWord === 'function' ? clsWord(c.name) : c.name) || '').trim().toLowerCase();
        return rawN === cName || wordN === cName;
      });
      var hint = sameCls.length
        ? ' (available sections: ' + sameCls.map(function (c) { return c.section || '(no section)'; }).join(', ') + ')'
        : ' (class "' + (o.class || '') + '" not found in Classes)';
      errors.push('Row ' + rowNo + ': Class "' + (o.class || '') + '" Section "' + (o.section || '') + '" not matched' + hint);
      return;
    }
    if (!o.day || !o.period) {
      errors.push('Row ' + rowNo + ': Missing day or period');
      return;
    }

    var sName = String(o.subject || o.subject_name || '').trim().toLowerCase();
    var subj = L.subjects.find(function (s) {
      return s.class_id === cls.id && String(s.name || '').trim().toLowerCase() === sName;
    }) || L.subjects.find(function (s) {
      return String(s.name || '').trim().toLowerCase() === sName;
    });

    var tName = String(o.teacher || o.teacher_name || '').trim().toLowerCase();
    var tchr = L.teachers.find(function (t) {
      return String(t.name || '').trim().toLowerCase() === tName;
    });

    var setupTimes = (RtLoadSetup().times) || {};
    var pNum = Number(o.period) || 1;
    var slotT = setupTimes[pNum] || {};

    rows.push({
      class_id: cls.id,
      day: String(o.day).trim(),
      period: pNum,
      subject_id: subj ? subj.id : null,
      teacher_id: tchr ? tchr.id : null,
      start_time: String(o.start_time || slotT.start || '').trim(),
      end_time: String(o.end_time || slotT.end || '').trim(),
      session: sess
    });
  });
  return { rows: rows, skipped: errors.length, errors: errors };
}

async function RtApplyRowsToLive(rows, sess) {
  await deleteWhere('routine', function (r) {
    return typeof rowMatchesSession === 'function' ? rowMatchesSession(r, sess) : true;
  });
  var clean = rows.map(function (r) {
    return {
      class_id: r.class_id,
      day: r.day,
      period: Number(r.period) || 1,
      subject_id: r.subject_id || null,
      teacher_id: r.teacher_id || null,
      start_time: r.start_time || '',
      end_time: r.end_time || ''
    };
  });
  if (clean.length) {
    if (typeof insertMany === 'function') await insertMany('routine', clean);
    else for (var i = 0; i < clean.length; i++) await insertRow('routine', clean[i]);
  }
}

function RtOpenOverlapModal(L) {
  var rules = RtLoadOverlapRules();
  function renderRows() {
    return rules.map(function (r, idx) {
      return '<tr data-idx="' + idx + '">' +
        '<td><input class="ov-name" type="text" value="' + esc(r.name || '') + '" style="width:150px"></td>' +
        '<td><input class="ov-cls" type="text" value="' + esc(r.classes || '') + '" placeholder="NINE, TEN or *" style="width:130px"></td>' +
        '<td><input class="ov-sub" type="text" value="' + esc(r.subjects || '') + '" placeholder="Physics, Club or *" style="width:240px"></td>' +
        '<td><button type="button" class="btn small danger ov-del" data-idx="' + idx + '">✕</button></td>' +
      '</tr>';
    }).join('');
  }
  var body = '<p class="muted" style="margin-top:0;font-size:13px">Configure which classes/sections and subjects are allowed to share the same teacher, day, and period (e.g. Class <b>NINE / TEN</b> combined group subjects or <b>Club</b>). Session: <b>' + esc(RtCurSession()) + '</b></p>' +
    '<div class="tablewrap"><table class="table" style="font-size:12.5px"><thead><tr><th>Rule Name</th><th>Classes (comma / *)</th><th>Subjects allowed (comma / *)</th><th></th></tr></thead>' +
    '<tbody id="ov-body">' + renderRows() + '</tbody></table></div>' +
    '<div class="chip-row" style="margin-top:10px"><button type="button" class="btn small ghost" id="ov-add">+ Add rule</button></div>';

  var bg = modal('Routine overlap rules', body, function (m) {
    var out = [];
    qa('#ov-body tr', m).forEach(function (tr, i) {
      var n = (q('.ov-name', tr) || {}).value || '';
      var c = (q('.ov-cls', tr) || {}).value || '';
      var s = (q('.ov-sub', tr) || {}).value || '';
      if (n.trim() || c.trim() || s.trim()) {
        out.push({ id: 'ov_' + i + '_' + Date.now(), name: n.trim(), classes: c.trim(), subjects: s.trim() });
      }
    });
    RtSaveOverlapRules(out);
    showToast('Overlap rules saved for session ' + RtCurSession() + '.');
  }, 'Save rules');

  function bindDel() {
    qa('.ov-del', bg).forEach(function (b) {
      b.onclick = function () {
        rules.splice(Number(b.dataset.idx), 1);
        q('#ov-body', bg).innerHTML = renderRows();
        bindDel();
      };
    });
  }
  bindDel();
  var addBtn = q('#ov-add', bg);
  if (addBtn) addBtn.onclick = function () {
    rules.push({ id: 'ov_new_' + Date.now(), name: '', classes: 'NINE, TEN', subjects: '' });
    q('#ov-body', bg).innerHTML = renderRows();
    bindDel();
  };
}

function RtOpenVersionsModal(L, liveRows, onDone) {
  var sess = RtCurSession();
  var versions = RtLoadVersions();
  var sessLive = (liveRows || []).filter(function (r) {
    return typeof rowMatchesSession === 'function' ? rowMatchesSession(r, sess) : true;
  });

  function vRowsHtml() {
    if (!versions.length) return '<tr><td colspan="4" class="muted" style="text-align:center;padding:12px">No saved versions yet. Click “Save live as new version” or import a CSV/JSON below.</td></tr>';
    return versions.slice().reverse().map(function (v) {
      var isPub = v.status === 'published';
      return '<tr>' +
        '<td><b>' + esc(v.name) + '</b><br><span class="muted" style="font-size:11px">' + esc(v.updated_at || '') + ' · ' + (v.rows || []).length + ' periods</span></td>' +
        '<td>' + chip(isPub ? 'Published' : 'Draft', isPub ? 'green' : 'amber') + '</td>' +
        '<td style="white-space:nowrap">' +
          (!isPub ? '<button type="button" class="btn small" data-vpub="' + esc(v.id) + '">Publish</button> ' : '') +
          '<button type="button" class="btn small ghost" data-vren="' + esc(v.id) + '">Rename</button> ' +
          '<button type="button" class="btn small ghost" data-vrest="' + esc(v.id) + '">Restore</button> ' +
          '<button type="button" class="btn small danger" data-vdel="' + esc(v.id) + '">Delete</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  var body = '<div class="chip-row" style="margin-bottom:10px">' +
      '<button type="button" class="btn small" id="rtv-new">+ Save live as new Draft</button>' +
      '<button type="button" class="btn small ghost" id="rtv-exp-csv">Export CSV</button>' +
      '<button type="button" class="btn small ghost" id="rtv-exp-json">Export JSON</button>' +
      '<button type="button" class="btn small ghost" id="rtv-smp-csv">Sample CSV</button>' +
      '<button type="button" class="btn small ghost" id="rtv-smp-json">Sample JSON</button>' +
    '</div>' +
    '<div style="border:1px solid var(--line);border-radius:8px;padding:10px;margin-bottom:12px;background:#f9fafb">' +
      '<b style="font-size:13px">Import Full School Routine (CSV or JSON)</b>' +
      '<div class="muted" style="font-size:12px;margin:2px 0 6px">Imports as a new <b>Draft</b> version first — review overlaps and click <b>Publish</b> when ready.</div>' +
      '<input type="file" id="rtv-import-file" accept=".csv,.json">' +
      '<div id="rtv-import-msg" style="font-size:12px;margin-top:6px"></div>' +
    '</div>' +
    '<div class="tablewrap"><table class="table" style="margin:0;font-size:13px">' +
      '<thead><tr><th>Version (Session ' + esc(sess) + ')</th><th>Status</th><th>Actions</th></tr></thead>' +
      '<tbody id="rtv-body">' + vRowsHtml() + '</tbody>' +
    '</table></div>';

  var bg = modal('Routine versions & Import/Export (Session ' + sess + ')', body, function () {}, 'Close');

  function refresh() {
    versions = RtLoadVersions();
    q('#rtv-body', bg).innerHTML = vRowsHtml();
    bindRowBtns();
  }
  function bindRowBtns() {
    qa('[data-vpub]', bg).forEach(function (b) {
      b.onclick = async function () {
        var id = b.dataset.vpub;
        var v = versions.find(function (x) { return x.id === id; });
        if (!v) return;
        var conflicts = RtFindOverlaps(v.rows || [], L);
        if (conflicts.length && !confirm('Found ' + conflicts.length + ' overlap(s) not covered by Overlap Rules:\n' + conflicts.slice(0, 6).join('\n') + '\n\nPublish anyway?')) return;
        versions.forEach(function (x) { x.status = (x.id === id) ? 'published' : 'draft'; });
        RtSaveVersions(versions);
        await RtApplyRowsToLive(v.rows || [], sess);
        showToast('Published "' + v.name + '" to session ' + sess + '!');
        refresh();
        if (onDone) onDone();
      };
    });
    qa('[data-vren]', bg).forEach(function (b) {
      b.onclick = function () {
        var v = versions.find(function (x) { return x.id === b.dataset.vren; });
        if (!v) return;
        var nn = prompt('Rename version:', v.name);
        if (nn && nn.trim()) {
          v.name = nn.trim();
          v.updated_at = ymd();
          RtSaveVersions(versions);
          refresh();
        }
      };
    });
    qa('[data-vrest]', bg).forEach(function (b) {
      b.onclick = async function () {
        var v = versions.find(function (x) { return x.id === b.dataset.vrest; });
        if (!v) return;
        if (!confirm('Restore "' + v.name + '" as the live published routine for session ' + sess + '?')) return;
        versions.forEach(function (x) { x.status = (x.id === v.id) ? 'published' : 'draft'; });
        RtSaveVersions(versions);
        await RtApplyRowsToLive(v.rows || [], sess);
        showToast('Restored "' + v.name + '".');
        refresh();
        if (onDone) onDone();
      };
    });
    qa('[data-vdel]', bg).forEach(function (b) {
      b.onclick = function () {
        if (!confirm('Delete this saved version? Live routine is not erased.')) return;
        versions = versions.filter(function (x) { return x.id !== b.dataset.vdel; });
        RtSaveVersions(versions);
        refresh();
      };
    });
  }
  bindRowBtns();

  q('#rtv-new', bg).onclick = function () {
    var name = prompt('New Draft version name:', 'Draft v' + (versions.length + 1) + ' (' + ymd() + ')');
    if (!name || !name.trim()) return;
    versions.push({
      id: 'rv_' + Date.now(),
      name: name.trim(),
      status: 'draft',
      session: sess,
      updated_at: ymd(),
      rows: RtRowsToObjects(sessLive, L).length ? sessLive.map(function (r) {
        return { class_id: r.class_id, day: r.day, period: r.period, subject_id: r.subject_id, teacher_id: r.teacher_id, start_time: r.start_time, end_time: r.end_time };
      }) : []
    });
    RtSaveVersions(versions);
    showToast('Saved new draft "' + name.trim() + '".');
    refresh();
  };

  q('#rtv-exp-csv', bg).onclick = function () {
    RtDownloadFile('routine-' + sess + '.csv', RtObjectsToCsv(RtRowsToObjects(sessLive, L)), 'text/csv;charset=utf-8');
  };
  q('#rtv-exp-json', bg).onclick = function () {
    RtDownloadFile('routine-' + sess + '.json', JSON.stringify(RtRowsToObjects(sessLive, L), null, 2), 'application/json');
  };
  var sampleObjs = [
    { class: 'NINE', section: 'Science', day: 'Sunday', period: 1, subject: 'Physics', teacher: 'Rubel Rana', start_time: '08:00', end_time: '08:40' },
    { class: 'TEN', section: 'Science', day: 'Sunday', period: 1, subject: 'Physics', teacher: 'Rubel Rana', start_time: '08:00', end_time: '08:40' },
    { class: 'EIGHT', section: 'A', day: 'Sunday', period: 2, subject: 'Club', teacher: 'Rubel Rana', start_time: '08:40', end_time: '09:20' }
  ];
  q('#rtv-smp-csv', bg).onclick = function () {
    RtDownloadFile('sample-routine.csv', RtObjectsToCsv(sampleObjs), 'text/csv;charset=utf-8');
  };
  q('#rtv-smp-json', bg).onclick = function () {
    RtDownloadFile('sample-routine.json', JSON.stringify(sampleObjs, null, 2), 'application/json');
  };

  q('#rtv-import-file', bg).onchange = function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f) return;
    var msgEl = q('#rtv-import-msg', bg);
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var raw = String(reader.result || '');
        var objs = /\.json$/i.test(f.name) ? JSON.parse(raw) : RtParseCsv(raw);
        if (!Array.isArray(objs) || !objs.length) throw new Error('File has no routine rows.');
        var res = RtResolveImportedRows(objs, L);
        if (!res.rows.length) throw new Error('Could not match any class names in your file. Check sample CSV/JSON.');
        var conflicts = RtFindOverlaps(res.rows, L);
        var ver = {
          id: 'rv_' + Date.now(),
          name: 'Imported: ' + f.name.replace(/\.(csv|json)$/i, ''),
          status: 'draft',
          session: sess,
          updated_at: ymd(),
          rows: res.rows
        };
        versions.push(ver);
        RtSaveVersions(versions);
        msgEl.innerHTML = '<span style="color:#0e7a4a"><b>Imported ' + res.rows.length + ' period(s) as Draft!</b>' +
          (res.skipped ? ' (' + res.skipped + ' unmatched row(s) skipped).' : '') +
          (conflicts.length ? '<br><span style="color:#b45309">⚠ ' + conflicts.length + ' overlap(s) outside rules detected.</span>' : ' No disallowed overlaps.') +
          ' Click <b>Publish</b> below to make it live.</span>';
        refresh();
      } catch (err) {
        msgEl.innerHTML = '<span style="color:#b91c1c"><b>Import failed:</b> ' + esc(err && err.message || err) + '</span>';
      }
    };
    reader.readAsText(f);
  };
}

/* ============================================================================
   ROUTINE SETUP (Periods, Break After Period, Break Minutes, Start/End Times)
   & INLINE SUBJECT + TEACHER DROPDOWN EDIT GRID
   ============================================================================ */

function RtSetupKey() { return 'ss_routine_setup_' + RtCurSession(); }

function RtDefaultTimes(periods, startTime, periodMin, breakAfter, breakMin, break2After, break2Min) {
  var parts = String(startTime || '08:00').split(':');
  var cur = (parseInt(parts[0], 10) || 8) * 60 + (parseInt(parts[1], 10) || 0);
  var out = {};
  for (var p = 1; p <= periods; p++) {
    out[p] = { start: RtFmt(cur), end: RtFmt(cur + periodMin) };
    cur += periodMin;
    if (breakAfter > 0 && p === breakAfter && breakMin > 0) {
      out.break1 = { start: RtFmt(cur), end: RtFmt(cur + breakMin), after: breakAfter, minutes: breakMin };
      cur += breakMin;
    }
    if (break2After > 0 && p === break2After && break2Min > 0) {
      out.break2 = { start: RtFmt(cur), end: RtFmt(cur + break2Min), after: break2After, minutes: break2Min };
      cur += break2Min;
    }
  }
  return out;
}

function RtLoadSetup() {
  try {
    var s = JSON.parse(localStorage.getItem(RtSetupKey()) || 'null');
    if (s && s.periods) {
      if (s.break2After === undefined) s.break2After = 0;
      if (s.break2Min === undefined) s.break2Min = 0;
      return s;
    }
  } catch (e) {}
  return {
    periods: 8,
    startTime: '08:00',
    periodMin: 40,
    breakAfter: 3,
    breakMin: 20,
    break2After: 6,
    break2Min: 15,
    times: RtDefaultTimes(8, '08:00', 40, 3, 20, 6, 15)
  };
}

function RtSaveSetup(obj) {
  try { localStorage.setItem(RtSetupKey(), JSON.stringify(obj)); } catch (e) {}
  try {
    if (typeof settingSet === 'function') settingSet(RtSetupKey(), JSON.stringify(obj));
  } catch (e) {}
}

function RtOpenSetupModal(L, allRows, onDone) {
  var st = RtLoadSetup();
  var times = Object.assign({}, st.times || RtDefaultTimes(st.periods, st.startTime, st.periodMin, st.breakAfter, st.breakMin, st.break2After, st.break2Min));

  function buildTimeTable(count, b1After, b1Min, b2After, b2Min) {
    var rowsHtml = '';
    for (var p = 1; p <= count; p++) {
      var t = times[p] || { start: '', end: '' };
      rowsHtml += '<tr data-p="' + p + '">' +
        '<td><b>Period ' + p + '</b></td>' +
        '<td><input type="time" class="rs-st" value="' + esc(t.start || '') + '"></td>' +
        '<td><input type="time" class="rs-en" value="' + esc(t.end || '') + '"></td>' +
      '</tr>';
      if (b1After > 0 && p === b1After && b1Min > 0) {
        var bt1 = times.break1 || times.break || {};
        rowsHtml += '<tr style="background:#fef3c7;font-weight:600">' +
          '<td colspan="3">☕ Break 1 after Period ' + p + ' (' + b1Min + ' min' +
          (bt1.start && bt1.end ? ': ' + esc(bt1.start) + ' – ' + esc(bt1.end) : '') + ')</td></tr>';
      }
      if (b2After > 0 && p === b2After && b2Min > 0) {
        var bt2 = times.break2 || {};
        rowsHtml += '<tr style="background:#dbeafe;font-weight:600">' +
          '<td colspan="3">☕ Break 2 after Period ' + p + ' (' + b2Min + ' min' +
          (bt2.start && bt2.end ? ': ' + esc(bt2.start) + ' – ' + esc(bt2.end) : '') + ')</td></tr>';
      }
    }
    return rowsHtml;
  }

  var body = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin-bottom:10px">' +
    '<div class="field" style="margin:0"><label>Week starts</label><select id="rs-wstart">' +
      RtDAYS.map(function (d) { return '<option value="' + esc(d) + '"' + ((st.weekStart || 'Sunday') === d ? ' selected' : '') + '>' + esc(d) + '</option>'; }).join('') +
    '</select></div>' +
    '<div class="field" style="margin:0"><label>Week ends</label><select id="rs-wend">' +
      RtDAYS.map(function (d) { return '<option value="' + esc(d) + '"' + ((st.weekEnd || 'Thursday') === d ? ' selected' : '') + '>' + esc(d) + '</option>'; }).join('') +
    '</select></div>' +
    '<div class="field" style="margin:0"><label>Total periods</label><input id="rs-periods" type="number" min="1" max="12" value="' + esc(st.periods) + '"></div>' +
    '<div class="field" style="margin:0"><label>1st period start</label><input id="rs-start" type="time" value="' + esc(st.startTime) + '"></div>' +
    '<div class="field" style="margin:0"><label>Period (min)</label><input id="rs-pmin" type="number" min="15" max="120" value="' + esc(st.periodMin) + '"></div>' +
  '</div>' +
  '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin-bottom:10px">' +
    '<div class="field" style="margin:0"><label>Break 1 after P#</label><input id="rs-bafter" type="number" min="0" max="12" value="' + esc(st.breakAfter) + '"></div>' +
    '<div class="field" style="margin:0"><label>Break 1 (min)</label><input id="rs-bmin" type="number" min="0" max="120" value="' + esc(st.breakMin) + '"></div>' +
    '<div class="field" style="margin:0"><label>Break 2 after P#</label><input id="rs-b2after" type="number" min="0" max="12" value="' + esc(st.break2After || 0) + '"></div>' +
    '<div class="field" style="margin:0"><label>Break 2 (min)</label><input id="rs-b2min" type="number" min="0" max="120" value="' + esc(st.break2Min || 0) + '"></div>' +
  '</div>' +
  '<div class="chip-row" style="margin-bottom:8px"><button type="button" class="btn small" id="rs-recalc">Auto-calculate times</button></div>' +
  '<div style="max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:8px">' +
    '<table class="table" style="margin:0;font-size:13px"><thead><tr><th>Period</th><th>Start</th><th>End</th></tr></thead>' +
    '<tbody id="rs-tbody">' + buildTimeTable(st.periods, st.breakAfter, st.breakMin, st.break2After || 0, st.break2Min || 0) + '</tbody></table>' +
  '</div>' +
  '<label style="display:flex;align-items:center;gap:6px;margin-top:10px;font-size:13px">' +
    '<input type="checkbox" id="rs-apply-all" checked> Also update start/end times on existing routine rows' +
  '</label>';

  var bg = modal('Routine setup (Session ' + RtCurSession() + ')', body, async function (m) {
    var periods = Math.max(1, Math.min(12, Number(q('#rs-periods', m).value) || 8));
    var startTime = q('#rs-start', m).value || '08:00';
    var periodMin = Number(q('#rs-pmin', m).value) || 40;
    var breakAfter = Number(q('#rs-bafter', m).value) || 0;
    var breakMin = Number(q('#rs-bmin', m).value) || 0;
    var break2After = Number(q('#rs-b2after', m).value) || 0;
    var break2Min = Number(q('#rs-b2min', m).value) || 0;
    var newTimes = {};
    qa('#rs-tbody tr[data-p]', m).forEach(function (tr) {
      var p = Number(tr.dataset.p);
      newTimes[p] = {
        start: (q('.rs-st', tr) || {}).value || '',
        end: (q('.rs-en', tr) || {}).value || ''
      };
    });
    if (breakAfter > 0 && breakMin > 0 && newTimes[breakAfter] && newTimes[breakAfter].end) {
      var bp = newTimes[breakAfter].end.split(':');
      var bm = (parseInt(bp[0], 10) || 0) * 60 + (parseInt(bp[1], 10) || 0);
      newTimes.break1 = { start: RtFmt(bm), end: RtFmt(bm + breakMin), after: breakAfter, minutes: breakMin };
    }
    if (break2After > 0 && break2Min > 0 && newTimes[break2After] && newTimes[break2After].end) {
      var bp2 = newTimes[break2After].end.split(':');
      var bm2 = (parseInt(bp2[0], 10) || 0) * 60 + (parseInt(bp2[1], 10) || 0);
      newTimes.break2 = { start: RtFmt(bm2), end: RtFmt(bm2 + break2Min), after: break2After, minutes: break2Min };
    }
    var obj = {
      weekStart: (q('#rs-wstart', m) || {}).value || 'Sunday',
      weekEnd: (q('#rs-wend', m) || {}).value || 'Thursday',
      periods: periods, startTime: startTime, periodMin: periodMin,
      breakAfter: breakAfter, breakMin: breakMin,
      break2After: break2After, break2Min: break2Min,
      times: newTimes
    };
    RtSaveSetup(obj);

    if (q('#rs-apply-all', m).checked) {
      var freshRows = allRows && allRows.length ? allRows : (await allCached('routine', { force: true }));
      for (var i = 0; i < freshRows.length; i++) {
        var r = freshRows[i];
        var t = newTimes[RtNum(r.period)];
        if (t && t.start && t.end && (r.start_time !== t.start || r.end_time !== t.end)) {
          await updateRow('routine', r.id, { start_time: t.start, end_time: t.end });
        }
      }
    }
    showToast('Routine setup saved for session ' + RtCurSession() + '.');
    if (onDone) onDone();
  }, 'Save setup');

  var recalc = q('#rs-recalc', bg);
  if (recalc) recalc.onclick = function () {
    var periods = Math.max(1, Math.min(12, Number(q('#rs-periods', bg).value) || 8));
    var startTime = q('#rs-start', bg).value || '08:00';
    var periodMin = Number(q('#rs-pmin', bg).value) || 40;
    var breakAfter = Number(q('#rs-bafter', bg).value) || 0;
    var breakMin = Number(q('#rs-bmin', bg).value) || 0;
    var break2After = Number(q('#rs-b2after', bg).value) || 0;
    var break2Min = Number(q('#rs-b2min', bg).value) || 0;
    times = RtDefaultTimes(periods, startTime, periodMin, breakAfter, breakMin, break2After, break2Min);
    q('#rs-tbody', bg).innerHTML = buildTimeTable(periods, breakAfter, breakMin, break2After, break2Min);
  };
}

function RtInlineEditGridHtml(rowsForCls, L, cls, N, setup) {
  var times = (setup && setup.times) || {};
  var brAfter = Number((setup && setup.breakAfter) || 0);
  var brMin = Number((setup && setup.breakMin) || 0);
  var br2After = Number((setup && setup.break2After) || 0);
  var br2Min = Number((setup && setup.break2Min) || 0);
  var subOpts = RtSubjectOptions(L, cls);
  var tchrOpts = RtTeacherOptions(L);

  var map = {};
  rowsForCls.forEach(function (r) { map[r.day + '_' + RtNum(r.period)] = r; });

  var head = '<tr><th style="min-width:86px">Day</th>';
  for (var p = 1; p <= N; p++) {
    var t = times[p] || {};
    head += '<th style="min-width:138px;text-align:center">P' + p +
      (t.start && t.end ? '<div class="muted" style="font-size:10px;font-weight:400">' + esc(t.start) + '–' + esc(t.end) + '</div>' : '') +
      '</th>';
    if (brAfter > 0 && p === brAfter && brMin > 0) {
      head += '<th style="background:#fef3c7;color:#92400e;min-width:52px;text-align:center">Break 1<div style="font-size:9.5px;font-weight:400">' + brMin + 'm</div></th>';
    }
    if (br2After > 0 && p === br2After && br2Min > 0) {
      head += '<th style="background:#dbeafe;color:#1e40af;min-width:52px;text-align:center">Break 2<div style="font-size:9.5px;font-weight:400">' + br2Min + 'm</div></th>';
    }
  }
  head += '</tr>';

  function optsHtml(list, curVal, addLabel) {
    var h = '<option value="">—</option>';
    list.forEach(function (o) {
      if (!o.value) return;
      h += '<option value="' + esc(o.value) + '"' + (String(o.value) === String(curVal || '') ? ' selected' : '') + '>' + esc(o.label) + '</option>';
    });
    if (addLabel) h += '<option value="__add__">' + esc(addLabel) + '</option>';
    return h;
  }

  var body = RtDAYS.map(function (d) {
    var tr = '<tr><td style="font-weight:700;background:#f8fafc">' + esc(d) + '</td>';
    for (var p = 1; p <= N; p++) {
      var r = map[d + '_' + p] || null;
      tr += '<td data-day="' + esc(d) + '" data-period="' + p + '" style="padding:4px;vertical-align:top">' +
        '<select class="rt-in-sub" style="width:100%;font-size:11.5px;padding:3px;margin-bottom:3px;border:1px solid var(--line);border-radius:4px">' +
          optsHtml(subOpts, r ? r.subject_id : '', '+ Add subject…') +
        '</select>' +
        '<select class="rt-in-tch" style="width:100%;font-size:11.5px;padding:3px;border:1px solid var(--line);border-radius:4px;color:#374151">' +
          optsHtml(tchrOpts, r ? r.teacher_id : '', '+ Add teacher…') +
        '</select>' +
      '</td>';
      if (brAfter > 0 && p === brAfter && brMin > 0) {
        tr += '<td style="background:#fffbeb;color:#b45309;text-align:center;font-size:10px;font-weight:700">☕1</td>';
      }
      if (br2After > 0 && p === br2After && br2Min > 0) {
        tr += '<td style="background:#eff6ff;color:#1d4ed8;text-align:center;font-size:10px;font-weight:700">☕2</td>';
      }
    }
    tr += '</tr>';
    return tr;
  }).join('');

  return '<table class="table rt-inline-grid" style="font-size:12px"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
}

function RtWireInlineGrid(holder, L, cls, allRows, rowsForCls, setup) {
  var times = (setup && setup.times) || {};
  qa('.rt-inline-grid td[data-day]', holder).forEach(function (td) {
    var day = td.dataset.day;
    var period = Number(td.dataset.period);
    var subSel = q('.rt-in-sub', td);
    var tchSel = q('.rt-in-tch', td);

    async function saveCell() {
      var sid = subSel.value || null;
      var tid = tchSel.value || null;
      if (sid === '__add__') {
        var sName = prompt('New subject name for this class:', '');
        if (!sName || !sName.trim()) { subSel.value = ''; return; }
        var newSub = await insertRow('subjects', { name: sName.trim(), class_id: cls });
        L.subjects.push(newSub); L.subjectById[newSub.id] = newSub;
        var opt = document.createElement('option'); opt.value = newSub.id; opt.textContent = newSub.name;
        subSel.insertBefore(opt, subSel.lastElementChild);
        subSel.value = newSub.id;
        sid = newSub.id;
      }
      if (tid === '__add__') {
        var tName = prompt('New teacher name:', '');
        if (!tName || !tName.trim()) { tchSel.value = ''; return; }
        var newT = await insertRow('teachers', { name: tName.trim() });
        L.teachers.push(newT); L.teacherById[newT.id] = newT;
        var topt = document.createElement('option'); topt.value = newT.id; topt.textContent = newT.name;
        tchSel.insertBefore(topt, tchSel.lastElementChild);
        tchSel.value = newT.id;
        tid = newT.id;
      }

      var existing = rowsForCls.find(function (r) { return r.day === day && RtNum(r.period) === period; });
      if (!sid && !tid) {
        if (existing) {
          await deleteRow('routine', existing.id);
          rowsForCls = rowsForCls.filter(function (x) { return x.id !== existing.id; });
          showToast('Cleared ' + day + ' P' + period + '.');
        }
        return;
      }

      /* Check overlap against other classes (respecting Overlap Rules) */
      if (tid) {
        var testRow = { class_id: cls, day: day, period: period, subject_id: sid, teacher_id: tid };
        var clash = allRows.find(function (o) {
          return o.class_id !== cls && o.teacher_id === tid && o.day === day && RtNum(o.period) === period &&
            !RtIsAllowedOverlap(testRow, o, L);
        });
        if (clash) {
          var tLabel = (L.teacherById[tid] || {}).name || 'Teacher';
          var cLabel = clsName(L.classById[clash.class_id]) || 'another class';
          if (!confirm('Overlap warning: ' + tLabel + ' is already teaching ' + cLabel + ' on ' + day + ' P' + period + '.\nAllow anyway?')) {
            tchSel.value = existing ? (existing.teacher_id || '') : '';
            return;
          }
        }
      }

      var tSlot = times[period] || {};
      var patch = { subject_id: sid, teacher_id: tid, start_time: tSlot.start || '', end_time: tSlot.end || '' };
      if (existing) {
        await updateRow('routine', existing.id, patch);
        Object.assign(existing, patch);
      } else {
        var created = await insertRow('routine', Object.assign({ class_id: cls, day: day, period: period }, patch));
        rowsForCls.push(created);
        allRows.push(created);
      }
      td.style.background = '#ecfdf5';
      setTimeout(function () { td.style.background = ''; }, 500);
    }

    if (subSel) subSel.onchange = function () { guard(saveCell); };
    if (tchSel) tchSel.onchange = function () { guard(saveCell); };
  });
}

/* ---- Personal Routine: Add single period & Easy JSON Import ---- */
function RtOpenMyPeriodModal(L, me, onDone) {
  var classes = RtSortedClasses(L);
  if (!classes.length) { showToast('No classes yet.', 'warning'); return; }
  var setup = RtLoadSetup();
  var times = (setup && setup.times) || {};
  var body = '<div class="field"><label>Class &amp; Section</label>' +
    selectHtml('mp-cls', classes.map(function (c) { return { value: c.id, label: clsName(c) }; }), classes[0].id) + '</div>' +
    '<div class="field"><label>Subject</label>' +
    selectHtml('mp-sub', RtSubjectOptions(L, classes[0].id), '') + '</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
      '<div class="field"><label>Day</label>' + selectHtml('mp-day', RtDAYS.map(function (d) { return { value: d, label: d }; }), RtDAYS[0]) + '</div>' +
      '<div class="field"><label>Period (1–12)</label><input name="mp-per" type="number" min="1" max="12" value="1"></div>' +
    '</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
      '<div class="field"><label>Start</label><input name="mp-st" type="time" value="' + esc((times[1] || {}).start || '08:00') + '"></div>' +
      '<div class="field"><label>End</label><input name="mp-en" type="time" value="' + esc((times[1] || {}).end || '08:40') + '"></div>' +
    '</div>';
  var bg = modal('Add my period (' + me.name + ')', body, async function (m) {
    var cid = q('[name="mp-cls"]', m).value;
    var sid = q('[name="mp-sub"]', m).value || null;
    var day = q('[name="mp-day"]', m).value;
    var per = Number(q('[name="mp-per"]', m).value) || 1;
    var st = q('[name="mp-st"]', m).value;
    var en = q('[name="mp-en"]', m).value;
    await insertRow('routine', { class_id: cid, subject_id: sid, teacher_id: me.id, day: day, period: per, start_time: st, end_time: en });
    showToast('Added ' + day + ' P' + per + ' to your routine.');
    if (onDone) onDone();
  }, 'Save period');

  var cSel = q('[name="mp-cls"]', bg);
  var sSel = q('[name="mp-sub"]', bg);
  if (cSel && sSel) cSel.onchange = function () {
    sSel.innerHTML = RtOptionsHtml(RtSubjectOptions(L, this.value), '');
  };
  var pInp = q('[name="mp-per"]', bg);
  if (pInp) pInp.onchange = function () {
    var t = times[Number(this.value) || 1];
    if (t) {
      if (q('[name="mp-st"]', bg)) q('[name="mp-st"]', bg).value = t.start || '';
      if (q('[name="mp-en"]', bg)) q('[name="mp-en"]', bg).value = t.end || '';
    }
  };
}

function RtOpenMyJsonImportModal(L, me, onDone) {
  var sample = JSON.stringify([
    { class: 'EIGHT', section: 'Prime', day: 'Sunday', period: 1, subject: 'Mathematics' },
    { class: 'NINE', section: 'Science', day: 'Monday', period: 2, subject: 'Higher Mathematics' }
  ], null, 2);
  var body = '<p class="muted" style="margin-top:0;font-size:13px">Upload a <b>.json</b> file or paste JSON below to import <b>only your own periods</b> (' + esc(me.name) + ').</p>' +
    '<div class="chip-row" style="margin-bottom:8px">' +
      '<button type="button" class="btn small ghost" id="my-smp-json">Download sample JSON</button>' +
    '</div>' +
    '<div class="field"><label>Choose JSON file</label><input type="file" id="my-json-file" accept=".json"></div>' +
    '<div class="field"><label>Or paste JSON array</label><textarea id="my-json-txt" rows="6" placeholder=\'' + esc(sample) + '\'></textarea></div>' +
    '<label style="display:flex;align-items:center;gap:6px;font-size:12.5px"><input type="checkbox" id="my-json-rep"> Replace my existing periods before importing</label>';

  var bg = modal('Import My Routine (JSON)', body, async function (m) {
    var raw = q('#my-json-txt', m).value.trim();
    if (!raw) throw new Error('Upload a JSON file or paste JSON first.');
    var objs = JSON.parse(raw);
    if (!Array.isArray(objs) || !objs.length) throw new Error('JSON must be a non-empty array.');
    objs.forEach(function (o) { o.teacher = me.name; });
    var res = RtResolveImportedRows(objs, L);
    if (res.errors && res.errors.length) {
      throw new Error('Import cancelled — nothing was saved:\n' + res.errors.slice(0, 6).join('\n') +
        (res.errors.length > 6 ? '\n...and ' + (res.errors.length - 6) + ' more.' : ''));
    }
    if (!res.rows.length) throw new Error('Could not match any class/section in your JSON.');
    if (q('#my-json-rep', m).checked) {
      await deleteWhere('routine', function (r) { return r.teacher_id === me.id; });
    }
    var clean = res.rows.map(function (r) {
      return {
        class_id: r.class_id, day: r.day, period: Number(r.period) || 1,
        subject_id: r.subject_id || null, teacher_id: me.id,
        start_time: r.start_time || '', end_time: r.end_time || ''
      };
    });
    if (typeof insertMany === 'function') await insertMany('routine', clean);
    else for (var i = 0; i < clean.length; i++) await insertRow('routine', clean[i]);
    showToast('Imported ' + clean.length + ' period(s)' + (res.skipped ? ' (' + res.skipped + ' skipped)' : '') + '.');
    if (onDone) onDone();
  }, 'Import');

  q('#my-smp-json', bg).onclick = function () { RtDownloadFile('my-routine-sample.json', sample, 'application/json'); };
  q('#my-json-file', bg).onchange = function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () { q('#my-json-txt', bg).value = String(rd.result || ''); };
    rd.readAsText(f);
  };
}
