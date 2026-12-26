/* js/screens/freeteachers.js — Smart School — Free Teachers (invigilator free list).
   "free teacher need like invigilator free list": when he assigns exam invigilators he
   needs to know instantly who has no class at a given day + period.
   Everything is derived from the routine rows through js/data.js; markup comes from
   js/ui.js helpers. Routine grid conventions (RtDAYS / RtNum / RtOptionsHtml) are reused,
   but always behind a typeof guard so this file cannot break if it loads first.
   Route: freeteachers — state (day, period) lives in the hash so Back / reload keep it.
   Every top-level identifier in this file is prefixed with "Ft". */

screen('freeteachers', { title: 'Free Teachers', render: renderFreeTeachers });

/* ---- constants ---- */
var FtCAP = 60;            /* availability grid renders at most this many rows */
var FtWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/* ---- small pure helpers ---- */
function FtNum(v) { return Number(v) || 0; }

/* the routine module's day order, with a local copy as backup */
function FtDays() { return (typeof RtDAYS !== 'undefined' && RtDAYS.length) ? RtDAYS : FtWeek; }

/* <option> list: reuse routine.js's builder when it is loaded */
function FtOptionsHtml(options, value) {
  if (typeof RtOptionsHtml === 'function') return RtOptionsHtml(options, value);
  return options.map(function (o) {
    return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(value || '') ? ' selected' : '') + '>' + esc(o.label) + '</option>';
  }).join('');
}

/* capital-word class label, e.g. 'EIGHT (Prime)'. clsName() lives in js/data.js and
   may not be loaded yet, so fall back to name (section) instead of crashing. */
function ftCls(c) { return (typeof clsName === 'function') ? clsName(c) : String((c && c.name) || '') + (c && c.section ? ' (' + c.section + ')' : ''); }

/* the staff he can actually assign: status not 'Inactive', alphabetically */
function FtActiveTeachers(teachers) {
  return (teachers || []).filter(function (t) { return t && t.id && t.status !== 'Inactive'; })
    .sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
}

/* the school's period clock, read out of the routine rows themselves — for each
   period number the most often used start_time–end_time pair. Nothing hardcoded. */
function FtClock(rows) {
  var votes = {}, n = 0;
  (rows || []).forEach(function (r) {
    var p = FtNum(r.period);
    if (p < 1) return;
    if (p > n) n = p;
    if (!r.start_time || !r.end_time) return;
    var bucket = votes[p] || (votes[p] = {});
    var k = r.start_time + '-' + r.end_time;
    bucket[k] = (bucket[k] || 0) + 1;
  });
  var times = {};
  Object.keys(votes).forEach(function (p) {
    var best = '', bestN = 0;
    Object.keys(votes[p]).forEach(function (k) {
      if (votes[p][k] > bestN) { bestN = votes[p][k]; best = k; }
    });
    if (best) times[p] = best;
  });
  return { times: times, n: n };
}

/* the period running right now, but only when the chosen day really is today */
function FtNowPeriod(clock, day, todayDay, nowHM) {
  if (day !== todayDay) return 0;
  var keys = Object.keys(clock.times);
  for (var i = 0; i < keys.length; i++) {
    var parts = clock.times[keys[i]].split('-');
    if (parts.length !== 2) continue;
    if (nowHM >= parts[0] && nowHM < parts[1]) return FtNum(keys[i]);
  }
  return 0;
}

/* 'P3 · 09:20-10:00' for the period dropdown and card titles */
function FtPeriodLabel(p, clock) {
  return 'P' + p + (clock.times[p] ? ' · ' + clock.times[p] : '');
}

/* which classes a teacher is taking in one grid cell */
function FtCellHtml(cellRows, L) {
  var labels = {}, subs = {};
  cellRows.forEach(function (r) {
    var c = L.classById[r.class_id];
    labels[c ? ftCls(c) : ((L.subjectById[r.subject_id] || {}).name || 'busy')] = 1;
    var s = (L.subjectById[r.subject_id] || {}).name;
    if (s) subs[s] = 1;
  });
  var out = '<span class="ft-cell-cls">' + esc(Object.keys(labels).join(' / ')) + '</span>';
  var sk = Object.keys(subs);
  if (sk.length) out += '<span class="ft-cell-sub">' + esc(sk.slice(0, 2).join(', ')) + (sk.length > 2 ? ' +' + (sk.length - 2) : '') + '</span>';
  return out;
}

/* names + subject for the free list, as compact chips */
function FtChipsHtml(list) {
  if (!list.length) return '';
  return '<div class="ft-free-list">' + list.map(function (t) {
    return chip(t.name + (t.subject ? ' · ' + t.subject : ''), 'green');
  }).join('') + '</div>';
}

/* clipboard with a fallback: opening index.html from disk can leave
   navigator.clipboard unavailable, and a silent failure would be useless here. */
function FtCopyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise(function (resolve, reject) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) resolve();
      else reject(new Error('The browser refused to copy.'));
    } catch (e) { reject(e); }
  });
}

/* ============================ Free Teachers ============================ */

async function renderFreeTeachers(holder, params) {
  params = params || {};
  var L = await lookups();
  var rows = await allCached('routine');
  var today = ymd(), todayDay = dayName(today), nowHM = hhmm();

  var day = FtDays().indexOf(params.day) >= 0 ? params.day : todayDay;
  var clock = FtClock(rows);
  var n = clock.n;
  var period = FtNum(params.period);
  if (period < 1 || period > n) period = FtNowPeriod(clock, day, todayDay, nowHM) || 1;
  if (n < 1) period = 1;

  var me = await meTeacher();
  var active = FtActiveTeachers(L.teachers);

  var html = page('Free Teachers',
    (me ? me.name + ' · ' : '') + day + ' ' + FtPeriodLabel(period, clock) +
    (day === todayDay ? ' (today · ' + today + ')' : ''),
    '<button class="btn ghost" data-duty>Open invigilator duty</button>');

  /* ---- filter bar: day + period, state kept in the hash ---- */
  var dayOpts = FtDays().map(function (d) { return { value: d, label: d + (d === todayDay ? ' · today' : '') }; });
  var perOpts = [];
  for (var p = 1; p <= n; p++) perOpts.push({ value: p, label: FtPeriodLabel(p, clock) });
  if (!perOpts.length) perOpts.push({ value: 1, label: 'P1' });
  html += filterBar(
    '<label>Day</label><select id="ft-day">' + FtOptionsHtml(dayOpts, day) + '</select>' +
    '<label>Period</label><select id="ft-period">' + FtOptionsHtml(perOpts, period) + '</select>');

  /* ---- no routine at all: say so, do not call the whole staff free ---- */
  if (!rows.length) {
    html += card('Free at ' + day, emptyState('There is no school routine yet, so nobody can be marked free or busy. ' +
      'Fill the routine under Academics → Edit Routine first.'));
    holder.innerHTML = '<div class="ft-page">' + html + '</div>';
    FtWire(holder, day, period);
    return;
  }

  /* ---- the chosen day ---- */
  var dayRows = rows.filter(function (r) { return r.day === day; });
  var maxPeriodDay = 0;
  dayRows.forEach(function (r) { if (FtNum(r.period) > maxPeriodDay) maxPeriodDay = FtNum(r.period); });
  if (!dayRows.length) {
    html += card('Free at ' + day + ' · period ' + period, emptyState(
      'No periods are scheduled for ' + day + ' at all — the school has no classes that day, ' +
      'so "free" means nothing here. This is not the same as everyone being free. ' +
      'If ' + day + ' should be a working day, set it under Academics → Edit Routine.'));
    html += card('My free periods', FtMeHtml(me, [], clock, day, 0, true));
    holder.innerHTML = '<div class="ft-page">' + html + '</div>';
    FtWire(holder, day, period);
    return;
  }
  if (maxPeriodDay < 1) {
    html += card('Free at ' + day + ' · period ' + period, emptyState(
      dayRows.length + ' routine row(s) exist for ' + day + ', but none of them has a period number, ' +
      'so nobody can be placed as free or busy. Open Academics → Edit Routine and number that day 1, 2, 3…'));
    html += card('My free periods', FtMeHtml(me, [], clock, day, 0, true));
    holder.innerHTML = '<div class="ft-page">' + html + '</div>';
    FtWire(holder, day, period);
    return;
  }
  /* only the periods that actually run on this day get a column — otherwise a
     teacher would look "free" in a period the school does not have that day */
  var cols = Math.min(n, maxPeriodDay);

  /* index that day's rows by teacher; routine rows naming a teacher who is not in the
     teachers table are skipped, and he is told how many. */
  var teacherById = {};
  L.teachers.forEach(function (t) { if (t && t.id) teacherById[t.id] = t; });
  var byTeacher = {}, unknown = 0;
  dayRows.forEach(function (r) {
    if (!r.teacher_id) return;
    if (!teacherById[r.teacher_id]) { unknown++; return; }
    (byTeacher[r.teacher_id] || (byTeacher[r.teacher_id] = [])).push(r);
  });

  var grid = active.map(function (t) {
    var mine = byTeacher[t.id] || [];
    var cells = {}, busyCount = 0;
    mine.forEach(function (r) {
      var p2 = FtNum(r.period);
      if (p2 < 1 || p2 > cols) return;
      (cells[p2] || (cells[p2] = [])).push(r);
    });
    for (var p3 = 1; p3 <= cols; p3++) { if (cells[p3]) busyCount++; }
    return { id: t.id, name: t.name, subject: t.subject || '', cells: cells,
      busy: !!cells[period], busyCount: busyCount, freeAll: busyCount === 0 };
  });

  var freeNow = grid.filter(function (g) { return !g.busy; });
  var busyNow = grid.filter(function (g) { return g.busy; });
  var freeAllDay = grid.filter(function (g) { return g.freeAll; });
  var periodRows = dayRows.filter(function (r) { return FtNum(r.period) === period; }).length;
  var periodUsed = dayRows.filter(function (r) { return FtNum(r.period) === period && teacherById[r.teacher_id]; }).length;

  /* ---- 1. headline: who is free in this period ---- */
  var head = '';
  if (period > maxPeriodDay) {
    head += '<div class="ft-note">Period ' + period + ' has no class on ' + day +
      ' (that day runs up to period ' + maxPeriodDay + '), so the whole staff is free then.</div>';
  } else if (!periodUsed && periodRows) {
    head += '<div class="ft-note">' + periodRows + ' class(es) run in period ' + period + ' on ' + day +
      ', but none of those routine rows names a teacher from your staff list, so every teacher' +
      ' below only looks free. Fill the teacher column under Academics → Edit Routine.</div>';
  }
  head += '<div class="stats">' +
    statTile(freeNow.length, 'free · ' + FtPeriodLabel(period, clock), 'green') +
    statTile(busyNow.length, 'busy · ' + FtPeriodLabel(period, clock), 'amber') +
    statTile(active.length, 'teachers on staff', '') +
    '</div>';
  head += freeNow.length ? FtChipsHtml(freeNow.map(function (g) { return { name: g.name, subject: g.subject }; }))
    : emptyState('Every teacher on staff has a class in this period — nobody is free.');
  head += '<div class="ft-actions">' +
    '<button class="btn" data-clip>Copy free teacher names</button>' +
    '<button class="btn ghost" data-duty>Open invigilator duty</button>' +
    '</div><p id="ft-clip-msg" class="ft-clip"></p>';
  if (unknown) head += '<p class="muted ft-skipped">' + unknown + ' routine row(s) name a teacher who is not in your ' +
    'teachers list, so they were skipped.</p>';
  if (busyNow.length) {
    var busyParts = busyNow.map(function (g) {
      var labels = {};
      (g.cells[period] || []).forEach(function (r) {
        var c = L.classById[r.class_id];
        labels[c ? ftCls(c) : ((L.subjectById[r.subject_id] || {}).name || 'a class')] = 1;
      });
      return g.name + ' → ' + Object.keys(labels).join(' / ');
    });
    head += '<p class="muted ft-taken">Busy now: ' + esc(busyParts.join(', ')) + '</p>';
  }
  html += card('Free at ' + day + ' · ' + FtPeriodLabel(period, clock), head);

  /* ---- 2. free for the whole day ---- */
  var whole = '<div class="stats">' +
    statTile(freeAllDay.length, 'with zero periods on ' + day, 'green') +
    statTile(grid.length - freeAllDay.length, 'teaching at least one period', 'blue') +
    '</div>';
  whole += freeAllDay.length ? FtChipsHtml(freeAllDay.map(function (g) { return { name: g.name, subject: g.subject }; }))
    : emptyState('Every teacher on staff takes at least one period on ' + day + '.');
  html += card('Free for the whole ' + day, whole);

  /* ---- 3. availability grid: one row per teacher, one column per period ---- */
  grid.sort(function (a, b) {
    return ((a.busy ? 1 : 0) - (b.busy ? 1 : 0)) || String(a.name).localeCompare(String(b.name));
  });
  var toolbar = '<div class="ft-toolbar">' +
    '<div class="ft-search"><label>Narrow by teacher or subject</label><input id="ft-filter" type="text" placeholder="start typing a name…"></div>' +
    '<label class="ft-toggle"><input type="checkbox" id="ft-only-free"> Show only fully free</label>' +
    '</div>';
  var thead = '<tr><th class="ft-corner">Teacher</th>';
  for (var p4 = 1; p4 <= cols; p4++) {
    thead += '<th class="ft-per' + (p4 === period ? ' ft-col-sel' : '') + '">' + p4 +
      (clock.times[p4] ? '<span class="ft-per-time">' + esc(clock.times[p4]) + '</span>' : '') + '</th>';
  }
  thead += '</tr>';
  var body = toolbar + '<div class="ft-scroll"><table class="table ft-grid">' + thead +
    '<tbody id="ft-grid-body"></tbody></table></div>' +
    '<p id="ft-grid-note" class="muted ft-grid-note"></p>';
  html += card('Availability grid · ' + day, body);

  /* ---- 4. my own free periods ---- */
  html += card('My free periods', FtMeHtml(me, dayRows, clock, day, cols, false));

  holder.innerHTML = '<div class="ft-page">' + html + '</div>';

  /* ---- wiring: only ever to nodes inside this fresh holder ---- */
  FtWire(holder, day, period);

  var body2 = q('#ft-grid-body', holder);
  var note = q('#ft-grid-note', holder);

  function FtRowHtml(g) {
    var tds = '<td class="ft-name"><b>' + esc(g.name) + '</b>' +
      (g.subject ? '<span class="ft-subj">' + esc(g.subject) + '</span>' : '') + '</td>';
    for (var i = 1; i <= cols; i++) {
      var extra = i === period ? ' ft-col-sel' : '';
      if (g.cells[i]) tds += '<td class="ft-busy' + extra + '">' + FtCellHtml(g.cells[i], L) + '</td>';
      else tds += '<td class="ft-free' + extra + '">' + chip('✓ free', 'green') + '</td>';
    }
    return '<tr class="' + (g.busy ? 'ft-r-busy' : 'ft-r-free') + '">' + tds + '</tr>';
  }

  function FtPaintBody() {
    if (!body2) return;
    var term = ((q('#ft-filter', holder) || {}).value || '').trim().toLowerCase();
    var onlyFree = !!(q('#ft-only-free', holder) || {}).checked;
    var list = grid.filter(function (g) {
      if (onlyFree && !g.freeAll) return false;
      if (!term) return true;
      return String(g.name || '').toLowerCase().indexOf(term) >= 0 ||
        String(g.subject || '').toLowerCase().indexOf(term) >= 0;
    });
    var shown = list.slice(0, FtCAP);
    body2.innerHTML = shown.length ? shown.map(FtRowHtml).join('')
      : '<tr><td class="ft-nomatch" colspan="' + (cols + 1) + '">No teacher matches that text.</td></tr>';
    if (note) {
      note.textContent = list.length > FtCAP
        ? 'Showing ' + FtCAP + ' of ' + list.length + ' — type to narrow.'
        : 'Showing all ' + list.length + ' teacher' + (list.length === 1 ? '' : 's') +
          (term ? ' matching "' + term + '"' : '') + '.';
    }
  }

  FtPaintBody();

  var filter = q('#ft-filter', holder);
  if (filter) filter.oninput = FtPaintBody;
  var toggle = q('#ft-only-free', holder);
  if (toggle) toggle.onchange = FtPaintBody;

  var clipBtn = q('[data-clip]', holder);
  if (clipBtn) clipBtn.onclick = function () {
    var msg = q('#ft-clip-msg', holder);
    var names = freeNow.map(function (g) { return g.name; }).sort(function (a, b) { return String(a).localeCompare(String(b)); });
    if (!names.length) {
      if (msg) { msg.className = 'ft-clip err'; msg.textContent = 'Nobody is free in this period, so there is nothing to copy.'; }
      return;
    }
    FtCopyText(names.join('\n')).then(function () {
      if (msg) { msg.className = 'ft-clip ok'; msg.textContent = 'Copied ' + names.length + ' free teacher name(s) to the clipboard.'; }
    }, function (e) {
      if (msg) { msg.className = 'ft-clip err'; msg.textContent = 'Could not copy: ' + (e && e.message || e) + ' — select the names below and copy them by hand.'; }
    });
  };
}

/* ---- "My free periods" card for the owner of this app ---- */
function FtMeHtml(me, dayRows, clock, day, n, nothingScheduled) {
  if (!me) {
    return '<p class="muted">Your teacher profile is not set yet — pick yourself in Tools &amp; Admin → Settings.</p>';
  }
  if (nothingScheduled) {
    return '<p class="muted">Nothing is scheduled for ' + esc(day) + ', so you have no periods and none to spare. ' +
      'Set that day under Academics → Edit Routine.</p>';
  }
  var mine = dayRows.filter(function (r) { return r.teacher_id === me.id; });
  var busy = {};
  mine.forEach(function (r) { var p = FtNum(r.period); if (p >= 1 && p <= n) busy[p] = 1; });
  var free = [];
  for (var p = 1; p <= n; p++) { if (!busy[p]) free.push(p); }
  var out = '<div class="stats">' +
    statTile(mine.length, 'your periods · ' + day, 'blue') +
    statTile(free.length, 'free periods · ' + day, 'green') +
    '</div>';
  out += free.length
    ? '<div class="ft-free-list">' + free.map(function (p) { return chip('P' + p + (clock.times[p] ? ' · ' + clock.times[p] : ''), 'green'); }).join('') + '</div>'
    : emptyState('You teach every period of ' + day + ' — no free slot to take duty in.');
  if (mine.length) {
    out += '<p class="muted ft-taken">Your periods: ' + esc(Object.keys(busy).map(function (p) { return 'P' + p; }).join(', ') || '—') + '</p>';
  }
  return out;
}

/* ---- day / period selects and the duty shortcut (shared by every exit path) ---- */
function FtWire(holder, day, period) {
  var daySel = q('#ft-day', holder);
  if (daySel) daySel.onchange = function () { go('freeteachers', { day: daySel.value, period: period }); };
  var perSel = q('#ft-period', holder);
  if (perSel) perSel.onchange = function () { go('freeteachers', { day: day, period: FtNum(perSel.value) }); };
  qa('[data-duty]', holder).forEach(function (b) { b.onclick = function () { go('duty', {}); }; });
}

/* Registered screen keys in this file: freeteachers */
