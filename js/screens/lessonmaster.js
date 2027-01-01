/* Smart School — Global Academic Calendar + Master Lesson Plan + Section Scheduler
   1) Academic Calendar (SL, Event, From Date, To Date, Off-day?, Import JSON)
   2) Master Lesson Plan (2-tab modal:
      - Tab 1: Setup Chapter Master Plan (Import JSON, Sample JSON, Add/Edit/Delete days, Pull)
      - Tab 2: Setup Days to Sections (Select-all checkboxes, Start Date per section,
               Apply & Schedule via Routine + Calendar, Clear Selected Sections))
   3) Push / Shift a lesson day +1 class with a reason note (shifts all subsequent days)
   Persisted per active session in localStorage + Supabase settings backup. */

function lmCurSession() {
  var s = typeof getSession === 'function' ? getSession() : String(new Date().getFullYear());
  return (!s || s === 'all') ? String(new Date().getFullYear()) : String(s);
}
function lmKey(name) { return 'ss_' + name + '_' + lmCurSession(); }
function lmLoad(name, fallback) {
  try {
    var v = JSON.parse(localStorage.getItem(lmKey(name)) || 'null');
    return v !== null ? v : fallback;
  } catch (e) { return fallback; }
}
function lmSave(name, val) {
  try { localStorage.setItem(lmKey(name), JSON.stringify(val)); } catch (e) {}
  try { if (typeof settingSet === 'function') settingSet(lmKey(name), JSON.stringify(val)); } catch (e) {}
}
async function lmLoadAsync(name, fallback) {
  try {
    if (typeof settingGet === 'function') {
      var raw = await settingGet(lmKey(name));
      if (raw) {
        var parsed = JSON.parse(raw);
        try { localStorage.setItem(lmKey(name), raw); } catch (e) {}
        return parsed;
      }
    }
  } catch (e) {}
  return lmLoad(name, fallback);
}

screen('calendar', { title: 'Academic Calendar', render: renderAcademicCalendarScreen });

async function renderAcademicCalendarScreen(holder) {
  var list = await lmLoadAsync('acad_calendar', []);
  if (!Array.isArray(list)) list = [];
  var sess = lmCurSession();
  var offCount = list.filter(function (x) { return x.off !== false; }).length;
  var evCount = list.length - offCount;

  var html = page('Academic Calendar', 'Session ' + sess + ' · Events, holidays & off-days (auto-skipped by Lesson Plans)',
    '<button class="btn" data-act="cal-add">+ Add event</button> ' +
    '<button class="btn ghost" data-act="cal-import">Import JSON</button> ' +
    '<button class="btn ghost" data-act="cal-print">Print</button> ' +
    (list.length ? '<button class="btn danger" data-act="cal-clear">Clear all</button>' : ''));

  html += '<div class="stats" style="margin-bottom:12px">' +
    statTile(list.length, 'Total entries', 'blue') +
    statTile(offCount, 'Off-days', 'red') +
    statTile(evCount, 'Events', 'green') +
  '</div>';

  if (!list.length) {
    html += card('Academic Calendar', emptyState('No academic calendar events or off-days for Session ' + sess + ' yet. Click “+ Add event” or “Import JSON”.'));
  } else {
    var rowsHtml = list.map(function (ev, idx) {
      var from = ev.from || ev.date || '';
      var to = ev.to || from;
      return '<tr>' +
        '<td style="text-align:center">' + (idx + 1) + '</td>' +
        '<td><b>' + esc(ev.title || '') + '</b></td>' +
        '<td>' + esc(from) + (from ? ' <span class="muted" style="font-size:11px">(' + esc(dayName(from).slice(0, 3)) + ')</span>' : '') + '</td>' +
        '<td>' + esc(to) + (to ? ' <span class="muted" style="font-size:11px">(' + esc(dayName(to).slice(0, 3)) + ')</span>' : '') + '</td>' +
        '<td style="text-align:center">' + (ev.off !== false ? chip('Off-day', 'red') : chip('Event', 'blue')) + '</td>' +
        '<td style="white-space:nowrap;text-align:right">' +
          '<button type="button" class="btn small ghost" data-cal-edit="' + idx + '">Edit</button> ' +
          '<button type="button" class="btn small danger" data-cal-del="' + idx + '">Delete</button>' +
        '</td>' +
      '</tr>';
    }).join('');
    html += card('Calendar Entries (' + list.length + ')',
      '<div class="tablewrap"><table class="table" style="font-size:13px">' +
        '<thead><tr><th style="width:44px;text-align:center">SL</th><th>Event / Holiday</th><th>From</th><th>To</th><th style="text-align:center">Type</th><th></th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table></div>');
  }

  holder.innerHTML = html;

  function openCalItemModal(idx) {
    var isEdit = idx >= 0;
    var ev = isEdit ? list[idx] : { title: '', from: ymd(), to: ymd(), off: true };
    var body = '<div class="field"><label>Event / Holiday name *</label><input name="ci-title" type="text" value="' + esc(ev.title || '') + '" placeholder="e.g. Eid Vacation"></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
        '<div class="field"><label>From date *</label><input name="ci-from" type="date" value="' + esc(ev.from || ev.date || ymd()) + '"></div>' +
        '<div class="field"><label>To date</label><input name="ci-to" type="date" value="' + esc(ev.to || ev.from || ev.date || ymd()) + '"></div>' +
      '</div>' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:13px;margin-top:6px"><input type="checkbox" name="ci-off"' + (ev.off !== false ? ' checked' : '') + '> Off-day (skip in Lesson Plans)</label>';
    modal(isEdit ? 'Edit Calendar Event' : 'Add Calendar Event', body, async function (bg) {
      var title = q('[name="ci-title"]', bg).value.trim();
      var from = q('[name="ci-from"]', bg).value;
      var to = q('[name="ci-to"]', bg).value || from;
      var off = q('[name="ci-off"]', bg).checked;
      if (!title || !from) throw new Error('Enter event name and start date.');
      if (to < from) to = from;
      var item = { sl: isEdit ? (idx + 1) : (list.length + 1), title: title, from: from, to: to, off: off };
      if (isEdit) list[idx] = item; else list.push(item);
      acadCalSave(list);
      showToast(isEdit ? 'Event updated.' : 'Event added.');
      await renderAcademicCalendarScreen(holder);
    }, isEdit ? 'Save' : 'Add');
  }

  var addBtn = q('[data-act="cal-add"]', holder);
  if (addBtn) addBtn.onclick = function () { openCalItemModal(-1); };

  qa('[data-cal-edit]', holder).forEach(function (b) {
    b.onclick = function () { openCalItemModal(Number(b.dataset.calEdit)); };
  });
  qa('[data-cal-del]', holder).forEach(function (b) {
    b.onclick = function () {
      var i = Number(b.dataset.calDel);
      confirmBox('Delete "' + (list[i] && list[i].title || 'this event') + '"?', async function () {
        list.splice(i, 1);
        acadCalSave(list);
        showToast('Event deleted.');
        await renderAcademicCalendarScreen(holder);
      });
    };
  });

  var clrBtn = q('[data-act="cal-clear"]', holder);
  if (clrBtn) clrBtn.onclick = function () {
    confirmBox('Clear ALL ' + list.length + ' calendar entries for Session ' + sess + '?', async function () {
      list = [];
      acadCalSave(list);
      showToast('Academic Calendar cleared.');
      await renderAcademicCalendarScreen(holder);
    });
  };

  var impBtn = q('[data-act="cal-import"]', holder);
  if (impBtn) impBtn.onclick = function () {
    var sample = JSON.stringify([
      { sl: 1, title: 'Winter Vacation', from: '2026-12-20', to: '2026-12-26', off: true },
      { sl: 2, title: 'Annual Sports Day', from: '2027-01-15', to: '2027-01-15', off: true },
      { sl: 3, title: 'Science Fair', from: '2027-02-10', to: '2027-02-10', off: false }
    ], null, 2);
    var body = '<p class="muted" style="margin-top:0;font-size:13px">Import an Academic Calendar JSON array. Each item needs <code>title</code>, <code>from</code>, <code>to</code>, and <code>off</code> (true/false).</p>' +
      '<div class="chip-row" style="margin-bottom:8px"><button type="button" class="btn small ghost" id="ci-smp">Download Sample JSON</button></div>' +
      '<div class="field"><label>Choose JSON file</label><input type="file" id="ci-file" accept=".json"></div>' +
      '<div class="field"><label>Or paste JSON</label><textarea id="ci-txt" rows="6" placeholder=\'' + esc(sample) + '\'></textarea></div>' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:13px"><input type="checkbox" id="ci-rep" checked> Clear previous calendar data before importing</label>';
    var bg = modal('Import Academic Calendar (JSON)', body, async function (m) {
      var raw = q('#ci-txt', m).value.trim();
      if (!raw) throw new Error('Choose a JSON file or paste JSON first.');
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) throw new Error('JSON must be an array.');
      var nextList = q('#ci-rep', m).checked ? [] : list.slice();
      var added = 0;
      arr.forEach(function (x) {
        if (!x.title || !(x.from || x.date)) return;
        nextList.push({
          sl: nextList.length + 1,
          title: String(x.title),
          from: String(x.from || x.date),
          to: String(x.to || x.from || x.date),
          off: x.off !== false
        });
        added++;
      });
      if (!added) throw new Error('No valid events found in JSON.');
      list = nextList;
      acadCalSave(list);
      showToast('Imported ' + added + ' calendar event(s) and synced to cloud.', 'success');
      await renderAcademicCalendarScreen(holder);
    }, 'Import & Save');
    q('#ci-smp', bg).onclick = function () {
      var blob = new Blob([sample], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'academic-calendar-sample.json';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); document.body.removeChild(a); }, 200);
    };
    q('#ci-file', bg).onchange = function () {
      var f = this.files && this.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () { q('#ci-txt', bg).value = String(rd.result || ''); };
      rd.readAsText(f);
    };
  };

  var prBtn = q('[data-act="cal-print"]', holder);
  if (prBtn) prBtn.onclick = async function () {
    var school = null;
    try { school = await getSchool(); } catch (e) {}
    var schName = (typeof schoolName === 'function' && school) ? schoolName(school) : 'AFSCM Ideal School';
    var w = window.open('', '_blank');
    w.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Academic Calendar — ' + esc(sess) + '</title>' +
      '<style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;color:#111;margin:0;padding:12px}' +
      'h1{margin:0;font-size:19px;color:#0e6f4a;text-align:center;border-bottom:3px double #0e6f4a;padding-bottom:6px}' +
      '.sub{text-align:center;font-size:12px;color:#444;margin:6px 0 12px}' +
      'table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #888;padding:5px 7px}th{background:#ecfdf5;color:#064e3b}</style></head><body>' +
      '<h1>' + esc(schName) + '</h1>' +
      '<div class="sub"><b>Academic Calendar</b> · Session ' + esc(sess) + ' · ' + list.length + ' entries</div>' +
      '<table><thead><tr><th style="width:40px">SL</th><th>Event / Holiday</th><th>From</th><th>To</th><th>Type</th></tr></thead><tbody>' +
      list.map(function (ev, i) {
        return '<tr><td style="text-align:center">' + (i + 1) + '</td><td><b>' + esc(ev.title || '') + '</b></td>' +
          '<td>' + esc(ev.from || ev.date || '') + '</td><td>' + esc(ev.to || ev.from || ev.date || '') + '</td>' +
          '<td style="text-align:center">' + (ev.off !== false ? 'Off-day' : 'Event') + '</td></tr>';
      }).join('') +
      '</tbody></table></body></html>');
    w.document.close(); w.focus();
    setTimeout(function () { try { w.print(); } catch (e) {} }, 250);
  };
}

/* ==================== 1. GLOBAL ACADEMIC CALENDAR ==================== */
function acadCalLoad() { return lmLoad('acad_calendar', []); }
function acadCalSave(list) { lmSave('acad_calendar', list || []); }

function acadCalIsOffDate(dateStr) {
  if (!dateStr) return false;
  var list = acadCalLoad();
  for (var i = 0; i < list.length; i++) {
    var ev = list[i];
    if (ev.off === false) continue;
    var f = ev.from || ev.date || '';
    var t = ev.to || f;
    if (f && dateStr >= f && dateStr <= t) return ev.title || 'Off-day';
  }
  return false;
}

window.acadCalOpenModal = function (onDone) {
  var list = acadCalLoad();
  function rowsHtml() {
    if (!list.length) return '<tr><td colspan="6" class="muted" style="text-align:center;padding:12px">No academic calendar events / off-days yet. Add one below or Import JSON.</td></tr>';
    return list.map(function (ev, idx) {
      return '<tr>' +
        '<td style="text-align:center">' + (idx + 1) + '</td>' +
        '<td><b>' + esc(ev.title || '') + '</b></td>' +
        '<td>' + esc(ev.from || '') + '</td>' +
        '<td>' + esc(ev.to || ev.from || '') + '</td>' +
        '<td style="text-align:center">' + (ev.off !== false ? chip('Off-day', 'red') : chip('Event', 'blue')) + '</td>' +
        '<td><button type="button" class="btn small danger cal-del" data-i="' + idx + '">✕</button></td>' +
      '</tr>';
    }).join('');
  }

  var sample = JSON.stringify([
    { sl: 1, title: 'Winter Vacation', from: '2026-12-20', to: '2026-12-26', off: true },
    { sl: 2, title: 'Annual Sports Day', from: '2027-01-15', to: '2027-01-15', off: true },
    { sl: 3, title: 'Science Fair', from: '2027-02-10', to: '2027-02-10', off: false }
  ], null, 2);

  var body = '<div class="chip-row" style="margin-bottom:8px">' +
      '<button type="button" class="btn small ghost" id="cal-smp">Sample JSON</button>' +
      '<label class="btn small ghost" style="margin:0;cursor:pointer">Import JSON<input type="file" id="cal-imp" accept=".json" style="display:none"></label>' +
    '</div>' +
    '<div style="display:grid;grid-template-columns:2fr 1fr 1fr auto auto;gap:6px;align-items:end;margin-bottom:10px">' +
      '<div class="field" style="margin:0"><label>Event / Holiday</label><input id="cal-title" type="text" placeholder="e.g. Eid Vacation"></div>' +
      '<div class="field" style="margin:0"><label>From</label><input id="cal-from" type="date" value="' + esc(ymd()) + '"></div>' +
      '<div class="field" style="margin:0"><label>To</label><input id="cal-to" type="date" value="' + esc(ymd()) + '"></div>' +
      '<label style="display:flex;align-items:center;gap:4px;font-size:12px;padding-bottom:8px"><input type="checkbox" id="cal-off" checked> Off-day</label>' +
      '<button type="button" class="btn small" id="cal-add" style="margin-bottom:4px">+ Add</button>' +
    '</div>' +
    '<div class="tablewrap" style="max-height:260px"><table class="table" style="margin:0;font-size:12.5px">' +
      '<thead><tr><th style="width:36px">SL</th><th>Event</th><th>From</th><th>To</th><th>Type</th><th></th></tr></thead>' +
      '<tbody id="cal-tbody">' + rowsHtml() + '</tbody>' +
    '</table></div>';

  var bg = modal('Academic Calendar (Session ' + lmCurSession() + ')', body, function () {
    acadCalSave(list);
    showToast('Academic Calendar saved (' + list.length + ' event(s)).', 'success');
    if (onDone) onDone();
  }, 'Done');

  function bindDel() {
    qa('.cal-del', bg).forEach(function (b) {
      b.onclick = function () {
        list.splice(Number(b.dataset.i), 1);
        acadCalSave(list);
        q('#cal-tbody', bg).innerHTML = rowsHtml();
        bindDel();
      };
    });
  }
  bindDel();

  q('#cal-add', bg).onclick = function () {
    var title = q('#cal-title', bg).value.trim();
    var from = q('#cal-from', bg).value;
    var to = q('#cal-to', bg).value || from;
    var off = q('#cal-off', bg).checked;
    if (!title || !from) { showToast('Enter event name and start date.', 'warning'); return; }
    if (to < from) to = from;
    list.push({ sl: list.length + 1, title: title, from: from, to: to, off: off });
    acadCalSave(list);
    q('#cal-title', bg).value = '';
    q('#cal-tbody', bg).innerHTML = rowsHtml();
    bindDel();
  };

  q('#cal-smp', bg).onclick = function () {
    var blob = new Blob([sample], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'academic-calendar-sample.json';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); document.body.removeChild(a); }, 200);
  };

  q('#cal-imp', bg).onchange = function () {
    var f = this.files && this.files[0]; this.value = '';
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var arr = JSON.parse(String(rd.result || ''));
        if (!Array.isArray(arr)) throw new Error('JSON must be an array.');
        arr.forEach(function (x) {
          if (!x.title || !(x.from || x.date)) return;
          list.push({ sl: list.length + 1, title: String(x.title), from: String(x.from || x.date), to: String(x.to || x.from || x.date), off: x.off !== false });
        });
        acadCalSave(list);
        q('#cal-tbody', bg).innerHTML = rowsHtml();
        bindDel();
        showToast('Imported ' + arr.length + ' calendar event(s).');
      } catch (e) { showToast('Invalid JSON: ' + (e.message || e), 'error'); }
    };
    rd.readAsText(f);
  };
};

/* ==================== 2. MASTER LESSON PLAN & SECTION SCHEDULER ==================== */
function lpMasterLoad() { return lmLoad('master_lp', {}); }
function lpMasterSave(obj) { lmSave('master_lp', obj || {}); }

function lpNextValidDate(startDateObj, allowedDaysMap, hasRoutine) {
  var safety = 0;
  while (safety < 180) {
    var ds = ymd(startDateObj);
    var dn = dayName(ds).toLowerCase();
    var isWorking = hasRoutine ? !!allowedDaysMap[dn] : (dn !== 'friday' && dn !== 'saturday');
    var isOff = acadCalIsOffDate(ds);
    if (isWorking && !isOff) return ds;
    startDateObj.setDate(startDateObj.getDate() + 1);
    safety++;
  }
  return ymd(startDateObj);
}

window.lpMasterOpenModal = async function (L, allChapters, allPlans, onDone) {
  var classes = mineFirst(L.classes);
  if (!classes.length) { showToast('Add classes first.', 'warning'); return; }
  var baseList = [];
  var baseSeen = {};
  classes.forEach(function (c) {
    var b = clsBase(c);
    if (b && !baseSeen[b]) { baseSeen[b] = true; baseList.push(b); }
  });
  var curBase = baseList[0];
  var master = lpMasterLoad();
  var allRt = [];
  try { allRt = await allCached('routine'); } catch (e) { allRt = []; }

  function subjOptsFor(base) {
    var seen = {}, out = [];
    L.subjects.forEach(function (s) {
      var c = L.classById[s.class_id];
      if (!c || clsBase(c) !== base) return;
      var k = String(s.name || '').trim().toLowerCase();
      if (!k || seen[k]) return;
      seen[k] = true;
      out.push(s.name);
    });
    return out.sort();
  }
  function chapOptsFor(base, subName) {
    var seen = {}, out = [];
    allChapters.forEach(function (ch) {
      var c = L.classById[ch.class_id], s = L.subjectById[ch.subject_id];
      if (!c || clsBase(c) !== base) return;
      if (subName && (!s || String(s.name || '').trim().toLowerCase() !== String(subName).trim().toLowerCase())) return;
      var k = String(ch.title || '').trim().toLowerCase();
      if (!k || seen[k]) return;
      seen[k] = true;
      out.push(ch.title);
    });
    return out;
  }

  var sampleJson = JSON.stringify([
    { day: 1, topic: 'Introduction & basic concepts', outcomes: 'Define key terms', main_flow: 'Board examples + guided practice', cw: 'Ex 1.1 Q1-3', hw: 'Ex 1.1 Q4-6' },
    { day: 2, topic: 'Problem solving & applications', outcomes: 'Solve word problems', main_flow: 'Group work + board check', cw: 'Ex 1.2 Q1-2', hw: 'Revise Ex 1.1-1.2' }
  ], null, 2);

  var body = '<div style="display:grid;grid-template-columns:1fr 1fr 1.2fr 1.2fr;gap:8px;margin-bottom:10px">' +
      '<div class="field" style="margin:0"><label>Class</label><select id="lm-base">' + optionsHtml(baseList.map(function (b) { return { value: b, label: b }; }), curBase) + '</select></div>' +
      '<div class="field" style="margin:0"><label>Subject</label><select id="lm-sub"></select></div>' +
      '<div class="field" style="margin:0"><label>Chapter</label><select id="lm-ch"></select></div>' +
      '<div class="field" style="margin:0"><label>Sub-chapter</label><select id="lm-subch"></select></div>' +
    '</div>' +
    '<div class="chip-row" style="margin-bottom:10px;border-bottom:1px solid var(--line);padding-bottom:8px">' +
      '<button type="button" class="btn small" id="lm-tab-1">1. Master Plan Days</button>' +
      '<button type="button" class="btn small ghost" id="lm-tab-2">2. Setup Days to Sections</button>' +
    '</div>' +
    '<div id="lm-pane-1">' +
      '<div class="chip-row" style="margin-bottom:8px">' +
        '<button type="button" class="btn small" id="lm-add-day">+ Add day</button>' +
        '<label class="btn small ghost" style="margin:0;cursor:pointer">Import JSON<input type="file" id="lm-imp-json" accept=".json" style="display:none"></label>' +
        '<button type="button" class="btn small ghost" id="lm-smp-json">Sample JSON</button>' +
        '<button type="button" class="btn small ghost" id="lm-pull">Pull from section</button>' +
      '</div>' +
      '<div class="tablewrap" style="max-height:260px"><table class="table" style="margin:0;font-size:12px">' +
        '<thead><tr><th style="width:40px">Day</th><th>Topic</th><th>CW</th><th>HW</th><th style="width:82px">Actions</th></tr></thead>' +
        '<tbody id="lm-tbody"></tbody>' +
      '</table></div>' +
    '</div>' +
    '<div id="lm-pane-2" style="display:none">' +
      '<p class="muted" style="margin:0 0 8px;font-size:12.5px">Select sections, set each Start Date, and click <b>Apply &amp; Schedule</b>. Dates follow each section\'s Routine and skip Academic Calendar off-days.</p>' +
      '<div class="tablewrap" style="max-height:240px"><table class="table" style="margin:0;font-size:12.5px">' +
        '<thead><tr><th style="width:32px"><input type="checkbox" id="lm-sec-all" checked></th><th>Section</th><th>Routine Days</th><th>Planned</th><th>Start Date</th></tr></thead>' +
        '<tbody id="lm-sec-tbody"></tbody>' +
      '</table></div>' +
      '<div class="chip-row" style="margin-top:10px">' +
        '<button type="button" class="btn small" id="lm-apply-sel">Apply &amp; Schedule Selected</button>' +
        '<button type="button" class="btn small danger" id="lm-clear-sel">Clear Selected Sections</button>' +
      '</div>' +
    '</div>';

  var bg = modal('Master Lesson Plan (Global)', body, function () { if (onDone) onDone(); }, 'Close');

  function curKey() {
    var sc = q('#lm-subch', bg) ? q('#lm-subch', bg).value : '';
    return (q('#lm-base', bg).value + '|' + q('#lm-sub', bg).value + '|' + q('#lm-ch', bg).value + (sc ? '|' + sc : '')).toLowerCase();
  }

  function openDayEditor(idx) {
    var k = curKey();
    var days = master[k] || [];
    var d = idx >= 0 ? days[idx] : { topic: '', outcomes: '', main_flow: '', cw: '', hw: '' };
    var edBody = '<div class="field"><label>Topic *</label><input id="lme-topic" type="text" value="' + esc(d.topic || '') + '"></div>' +
      '<div class="field"><label>Learning Outcomes</label><textarea id="lme-out" rows="2">' + esc(d.outcomes || '') + '</textarea></div>' +
      '<div class="field"><label>Main Teaching / Flow</label><textarea id="lme-flow" rows="2">' + esc(d.main_flow || '') + '</textarea></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
        '<div class="field"><label>CW (Class Work)</label><textarea id="lme-cw" rows="2">' + esc(d.cw || '') + '</textarea></div>' +
        '<div class="field"><label>HW (Home Work)</label><textarea id="lme-hw" rows="2">' + esc(d.hw || '') + '</textarea></div>' +
      '</div>';
    modal(idx >= 0 ? ('Edit Master Day ' + (idx + 1)) : ('Add Master Day ' + (days.length + 1)), edBody, function (eb) {
      var topic = q('#lme-topic', eb).value.trim();
      if (!topic) { showToast('Topic is required.', 'warning'); return false; }
      var item = {
        topic: topic,
        outcomes: q('#lme-out', eb).value.trim(),
        main_flow: q('#lme-flow', eb).value.trim(),
        cw: q('#lme-cw', eb).value.trim(),
        hw: q('#lme-hw', eb).value.trim()
      };
      if (!master[k]) master[k] = [];
      if (idx >= 0) master[k][idx] = Object.assign({}, master[k][idx], item);
      else master[k].push(item);
      lpMasterSave(master);
      renderDays();
    }, 'Save day');
  }

  function renderDays() {
    var days = master[curKey()] || [];
    var tb = q('#lm-tbody', bg);
    if (!days.length) {
      tb.innerHTML = '<tr><td colspan="5" class="muted" style="text-align:center;padding:12px">No master days yet. Click “+ Add day”, “Import JSON”, or “Pull from section”.</td></tr>';
      return;
    }
    tb.innerHTML = days.map(function (d, i) {
      return '<tr><td><b>' + (i + 1) + '</b></td><td>' + esc(d.topic || '—') + '</td><td>' + esc(d.cw || '—') + '</td><td>' + esc(d.hw || '—') + '</td>' +
        '<td style="white-space:nowrap">' +
          '<button type="button" class="btn small ghost lm-ed" data-i="' + i + '">Edit</button> ' +
          '<button type="button" class="btn small danger lm-del" data-i="' + i + '">✕</button>' +
        '</td></tr>';
    }).join('');
    qa('.lm-ed', bg).forEach(function (b) { b.onclick = function () { openDayEditor(Number(b.dataset.i)); }; });
    qa('.lm-del', bg).forEach(function (b) {
      b.onclick = function () {
        var k = curKey();
        master[k].splice(Number(b.dataset.i), 1);
        lpMasterSave(master);
        renderDays();
      };
    });
  }

  function renderSections() {
    var b = q('#lm-base', bg).value, s = q('#lm-sub', bg).value, chTitle = q('#lm-ch', bg).value;
    var secs = L.classes.filter(function (c) { return clsBase(c) === b; });
    var tb = q('#lm-sec-tbody', bg);
    tb.innerHTML = secs.map(function (c) {
      var subObj = L.subjects.find(function (sb) { return sb.class_id === c.id && String(sb.name).toLowerCase() === s.toLowerCase(); });
      var chObj = allChapters.find(function (ch) { return ch.class_id === c.id && String(ch.title).toLowerCase() === chTitle.toLowerCase(); });
      var rtDays = allRt.filter(function (rt) { return rt.class_id === c.id && (!subObj || !rt.subject_id || rt.subject_id === subObj.id); })
        .map(function (rt) { return rt.day; }).filter(Boolean);
      var uniq = [];
      rtDays.forEach(function (d) { if (uniq.indexOf(d) < 0) uniq.push(d); });
      var curCnt = chObj ? allPlans.filter(function (p) { return p.chapter_id === chObj.id; }).length : 0;
      return '<tr data-cid="' + esc(c.id) + '">' +
        '<td style="text-align:center"><input type="checkbox" class="lm-sec-chk"' + (inScopeClass(c.id) || uniq.length ? ' checked' : '') + '></td>' +
        '<td><b>' + esc(c.section || '(no section)') + '</b></td>' +
        '<td>' + (uniq.length ? uniq.map(function (d) { return chip(d.slice(0, 3), 'blue'); }).join(' ') : '<span class="muted">Sun–Thu</span>') + '</td>' +
        '<td style="text-align:center">' + chip(curCnt + 'd', curCnt ? 'green' : 'gray') + '</td>' +
        '<td><input type="date" class="lm-sec-start" value="' + esc((chObj && chObj.start_date) || ymd()) + '"></td>' +
      '</tr>';
    }).join('');
  }

  function refreshSubs() {
    var b = q('#lm-base', bg).value;
    var subs = subjOptsFor(b);
    q('#lm-sub', bg).innerHTML = optionsHtml(subs.map(function (s) { return { value: s, label: s }; }), subs[0] || '');
    refreshChaps();
  }
  function refreshSubChaps() {
    var b = q('#lm-base', bg).value, s = q('#lm-sub', bg).value, chTitle = q('#lm-ch', bg).value;
    var sylSubs = (lmLoad('syllabus_data', {}).subs) || {};
    var matchCh = allChapters.find(function (ch) {
      var c = L.classById[ch.class_id], sub = L.subjectById[ch.subject_id];
      return c && clsBase(c) === b && sub && String(sub.name).toLowerCase() === s.toLowerCase() &&
        String(ch.title).toLowerCase() === chTitle.toLowerCase() && (sylSubs[ch.id] || []).length;
    });
    var list = matchCh ? (sylSubs[matchCh.id] || []) : [];
    var opts = [{ value: '', label: 'Full chapter' }].concat(list.map(function (sc) {
      return { value: sc.code, label: sc.code + ' ' + sc.title };
    }));
    var scSel = q('#lm-subch', bg);
    if (scSel) scSel.innerHTML = optionsHtml(opts, '');
    renderDays();
    renderSections();
  }
  function refreshChaps() {
    var b = q('#lm-base', bg).value, s = q('#lm-sub', bg).value;
    var chs = chapOptsFor(b, s);
    q('#lm-ch', bg).innerHTML = optionsHtml(chs.map(function (c) { return { value: c, label: c }; }), chs[0] || '');
    refreshSubChaps();
  }

  q('#lm-tab-1', bg).onclick = function () {
    q('#lm-pane-1', bg).style.display = ''; q('#lm-pane-2', bg).style.display = 'none';
    this.className = 'btn small'; q('#lm-tab-2', bg).className = 'btn small ghost';
  };
  q('#lm-tab-2', bg).onclick = function () {
    q('#lm-pane-1', bg).style.display = 'none'; q('#lm-pane-2', bg).style.display = '';
    this.className = 'btn small'; q('#lm-tab-1', bg).className = 'btn small ghost';
    renderSections();
  };
  q('#lm-sec-all', bg).onchange = function () {
    var on = this.checked;
    qa('.lm-sec-chk', bg).forEach(function (c) { c.checked = on; });
  };

  q('#lm-base', bg).onchange = refreshSubs;
  q('#lm-sub', bg).onchange = refreshChaps;
  q('#lm-ch', bg).onchange = refreshSubChaps;
  if (q('#lm-subch', bg)) q('#lm-subch', bg).onchange = function () { renderDays(); renderSections(); };
  refreshSubs();

  q('#lm-add-day', bg).onclick = function () { openDayEditor(-1); };
  q('#lm-smp-json', bg).onclick = function () {
    var blob = new Blob([sampleJson], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'master-lesson-plan-sample.json';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); document.body.removeChild(a); }, 200);
  };
  q('#lm-imp-json', bg).onchange = function () {
    var f = this.files && this.files[0]; this.value = '';
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var arr = JSON.parse(String(rd.result || ''));
        if (!Array.isArray(arr) || !arr.length) throw new Error('JSON must be a non-empty array.');
        var k = curKey();
        master[k] = arr.map(function (d) {
          return {
            topic: String(d.topic || ''), outcomes: String(d.outcomes || ''), success_criteria: String(d.success_criteria || ''),
            starter: String(d.starter || ''), main_flow: String(d.main_flow || ''), group_work: String(d.group_work || ''),
            wrapup: String(d.wrapup || ''), materials: String(d.materials || ''), differentiation: String(d.differentiation || ''),
            cw: String(d.cw || ''), hw: String(d.hw || '')
          };
        });
        lpMasterSave(master);
        renderDays();
        showToast('Imported ' + arr.length + ' master day(s).', 'success');
      } catch (e) { showToast('Import failed: ' + (e.message || e), 'error'); }
    };
    rd.readAsText(f);
  };

  q('#lm-pull', bg).onclick = function () {
    var b = q('#lm-base', bg).value, s = q('#lm-sub', bg).value, chTitle = q('#lm-ch', bg).value;
    var matchCh = allChapters.find(function (ch) {
      var c = L.classById[ch.class_id], sub = L.subjectById[ch.subject_id];
      return c && clsBase(c) === b && sub && String(sub.name).toLowerCase() === s.toLowerCase() &&
        String(ch.title).toLowerCase() === chTitle.toLowerCase() &&
        allPlans.some(function (p) { return p.chapter_id === ch.id; });
    });
    if (!matchCh) { showToast('No existing lesson days found for this chapter.', 'warning'); return; }
    var pulled = allPlans.filter(function (p) { return p.chapter_id === matchCh.id; })
      .sort(function (a, b) { return (Number(a.day_no) || 0) - (Number(b.day_no) || 0); })
      .map(function (p) {
        return {
          topic: p.topic || '', outcomes: p.outcomes || '', success_criteria: p.success_criteria || '',
          starter: p.starter || '', main_flow: p.main_flow || '', group_work: p.group_work || '',
          wrapup: p.wrapup || '', materials: p.materials || '', differentiation: p.differentiation || '',
          cw: p.cw || '', hw: p.hw || ''
        };
      });
    master[curKey()] = pulled;
    lpMasterSave(master);
    renderDays();
    showToast('Pulled ' + pulled.length + ' day(s) into Master Plan.');
  };

  q('#lm-apply-sel', bg).onclick = async function () {
    var days = master[curKey()] || [];
    if (!days.length) { showToast('Add master days in Tab 1 first.', 'warning'); return; }
    var subName = q('#lm-sub', bg).value, chTitle = q('#lm-ch', bg).value;
    var pickedRows = qa('#lm-sec-tbody tr', bg).filter(function (tr) {
      var c = q('.lm-sec-chk', tr); return c && c.checked;
    });
    if (!pickedRows.length) { showToast('Select at least one section.', 'warning'); return; }

    for (var ri = 0; ri < pickedRows.length; ri++) {
      var tr = pickedRows[ri];
      var secClsId = tr.dataset.cid;
      var startStr = (q('.lm-sec-start', tr) || {}).value || ymd();
      var subObj = L.subjects.find(function (s) { return s.class_id === secClsId && String(s.name).toLowerCase() === subName.toLowerCase(); });
      var chObj = allChapters.find(function (ch) {
        return ch.class_id === secClsId && String(ch.title).toLowerCase() === chTitle.toLowerCase();
      });
      if (!chObj) {
        chObj = await insertRow('chapters', {
          class_id: secClsId, subject_id: subObj ? subObj.id : null, title: chTitle, order_no: 0, start_date: startStr, end_date: '', status: 'planned'
        });
      } else {
        await updateRow('chapters', chObj.id, { start_date: startStr });
      }
      var rtRows = allRt.filter(function (rt) { return rt.class_id === secClsId && (!subObj || !rt.subject_id || rt.subject_id === subObj.id); });
      var allowed = {};
      rtRows.forEach(function (rt) { if (rt.day) allowed[String(rt.day).trim().toLowerCase()] = true; });
      var hasRt = Object.keys(allowed).length > 0;

      await deleteWhere('lesson_plans', function (p) { return p.chapter_id === chObj.id; });
      var cur = new Date(startStr + 'T00:00:00');
      for (var i = 0; i < days.length; i++) {
        var dt = lpNextValidDate(cur, allowed, hasRt);
        var d = days[i];
        await insertRow('lesson_plans', {
          class_id: secClsId, subject_id: subObj ? subObj.id : null, chapter_id: chObj.id,
          day_no: i + 1, period: 0, date: dt,
          topic: d.topic || '', outcomes: d.outcomes || '', success_criteria: d.success_criteria || '',
          starter: d.starter || '', main_flow: d.main_flow || '', group_work: d.group_work || '',
          wrapup: d.wrapup || '', materials: d.materials || '', differentiation: d.differentiation || '',
          cw: d.cw || '', hw: d.hw || '', done: false
        });
        cur = new Date(dt + 'T00:00:00');
        cur.setDate(cur.getDate() + 1);
      }
    }
    showToast('Scheduled ' + days.length + ' day(s) across ' + pickedRows.length + ' section(s)!', 'success');
    renderSections();
    if (onDone) onDone();
  };

  q('#lm-clear-sel', bg).onclick = async function () {
    var chTitle = q('#lm-ch', bg).value;
    var pickedRows = qa('#lm-sec-tbody tr', bg).filter(function (tr) {
      var c = q('.lm-sec-chk', tr); return c && c.checked;
    });
    if (!pickedRows.length) { showToast('Select at least one section to clear.', 'warning'); return; }
    if (!confirm('Clear all scheduled lesson days of "' + chTitle + '" from ' + pickedRows.length + ' section(s)? (Master Plan is NOT affected.)')) return;
    for (var ri = 0; ri < pickedRows.length; ri++) {
      var secClsId = pickedRows[ri].dataset.cid;
      var chObj = allChapters.find(function (ch) {
        return ch.class_id === secClsId && String(ch.title).toLowerCase() === chTitle.toLowerCase();
      });
      if (chObj) {
        await deleteWhere('lesson_plans', function (p) { return p.chapter_id === chObj.id; });
      }
    }
    showToast('Cleared section plan(s). Master Plan kept intact.');
    renderSections();
    if (onDone) onDone();
  };
};

/* ==================== 3. PUSH / SHIFT DAY +1 CLASS WITH REASON ==================== */
window.lpPushDayForwardModal = function (L, planRow, chapterPlans, onDone) {
  var body = '<p class="muted" style="margin-top:0;font-size:13px">Missed this class? Pushing <b>Day ' + esc(planRow.day_no) + ' (' + esc(planRow.date) + ')</b> will shift it and <b>all subsequent days</b> of this chapter to the next scheduled Routine day (skipping Academic Calendar off-days).</p>' +
    '<div class="field"><label>Reason / Note for missed class</label><input id="lp-miss-note" type="text" placeholder="e.g. Sports day, Teacher absent, Rain"></div>';
  modal('Push Lesson Plan +1 Class', body, async function (bg) {
    var note = q('#lp-miss-note', bg).value.trim();
    var allRt = [];
    try { allRt = await allCached('routine'); } catch (e) { allRt = []; }
    var rtRows = allRt.filter(function (rt) {
      return rt.class_id === planRow.class_id && (!planRow.subject_id || !rt.subject_id || rt.subject_id === planRow.subject_id);
    });
    var allowed = {};
    rtRows.forEach(function (rt) { if (rt.day) allowed[String(rt.day).trim().toLowerCase()] = true; });
    var hasRt = Object.keys(allowed).length > 0;

    var toShift = chapterPlans.filter(function (p) {
      return (Number(p.day_no) || 0) >= (Number(planRow.day_no) || 0);
    }).sort(function (a, b) { return (Number(a.day_no) || 0) - (Number(b.day_no) || 0); });

    var cur = new Date((planRow.date || ymd()) + 'T00:00:00');
    cur.setDate(cur.getDate() + 1);
    for (var i = 0; i < toShift.length; i++) {
      var nextDt = lpNextValidDate(cur, allowed, hasRt);
      var patch = { date: nextDt };
      if (i === 0 && note) {
        patch.materials = (toShift[i].materials ? toShift[i].materials + '\n' : '') + '[Shifted from ' + (planRow.date || '') + ': ' + note + ']';
      }
      await updateRow('lesson_plans', toShift[i].id, patch);
      cur = new Date(nextDt + 'T00:00:00');
      cur.setDate(cur.getDate() + 1);
    }
    showToast('Shifted ' + toShift.length + ' lesson day(s) forward.', 'success');
    if (onDone) onDone();
  }, 'Push +1 Class');
};

/* ==================== 4. DONE EARLY (-1) / EXTEND (+1) / INSERT BETWEEN DAYS ==================== */
async function lpGetAllowedDays(planRow) {
  var allRt = [];
  try { allRt = await allCached('routine'); } catch (e) { allRt = []; }
  var rtRows = allRt.filter(function (rt) {
    return rt.class_id === planRow.class_id && (!planRow.subject_id || !rt.subject_id || rt.subject_id === planRow.subject_id);
  });
  var allowed = {};
  rtRows.forEach(function (rt) { if (rt.day) allowed[String(rt.day).trim().toLowerCase()] = true; });
  return { allowed: allowed, hasRt: Object.keys(allowed).length > 0 };
}

/* Case 1: Finished 2 days in 1 day -> mark this day done today, pull all later days 1 class earlier */
window.lpDoneEarlyShift = async function (planRow, chapterPlans, onDone) {
  var rt = await lpGetAllowedDays(planRow);
  var todayStr = ymd();
  await updateRow('lesson_plans', planRow.id, { done: true, date: todayStr });
  var later = chapterPlans.filter(function (p) {
    return (Number(p.day_no) || 0) > (Number(planRow.day_no) || 0);
  }).sort(function (a, b) { return (Number(a.day_no) || 0) - (Number(b.day_no) || 0); });

  var cur = new Date(todayStr + 'T00:00:00');
  cur.setDate(cur.getDate() + 1);
  for (var i = 0; i < later.length; i++) {
    var nextDt = lpNextValidDate(cur, rt.allowed, rt.hasRt);
    await updateRow('lesson_plans', later[i].id, { date: nextDt });
    cur = new Date(nextDt + 'T00:00:00');
    cur.setDate(cur.getDate() + 1);
  }
  showToast('Marked Day-' + planRow.day_no + ' done today & pulled ' + later.length + ' upcoming day(s) earlier!', 'success');
  if (onDone) onDone();
};

/* Case 2: Day needs 1 extra class -> push all later days (day_no > current) forward by +1 class */
window.lpExtendDayShift = async function (planRow, chapterPlans, onDone) {
  var rt = await lpGetAllowedDays(planRow);
  var later = chapterPlans.filter(function (p) {
    return (Number(p.day_no) || 0) > (Number(planRow.day_no) || 0);
  }).sort(function (a, b) { return (Number(a.day_no) || 0) - (Number(b.day_no) || 0); });

  if (!later.length) { showToast('No following days to shift.', 'warning'); return; }
  var baseDate = later[0].date || planRow.date || ymd();
  var cur = new Date(baseDate + 'T00:00:00');
  cur.setDate(cur.getDate() + 1);
  for (var i = 0; i < later.length; i++) {
    var nextDt = lpNextValidDate(cur, rt.allowed, rt.hasRt);
    await updateRow('lesson_plans', later[i].id, { date: nextDt });
    cur = new Date(nextDt + 'T00:00:00');
    cur.setDate(cur.getDate() + 1);
  }
  showToast('Extended Day-' + planRow.day_no + ' & shifted ' + later.length + ' following day(s) +1 class.', 'success');
  if (onDone) onDone();
};

/* Insert a new day right after planRow (renumbers later days +1 and shifts their dates +1 class) */
window.lpInsertDayAfterModal = function (planRow, chapterPlans, onDone) {
  var afterNo = Number(planRow.day_no) || 1;
  var body = '<p class="muted" style="margin-top:0;font-size:13px">Inserts a new <b>Day-' + (afterNo + 1) + '</b> right after Day-' + afterNo + ' and shifts all later days (+1 day number &amp; +1 scheduled class).</p>' +
    '<div class="field"><label>Topic *</label><input id="li-topic" type="text" placeholder="e.g. Extra basic practice"></div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
      '<div class="field"><label>CW</label><input id="li-cw" type="text"></div>' +
      '<div class="field"><label>HW</label><input id="li-hw" type="text"></div>' +
    '</div>';
  modal('Insert Day After Day-' + afterNo, body, async function (bg) {
    var topic = q('#li-topic', bg).value.trim();
    if (!topic) throw new Error('Topic is required.');
    var cw = q('#li-cw', bg).value.trim();
    var hw = q('#li-hw', bg).value.trim();
    var rt = await lpGetAllowedDays(planRow);

    var later = chapterPlans.filter(function (p) {
      return (Number(p.day_no) || 0) > afterNo;
    }).sort(function (a, b) { return (Number(a.day_no) || 0) - (Number(b.day_no) || 0); });

    var cur = new Date((planRow.date || ymd()) + 'T00:00:00');
    cur.setDate(cur.getDate() + 1);
    var newDt = lpNextValidDate(cur, rt.allowed, rt.hasRt);
    await insertRow('lesson_plans', {
      class_id: planRow.class_id, subject_id: planRow.subject_id, chapter_id: planRow.chapter_id,
      day_no: afterNo + 1, period: planRow.period || 0, date: newDt,
      topic: topic, cw: cw, hw: hw, done: false
    });

    cur = new Date(newDt + 'T00:00:00');
    cur.setDate(cur.getDate() + 1);
    for (var i = 0; i < later.length; i++) {
      var dt = lpNextValidDate(cur, rt.allowed, rt.hasRt);
      await updateRow('lesson_plans', later[i].id, { day_no: (Number(later[i].day_no) || 0) + 1, date: dt });
      cur = new Date(dt + 'T00:00:00');
      cur.setDate(cur.getDate() + 1);
    }
    showToast('Inserted Day-' + (afterNo + 1) + ' & shifted ' + later.length + ' following day(s).', 'success');
    if (onDone) onDone();
  }, 'Insert Day');
};
