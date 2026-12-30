/* Smart School — Global Academic Calendar + Master Lesson Plan + Section Scheduler
   1) Academic Calendar (SL, Event, From Date, To Date, Off-day?, Import JSON)
   2) Master Lesson Plan (Class + Subject + Chapter, global for all sections)
   3) Apply Master Plan to any Section (reads Routine weekdays + skips Academic Calendar off-days)
   4) Push / Shift a lesson day +1 class with a reason note (shifts all subsequent days)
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
  try { if (typeof updateSetting === 'function') updateSetting(lmKey(name), JSON.stringify(val)); } catch (e) {}
}

screen('calendar', { title: 'Academic Calendar', render: function (holder) {
  holder.innerHTML = page('Academic Calendar', 'Events, holidays & off-days (auto-skipped by Lesson Plans)',
    '<button class="btn" data-act="open-cal">Open Academic Calendar</button>');
  var b = q('[data-act="open-cal"]', holder);
  if (b) b.onclick = function () { window.acadCalOpenModal(); };
  window.acadCalOpenModal();
} });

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

  var initSub = subjOptsFor(curBase)[0] || '';
  var initChap = chapOptsFor(curBase, initSub)[0] || '';

  var body = '<div style="display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:8px;margin-bottom:10px">' +
      '<div class="field" style="margin:0"><label>Class</label><select id="lm-base">' + optionsHtml(baseList.map(function (b) { return { value: b, label: b }; }), curBase) + '</select></div>' +
      '<div class="field" style="margin:0"><label>Subject</label><select id="lm-sub"></select></div>' +
      '<div class="field" style="margin:0"><label>Chapter</label><select id="lm-ch"></select></div>' +
    '</div>' +
    '<div class="chip-row" style="margin-bottom:8px">' +
      '<button type="button" class="btn small" id="lm-add-day">+ Add master day</button>' +
      '<button type="button" class="btn small ghost" id="lm-pull">Pull from existing section</button>' +
    '</div>' +
    '<div class="tablewrap" style="max-height:220px"><table class="table" style="margin:0;font-size:12px">' +
      '<thead><tr><th style="width:45px">Day</th><th>Topic</th><th>CW</th><th>HW</th><th style="width:45px"></th></tr></thead>' +
      '<tbody id="lm-tbody"></tbody>' +
    '</table></div>' +
    '<div style="margin-top:12px;padding:10px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px">' +
      '<b style="font-size:13px;color:#065f46">Apply Master Plan to Section</b>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:end;margin-top:6px">' +
        '<div class="field" style="margin:0"><label>Section</label><select id="lm-sec"></select></div>' +
        '<div class="field" style="margin:0"><label>Start Date</label><input type="date" id="lm-start" value="' + esc(ymd()) + '"></div>' +
        '<button type="button" class="btn small" id="lm-apply">Apply &amp; Schedule</button>' +
      '</div>' +
    '</div>';

  var bg = modal('Master Lesson Plan (Global)', body, function () { if (onDone) onDone(); }, 'Close');

  function curKey() {
    return (q('#lm-base', bg).value + '|' + q('#lm-sub', bg).value + '|' + q('#lm-ch', bg).value).toLowerCase();
  }
  function renderDays() {
    var days = master[curKey()] || [];
    var tb = q('#lm-tbody', bg);
    if (!days.length) {
      tb.innerHTML = '<tr><td colspan="5" class="muted" style="text-align:center;padding:12px">No master days yet. Click “+ Add master day” or “Pull from existing section”.</td></tr>';
      return;
    }
    tb.innerHTML = days.map(function (d, i) {
      return '<tr><td><b>' + (i + 1) + '</b></td><td>' + esc(d.topic || '—') + '</td><td>' + esc(d.cw || '—') + '</td><td>' + esc(d.hw || '—') + '</td>' +
        '<td><button type="button" class="btn small danger lm-del" data-i="' + i + '">✕</button></td></tr>';
    }).join('');
    qa('.lm-del', bg).forEach(function (b) {
      b.onclick = function () {
        var k = curKey();
        master[k].splice(Number(b.dataset.i), 1);
        lpMasterSave(master);
        renderDays();
      };
    });
  }
  function refreshSubs() {
    var b = q('#lm-base', bg).value;
    var subs = subjOptsFor(b);
    q('#lm-sub', bg).innerHTML = optionsHtml(subs.map(function (s) { return { value: s, label: s }; }), subs[0] || '');
    var secs = L.classes.filter(function (c) { return clsBase(c) === b; });
    q('#lm-sec', bg).innerHTML = optionsHtml(secs.map(function (c) { return { value: c.id, label: c.section || '(no section)' }; }), secs[0] ? secs[0].id : '');
    refreshChaps();
  }
  function refreshChaps() {
    var b = q('#lm-base', bg).value, s = q('#lm-sub', bg).value;
    var chs = chapOptsFor(b, s);
    q('#lm-ch', bg).innerHTML = optionsHtml(chs.map(function (c) { return { value: c, label: c }; }), chs[0] || '');
    renderDays();
  }

  q('#lm-base', bg).onchange = refreshSubs;
  q('#lm-sub', bg).onchange = refreshChaps;
  q('#lm-ch', bg).onchange = renderDays;
  refreshSubs();

  q('#lm-add-day', bg).onclick = function () {
    var k = curKey();
    var topic = prompt('Day ' + ((master[k] || []).length + 1) + ' Topic:', '');
    if (!topic || !topic.trim()) return;
    var cw = prompt('Class Work (CW) — optional:', '') || '';
    var hw = prompt('Home Work (HW) — optional:', '') || '';
    if (!master[k]) master[k] = [];
    master[k].push({ topic: topic.trim(), cw: cw.trim(), hw: hw.trim() });
    lpMasterSave(master);
    renderDays();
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

  q('#lm-apply', bg).onclick = async function () {
    var days = master[curKey()] || [];
    if (!days.length) { showToast('Add master days first.', 'warning'); return; }
    var secClsId = q('#lm-sec', bg).value;
    var startStr = q('#lm-start', bg).value;
    if (!secClsId || !startStr) { showToast('Pick a section and start date.', 'warning'); return; }
    var subName = q('#lm-sub', bg).value, chTitle = q('#lm-ch', bg).value;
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

    var allRt = [];
    try { allRt = await allCached('routine'); } catch (e) { allRt = []; }
    var rtRows = allRt.filter(function (rt) { return rt.class_id === secClsId && (!subObj || !rt.subject_id || rt.subject_id === subObj.id); });
    var allowed = {};
    rtRows.forEach(function (rt) { if (rt.day) allowed[String(rt.day).trim().toLowerCase()] = true; });
    var hasRt = Object.keys(allowed).length > 0;

    /* Remove old scheduled rows for this section+chapter only, then insert fresh */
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
    showToast('Applied ' + days.length + ' day(s) to ' + clsName(L.classById[secClsId]) + ' (skipping off-days)!', 'success');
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
