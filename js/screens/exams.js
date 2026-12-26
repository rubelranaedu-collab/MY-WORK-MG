/* Smart School — Assessment module: exam manager + marks entry + results.
   Self-contained screen file. Registers itself via screen() and uses only
   ui.js helpers and data.js functions (plus ad-hoc allCached+filter queries).
   All module-private globals are prefixed with `xm` to avoid clashing with
   sibling screen files. */

screen('exams', { title: 'Exam manager', render: xmRenderExams });
screen('marks', { title: 'Marks entry', render: xmRenderMarks });
screen('results', { title: 'Results', render: xmRenderResults });

/* ---------- module helpers ---------- */

var XM_PARTS = [
  { key: 'mcq', label: 'MCQ', field: 'mcq_full' },
  { key: 'cq', label: 'CQ', field: 'cq_full' },
  { key: 'practical', label: 'Practical', field: 'practical_full' }
];

function xmClsLabel(c) { return c ? (clsName(c)) : '—'; }
function xmNum(v) { var n = Number(v); return isNaN(n) ? 0 : n; }
function xmRound1(n) { return Math.round(xmNum(n) * 10) / 10; }
function xmGradeTone(g) {
  if (g === 'A+' || g === 'A' || g === 'A-') return 'green';
  if (g === 'B') return 'blue';
  if (g === 'C') return 'amber';
  if (g === 'D' || g === 'F') return 'red';
  return 'gray';
}
function xmStatusTone(s) { return s === 'ongoing' ? 'amber' : (s === 'done' ? 'gray' : 'blue'); }
function xmSortExams(exams) {
  return exams.slice().sort(function (a, b) {
    return String(b.exam_date || '').localeCompare(String(a.exam_date || '')) || String(a.name).localeCompare(String(b.name));
  });
}
/* parts covered by an exam_subject row = the ones with full > 0 */
function xmPartsOf(es) {
  return XM_PARTS.map(function (p) { return { key: p.key, label: p.label, full: xmNum(es[p.field]) }; })
    .filter(function (p) { return p.full > 0; });
}
function xmFullOf(es) { return xmPartsOf(es).reduce(function (t, p) { return t + p.full; }, 0); }
function xmShowError(holder, msg) {
  var old = q('.xm-error', holder); if (old) old.remove();
  holder.insertAdjacentHTML('afterbegin', '<div class="errorbox xm-error">' + esc(msg) + '</div>');
}
/* In-card message slot (tone 'ok' = green .okbox, anything else = red .errorbox).
   Multi-line text is safe: .errorbox keeps line breaks. */
function xmFlash(holder, tone, text) {
  var slot = q('#xm-flash', holder);
  if (!slot) return xmShowError(holder, text);
  if (!text) { slot.innerHTML = ''; return; }
  slot.innerHTML = '<div class="' + (tone === 'ok' ? 'okbox' : 'errorbox') + '">' + esc(text) + '</div>';
  if (tone !== 'ok' && slot.scrollIntoView) { try { slot.scrollIntoView({ block: 'nearest' }); } catch (e) { /* older browsers */ } }
}
/* Like confirmBox(), but it does NOT re-render the screen afterwards — the marks
   grid keeps the values he has typed but not saved yet. */
function xmConfirmNote(msg, onYes, yesLabel) {
  var label = yesLabel || 'Yes, do it';
  var bg = modal('Please confirm', '<p>' + esc(msg) + '</p>', async function () { }, label);
  var btn = q('[data-save]', bg);
  if (!btn) return bg;
  btn.onclick = async function () {
    btn.disabled = true; btn.textContent = 'Working...';
    try {
      await onYes();
      bg.remove();
    } catch (e) {
      var old = q('.modal .errorbox', bg); if (old) old.remove();
      q('.modal-body', bg).prepend(el('<div class="errorbox">' + esc(e && e.message || e) + '</div>'));
      btn.disabled = false; btn.textContent = label;
    }
  };
  return bg;
}

/* ---------- 1. Exam manager ---------- */

async function xmRenderExams(holder) {
  var L = await lookups();
  var exams = xmSortExams(L.exams);
  var byId = {}; exams.forEach(function (e) { byId[e.id] = e; });
  var today = ymd();
  var upcoming = exams.filter(function (e) { return e.status !== 'done' && e.exam_date && e.exam_date >= today; }).length;
  var done = exams.filter(function (e) { return e.status === 'done'; }).length;
  var esAll = await allCached('exam_subjects');

  var html = page('Exam manager',
    'Create exams, define their subjects and full marks, then jump into marks, results and exam ops',
    '<button class="btn" data-new-wizard>+ New exam</button>' +
    '<button class="btn ghost" data-new-exam>+ One extra dated row</button>');

  html += '<div class="stats">' +
    statTile(exams.length, 'Exams', 'blue') +
    statTile(upcoming, 'Upcoming', 'amber') +
    statTile(done, 'Done', 'green') +
    '</div>';

  var cols = [
    { label: 'Exam', render: function (e) { return '<b>' + esc(e.name) + '</b>' + (e.note ? '<div class="t-sub">' + esc(e.note) + '</div>' : ''); } },
    { label: 'Class', render: function (e) { return esc(xmClsLabel(L.classById[e.class_id])); } },
    { label: 'Date', render: function (e) { return esc(e.exam_date || '—'); } },
    { label: 'Term', render: function (e) { return esc(e.term || '—'); } },
    { label: 'Status', render: function (e) { return chip(e.status || 'upcoming', xmStatusTone(e.status)); } },
    {
      label: 'Subjects', align: 'center', render: function (e) {
        var n = esAll.filter(function (x) { return x.exam_id === e.id; }).length;
        return n ? chip(n + ' subject' + (n === 1 ? '' : 's'), 'gray') : chip('not defined', 'red');
      }
    },
    {
      label: 'Actions', render: function (e) {
        return '<div class="chip-row">' +
          '<button class="btn small" data-edit-exam="' + esc(e.id) + '">Edit</button>' +
          '<button class="btn small ghost" data-subj-exam="' + esc(e.id) + '">Subjects</button>' +
          '<button class="btn small ghost" data-go="marks" data-exam="' + esc(e.id) + '">Marks</button>' +
          '<button class="btn small ghost" data-go="results" data-exam="' + esc(e.id) + '">Results</button>' +
          '<button class="btn small ghost" data-go="seatplan" data-exam="' + esc(e.id) + '">Seat plan</button>' +
          '<button class="btn small ghost" data-go="admitcard" data-exam="' + esc(e.id) + '">Admit cards</button>' +
          '<button class="btn small ghost" data-go="duty" data-exam="' + esc(e.id) + '">Duty</button>' +
          '<button class="btn small ghost" data-go="questionpaper" data-exam="' + esc(e.id) + '">Question paper</button>' +
          '<button class="btn small danger" data-del-exam="' + esc(e.id) + '">Delete</button>' +
          '</div>';
      }
    }
  ];
  html += card('All exams', tableHtml(cols, exams, { empty: 'No exams yet. Click “+ New exam” to create the first one.' }));
  holder.innerHTML = html;

  q('[data-new-wizard]', holder).onclick = function () { xmExamWizard(L, {}); };
  q('[data-new-exam]', holder).onclick = function () { xmExamModal(null, L); };
  qa('[data-edit-exam]', holder).forEach(function (b) {
    b.onclick = function () { xmExamModal(byId[b.dataset.editExam], L); };
  });
  qa('[data-subj-exam]', holder).forEach(function (b) {
    b.onclick = function () { xmSubjectsModal(byId[b.dataset.subjExam], L); };
  });
  qa('[data-del-exam]', holder).forEach(function (b) {
    b.onclick = function () {
      var e = byId[b.dataset.delExam]; if (!e) return;
      confirmBox('Delete “' + e.name + '” together with its exam subjects and all saved marks?', async function () {
        await deleteRow('exams', e.id);
        await deleteWhere('exam_subjects', function (x) { return x.exam_id === e.id; });
        await deleteWhere('marks', function (m) { return m.exam_id === e.id; });
      });
    };
  });
}

/* New / Edit exam modal (modal() re-renders the current screen after save). */
function xmExamModal(exam, L) {
  var statusOpts = [
    { value: 'upcoming', label: 'Upcoming' },
    { value: 'ongoing', label: 'Ongoing' },
    { value: 'done', label: 'Done' }
  ];
  var data = exam || { status: 'upcoming', exam_date: ymd() };
  var textFields = [{ name: 'name' }, { name: 'exam_date' }, { name: 'term' }, { name: 'note' }];
  var body = formHtml([
    { name: 'name', label: 'Exam name (Mid Term, Annual…)' },
    { name: 'exam_date', label: 'Exam date', type: 'date' },
    { name: 'term', label: 'Term' },
    { name: 'note', label: 'Note', type: 'textarea' }
  ], data) +
    '<div class="row">' +
    '<div class="field" style="flex:2"><label>Class and section</label><div id="xm_exam_class"></div></div>' +
    '<div class="field"><label>Status</label>' + selectHtml('status', statusOpts, data.status) + '</div>' +
    '</div>';

  var bg = modal(exam ? 'Edit exam' : 'New exam', body, async function (bg) {
    var f = readForm(bg, textFields);
    var classWrap = q('#xm_exam_class', bg);
    f.class_id = (q('[data-csf="section"]', classWrap) || q('[data-csf="class"]', classWrap) || { value: '' }).value;
    f.status = (q('[name="status"]', bg) || { value: 'upcoming' }).value;
    if (!f.name) throw new Error('Exam name is required.');
    if (!f.class_id) throw new Error('Please pick a class (add one first under Academics → Classes & sections).');
    if (exam) await updateRow('exams', exam.id, f);
    else await insertRow('exams', f);
  });
  var classWrap = q('#xm_exam_class', bg);
  function drawClass(value) {
    classWrap.innerHTML = clsSectionFilterHtml(mineFirst(L.classes), value, { single: true });
    qa('[data-csf]', classWrap).forEach(function (sel) {
      sel.onchange = function () { if (sel.dataset.csf === 'class') drawClass(sel.value); };
    });
  }
  drawClass(data.class_id);
}

/* Exam subjects editor: which subjects + parts the exam covers, with full
   marks and pass mark. Save = deleteWhere(exam_id) then insertMany. */
function xmSubjectsModal(exam, L) {
  (async function () {
    var subs = L.subjects.filter(function (s) { return !exam.class_id || s.class_id === exam.class_id; })
      .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    var existing = (await allCached('exam_subjects')).filter(function (x) { return x.exam_id === exam.id; });
    var bySub = {}; existing.forEach(function (x) { bySub[x.subject_id] = x; });

    var body;
    if (!subs.length) {
      body = emptyState('No subjects are linked to this class yet. Add them under Academics → Subjects (pick this class), then reopen this editor.');
    } else {
      body = '<p class="sub">A subject is part of this exam when at least one full-mark box is above 0. ' +
        'Values start from the subject defaults; saved here they apply only to this exam.</p>' +
        '<div class="tablewrap"><table class="table"><tr><th>Subject</th><th>MCQ full</th><th>CQ full</th><th>Practical full</th><th>Pass mark</th></tr><tbody>' +
        subs.map(function (s) {
          var r = bySub[s.id] || {};
          function val(f) {
            if (r[f] !== undefined && r[f] !== null) return r[f];
            if (f === 'pass_mark') return '';
            return s[f] || 0;
          }
          return '<tr><td>' + esc(s.name) + '</td>' +
            ['mcq_full', 'cq_full', 'practical_full', 'pass_mark'].map(function (f) {
              return '<td><input type="number" min="0" step="any" style="width:92px" data-sub="' + esc(s.id) + '" data-f="' + f + '" value="' + esc(val(f)) + '"></td>';
            }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>';
    }

    modal('Exam subjects — ' + exam.name, body, async function (bg) {
      var tmp = {};
      qa('input[data-sub]', bg).forEach(function (inp) {
        var t = tmp[inp.dataset.sub] || (tmp[inp.dataset.sub] = {});
        t[inp.dataset.f] = xmNum(inp.value);
      });
      var list = [];
      subs.forEach(function (s) {
        var t = tmp[s.id]; if (!t) return;
        var row = {
          exam_id: exam.id, subject_id: s.id,
          mcq_full: t.mcq_full || 0, cq_full: t.cq_full || 0,
          practical_full: t.practical_full || 0, pass_mark: t.pass_mark || 0
        };
        if (row.mcq_full + row.cq_full + row.practical_full > 0) list.push(row);
      });
      await deleteWhere('exam_subjects', function (x) { return x.exam_id === exam.id; });
      await insertMany('exam_subjects', list);
    }, 'Save subjects');
  })();
}

/* ---------- new exam wizard ----------
   What used to need eight hand-typed rows takes one dialog: name the exam, tick
   the classes, tick the subjects (they come from each class's own subject list),
   give a start date and say how many papers sit in a day. The dated routine rows
   are then built for him — Friday, Saturday, holidays and any day he typed in the
   skip box are stepped over — and each paper carries a period, which is what lets
   two exams share one day. */

function xmParseDate(s) {
  var p = String(s || '').split('-');
  return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1);
}

/* dates the wizard must not use, keyed for lookup */
function xmBlockedMap(skipText, holidays) {
  var m = {};
  (String(skipText || '').match(/\d{4}-\d{2}-\d{2}/g) || []).forEach(function (d) { m[d] = true; });
  (holidays || []).forEach(function (h) { if (h.date) m[h.date] = true; });
  return m;
}

function xmWorkingDays(start, count, blocked) {
  var out = [], d = xmParseDate(start), hops = 0;
  while (out.length < count && hops++ < 400) {
    var s = ymd(d), dn = dayName(s);
    if (dn !== 'Friday' && dn !== 'Saturday' && !blocked[s]) out.push(s);
    d = new Date(d.getTime());
    d.setDate(d.getDate() + 1);
  }
  return out;
}

function xmHolidays() {
  return allCached('holidays').catch(function () { return []; });
}

/* the subjects of the ticked classes, one line per subject name — two sections of
   the same class each carry their own "Mathematics" row and he picks it once */
function xmSubjectNames(L, clsIds) {
  var byName = {}, out = [];
  L.subjects.forEach(function (s) {
    if (s.class_id && clsIds.indexOf(s.class_id) < 0) return;
    var n = String(s.name || '').trim();
    if (!n) return;
    if (!byName[n.toLowerCase()]) { byName[n.toLowerCase()] = true; out.push({ name: n, common: !s.class_id }); }
  });
  out.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); });
  return out;
}

/* this class's subject rows for the chosen names. A class-owned row wins over
   a shared row with the same name, so one subject never becomes two papers. */
function xmPickSubjects(L, clsId, names) {
  var wanted = {}, own = {}, shared = {}, out = [], seen = {};
  names.forEach(function (name) { wanted[String(name || '').trim().toLowerCase()] = true; });
  L.subjects.forEach(function (s) {
    var key = String(s.name || '').trim().toLowerCase();
    if (!wanted[key]) return;
    if (s.class_id && String(s.class_id) === String(clsId)) own[key] = s;
    else if (!s.class_id && !shared[key]) shared[key] = s;
  });
  names.forEach(function (name) {
    var key = String(name || '').trim().toLowerCase(), row = own[key] || shared[key];
    if (row && !seen[row.id]) { seen[row.id] = true; out.push(row); }
  });
  return out;
}

function xmExamWizard(L, preset) {
  preset = preset || {};
  var groups = examGroupsOf(L.exams);
  var names = EXAM_NAME_SUGGEST.slice();
  groups.forEach(function (g) { if (names.indexOf(g.name) < 0) names.push(g.name); });
  var classes = mineFirst(L.classes);
  var picked = {};
  if (preset.cls) picked[preset.cls] = true;
  else classes.forEach(function (c) { if (isMyClass(c)) picked[c.id] = true; });

  var body =
    '<div class="xw-grid">' +
    '<div class="field"><label>Exam name</label>' +
    '<input id="xw_name" list="xw_names" value="' + esc(preset.name || '') + '" placeholder="Half Yearly, CT-3, Model Test…" autocomplete="off">' +
    '<datalist id="xw_names">' + names.map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('') + '</datalist>' +
    '<span class="sub">Pick one of your usual names or type a new one.</span></div>' +
    '<div class="field"><label>Start date (leave empty to set dates later)</label>' +
    '<input id="xw_start" type="date" value="' + esc(preset.date || '') + '"></div>' +
    '<div class="field"><label>Papers in one day</label>' +
    '<select id="xw_perday"><option value="1">One</option><option value="2">Two</option></select></div>' +
    '<div class="field"><label>Period of the first paper</label>' +
    '<input id="xw_period" type="number" min="1" max="12" step="1" value="1"></div>' +
    '<div class="field"><label>Leave these days out (optional)</label>' +
    '<input id="xw_skip" value="" placeholder="2026-12-05, 2026-12-12" autocomplete="off"></div>' +
    '</div>' +
    '<div class="xw-cols">' +
    '<div class="field"><label>Classes <button type="button" class="btn small ghost" id="xw_cls_none">Clear</button></label>' +
    '<div class="xw-pick" id="xw_classes">' + (classes.length ? classes.map(function (c) {
      return '<label class="xw-row"><input type="checkbox" value="' + esc(c.id) + '"' + (picked[c.id] ? ' checked' : '') + '>' +
        '<span>' + esc(xmClsLabel(c)) + (isMyClass(c) ? '' : ' <i class="muted">· not mine</i>') + '</span></label>';
    }).join('') : '<p class="muted">No classes yet.</p>') + '</div></div>' +
    '<div class="field"><label>Subjects (one paper each)</label>' +
    '<div class="xw-pick" id="xw_subs"></div></div>' +
    '</div>' +
    '<p class="sub">Friday, Saturday and school holidays are skipped on their own. An exam that already ' +
    'exists is kept — only its missing subjects and dates are added.</p>';

  var bg = modal('New exam', body, async function (b) {
    var name = String(q('#xw_name', b).value || '').trim();
    if (!name) throw new Error('Type the exam name.');
    var clsIds = qa('#xw_classes input:checked', b).map(function (i) { return i.value; });
    if (!clsIds.length) throw new Error('Tick at least one class.');
    var subNames = qa('#xw_subs input:checked', b).map(function (i) { return i.value; });
    if (!subNames.length) throw new Error('Tick at least one subject.');
    var gid = examGid(name);
    var start = String(q('#xw_start', b).value || '').trim();
    var perDay = examInt(q('#xw_perday', b).value, 1, 2, 1);
    var firstPeriod = examInt(q('#xw_period', b).value, 1, 12, 1);
    var blocked = xmBlockedMap(q('#xw_skip', b).value, await xmHolidays());

    var examsAll = await allCached('exams', { force: true, reload: true });
    var esAll = await allCached('exam_subjects', { force: true, reload: true });
    var schAll = await allCached('exam_schedules', { force: true, reload: true });

    var newExams = [], newEs = [], newSch = [], datesUsed = [], kept = 0, papers = 0;
    for (var i = 0; i < clsIds.length; i++) {
      var cid = clsIds[i];
      var own = examsAll.filter(function (e) { return String(e.class_id) === String(cid) && examGid(e.name) === gid; });
      own.sort(function (a, b2) { return String(a.exam_date || '').localeCompare(String(b2.exam_date || '')); });
      var examRow = own[0] || null;
      if (examRow) kept++;
      else {
        examRow = { id: newId(), name: name, class_id: cid, exam_date: start || '', term: preset.term || '', status: 'upcoming', note: preset.note || '' };
        newExams.push(examRow);
        examsAll.push(examRow);
      }
      var subs = xmPickSubjects(L, cid, subNames);
      var days = (start && subs.length) ? xmWorkingDays(start, Math.ceil(subs.length / perDay), blocked) : [];
      var firstDay = days[0] || start;
      if (firstDay && !examRow.exam_date) {
        if (newExams.indexOf(examRow) >= 0) examRow.exam_date = firstDay;
        else { await updateRow('exams', examRow.id, { exam_date: firstDay }); examRow.exam_date = firstDay; }
      }
      for (var k = 0; k < subs.length; k++) {
        var s2 = subs[k];
        if (!esAll.some(function (x) { return x.exam_id === examRow.id && x.subject_id === s2.id; })) {
          var es = { id: newId(), exam_id: examRow.id, subject_id: s2.id,
            mcq_full: Number(s2.mcq_full) || 0, cq_full: Number(s2.cq_full) || 0,
            practical_full: Number(s2.practical_full) || 0, pass_mark: Number(s2.pass_mark) || 0 };
          newEs.push(es);
          esAll.push(es);
        }
        if (!start) continue;
        var d = days[Math.floor(k / perDay)], p = firstPeriod + (k % perDay);
        if (!d) continue;
        if (datesUsed.indexOf(d) < 0) datesUsed.push(d);
        if (schAll.some(function (x) { return x.exam_id === examRow.id && x.date === d && (Number(x.period) || 0) === p; })) continue;
        var row = { id: newId(), exam_id: examRow.id, date: d, period: p, subject_id: s2.id, start_time: '', end_time: '', room: '', note: '' };
        newSch.push(row);
        schAll.push(row);
        papers++;
      }
    }
    if (newExams.length) await insertMany('exams', newExams);
    if (newEs.length) await insertMany('exam_subjects', newEs);
    if (newSch.length) await insertMany('exam_schedules', newSch);
    datesUsed.sort();
    showToast(name + ': ' + clsIds.length + ' class(es), ' + subNames.length + ' subject(s)' +
      (start ? ', ' + papers + ' paper(s)' + (datesUsed.length ? ' from ' + datesUsed[0] + ' to ' + datesUsed[datesUsed.length - 1] : '') : ' — no dates set') +
      (kept ? ' · ' + kept + ' already existed and stayed as they were' : ''), 'ok');
  }, 'Create exam');

  var perDaySel = q('#xw_perday', bg);
  if (perDaySel) perDaySel.value = String(preset.perDay || 1);

  function redrawSubs() {
    var box = q('#xw_subs', bg);
    if (!box) return;
    var ids = qa('#xw_classes input:checked', bg).map(function (i) { return i.value; });
    if (!ids.length) { box.innerHTML = '<p class="muted">Tick a class first.</p>'; return; }
    var subs = xmSubjectNames(L, ids);
    if (!subs.length) { box.innerHTML = '<p class="muted">No subjects are linked to these classes yet. Add them under Academics → Subjects.</p>'; return; }
    var was = {};
    qa('#xw_subs input:checked', bg).forEach(function (i) { was[i.value] = true; });
    var firstGo = !box.dataset.filled;
    box.innerHTML = subs.map(function (s) {
      return '<label class="xw-row"><input type="checkbox" value="' + esc(s.name) + '"' + (firstGo || was[s.name] ? ' checked' : '') + '><span>' + esc(s.name) + '</span></label>';
    }).join('');
    box.dataset.filled = '1';
  }
  qa('#xw_classes input', bg).forEach(function (inp) { inp.onchange = redrawSubs; });
  var cn = q('#xw_cls_none', bg);
  if (cn) cn.onclick = function () {
    qa('#xw_classes input', bg).forEach(function (i) { i.checked = false; });
    redrawSubs();
  };
  redrawSubs();
  return bg;
}

/* ---------- 2. Marks entry ---------- */

async function xmRenderMarks(holder, params) {
  params = params || {};
  var L = await lookups();
  var exams = xmSortExams(L.exams);
  var groups = examGroupsOf(exams);

  var html = page('Marks entry', 'Enter obtained marks per student, per exam subject',
    '<button class="btn ghost" data-go="exams">Exam manager</button>');

  if (!exams.length) {
    holder.innerHTML = html + emptyState('No exams yet — create one under Exam Manager → Exam manager first.') +
      '<div class="chip-row"><button class="btn" data-go="exams">Go to Exam manager</button></div>';
    return;
  }

  var group = examGroupOf(groups, params.exam) || groups[0];
  var classRows = L.classes.filter(function (c) { return group.classes.indexOf(String(c.id)) >= 0; });
  var clsId = params.cls ? clsFilterIds(classRows, params.cls)[0] : (classRows[0] || {}).id || '';
  var exam = examGroupAnchor(group, clsId);
  var esList = (await allCached('exam_subjects')).filter(function (x) { return x.exam_id === exam.id; })
    .sort(function (a, b) {
      return String((L.subjectById[a.subject_id] || {}).name || '').localeCompare(String((L.subjectById[b.subject_id] || {}).name || ''));
    });

  function bindTop() {
    var examSel = q('[name="f-exam"]', holder);
    if (examSel) examSel.onchange = function () { go('marks', { exam: this.value, cls: '' }); };
    var classWrap = q('#xm_marks_class', holder);
    if (classWrap) wireClsSectionFilter(classWrap, function (value) { go('marks', { exam: group.gid, cls: value }); });
  }

  /* filter bar: exam NAME once, then separate Class and Section picks */
  var examOpts = examGroupOptions(groups);
  var subjectId = esList.some(function (x) { return x.subject_id === params.subject; })
    ? params.subject : (esList.length ? esList[0].subject_id : '');
  var subjOpts = esList.map(function (x) {
    return { value: x.subject_id, label: ((L.subjectById[x.subject_id] || {}).name || '?') + ' (/' + xmFullOf(x) + ')' };
  });
  html += filterBar(
    '<div class="field" style="margin:0;min-width:240px"><label>Exam</label>' + selectHtml('f-exam', examOpts, group.gid) + '</div>' +
    '<div class="field" style="margin:0;min-width:220px"><label>Class and section</label><span id="xm_marks_class">' +
      clsSectionFilterHtml(classRows, clsId, { single: true }) + '</span></div>' +
    (subjOpts.length ? '<div class="field" style="margin:0;min-width:200px"><label>Subject</label>' + selectHtml('f-subject', subjOpts, subjectId) + '</div>' : '')
  );

  if (!esList.length) {
    html += card('No subjects defined',
      emptyState('This exam does not cover any subjects yet. Open Exam manager → “Subjects” for “' + exam.name + '” and set the MCQ / CQ / Practical full marks.'));
    holder.innerHTML = html;
    bindTop();
    return;
  }

  var es = esList.filter(function (x) { return x.subject_id === subjectId; })[0];
  var parts = xmPartsOf(es);
  var totalFull = xmFullOf(es);
  var subName = (L.subjectById[subjectId] || {}).name || '?';
  if (!parts.length) {
    html += card(subName, emptyState('Every full mark for “' + subName + '” is 0. Define at least one part (MCQ / CQ / Practical) in Exam manager → Subjects.'));
    holder.innerHTML = html;
    bindTop();
    q('[name="f-subject"]', holder).onchange = function () { go('marks', { exam: group.gid, cls: clsId, subject: this.value }); };
    return;
  }

  var rule = await gradeRule();
  var roster = await rosterForClass(exam.class_id);
  if (!roster.length) {
    html += card(subName, emptyState('No active students in ' + xmClsLabel(L.classById[exam.class_id]) + '. Add them under Students → Roster.'));
    holder.innerHTML = html;
    bindTop();
    q('[name="f-subject"]', holder).onchange = function () { go('marks', { exam: group.gid, cls: clsId, subject: this.value }); };
    return;
  }

  /* the marks already stored for this exam + subject — part rows only; the
     authoritative part='total' row is written by Save, never loaded into cells */
  var old = {};
  (await allCached('marks')).forEach(function (m) {
    if (m.exam_id !== exam.id || m.subject_id !== subjectId || m.part === 'total') return;
    var s = old[m.student_id] || (old[m.student_id] = {});
    s[m.part] = xmNum(m.obtained);
  });
  /* baseline of what is in the database, so unsaved edits show up and Save can
     skip every student whose marks have not changed */
  var saved = {};
  roster.forEach(function (s) { saved[s.id] = Object.assign({}, old[s.id] || {}); });

  var cols = [
    { label: 'Roll', render: function (s) { return esc(s.roll || '—'); } },
    { label: 'Student', render: function (s) { return esc(s.name); } }
  ];
  parts.forEach(function (p) {
    cols.push({
      label: p.label + ' /' + p.full, align: 'right', render: function (s) {
        var v = (old[s.id] || {})[p.key];
        return '<input type="number" min="0" max="' + p.full + '" step="any" inputmode="decimal" autocomplete="off" ' +
          'class="mk-in" style="width:84px" ' +
          'data-stu="' + esc(s.id) + '" data-part="' + p.key + '" data-full="' + p.full + '" ' +
          'data-label="' + esc(p.label) + '" ' +
          'data-tip="' + esc(p.label + ' marks for ' + s.name + ' — full ' + p.full) + '" ' +
          'title="' + esc(p.label + ' — full ' + p.full) + '" ' +
          'value="' + (v === undefined || v === null ? '' : esc(v)) + '">';
      }
    });
  });
  cols.push({ label: 'Total /' + totalFull, align: 'right', render: function () { return '<span class="mk-total">—</span>'; } });
  cols.push({ label: '% / Grade', align: 'right', render: function () { return '<span class="mk-chip"></span>'; } });

  /* batch helpers + live progress, above the grid. Nothing here touches the
     database — only the Save marks button does. */
  var tools = '<div id="xm-flash"></div>' +
    '<div class="mk-tools">' +
    '<div class="mk-tools-row">' +
    '<div class="mk-jump"><label for="mk-filter">Find a student (roll or name)</label>' +
    '<input id="mk-filter" type="text" autocomplete="off" placeholder="Type a roll or a name"></div>' +
    '<div class="chip-row mk-btns">' +
    '<button class="btn small ghost" data-mk-fill-zero>Fill remaining with 0</button>' +
    '<button class="btn small ghost" data-mk-absent-all>Mark all rows absent (0)</button>' +
    '<button class="btn small ghost" data-mk-clear-unsaved>Clear unsaved cells</button>' +
    '</div>' +
    '</div>' +
    '<div class="mk-progress">' +
    '<span id="mk-count" class="chip blue">0 of ' + roster.length + ' entered</span>' +
    '<span id="mk-avg" class="sub" style="margin:0"></span>' +
    '<span id="mk-showing" class="sub" style="margin:0"></span>' +
    '</div>' +
    '<div id="mk-notice" class="mk-notice"></div>' +
    '<p class="mk-help">Click a box and type the marks. <b>Tab</b> / <b>Shift-Tab</b> move across ' +
    parts.map(function (p) { return p.label; }).join(' / ') + ' in the same row, <b>Enter</b> jumps to the next student, ' +
    '<b>Up</b> / <b>Down</b> move down the same column. A row with a gold edge is changed but not saved yet. ' +
    'Nothing is written to the database until you press Save marks.</p>' +
    '</div>';

  html += card(subName + ' · ' + exam.name + ' · ' + xmClsLabel(L.classById[exam.class_id]) +
    ' — ' + parts.map(function (p) { return p.label + ' /' + p.full; }).join(' + ') + ' = ' + totalFull,
    tools +
    tableHtml(cols, roster, {
      rowAttrs: function (s) {
        return 'class="mk-row" data-row-stu="' + esc(s.id) + '" data-roll="' + esc(s.roll || '') + '" ' +
          'data-name="' + esc(String(s.name || '').toLowerCase()) + '"';
      }, empty: 'No students in this class.'
    }) +
    '<div class="chip-row" style="margin-top:12px"><button class="btn" data-save-marks>Save marks</button>' +
    '<span class="sub" style="margin:0">Blank cells are left unsaved. Only the rows you changed are written.</span></div>');
  holder.innerHTML = html;

  var filterInp = q('#mk-filter', holder);
  var countEl = q('#mk-count', holder);
  var avgEl = q('#mk-avg', holder);
  var showingEl = q('#mk-showing', holder);
  var noticeEl = q('#mk-notice', holder);
  var saveBtn = q('[data-save-marks]', holder);

  function allRows() { return qa('.mk-row', holder); }
  function visibleRows() {
    return allRows().filter(function (tr) { return tr.style.display !== 'none'; });
  }
  function cellsOf(tr) { return qa('.mk-in', tr); }
  function rollOf(tr) { return tr.dataset.roll || '—'; }
  function nameOf(tr) { return (L.studentById[tr.dataset.rowStu] || {}).name || 'Student'; }

  /* one cell, checked against that part's full marks */
  function cellProblem(inp) {
    var raw = inp.value.trim();
    if (raw === '') return '';
    var v = Number(raw);
    var label = inp.dataset.label || inp.dataset.part;
    var full = Number(inp.dataset.full);
    if (isNaN(v)) return label + ' “' + raw + '” is not a number.';
    if (v < 0) return label + ' cannot be below 0.';
    if (v > full) return label + ' ' + raw + ' is above the full marks ' + full + '.';
    return '';
  }
  /* does this row differ from what is saved? */
  function rowChanged(tr) {
    var base = saved[tr.dataset.rowStu] || {};
    var vals = {};
    cellsOf(tr).forEach(function (inp) {
      var raw = inp.value.trim();
      if (raw !== '' && !isNaN(Number(raw))) vals[inp.dataset.part] = Number(raw);
    });
    for (var i = 0; i < parts.length; i++) {
      var k = parts[i].key;
      var had = base[k], has = vals[k];
      var hadBlank = (had === undefined || had === null);
      var hasBlank = (has === undefined || has === null);
      if (hadBlank !== hasBlank) return true;
      if (!hadBlank && xmNum(had) !== xmNum(has)) return true;
    }
    return false;
  }

  /* live maths for one row: running total, percentage, grade chip, validation */
  function recalcRow(tr) {
    var sum = 0, any = false, all = true;
    cellsOf(tr).forEach(function (inp) {
      var raw = inp.value.trim();
      var prob = cellProblem(inp);
      if (prob) {
        inp.classList.add('mk-bad');
        inp.setAttribute('aria-invalid', 'true');
        inp.title = prob;
        inp.style.borderColor = '#dc2626';
      } else {
        inp.classList.remove('mk-bad');
        inp.removeAttribute('aria-invalid');
        inp.title = inp.dataset.tip || '';
        inp.style.borderColor = '';
        if (raw !== '') { any = true; sum += Number(raw); }
      }
      if (raw === '') all = false;
    });
    var tot = q('.mk-total', tr), chipSlot = q('.mk-chip', tr);
    if (tot && chipSlot) {
      if (!any) { tot.textContent = '—'; chipSlot.innerHTML = ''; }
      else {
        tot.textContent = xmRound1(sum) + ' / ' + totalFull;
        var pct = totalFull > 0 ? sum / totalFull * 100 : null;
        var g = gradeFor(pct, rule);
        chipSlot.innerHTML = chip(xmRound1(pct) + '% · ' + g.grade,
          inpIsBad(tr) ? 'red' : xmGradeTone(g.grade));
      }
    }
    tr.classList.toggle('mk-partial', any && !all);
    tr.classList.toggle('mk-dirty', rowChanged(tr));
  }
  function inpIsBad(tr) { return qa('.mk-in.mk-bad', tr).length > 0; }

  /* live batch progress for the whole grid */
  function recomputeSummary() {
    var rows = allRows();
    var entered = 0, sumPct = 0, dirty = 0, bad = 0;
    rows.forEach(function (tr) {
      bad += qa('.mk-in.mk-bad', tr).length;
      if (tr.classList.contains('mk-dirty')) dirty++;
      var inps = cellsOf(tr), filled = 0, sum = 0;
      inps.forEach(function (inp) {
        if (inp.classList.contains('mk-bad')) return;
        var raw = inp.value.trim();
        if (raw === '') return;
        filled++; sum += Number(raw);
      });
      if (inps.length && filled === inps.length) {
        entered++;
        sumPct += totalFull > 0 ? sum / totalFull * 100 : 0;
      }
    });
    countEl.textContent = entered + ' of ' + rows.length + ' entered';
    countEl.className = 'chip ' + (rows.length && entered === rows.length ? 'green' : 'blue');
    countEl.title = 'A row counts as entered when every ' +
      parts.map(function (p) { return p.label; }).join(' / ') + ' box in it has a mark.';
    avgEl.textContent = entered ? 'Average of entered rows: ' + xmRound1(sumPct / entered) + '%' : 'Average: —';
    var shown = visibleRows().length;
    showingEl.textContent = shown === rows.length ? '' : 'Showing ' + shown + ' of ' + rows.length + ' students';
    if (bad) setNotice(bad + ' box' + (bad === 1 ? '' : 'es') + ' above the full marks or not a number — fix them before saving.', 'warn');
    else if (dirty) setNotice(dirty + ' row' + (dirty === 1 ? '' : 's') + ' changed and not saved yet.', null);
    else setNotice('', null);
  }
  function setNotice(text, tone) {
    noticeEl.textContent = text || '';
    noticeEl.className = 'mk-notice' + (tone === 'warn' ? ' warn' : '');
  }

  allRows().forEach(recalcRow);
  recomputeSummary();

  /* keep the save-result message honest: drop it as soon as he edits again */
  holder.addEventListener('input', function (e) {
    var inp = e.target && e.target.closest ? e.target.closest('.mk-in') : null;
    if (!inp || !holder.contains(inp)) return;
    recalcRow(inp.closest('tr'));
    recomputeSummary();
    xmFlash(holder, '', '');
  });

  /* typing replaces what is in the box */
  holder.addEventListener('focusin', function (e) {
    var inp = e.target;
    if (!inp || !inp.classList || !inp.classList.contains('mk-in')) return;
    try { inp.select(); } catch (err) { /* some browsers refuse number inputs */ }
  });

  function focusCell(cell) {
    if (!cell) return null;
    cell.focus();
    try { cell.select(); } catch (e) { /* ignore */ }
    if (cell.scrollIntoView) { try { cell.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ } }
    return cell;
  }

  /* keyboard: Tab across the parts of a row, Enter to the next student,
     Up / Down through the same column */
  holder.addEventListener('keydown', function (e) {
    var inp = e.target && e.target.closest ? e.target.closest('.mk-in') : null;
    if (!inp || !holder.contains(inp)) return;
    var key = e.key;
    if (key !== 'Tab' && key !== 'Enter' && key !== 'ArrowUp' && key !== 'ArrowDown') return;
    var tr = inp.closest('tr');
    var cells = cellsOf(tr);
    var idx = cells.indexOf(inp);
    var rows = visibleRows();
    var rIdx = rows.indexOf(tr);
    if (key === 'Tab') {
      var cIdx = idx + (e.shiftKey ? -1 : 1);
      var target = null;
      if (cIdx < 0) {
        var prev = rows[rIdx - 1];
        if (prev) { var pc = cellsOf(prev); target = pc[pc.length - 1]; }
      } else if (cIdx >= cells.length) {
        target = (cellsOf(rows[rIdx + 1] || null) || [])[0] || null;
      } else target = cells[cIdx];
      if (!target) return;          /* first / last row: let Tab leave the grid */
      e.preventDefault();
      focusCell(target);
    } else if (key === 'Enter') {
      e.preventDefault();
      focusCell(cellsOf(rows[rIdx + 1])[0]);
    } else {
      e.preventDefault();           /* stop the number spinner, move instead */
      var row = rows[rIdx + (key === 'ArrowDown' ? 1 : -1)];
      if (row) { var cc = cellsOf(row); focusCell(cc[Math.min(idx, cc.length - 1)]); }
    }
  });

  /* jump-to filter: hides rows only, never changes data */
  function applyFilter(term) {
    var t = String(term || '').trim().toLowerCase();
    var shown = 0;
    allRows().forEach(function (tr) {
      var hit = !t ||
        String(tr.dataset.roll || '').toLowerCase().indexOf(t) >= 0 ||
        String(tr.dataset.name || '').indexOf(t) >= 0;
      tr.classList.toggle('mk-hidden', !hit);
      tr.style.display = hit ? '' : 'none';
      if (hit) shown++;
    });
    recomputeSummary();
    if (t && !shown) setNotice('No student here matches “' + t + '”. Clear the box to see all ' + allRows().length + ' rows.', 'warn');
    return shown;
  }
  filterInp.oninput = function () { applyFilter(this.value); };
  filterInp.onkeydown = function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      var first = visibleRows()[0];
      if (first) focusCell(cellsOf(first)[0]);
    } else if (e.key === 'Escape') { this.value = ''; applyFilter(''); }
  };

  function noRowsShown() {
    setNotice('No rows are shown — clear the “Find a student” box first, or the buttons work on every row.', 'warn');
    return false;
  }

  q('[data-mk-fill-zero]', holder).onclick = function () {
    var rows = visibleRows();
    if (!rows.length) return noRowsShown();
    var blanks = [];
    rows.forEach(function (tr) {
      cellsOf(tr).forEach(function (inp) { if (inp.value.trim() === '') blanks.push(inp); });
    });
    if (!blanks.length) { setNotice('Every box you can see already has a mark.', null); return; }
    xmConfirmNote('Put 0 in the ' + blanks.length + ' empty box' + (blanks.length === 1 ? '' : 'es') +
      ' you can see (' + rows.length + ' row' + (rows.length === 1 ? '' : 's') +
      ' shown). Nothing is saved until you press Save marks.', function () {
        var touched = {};
        blanks.forEach(function (inp) { inp.value = '0'; touched[inp.closest('tr').dataset.rowStu] = inp.closest('tr'); });
        Object.keys(touched).forEach(function (k) { recalcRow(touched[k]); });
        recomputeSummary();
        setNotice('Filled ' + blanks.length + ' empty box' + (blanks.length === 1 ? '' : 'es') + ' with 0 — press Save marks to keep them.', null);
      }, 'Yes, fill with 0');
  };

  q('[data-mk-absent-all]', holder).onclick = function () {
    var rows = visibleRows();
    if (!rows.length) return noRowsShown();
    xmConfirmNote('Mark all ' + rows.length + ' shown student' + (rows.length === 1 ? '' : 's') +
      ' absent by setting every box to 0? Marks already typed here for these rows are overwritten, ' +
      'and nothing is saved until you press Save marks.', function () {
        rows.forEach(function (tr) {
          cellsOf(tr).forEach(function (inp) { inp.value = '0'; });
          recalcRow(tr);
        });
        recomputeSummary();
        setNotice('Set ' + rows.length + ' row' + (rows.length === 1 ? '' : 's') + ' to 0 — press Save marks to keep them.', null);
      }, 'Yes, mark absent');
  };

  q('[data-mk-clear-unsaved]', holder).onclick = function () {
    var rows = visibleRows();
    if (!rows.length) return noRowsShown();
    var dirty = rows.filter(rowChanged);
    if (!dirty.length) { setNotice('Nothing to clear — every shown row still matches the saved marks.', null); return; }
    xmConfirmNote('Reset the ' + dirty.length + ' changed row' + (dirty.length === 1 ? '' : 's') +
      ' you can see back to the marks that are already saved? What you typed here but have not saved is lost.',
      function () {
        dirty.forEach(function (tr) {
          var base = saved[tr.dataset.rowStu] || {};
          cellsOf(tr).forEach(function (inp) {
            var v = base[inp.dataset.part];
            inp.value = (v === undefined || v === null) ? '' : String(v);
          });
          recalcRow(tr);
        });
        recomputeSummary();
        setNotice('Cleared ' + dirty.length + ' row' + (dirty.length === 1 ? '' : 's') + ' back to the saved marks.', null);
      }, 'Yes, reset them');
  };

  bindTop();
  q('[name="f-subject"]', holder).onchange = function () { go('marks', { exam: group.gid, cls: clsId, subject: this.value }); };

  saveBtn.onclick = async function () {
    /* validate the whole grid first — refuse rather than clamp */
    var problems = [];
    allRows().forEach(function (tr) {
      cellsOf(tr).forEach(function (inp) {
        var prob = cellProblem(inp);
        if (prob) problems.push('Roll ' + rollOf(tr) + ' · ' + nameOf(tr) + ': ' + prob);
      });
    });
    if (problems.length) {
      allRows().forEach(recalcRow);
      var shownProblems = problems.slice(0, 12).join('\n');
      xmFlash(holder, 'error', 'Not saved — ' + problems.length + ' mark' + (problems.length === 1 ? '' : 's') +
        ' to fix:\n' + shownProblems + (problems.length > 12 ? '\n… and ' + (problems.length - 12) + ' more.' : ''));
      recomputeSummary();
      return;
    }

    /* build one batch: only the rows that changed, parts + the authoritative total */
    var changed = {}, rowsOut = [];
    allRows().forEach(function (tr) {
      if (!rowChanged(tr)) return;
      var sid = tr.dataset.rowStu;
      var vals = {}, sum = 0, any = false;
      cellsOf(tr).forEach(function (inp) {
        var raw = inp.value.trim();
        if (raw === '') return;
        vals[inp.dataset.part] = Number(raw);
        sum += Number(raw);
        any = true;
      });
      changed[sid] = 1;
      parts.forEach(function (p) {
        if (vals[p.key] !== undefined) {
          rowsOut.push({ exam_id: exam.id, student_id: sid, subject_id: subjectId, part: p.key, obtained: vals[p.key], full: p.full });
        }
      });
      if (any) rowsOut.push({ exam_id: exam.id, student_id: sid, subject_id: subjectId, part: 'total', obtained: sum, full: totalFull });
    });
    var changedIds = Object.keys(changed);
    if (!changedIds.length) {
      xmFlash(holder, 'ok', 'Nothing to save — every row still matches the marks in the record book.');
      return;
    }

    saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
    setBusy(true);
    try {
      await deleteWhere('marks', function (m) {
        return m.exam_id === exam.id && m.subject_id === subjectId && changed[m.student_id] === 1;
      });
      await insertMany('marks', rowsOut);
      /* the grid now equals the database: re-baseline so the gold edge disappears */
      allRows().forEach(function (tr) {
        var sid = tr.dataset.rowStu;
        var vals = {};
        cellsOf(tr).forEach(function (inp) {
          var raw = inp.value.trim();
          if (raw !== '') vals[inp.dataset.part] = Number(raw);
        });
        saved[sid] = vals;
        recalcRow(tr);
      });
      recomputeSummary();
      xmFlash(holder, 'ok', 'Saved ' + changedIds.length + ' student row' + (changedIds.length === 1 ? '' : 's') +
        ' (' + rowsOut.length + ' mark rows) for ' + subName + ' — ' + exam.name + '.');
    } catch (e) {
      xmFlash(holder, 'error', 'Could not save: ' + (e && e.message || e));
    } finally {
      setBusy(false);
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save marks';
    }
  };
}

/* ---------- 3. Results ---------- */

async function xmRenderResults(holder, params) {
  params = params || {};
  var L = await lookups();
  var exams = xmSortExams(L.exams), groups = examGroupsOf(exams);
  if (!exams.length) {
    holder.innerHTML = page('Results') + emptyState('No exams yet — create one under Exam Manager → Exam manager.') +
      '<div class="chip-row"><button class="btn" data-go="exams">Go to Exam manager</button></div>';
    return;
  }
  var group = examGroupOf(groups, params.exam) || groups[0];
  var classRows = L.classes.filter(function (c) { return group.classes.indexOf(String(c.id)) >= 0; });
  var clsCur = params.cls && params.cls !== 'all' ? params.cls : '';
  var classIds = clsCur ? clsFilterIds(classRows, clsCur) : group.classes.slice();
  var anchors = classIds.map(function (id) { return examGroupAnchor(group, id); }).filter(Boolean);
  var exam = anchors[0] || group.rows[0];
  var examIds = anchors.map(function (e) { return e.id; });
  var rows = [], rule = GRADE_RULE_DEFAULT;
  for (var i = 0; i < anchors.length; i++) {
    var part = await examResults(anchors[i].id, anchors[i].class_id || classIds[i]);
    rows = rows.concat(part.rows);
    rule = part.rule || rule;
  }
  rows.sort(function (a, b) { return b.pct - a.pct; });
  var classLabel = clsCur
    ? (clsFilterIds(classRows, clsCur).length === 1 ? clsName(L.classById[clsFilterIds(classRows, clsCur)[0]]) :
      clsBase(L.classById[clsFilterIds(classRows, clsCur)[0]]) + ' — all sections')
    : 'All exam classes';
  var school = await getSchool() || { name: 'School' };
  var passCur = params.pass || '';
  var passOpts = [
    { value: '', label: 'All students' },
    { value: 'pass', label: 'Passed only' },
    { value: 'fail', label: 'Failed only' }
  ];
  var html = page('Results', group.name + ' — ranked by overall percentage',
    '<button class="btn ghost" data-print-results>Print results</button>' +
    '<button class="btn ghost" data-go="marks" data-exam="' + esc(group.gid) + '" data-cls="' + esc(clsCur) + '">Marks entry</button>');

  html += filterBar(
    '<div class="field" style="margin:0;min-width:200px"><label>Exam</label>' + selectHtml('f-exam', examGroupOptions(groups), group.gid) + '</div>' +
    '<div class="field" style="margin:0;min-width:220px"><label>Class and section</label><span id="xm_results_class">' +
      clsSectionFilterHtml(classRows, clsCur, { withAll: true, allLabel: 'All exam classes' }) + '</span></div>' +
    '<div class="field" style="margin:0;min-width:140px"><label>Status</label>' + selectHtml('f-pass', passOpts, passCur) + '</div>'
  );

  if (passCur === 'pass') rows = rows.filter(function (r) { return !r.failed; });
  else if (passCur === 'fail') rows = rows.filter(function (r) { return r.failed; });

  function bindFilters() {
    var fe = q('[name="f-exam"]', holder);
    if (fe) fe.onchange = function () { go('results', { exam: this.value, cls: '' }); };
    var classWrap = q('#xm_results_class', holder);
    if (classWrap) wireClsSectionFilter(classWrap, function (value) {
      go('results', { exam: group.gid, cls: value, pass: passCur });
    });
    var passSel = q('[name="f-pass"]', holder);
    if (passSel) passSel.onchange = function () { go('results', { exam: group.gid, cls: clsCur, pass: this.value }); };
  }

  if (!rows.length) {
    html += card('Result table', emptyState('No marks recorded for this exam yet. Enter them under Exam Manager → Marks entry.') +
      '<div class="chip-row"><button class="btn" data-go="marks" data-exam="' + esc(group.gid) + '" data-cls="' + esc(clsCur) + '">Enter marks</button></div>');
    holder.innerHTML = html;
    bindFilters();
    return;
  }

  var esList = (await allCached('exam_subjects')).filter(function (x) { return examIds.indexOf(x.exam_id) >= 0; });
  var subjectCols = [], seenSub = {};
  esList.forEach(function (x) {
    if (seenSub[x.subject_id]) return;
    seenSub[x.subject_id] = true;
    subjectCols.push({ id: x.subject_id, name: (L.subjectById[x.subject_id] || {}).name || '?' });
  });
  subjectCols.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  if (!subjectCols.length) {
    var nameToId = {};
    L.subjects.forEach(function (s) { nameToId[s.name] = s.id; });
    rows.forEach(function (r) {
      r.lines.forEach(function (ln) { if (!seenSub[ln.subject]) { seenSub[ln.subject] = true; subjectCols.push({ id: nameToId[ln.subject] || ln.subject, name: ln.subject }); } });
    });
  }

  var dm = {};
  (await allCached('marks')).forEach(function (m) {
    if (examIds.indexOf(m.exam_id) < 0) return;
    var k = m.student_id + '|' + (m.subject_id || '_');
    var d = dm[k] || (dm[k] = { partO: 0, partF: 0, tot: null });
    if (m.part === 'total') d.tot = { o: xmNum(m.obtained), f: xmNum(m.full) };
    else { d.partO += xmNum(m.obtained); d.partF += xmNum(m.full); }
  });
  function dispObtFull(stuId, subId) {
    var d = dm[stuId + '|' + subId];
    if (!d) return null;
    return d.tot ? { obtained: d.tot.o, full: d.tot.f } : { obtained: d.partO, full: d.partF };
  }

  var cols = [
    { label: '#', align: 'right', render: function (r, i) { return '<b>' + (i + 1) + '</b>'; } },
    { label: 'Student', render: function (r) {
      return '<b>' + esc(r.student.name) + '</b><div class="t-sub">Roll ' + esc(r.student.roll || '—') + ' · ' + esc(r.className) + '</div>';
    } }
  ];
  subjectCols.forEach(function (sc) {
    cols.push({
      label: sc.name, align: 'right', render: function (r) {
        var d = dispObtFull(r.student.id, sc.id);
        if (!d || (d.obtained === 0 && d.full === 0)) return '<span class="sub">—</span>';
        var pct = d.full > 0 ? d.obtained / d.full * 100 : null;
        var g = gradeFor(pct, rule);
        return esc(d.obtained) + ' / ' + esc(d.full) + ' ' + chip(g.grade, xmGradeTone(g.grade));
      }
    });
  });
  cols.push({ label: 'Total %', align: 'right', render: function (r) { return chip(xmRound1(r.pct) + '%', xmGradeTone(r.grade)); } });
  cols.push({ label: 'GPA', align: 'right', render: function (r) { return esc((r.gp == null ? '-' : r.gp.toFixed(2))); } });
  cols.push({ label: 'Grade', render: function (r) { return chip(gradeFor(r.pct, rule).grade, xmGradeTone(r.grade)) + (r.failed ? ' ' + chip('Fail', 'red') : ''); } });
  cols.push({ label: 'Report card', render: function (r) {
    return '<button class="btn small ghost" data-go="studentreport" data-stu="' + esc(r.student.id) + '">Report card</button>';
  } });

  var avg = rows.reduce(function (t, r) { return t + r.pct; }, 0) / rows.length;
  html += '<div class="stats">' +
    statTile(rows.length, 'Students ranked', 'blue') +
    statTile(xmRound1(avg) + '%', 'Average %', 'amber') +
    statTile(rows[0].student.name + ' (' + xmRound1(rows[0].pct) + '%)', 'Top performer', 'green') +
    '</div>';
  var printHead = '<h2 style="margin:14px 0 2px">' + esc(schoolName(school)) + '</h2>' +
    '<p class="sub" style="margin:0 0 6px">Results — ' + esc(group.name) + ' · ' + esc(classLabel) + ' · generated ' + esc(ymd()) + '</p>';
  html += '<div id="xm-print">' + printHead +
    card('Results — ' + group.name + ' · ' + classLabel, tableHtml(cols, rows)) + '</div>';
  holder.innerHTML = html;
  bindFilters();
  q('[data-print-results]', holder).onclick = function () {
    var node = q('#xm-print', holder);
    if (node) printArea(node);
  };
}

function xmBindResultFilters(holder, group) {
  var fe = q('[name="f-exam"]', holder), classWrap = q('#xm_results_class', holder);
  if (fe) fe.onchange = function () { go('results', { exam: this.value, cls: '' }); };
  if (classWrap) wireClsSectionFilter(classWrap, function (value) { go('results', { exam: group.gid, cls: value }); });
}

/* Registered screen keys in this file: exams, marks, results */
