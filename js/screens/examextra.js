/* js/screens/examextra.js — grouped exam routines, copies and room reports.
   Writes schedules and additive subject metadata; never rewrites seating/duties.
   All top-level names start with Ex. */
screen('examroutine', { title: 'Exam Routine', render: ExRenderExamRoutine });
screen('examcopies', { title: 'Exam Copies Manager', render: ExRenderExamCopies });
screen('roomreports', { title: 'All Room Reports', render: ExRenderRoomReports });

var ExSuggest = null;
var ExPTStyle = 'border:1px solid #333;padding:4px 6px;vertical-align:top';

/* IDs used by selectors are group IDs; id/exam remain real database anchors. */
function ExExamPick(exams, params) {
  var groups = examGroupsOf(exams);
  var group = examGroupOf(groups, (params || {}).exam) || groups[0] || null;
  var anchor = group ? examGroupAnchor(group, (params || {}).cls) : null;
  return { id: anchor ? anchor.id : '', exam: anchor, group: group, gid: group ? group.gid : '' };
}
function ExExamOptions(exams) { return examGroupOptions(examGroupsOf(exams)); }
function ExGroupClasses(L, group) {
  return L.classes.filter(function (c) { return !group.classes.length || group.classes.indexOf(String(c.id)) >= 0; });
}
function ExClassValue(classes, value) {
  return value && value !== 'all' && clsFilterIds(classes, value).length ? value : '';
}
function ExClsLabel(L, value) {
  if (!value) return 'All classes';
  var rows = clsFilterIds(L.classes, value);
  return rows.length === 1 ? clsName(L.classById[rows[0]]) : (rows.length ? clsBase(L.classById[rows[0]]) + ' — all sections' : 'Unknown class');
}
function ExNoExamsMsg() { return 'No exams yet. Create one with + New exam in Exam routine or Exam manager.'; }
function ExInGroup(group, row) { return group.ids.indexOf(row.exam_id) >= 0; }
function ExExamRow(group, id) { return group.rows.filter(function (r) { return r.id === id; })[0] || null; }
function ExSubjectName(L, id) { return (L.subjectById[id] || {}).name || '(missing subject)'; }
/* A routine's class is its actual exam row, not the currently selected anchor.
   Legacy class-less exams can be scoped by a class-specific subject. */
function ExScheduleClasses(L, group, row) {
  var exam = ExExamRow(group, row.exam_id);
  if (!exam) return [];
  var subject = L.subjectById[row.subject_id] || {};
  if (exam.class_id) {
    if (subject.class_id && subject.class_id !== exam.class_id) return [];
    return [exam.class_id];
  }
  if (subject.class_id) return ExGroupClasses(L, group).some(function (c) { return c.id === subject.class_id; }) ? [subject.class_id] : [];
  return ExGroupClasses(L, group).map(function (c) { return c.id; });
}
function ExScheduleMatches(L, group, row, value) {
  return ExScheduleClasses(L, group, row).some(function (id) { return clsFilterMatch(ExGroupClasses(L, group), value, id); });
}
function ExScheduleLabel(L, group, row) {
  return ExScheduleClasses(L, group, row).map(function (id) { return clsName(L.classById[id]); }).join(', ') || 'Invalid class / subject';
}
function ExSubjectList(L, esList, clsId) {
  var seen = Object.create(null), out = [];
  var source = esList.length ? esList : L.subjects.map(function (s) { return { subject_id: s.id }; });
  source.forEach(function (x) {
    var s = L.subjectById[x.subject_id];
    if (!s || (s.class_id && s.class_id !== clsId) || seen[s.id]) return;
    seen[s.id] = true;
    out.push({ id: s.id, name: s.name, mcq: Number(x.mcq_full == null ? s.mcq_full : x.mcq_full) || 0,
      cq: Number(x.cq_full == null ? s.cq_full : x.cq_full) || 0,
      practical: Number(x.practical_full == null ? s.practical_full : x.practical_full) || 0 });
  });
  return out.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
}
function ExLayoutCells(layout) {
  if (typeof layout === 'string') { try { layout = JSON.parse(layout); } catch (e) { layout = []; } }
  return Array.isArray(layout) ? layout : [];
}
function ExPlanStudents(plan, studentById) {
  var seen = Object.create(null), list = [];
  ExLayoutCells(plan.layout).forEach(function (c) {
    var s = c && c.student_id ? studentById[c.student_id] : null;
    if (s && s.status !== 'archived' && !seen[s.id]) {
      seen[s.id] = true;
      list.push({ student: s, seat: c.seat, roll: c.roll });
    }
  });
  return list;
}
function ExRoomName(name) { return String(name || '').trim().replace(/\s+/g, ' ') || 'Main room'; }
function ExRoomKey(name) { return ExRoomName(name).toLowerCase(); }
function ExCopiesNeeded(seated, absent, spare) {
  var expected = Math.max(0, (Number(seated) || 0) - Math.max(0, Number(absent) || 0));
  return Math.ceil(expected * (100 + Math.max(0, Number(spare) || 0)) / 100);
}
async function ExSettingMap() {
  var rows = await allCached('settings'), map = Object.create(null);
  rows.forEach(function (r) { if (r.key) map[r.key] = String(r.value == null ? '' : r.value); });
  return map;
}
async function ExSaveSetting(key, value) {
  var rows = await allCached('settings', { force: true, reload: true });
  var hit = rows.filter(function (r) { return r.key === key; })[0];
  if (hit) await updateRow('settings', hit.id, { value: String(value) });
  else await insertRow('settings', { key: key, value: String(value) });
}
function ExSpareKey(group) { return 'ex_v2_spare_' + encodeURIComponent(group.gid); }
function ExSpareOf(setMap, examId, group) {
  var raw = group ? setMap[ExSpareKey(group)] : undefined;
  if (raw === undefined || raw === '') raw = setMap['ex_spare_' + examId];
  var v = Number(raw);
  return raw !== undefined && raw !== '' && isFinite(v) && v >= 0 ? v : 5;
}
function ExPaperKey(group, paper) {
  return 'ex_v2_absent_' + encodeURIComponent(JSON.stringify([group.gid, paper.classId, paper.subject_id,
    paper.date, Number(paper.period), ExRoomKey(paper.room)]));
}
function ExValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  var d = new Date(value + 'T12:00:00');
  return !isNaN(d.getTime()) && ymd(d) === value;
}
function ExSortSched(rows) {
  return rows.slice().sort(function (a, b) {
    return String(a.date).localeCompare(String(b.date)) || (Number(a.period) || 0) - (Number(b.period) || 0) ||
      String(a.room || '').localeCompare(String(b.room || '')) || String(a.subject_id || '').localeCompare(String(b.subject_id || ''));
  });
}
function ExTimesOf(row) { return row.start_time && row.end_time ? row.start_time + '–' + row.end_time : row.start_time || row.end_time || ''; }
function ExActualSlots(rows) {
  var seen = Object.create(null), out = [];
  ExSortSched(rows).forEach(function (r) {
    var p = Number(r.period), key = r.date + '|' + p;
    if (!r.subject_id || !ExValidDate(r.date) || !isFinite(p) || p < 1 || p % 1 || seen[key]) return;
    seen[key] = true; out.push({ date: r.date, period: p });
  });
  return out;
}
function ExSameClass(L, group, a, b) {
  var ids = ExScheduleClasses(L, group, a);
  return ExScheduleClasses(L, group, b).some(function (id) { return ids.indexOf(id) >= 0; });
}
/* A different paper cannot occupy the same class/date/period, even in another room.
   Identical papers in different rooms are legitimate; exact duplicates are not. */
function ExScheduleConflict(L, group, candidate, schedules, ignoreId) {
  var found = schedules.filter(function (r) {
    return (!ignoreId || r.id !== ignoreId) && ExInGroup(group, r) && r.date === candidate.date &&
      Number(r.period) === Number(candidate.period) && ExSameClass(L, group, r, candidate) &&
      (r.subject_id !== candidate.subject_id || ExRoomKey(r.room) === ExRoomKey(candidate.room));
  })[0];
  if (!found) return '';
  return 'Slot conflict: ' + candidate.date + ' P' + candidate.period + ' already has ' +
    ExSubjectName(L, found.subject_id) + ' for ' + ExScheduleLabel(L, group, found) + '. Edit that paper or choose another slot; nothing was replaced.';
}
async function ExEnsureExamSubjects(L, schedules) {
  var existing = await allCached('exam_subjects', { force: true, reload: true });
  for (var i = 0; i < schedules.length; i++) {
    var row = schedules[i];
    if (existing.some(function (x) { return x.exam_id === row.exam_id && x.subject_id === row.subject_id; })) continue;
    var s = L.subjectById[row.subject_id] || {};
    var obj = { exam_id: row.exam_id, subject_id: row.subject_id, mcq_full: Number(s.mcq_full) || 0,
      cq_full: Number(s.cq_full) || 0, practical_full: Number(s.practical_full) || 0, pass_mark: Number(s.pass_mark) || 0 };
    await insertRow('exam_subjects', obj); existing.push(obj);
  }
}
async function ExSyncStartDates(ids) {
  var schedules = await allCached('exam_schedules', { force: true, reload: true });
  var exams = await allCached('exams', { force: true, reload: true });
  var unique = ids.filter(function (id, i) { return ids.indexOf(id) === i; });
  for (var i = 0; i < unique.length; i++) {
    var id = unique[i], exam = exams.filter(function (x) { return x.id === id; })[0];
    var dates = schedules.filter(function (r) { return r.exam_id === id && ExValidDate(r.date); }).map(function (r) { return r.date; }).sort();
    if (exam && String(exam.exam_date || '') !== (dates[0] || '')) await updateRow('exams', id, { exam_date: dates[0] || '' });
  }
}
async function ExDeleteSchedule(row) {
  await deleteRow('exam_schedules', row.id);
  /* Subject/marks definitions may be used by results or another paper: keep them. */
  await ExSyncStartDates([row.exam_id]);
}

/* ============================ 1. Exam routine ============================ */
async function ExRenderExamRoutine(holder, params) {
  params = params || {};
  var L = await lookups(), pick = ExExamPick(L.exams, params);
  var newButton = '<button class="btn" id="ex_rt_new">+ New exam</button>';
  if (!pick.group) {
    holder.innerHTML = page('Exam routine', '', newButton) + emptyState(ExNoExamsMsg());
    q('#ex_rt_new', holder).onclick = function () { xmExamWizard(L, {}); }; return;
  }
  var group = pick.group, classes = ExGroupClasses(L, group), clsId = ExClassValue(classes, params.cls);
  var tab = params.tab === 'list' ? 'list' : 'grid';
  var school = await getSchool() || { name: 'My School' };
  var groupScheds = (await allCached('exam_schedules')).filter(function (r) { return ExInGroup(group, r); });
  var scheds = ExSortSched(groupScheds.filter(function (r) { return !clsId || ExScheduleMatches(L, group, r, clsId); }));
  var esList = (await allCached('exam_subjects')).filter(function (r) { return ExInGroup(group, r) && ExScheduleMatches(L, group, r, clsId); });
  var actions = newButton + '<button class="btn ghost" id="ex_rt_print">Print</button><button class="btn ghost" id="ex_rt_notice">Student notice</button>';
  holder.innerHTML = page('Exam routine', group.name + ' · each paper keeps its own class exam row', actions) + filterBar(
    selectHtml('ex_rt_exam', ExExamOptions(L.exams), group.gid, 'Exam') + ' ' +
    clsSectionFilterHtml(classes, clsId, { withAll: true, allLabel: 'All exam classes' }) +
    ' <button class="btn" id="ex_rt_addday">+ Add paper</button> <button class="btn ghost" id="ex_rt_suggest">Auto-suggest missing papers</button>') +
    tabsHtml([{ key: 'grid', label: 'Timetable grid' }, { key: 'list', label: 'List' }], tab) + '<div id="ex_rt_body"></div>';
  function renav(value, tabKey) { go('examroutine', { exam: group.gid, cls: value, tab: tabKey || tab }); }
  q('#ex_rt_exam', holder).onchange = function () { go('examroutine', { exam: this.value, cls: '', tab: tab }); };
  wireClsSectionFilter(holder, function (value) { renav(value); });
  qa('.tab', holder).forEach(function (b) { b.onclick = function () { renav(clsId, b.dataset.tab); }; });
  q('#ex_rt_new', holder).onclick = function () { xmExamWizard(L, {}); };
  q('#ex_rt_addday', holder).onclick = function () { ExScheduleModal(group, L, clsId, null, null); };
  q('#ex_rt_suggest', holder).onclick = function () { ExAutoSuggest(group, L, clsId, esList); };
  q('#ex_rt_print', holder).onclick = function () { ExPrintRoutineSheet(school, group, L, clsId, scheds, false); };
  q('#ex_rt_notice', holder).onclick = function () { ExPrintRoutineSheet(school, group, L, clsId, scheds, true); };
  var body = q('#ex_rt_body', holder);
  if (!scheds.length) body.innerHTML = card('', emptyState('No papers scheduled for this selection. Add a paper or preview missing papers.'));
  else if (tab === 'grid') {
    var dates = [], periods = [];
    scheds.forEach(function (r) {
      if (dates.indexOf(r.date) < 0) dates.push(r.date);
      if (periods.indexOf(Number(r.period)) < 0) periods.push(Number(r.period));
    });
    dates.sort(); periods.sort(function (a, b) { return a - b; });
    var grid = '<div class="tablewrap ex-ttwrap"><table class="table ex-tt"><thead><tr><th>Date</th>' +
      periods.map(function (p) { return '<th>P' + esc(p) + '</th>'; }).join('') + '</tr></thead><tbody>';
    dates.forEach(function (date) {
      grid += '<tr><td><b>' + esc(date) + '</b><br>' + esc(dayName(date)) + '</td>';
      periods.forEach(function (period) {
        var rows = scheds.filter(function (r) { return r.date === date && Number(r.period) === period; });
        grid += '<td class="ex-slot" data-date="' + esc(date) + '" data-period="' + esc(period) + '">' + rows.map(function (r) {
          return '<button class="btn small ghost ex-entry" data-eid="' + esc(r.id) + '"><b>' + esc(ExSubjectName(L, r.subject_id)) + '</b><br>' +
            esc(ExScheduleLabel(L, group, r)) + (r.room ? '<br>' + esc(r.room) : '') + (ExTimesOf(r) ? '<br>' + esc(ExTimesOf(r)) : '') + '</button>';
        }).join('') + '<button class="btn small ghost" data-add-slot>+ add</button></td>';
      });
      grid += '</tr>';
    });
    body.innerHTML = grid + '</tbody></table></div>';
    qa('.ex-slot', body).forEach(function (td) {
      td.onclick = function (event) {
        var hit = event.target.closest('.ex-entry');
        var row = hit ? scheds.filter(function (r) { return r.id === hit.dataset.eid; })[0] : null;
        ExScheduleModal(group, L, clsId, row, { date: td.dataset.date, period: td.dataset.period });
      };
    });
  } else {
    body.innerHTML = card(scheds.length + ' paper(s)', tableHtml(ExRoutineColumns(L, group).concat([
      { label: 'Note', render: function (r) { return esc(r.note || ''); } },
      { label: '', render: function (r) { return '<button class="btn small ghost" data-edit="' + esc(r.id) + '">Edit</button> <button class="btn small danger" data-del="' + esc(r.id) + '">Delete</button>'; } }
    ]), scheds));
    qa('[data-edit]', body).forEach(function (b) { b.onclick = function () { ExScheduleModal(group, L, clsId, scheds.filter(function (r) { return r.id === b.dataset.edit; })[0], null); }; });
    qa('[data-del]', body).forEach(function (b) { b.onclick = function () {
      var row = scheds.filter(function (r) { return r.id === b.dataset.del; })[0];
      confirmBox('Delete this paper only? Subject marks definitions will be kept.', async function () { await ExDeleteSchedule(row); });
    }; });
  }
  var invalid = groupScheds.filter(function (r) { return !ExScheduleClasses(L, group, r).length; }).length;
  if (invalid) body.appendChild(el('<p class="errorbox">' + esc(invalid) + ' routine row(s) have mismatched class/subject data. Select all exam classes to edit them; reports exclude them.</p>'));
  if (ExSuggest && ExSuggest.gid === group.gid && ExSuggest.cls === clsId) {
    var pending = ExSuggest;
    var preview = el(card('Missing papers preview — ' + pending.rows.length + ' to add; ' + pending.kept + ' already scheduled',
      '<p class="sub">Existing papers stay unchanged. Working days follow the exam wizard, including holidays and blocked dates.</p>' +
      (pending.warnings.length ? '<p class="errorbox">' + pending.warnings.slice(0, 25).map(esc).join('<br>') + '</p>' : '') +
      tableHtml(ExRoutineColumns(L, group), pending.rows, { empty: 'No missing papers to add.' }) +
      '<button class="btn" id="ex_sg_save"' + (pending.rows.length ? '' : ' disabled') + '>Save missing papers</button> <button class="btn ghost" id="ex_sg_cancel">Cancel preview</button>'));
    body.appendChild(preview);
    q('#ex_sg_cancel', preview).onclick = function () { ExSuggest = null; render('examroutine', { exam: group.gid, cls: clsId, tab: tab }); };
    q('#ex_sg_save', preview).onclick = function () {
      var button = this; button.disabled = true;
      guard(async function () {
        try {
          await ExSaveSuggestion(L, group, pending.rows);
          ExSuggest = null;
          render('examroutine', { exam: group.gid, cls: clsId, tab: tab });
        } finally { button.disabled = false; }
      });
    };
  }
}
function ExRoutineColumns(L, group) {
  return [
    { label: 'Date', render: function (r) { return esc(r.date) + ' ' + esc(dayName(r.date)); } },
    { label: 'Period', render: function (r) { return esc('P' + r.period); } },
    { label: 'Class / section', render: function (r) { return esc(ExScheduleLabel(L, group, r)); } },
    { label: 'Subject', render: function (r) { return esc(ExSubjectName(L, r.subject_id)); } },
    { label: 'Time', render: function (r) { return esc(ExTimesOf(r) || '—'); } },
    { label: 'Room', render: function (r) { return esc(r.room || 'All seated rooms'); } }
  ];
}
function ExScheduleModal(group, L, clsId, row, preset) {
  row = row || {}; preset = preset || {};
  var owner = row.id ? ExExamRow(group, row.exam_id) : null;
  var classes = ExGroupClasses(L, group);
  if (owner && owner.class_id) classes = classes.filter(function (c) { return c.id === owner.class_id; });
  if (!classes.length) { showToast('No valid class in this exam. Add a class with + New exam.', 'error'); return; }
  var selected = (owner && owner.class_id) || (row.subject_id && (L.subjectById[row.subject_id] || {}).class_id) || clsFilterIds(classes, clsId)[0] || classes[0].id;
  var fields = [
    { name: 'date', label: 'Date', type: 'date' }, { name: 'period', label: 'Period (1–12)', type: 'number', number: true },
    { name: 'start_time', label: 'Start time', type: 'time' }, { name: 'end_time', label: 'End time', type: 'time' },
    { name: 'room', label: 'Room (blank = all seated rooms)', type: 'text' }, { name: 'note', label: 'Note', type: 'text' }
  ];
  var data = { date: row.date || preset.date || (examGroupAnchor(group, selected) || {}).exam_date || ymd(),
    period: row.period == null ? Number(preset.period) || 1 : row.period,
    start_time: row.start_time || '', end_time: row.end_time || '', room: row.room || '', note: row.note || '' };
  var bg = modal(row.id ? 'Edit paper' : 'Add paper', '<div id="ex_sch_class"></div><div id="ex_sch_subject"></div>' + formHtml(fields, data) +
    (row.id ? '<p class="sub">This paper keeps its original exam row. To move it to another class, delete it and add a paper there.</p><button type="button" class="btn danger" id="ex_sch_clear">Delete paper</button>' : ''), async function (b) {
    var v = readForm(b, fields), sid = q('#ex_sch_sid', b).value;
    if (!ExValidDate(v.date)) throw new Error('Please set a valid date.');
    if (!isFinite(Number(v.period)) || Number(v.period) < 1 || Number(v.period) > 12 || Number(v.period) % 1) throw new Error('Period must be a whole number from 1 to 12.');
    if (v.start_time && v.end_time && v.end_time <= v.start_time) throw new Error('End time must be later than start time.');
    var subject = L.subjectById[sid];
    if (!subject || (subject.class_id && subject.class_id !== selected)) throw new Error('Choose a subject belonging to the selected class.');
    var exams = await allCached('exams', { force: true, reload: true });
    var fresh = examGroupOf(examGroupsOf(exams), group.gid);
    if (!fresh) throw new Error('This exam changed. Close the dialog and reload.');
    var target = row.id ? ExExamRow(fresh, row.exam_id) : fresh.rows.filter(function (e) { return e.class_id === selected; })[0];
    if (!target && !row.id) target = fresh.rows.filter(function (e) { return !e.class_id; })[0];
    if (!target || (target.class_id && target.class_id !== selected)) throw new Error('This class needs its own exam row. Add it with + New exam.');
    if (!target.class_id && !subject.class_id) throw new Error('A shared subject on a class-less exam cannot be limited to this class. Add the class through + New exam first.');
    var obj = { exam_id: row.id ? row.exam_id : target.id, date: v.date, period: Number(v.period), subject_id: sid,
      start_time: v.start_time || '', end_time: v.end_time || '', room: String(v.room || '').trim(), note: v.note || '' };
    var all = await allCached('exam_schedules', { force: true, reload: true });
    if (row.id && !all.some(function (r) { return r.id === row.id && r.exam_id === row.exam_id; })) throw new Error('This paper was removed. Close the dialog and reload.');
    var conflict = ExScheduleConflict(L, fresh, obj, all, row.id);
    if (conflict) throw new Error(conflict);
    await ExEnsureExamSubjects(L, [obj]);
    if (row.id) await updateRow('exam_schedules', row.id, obj);
    else await insertRow('exam_schedules', obj);
    await ExSyncStartDates([obj.exam_id]);
  }, 'Save paper');
  function drawClass() {
    var wrap = q('#ex_sch_class', bg);
    wrap.innerHTML = clsSectionFilterHtml(classes, selected, { single: true });
    var subjects = L.subjects.filter(function (s) { return !s.class_id || s.class_id === selected; });
    q('#ex_sch_subject', bg).innerHTML = selectHtml('ex_sch_sid', subjects.map(function (s) { return { value: s.id, label: s.name }; }),
      subjects.some(function (s) { return s.id === row.subject_id; }) ? row.subject_id : (subjects[0] || {}).id, 'Subject');
    wireClsSectionFilter(wrap, function (value) { selected = value; drawClass(); });
  }
  drawClass();
  if (row.id) q('#ex_sch_clear', bg).onclick = function () {
    confirmBox('Delete this paper only?', async function () { await ExDeleteSchedule(row); bg.remove(); });
  };
  return bg;
}
/* Pure top-up planner. Existing subjects are never moved or replaced. Occupied
   slots are skipped explicitly; one/two-paper daily capacity includes old rows. */
function ExSuggestMissing(L, group, clsId, esList, schedules, options) {
  var rows = [], warnings = [], kept = 0, specs = [], seen = Object.create(null);
  var classes = ExGroupClasses(L, group).filter(function (c) { return clsFilterMatch(ExGroupClasses(L, group), clsId, c.id); });
  classes.forEach(function (c) {
    var exam = group.rows.filter(function (e) { return e.class_id === c.id; })[0] || group.rows.filter(function (e) { return !e.class_id; })[0];
    if (!exam) return;
    var ownEs = esList.filter(function (r) { return ExScheduleClasses(L, group, r).indexOf(c.id) >= 0; });
    var subjects = ExSubjectList(L, ownEs, c.id);
    if (!subjects.length) warnings.push(clsName(c) + ': no subjects available.');
    subjects.forEach(function (s) {
      if (!exam.class_id && !(L.subjectById[s.id] || {}).class_id) {
        warnings.push(clsName(c) + ': add a class exam row with + New exam before scheduling shared subject ' + s.name + '.'); return;
      }
      var key = exam.id + '|' + s.id;
      if (!seen[key]) { seen[key] = true; specs.push({ exam_id: exam.id, subject_id: s.id, room: options.room || '' }); }
    });
  });
  var days = xmWorkingDays(options.start, 400, options.blocked || {});
  var working = schedules.filter(function (r) { return ExInGroup(group, r); }).slice();
  specs.forEach(function (spec) {
    if (working.some(function (r) { return r.subject_id === spec.subject_id && ExSameClass(L, group, spec, r); })) { kept++; return; }
    var found = false, skipped = [];
    for (var d = 0; d < days.length && !found; d++) {
      var here = working.filter(function (r) { return r.date === days[d] && ExSameClass(L, group, spec, r); });
      var occupied = [];
      here.forEach(function (r) { if (occupied.indexOf(Number(r.period)) < 0) occupied.push(Number(r.period)); });
      if (occupied.length >= options.perDay) { skipped.push(days[d] + ' (daily limit)'); continue; }
      for (var p = 0; p < options.perDay && !found; p++) {
        var period = Number(options.period) + p;
        if (occupied.indexOf(period) >= 0) { skipped.push(days[d] + ' P' + period); continue; }
        var candidate = { exam_id: spec.exam_id, subject_id: spec.subject_id, date: days[d], period: period,
          room: spec.room, start_time: '', end_time: '', note: '' };
        rows.push(candidate); working.push(candidate); found = true;
      }
    }
    if (skipped.length) warnings.push(ExSubjectName(L, spec.subject_id) + ' / ' + ExScheduleLabel(L, group, spec) + ': kept occupied slots, skipped ' + skipped.slice(0, 4).join(', ') + (skipped.length > 4 ? ' …' : '') + '.');
    if (!found) warnings.push('No free working-day slot within 400 days for ' + ExSubjectName(L, spec.subject_id) + '.');
  });
  return { rows: ExSortSched(rows), warnings: warnings, kept: kept };
}
function ExAutoSuggest(group, L, clsId) {
  var fields = [
    { name: 'start_date', label: 'Start date', type: 'date' },
    { name: 'per_day', label: 'Papers per class per day', options: [{ value: 1, label: 'One' }, { value: 2, label: 'Two' }] },
    { name: 'period', label: 'First period (second paper uses the next period)', type: 'number', number: true },
    { name: 'skip', label: 'Extra blocked dates (YYYY-MM-DD, comma separated)', type: 'text' },
    { name: 'room', label: 'Room (optional)', type: 'text' }
  ];
  modal('Preview missing papers', formHtml(fields, { start_date: group.dates[0] || ymd(), per_day: 2, period: 1, skip: '', room: '' }) +
    '<p class="sub">Uses the exam wizard calendar: Friday, Saturday, holidays and your blocked dates are skipped. Existing papers remain unchanged. Nothing is saved at preview.</p>', async function (bg) {
    var v = readForm(bg, fields), perDay = Number(v.per_day), first = Number(v.period);
    if (!ExValidDate(v.start_date)) throw new Error('Choose a valid start date.');
    if ([1, 2].indexOf(perDay) < 0 || first % 1 || first < 1 || first + perDay - 1 > 12) throw new Error('Choose one or two papers daily and periods within 1–12.');
    var es = await allCached('exam_subjects', { force: true, reload: true });
    var schedules = await allCached('exam_schedules', { force: true, reload: true });
    var result = ExSuggestMissing(L, group, clsId, es.filter(function (r) { return ExInGroup(group, r); }), schedules,
      { start: v.start_date, perDay: perDay, period: first, room: String(v.room || '').trim(), blocked: xmBlockedMap(v.skip, await xmHolidays()) });
    ExSuggest = { gid: group.gid, cls: clsId, rows: result.rows, warnings: result.warnings, kept: result.kept };
  }, 'Preview only');
}
async function ExSaveSuggestion(L, group, rows) {
  var exams = await allCached('exams', { force: true, reload: true });
  var fresh = examGroupOf(examGroupsOf(exams), group.gid);
  if (!fresh) throw new Error('Exam changed. Generate a fresh preview.');
  var all = await allCached('exam_schedules', { force: true, reload: true }), additions = [];
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (!ExInGroup(fresh, row) || !ExScheduleClasses(L, fresh, row).length) throw new Error('A preview class changed. Generate a fresh preview.');
    /* Repeated saves/partial retries are idempotent. A newly placed paper is kept. */
    if (all.some(function (r) { return ExInGroup(fresh, r) && r.subject_id === row.subject_id && ExSameClass(L, fresh, row, r); })) continue;
    var conflict = ExScheduleConflict(L, fresh, row, all.concat(additions));
    if (conflict) throw new Error(conflict + ' Generate a fresh preview.');
    additions.push(row);
  }
  await ExEnsureExamSubjects(L, rows);
  for (var j = 0; j < additions.length; j++) await insertRow('exam_schedules', additions[j]);
  await ExSyncStartDates(rows.map(function (r) { return r.exam_id; }));
}
function ExPrintTable(headers, rows) {
  return '<table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr>' + headers.map(function (h) {
    return '<th style="' + ExPTStyle + '">' + esc(h) + '</th>';
  }).join('') + '</tr></thead><tbody>' + rows.map(function (cells) {
    return '<tr style="page-break-inside:avoid">' + cells.map(function (c) { return '<td style="' + ExPTStyle + '">' + esc(c == null ? '' : c) + '</td>'; }).join('') + '</tr>';
  }).join('') + '</tbody></table>';
}
function ExPrintHeading(school, group, title) {
  return '<h1 style="text-align:center;margin:0;font-size:22px">' + esc(schoolName(school)) + '</h1><h2 style="text-align:center;margin:5px 0;font-size:17px">' + esc(group.name) + ' — ' + esc(title) + '</h2>';
}
function ExPrintRoutineSheet(school, group, L, clsId, scheds, notice) {
  if (!scheds.length) { showToast('No scheduled papers to print.', 'error'); return; }
  var content = ExPrintHeading(school, group, notice ? 'Student notice' : 'Exam routine') + '<p style="text-align:center">' + esc(ExClsLabel(L, clsId)) + '</p>';
  if (notice) {
    content += ExPrintTable(['Date', 'Period', 'Class / section', 'Subject', 'Time', 'Room'], ExSortSched(scheds).map(function (r) {
      return [r.date + ' ' + dayName(r.date), 'P' + r.period, ExScheduleLabel(L, group, r), ExSubjectName(L, r.subject_id), ExTimesOf(r), r.room || 'As seated'];
    }));
  } else {
    var slots = ExActualSlots(scheds), dates = [], periods = [];
    slots.forEach(function (s) { if (dates.indexOf(s.date) < 0) dates.push(s.date); if (periods.indexOf(s.period) < 0) periods.push(s.period); });
    periods.sort(function (a, b) { return a - b; });
    content += ExPrintTable(['Date'].concat(periods.map(function (p) { return 'Period ' + p; })), dates.map(function (date) {
      return [date + ' ' + dayName(date)].concat(periods.map(function (period) {
        return scheds.filter(function (r) { return r.date === date && Number(r.period) === period; }).map(function (r) {
          return ExScheduleLabel(L, group, r) + ': ' + ExSubjectName(L, r.subject_id) + (ExTimesOf(r) ? ' ' + ExTimesOf(r) : '') + (r.room ? ' / ' + r.room : '');
        }).join('; ');
      }));
    }));
    var counts = Object.create(null);
    scheds.forEach(function (r) { var name = ExScheduleLabel(L, group, r) + ' / ' + ExSubjectName(L, r.subject_id); counts[name] = (counts[name] || 0) + 1; });
    content += '<h3>Papers per class / subject</h3>' + ExPrintTable(['Class / subject', 'Papers'], Object.keys(counts).sort().map(function (key) { return [key, counts[key]]; }));
  }
  printArea(el('<div style="font-family:Arial,sans-serif;color:#111">' + content + '</div>'));
}

/* ============================ 2. Shared report model ============================ */
/* A student belongs to their actual class, even in a mixed-class layout. Merge
   physical room names and count each student once. Conflicting placements are
   reported, not silently multiplied; earliest plan ID wins deterministically. */
function ExBuildRooms(L, group, plans, clsId) {
  var rooms = [], byRoom = Object.create(null), placed = Object.create(null), warnings = [], classes = ExGroupClasses(L, group);
  plans.filter(function (p) { return ExInGroup(group, p); }).slice().sort(function (a, b) {
    return String(a.id || '').localeCompare(String(b.id || ''));
  }).forEach(function (plan) {
    var key = ExRoomKey(plan.room), room = byRoom[key];
    ExPlanStudents(plan, L.studentById).forEach(function (x) {
      if (!classes.some(function (c) { return c.id === x.student.class_id; }) || !clsFilterMatch(classes, clsId, x.student.class_id)) return;
      var old = placed[x.student.id];
      if (old) {
        if (old.roomKey !== key || String(old.seat) !== String(x.seat)) warnings.push('Student ' + (x.student.name || x.student.id) + ' has duplicate seating; kept ' + old.room + ' / ' + (old.seat == null ? '—' : old.seat) + '.');
        return;
      }
      if (!room) { room = { room: ExRoomName(plan.room), key: key, students: [] }; byRoom[key] = room; rooms.push(room); }
      placed[x.student.id] = { roomKey: key, room: room.room, seat: x.seat };
      room.students.push(x);
    });
  });
  rooms.forEach(function (r) { r.students.sort(function (a, b) { return String(a.seat == null ? '' : a.seat).localeCompare(String(b.seat == null ? '' : b.seat), undefined, { numeric: true }) || String(a.student.id).localeCompare(String(b.student.id)); }); });
  rooms.sort(function (a, b) { return a.room.localeCompare(b.room, undefined, { numeric: true }); });
  return { rooms: rooms, warnings: warnings, total: Object.keys(placed).length };
}
function ExPaperEligible(L, group, row, room, student) {
  return !!row.subject_id && ExValidDate(row.date) && Number(row.period) >= 1 && Number(row.period) % 1 === 0 &&
    ExScheduleClasses(L, group, row).indexOf(student.class_id) >= 0 && (!String(row.room || '').trim() || ExRoomKey(row.room) === ExRoomKey(room));
}
function ExBuildPapers(L, group, rooms, schedules, settings, spare, esList) {
  var map = Object.create(null), out = [];
  rooms.forEach(function (room) {
    schedules.forEach(function (row) {
      room.students.forEach(function (x) {
        if (!ExPaperEligible(L, group, row, room.room, x.student)) return;
        var key = JSON.stringify([room.key, x.student.class_id, row.subject_id, row.date, Number(row.period)]);
        var paper = map[key];
        if (!paper) {
          var subject = L.subjectById[row.subject_id] || {};
          var marks = (esList || []).filter(function (e) { return e.exam_id === row.exam_id && e.subject_id === row.subject_id; })[0] || subject;
          paper = { room: room.room, roomKey: room.key, classId: x.student.class_id, subject_id: row.subject_id,
            name: ExSubjectName(L, row.subject_id), date: row.date, period: Number(row.period), studentIds: [],
            marks: [Number(marks.mcq_full) || 0, Number(marks.cq_full) || 0, Number(marks.practical_full) || 0].join(' / ') };
          map[key] = paper; out.push(paper);
        }
        if (paper.studentIds.indexOf(x.student.id) < 0) paper.studentIds.push(x.student.id);
      });
    });
  });
  out.forEach(function (p) {
    p.seated = p.studentIds.length; p.settingKey = ExPaperKey(group, p);
    var n = Number(settings[p.settingKey]);
    p.absent = Math.min(p.seated, isFinite(n) && n >= 0 ? Math.floor(n) : 0);
    p.needed = ExCopiesNeeded(p.seated, p.absent, spare);
  });
  return ExSortSched(out);
}
function ExAggregatePapers(papers) {
  var map = Object.create(null), out = [];
  papers.forEach(function (p) {
    var key = JSON.stringify([p.classId, p.subject_id, p.date, p.period]), row = map[key];
    if (!row) { row = { classId: p.classId, subject_id: p.subject_id, name: p.name, date: p.date, period: p.period, seated: 0, absent: 0, needed: 0, rooms: [] }; map[key] = row; out.push(row); }
    row.seated += p.seated; row.absent += p.absent; row.needed += p.needed;
    if (row.rooms.indexOf(p.roomKey) < 0) row.rooms.push(p.roomKey);
  });
  return ExSortSched(out);
}
function ExRoomClassSummary(rooms) {
  var out = [];
  rooms.forEach(function (room) {
    var counts = Object.create(null);
    room.students.forEach(function (x) { counts[x.student.class_id] = (counts[x.student.class_id] || 0) + 1; });
    Object.keys(counts).forEach(function (id) { out.push({ room: room.room, classId: id, count: counts[id] }); });
  });
  return out;
}
async function ExReportData(params) {
  var L = await lookups(), pick = ExExamPick(L.exams, params);
  if (!pick.group) return { L: L, pick: pick };
  var group = pick.group, classes = ExGroupClasses(L, group), clsId = ExClassValue(classes, (params || {}).cls);
  var settings = await ExSettingMap(), spare = ExSpareOf(settings, pick.id, group);
  var seating = ExBuildRooms(L, group, await allCached('seat_plans'), clsId);
  var schedules = (await allCached('exam_schedules')).filter(function (r) { return ExInGroup(group, r) && ExScheduleMatches(L, group, r, clsId); });
  var es = (await allCached('exam_subjects')).filter(function (r) { return ExInGroup(group, r) && ExScheduleMatches(L, group, r, clsId); });
  return { L: L, pick: pick, group: group, classes: classes, cls: clsId, settings: settings, spare: spare, rooms: seating.rooms,
    warnings: seating.warnings, total: seating.total, schedules: schedules, school: await getSchool() || { name: 'My School' },
    papers: ExBuildPapers(L, group, seating.rooms, schedules, settings, spare, es) };
}
function ExReportFilters(data, id) {
  return selectHtml(id, ExExamOptions(data.L.exams), data.group.gid, 'Exam') + ' ' +
    clsSectionFilterHtml(data.classes, data.cls, { withAll: true, allLabel: 'All exam classes' });
}
function ExReportWarnings(data) {
  return (data.warnings.length ? '<p class="errorbox">' + data.warnings.slice(0, 20).map(esc).join('<br>') + '</p>' : '') +
    '<p class="sub">Counts use each seated student’s actual class and scheduled paper. Spare copies are rounded per room/class/paper envelope. ' +
    'Absences apply only to that room, class, subject, date and period; legacy whole-exam absence settings are retained but not deducted here.</p>';
}
function ExSummaryHtml(data) {
  return tableHtml([
    { label: 'Room', render: function (r) { return esc(r.room); } },
    { label: 'Class', render: function (r) { return esc(clsBase(data.L.classById[r.classId])); } },
    { label: 'Section', render: function (r) { return esc(clsSection(data.L.classById[r.classId]) || '—'); } },
    { label: 'Students seated', render: function (r) { return esc(r.count); } }
  ], ExRoomClassSummary(data.rooms), { empty: 'No seated students in this selection.' });
}
function ExPaperColumns(L, editable) {
  return [
    { label: 'Date / period', render: function (p) { return esc(p.date + ' / P' + p.period); } },
    { label: 'Room', render: function (p) { return esc(p.room); } },
    { label: 'Class', render: function (p) { return esc(clsBase(L.classById[p.classId])); } },
    { label: 'Section', render: function (p) { return esc(clsSection(L.classById[p.classId]) || '—'); } },
    { label: 'Subject', render: function (p) { return esc(p.name); } },
    { label: 'MCQ / CQ / Practical full', render: function (p) { return esc(p.marks); } },
    { label: 'Eligible seated', render: function (p) { return esc(p.seated); } },
    { label: 'Absent', render: function (p) { return editable ? '<input class="ex-absent" data-key="' + esc(p.settingKey) + '" type="number" min="0" max="' + esc(p.seated) + '" step="1" style="width:70px" value="' + esc(p.absent) + '">' : esc(p.absent); } },
    { label: 'Copies required', render: function (p) { return '<b>' + esc(p.needed) + '</b>'; } }
  ];
}
function ExStudentCells(L, x, index) {
  var c = L.classById[x.student.class_id] || {};
  return [index + 1, x.seat == null ? '—' : x.seat, x.student.id, x.student.name || '', clsBase(c), clsSection(c) || '—'];
}
function ExStudentTable(L, students) {
  var names = ['SL', 'Seat', 'ID', 'Name', 'Class', 'Section'];
  var rows = students.map(function (x, i) { return ExStudentCells(L, x, i); });
  return tableHtml(names.map(function (name, i) { return { label: name, render: function (row) { return esc(row[i]); } }; }), rows);
}
function ExPrintOrder(data) {
  if (!data.papers.length) { showToast('No scheduled papers with eligible seated students.', 'error'); return; }
  var total = 0, rows = ExAggregatePapers(data.papers).map(function (p) {
    total += p.needed;
    return [p.date, 'P' + p.period, clsBase(data.L.classById[p.classId]), clsSection(data.L.classById[p.classId]) || '—', p.name, p.rooms.length, p.seated, p.absent, p.needed];
  });
  printArea(el('<div style="font-family:Arial,sans-serif;color:#111">' + ExPrintHeading(data.school, data.group, 'Copies order sheet') +
    '<p>' + esc(ExClsLabel(data.L, data.cls)) + ' · spare ' + esc(data.spare) + '% · totals match packed envelopes</p>' +
    ExPrintTable(['Date', 'Period', 'Class', 'Section', 'Subject', 'Rooms', 'Seated', 'Absent', 'Copies'], rows) +
    '<p><b>Total copies: ' + esc(total) + '</b> · Rooms packed: ' + esc(data.rooms.filter(function (r) { return data.papers.some(function (p) { return p.roomKey === r.key; }); }).length) + '</p></div>'));
}
function ExPrintEnvelopes(data) {
  if (!data.papers.length) { showToast('No scheduled papers with eligible seated students.', 'error'); return; }
  var cards = data.papers.map(function (p) {
    return '<section style="border:2px solid #222;padding:12px;margin:8px;page-break-inside:avoid;font-size:12px">' +
      '<b>' + esc(schoolName(data.school)) + '</b><h3>QUESTION / ANSWER ENVELOPE</h3><div>Exam: ' + esc(data.group.name) + '</div>' +
      '<div>Date: ' + esc(p.date) + ' · Period: ' + esc(p.period) + '</div><div>Room: <b>' + esc(p.room) + '</b></div>' +
      '<div>Class: ' + esc(clsBase(data.L.classById[p.classId])) + ' · Section: ' + esc(clsSection(data.L.classById[p.classId]) || '—') + '</div>' +
      '<div>Subject: <b>' + esc(p.name) + '</b></div><div>Seated: ' + esc(p.seated) + ' · Absent: ' + esc(p.absent) + ' · Spare: ' + esc(data.spare) + '%</div>' +
      '<div>Copies: <b>' + esc(p.needed) + '</b></div><p style="margin-top:24px">Invigilator signature: ____________________</p></section>';
  }).join('');
  printArea(el('<div style="font-family:Arial,sans-serif;color:#111;display:grid;grid-template-columns:1fr 1fr">' + cards + '</div>'));
}

/* ============================ 3. Exam copies manager ============================ */
async function ExRenderExamCopies(holder, params) {
  var data = await ExReportData(params || {});
  if (!data.pick.group) { holder.innerHTML = page('Exam copies manager') + emptyState(ExNoExamsMsg()); return; }
  holder.innerHTML = page('Exam copies manager', data.group.name + ' · question papers and answer-script envelopes by actual routine',
    '<button class="btn ghost" id="ex_ec_slips">Envelope slips</button><button class="btn ghost" id="ex_ec_order">Copies order sheet</button>') +
    filterBar(ExReportFilters(data, 'ex_ec_exam') + ' <label>Spare %</label><input id="ex_ec_spare" type="number" min="0" max="100" step="1" value="' + esc(data.spare) + '" style="width:80px">') +
    '<div class="stats">' + statTile(data.rooms.length, 'Rooms', '') + statTile(data.total, 'Unique seated students', 'blue') +
    statTile(data.papers.reduce(function (n, p) { return n + p.needed; }, 0), 'Scheduled copies required', 'green') + '</div>' + ExReportWarnings(data) +
    card('Class-wise room / student summary', ExSummaryHtml(data)) +
    card('Copies per room / class / scheduled paper — spare ' + data.spare + '%', tableHtml(ExPaperColumns(data.L, true), data.papers,
      { empty: data.total ? 'No scheduled papers with eligible seated students. Add a routine; no unrelated subjects are counted.' : 'No seating saved for this selection. Use Seat planner first.' }));
  q('#ex_ec_exam', holder).onchange = function () { go('examcopies', { exam: this.value, cls: '' }); };
  wireClsSectionFilter(holder, function (value) { go('examcopies', { exam: data.group.gid, cls: value }); });
  q('#ex_ec_spare', holder).onchange = function () {
    var input = this;
    guard(async function () {
      var value = Number(input.value);
      if (!isFinite(value) || value < 0 || value > 100) throw new Error('Spare percentage must be between 0 and 100.');
      await ExSaveSetting(ExSpareKey(data.group), value);
      render('examcopies', { exam: data.group.gid, cls: data.cls });
    });
  };
  qa('.ex-absent', holder).forEach(function (input) { input.onchange = function () {
    guard(async function () {
      var value = Number(input.value), paper = data.papers.filter(function (p) { return p.settingKey === input.dataset.key; })[0];
      if (!paper || !isFinite(value) || value < 0 || value % 1 || value > paper.seated) throw new Error('Absent count must be a whole number between zero and this envelope’s eligible seated students.');
      await ExSaveSetting(paper.settingKey, value);
      render('examcopies', { exam: data.group.gid, cls: data.cls });
    });
  }; });
  q('#ex_ec_slips', holder).onclick = function () { ExPrintEnvelopes(data); };
  q('#ex_ec_order', holder).onclick = function () { ExPrintOrder(data); };
}

/* ============================ 4. Attendance / room printing ============================ */
/* Pure print builder: no fallback dates, no images, separate date+period columns.
   A dash means not scheduled; only eligible students receive a blank mark cell. */
function ExAttendanceHtml(L, group, rooms, schedules, school, options) {
  options = options || {};
  var slotLimit = Math.max(1, Math.min(8, Number(options.slotsPerPage) || 6));
  var studentLimit = Math.max(1, Math.min(40, Number(options.studentsPerPage) || 30));
  var pages = [];
  rooms.forEach(function (room) {
    var eligibleRows = schedules.filter(function (r) { return room.students.some(function (x) { return ExPaperEligible(L, group, r, room.room, x.student); }); });
    var slots = ExActualSlots(eligibleRows);
    for (var s = 0; s < slots.length; s += slotLimit) {
      var slice = slots.slice(s, s + slotLimit);
      for (var start = 0; start < room.students.length; start += studentLimit) {
        var body = room.students.slice(start, start + studentLimit).map(function (x, i) {
          var cells = ExStudentCells(L, x, start + i);
          slice.forEach(function (slot) {
            var eligible = eligibleRows.some(function (r) { return r.date === slot.date && Number(r.period) === slot.period && ExPaperEligible(L, group, r, room.room, x.student); });
            cells.push(eligible ? '' : '—');
          });
          return cells;
        });
        var legend = slice.map(function (slot) {
          var labels = [];
          eligibleRows.filter(function (r) { return r.date === slot.date && Number(r.period) === slot.period; }).forEach(function (r) {
            var label = ExScheduleLabel(L, group, r) + ': ' + ExSubjectName(L, r.subject_id);
            if (labels.indexOf(label) < 0) labels.push(label);
          });
          return '<div>' + esc(slot.date + ' / P' + slot.period + ' — ' + labels.join('; ')) + '</div>';
        }).join('');
        pages.push('<section style="' + (pages.length ? 'page-break-before:always;' : '') + '">' +
          ExPrintHeading(school, group, 'Attendance sheet') + '<h3>Room ' + esc(room.room) + ' · slots ' + esc(s + 1) + '–' + esc(s + slice.length) + '</h3>' +
          '<p style="font-size:11px">Blank = scheduled (mark by hand). — = not scheduled. SL ' + esc(start + 1) + '–' + esc(start + body.length) + '</p>' +
          ExPrintTable(['SL', 'Seat', 'ID', 'Name', 'Class', 'Section'].concat(slice.map(function (slot) { return slot.date + ' / P' + slot.period; })), body) +
          '<div style="font-size:10px;margin-top:8px">' + legend + '</div><p style="margin-top:28px">Invigilator signature: ______________________________</p></section>');
      }
    }
  });
  return pages.length ? '<div style="font-family:Arial,sans-serif;color:#111">' + pages.join('') + '</div>' : '';
}
function ExDutyNames(data, duties, room) {
  var ids = [], names = [];
  duties.forEach(function (d) {
    if (ExRoomKey(d.room) !== room.key || !d.teacher_id || ids.indexOf(d.teacher_id) >= 0) return;
    ids.push(d.teacher_id);
    var teacher = data.L.teachers.filter(function (t) { return t.id === d.teacher_id; })[0];
    names.push(teacher ? teacher.name : '(missing teacher)');
  });
  return names;
}
function ExPrintRooms(data, papers, duties, date, period) {
  if (!data.rooms.length) { showToast('No seated students to print.', 'error'); return; }
  var pages = [];
  data.rooms.forEach(function (room) {
    var names = ExDutyNames(data, duties, room), roomPapers = papers.filter(function (p) { return p.roomKey === room.key; });
    for (var start = 0; start < room.students.length; start += 35) {
      pages.push('<section style="' + (pages.length ? 'page-break-before:always;' : '') + '">' +
        ExPrintHeading(data.school, data.group, 'Room student list') + '<h3>Room ' + esc(room.room) + '</h3>' +
        '<p>' + esc(date ? date + ' / P' + period : 'No routine slot selected') + ' · Seated: ' + esc(room.students.length) + ' · Invigilator: ' + esc(names.join(', ') || 'None assigned') + '</p>' +
        ExPrintTable(['SL', 'Seat', 'ID', 'Name', 'Class', 'Section'], room.students.slice(start, start + 35).map(function (x, i) { return ExStudentCells(data.L, x, start + i); })) +
        '<p style="font-size:11px">' + (roomPapers.length ? roomPapers.map(function (p) { return esc(clsName(data.L.classById[p.classId]) + ' / ' + p.name + ': ' + p.needed + ' copies'); }).join(' · ') : 'No paper scheduled for this room in this slot.') + '</p>' +
        '<p style="margin-top:24px">Invigilator signature: ______________________________</p></section>');
    }
  });
  pages.push('<section style="page-break-before:always">' + ExPrintHeading(data.school, data.group, 'Room summary') +
    ExPrintTable(['Room', 'Class', 'Section', 'Students'], ExRoomClassSummary(data.rooms).map(function (r) {
      return [r.room, clsBase(data.L.classById[r.classId]), clsSection(data.L.classById[r.classId]) || '—', r.count];
    })) + '<p>Unique students: ' + esc(data.total) + ' · Copies for selected slot: ' + esc(papers.reduce(function (n, p) { return n + p.needed; }, 0)) +
    ' · Spare: ' + esc(data.spare) + '%</p><p style="margin-top:24px">Chief Examiner signature: ______________________________</p></section>');
  printArea(el('<div style="font-family:Arial,sans-serif;color:#111">' + pages.join('') + '</div>'));
}

/* ============================ 5. All room reports ============================ */
async function ExRenderRoomReports(holder, params) {
  params = params || {};
  var data = await ExReportData(params);
  if (!data.pick.group) { holder.innerHTML = page('All room reports') + emptyState(ExNoExamsMsg()); return; }
  var group = data.group, slots = ExActualSlots(data.schedules), dates = [];
  slots.forEach(function (s) { if (dates.indexOf(s.date) < 0) dates.push(s.date); });
  var date = ExValidDate(params.date) ? params.date : dates[0] || '';
  var periods = slots.filter(function (s) { return s.date === date; }).map(function (s) { return s.period; });
  var period = periods.indexOf(Number(params.period)) >= 0 ? Number(params.period) : periods[0] || 0;
  var papers = data.papers.filter(function (p) { return p.date === date && p.period === period; });
  var duties = (await allCached('duty_roster')).filter(function (d) { return ExInGroup(group, d) && d.date === date && Number(d.period) === period; });
  var teachers = [], missing = 0;
  data.rooms.forEach(function (r) {
    if (papers.some(function (p) { return p.roomKey === r.key; }) && !ExDutyNames(data, duties, r).length) missing++;
  });
  duties.forEach(function (d) { if (d.teacher_id && teachers.indexOf(d.teacher_id) < 0 && data.rooms.some(function (r) { return ExRoomKey(d.room) === r.key; })) teachers.push(d.teacher_id); });
  holder.innerHTML = page('All room reports', group.name + ' · class-wise seating, scheduled papers and attendance',
    '<button class="btn ghost" id="ex_rr_print">Print room lists</button><button class="btn ghost" id="ex_rr_attendance">Print attendance sheets</button>' +
    '<button class="btn ghost" id="ex_rr_order">Copies order sheet</button><button class="btn ghost" id="ex_rr_envelopes">Envelope slips</button><button class="btn" id="ex_rr_duty">Open duty generator</button>') +
    filterBar(ExReportFilters(data, 'ex_rr_exam') + ' <label>Date</label><input id="ex_rr_date" type="date" value="' + esc(date) + '"> ' +
      selectHtml('ex_rr_period', periods.length ? periods.map(function (p) { return { value: p, label: 'P' + p }; }) : [{ value: '', label: 'No scheduled period' }], period || '', 'Period')) +
    '<div class="stats">' + statTile(data.rooms.length, 'Rooms', '') + statTile(data.total, 'Unique seated students', 'blue') +
    statTile(teachers.length, 'Teachers on duty', 'green') + statTile(missing, 'Scheduled rooms without invigilators', missing ? 'red' : 'green') + '</div>' +
    ExReportWarnings(data) + card('Class-wise room / student summary', ExSummaryHtml(data)) +
    card('Question papers required — selected date / period', tableHtml(ExPaperColumns(data.L, false), papers, { empty: 'No scheduled paper with eligible seated students in this slot. No fallback subjects are counted.' })) +
    '<p class="sub">Attendance sheets include all actual routine date/period slots for this class selection, not just the displayed day. Edit room-specific absent counts and spare percentage in Exam copies manager. Duty assignments are managed by the duty generator; this report never replaces manual duties.</p>';
  q('#ex_rr_exam', holder).onchange = function () { go('roomreports', { exam: this.value, cls: '' }); };
  wireClsSectionFilter(holder, function (value) { go('roomreports', { exam: group.gid, cls: value, date: date, period: period }); });
  q('#ex_rr_date', holder).onchange = function () { go('roomreports', { exam: group.gid, cls: data.cls, date: this.value }); };
  q('#ex_rr_period', holder).onchange = function () { go('roomreports', { exam: group.gid, cls: data.cls, date: date, period: this.value }); };
  q('#ex_rr_duty', holder).onclick = function () { go('duty', { exam: group.gid, cls: data.cls, date: date, period: period }); };
  q('#ex_rr_print', holder).onclick = function () { ExPrintRooms(data, papers, duties, date, period); };
  q('#ex_rr_order', holder).onclick = function () { ExPrintOrder(data); };
  q('#ex_rr_envelopes', holder).onclick = function () { ExPrintEnvelopes(data); };
  q('#ex_rr_attendance', holder).onclick = function () {
    var html = ExAttendanceHtml(data.L, group, data.rooms, data.schedules, data.school);
    if (!html) { showToast('No actual scheduled slots with eligible seated students to print.', 'error'); return; }
    printArea(el(html));
  };
  data.rooms.forEach(function (room) {
    var names = ExDutyNames(data, duties, room);
    var here = papers.filter(function (p) { return p.roomKey === room.key; });
    holder.appendChild(el(card('Room ' + room.room + ' — ' + room.students.length + ' seated',
      '<p><b>Invigilator:</b> ' + esc(names.join(', ') || (here.length ? 'None assigned — use duty generator' : 'No paper this slot')) + '</p>' +
      ExStudentTable(data.L, room.students) + '<p>' + (here.length ? here.map(function (p) { return esc(clsName(data.L.classById[p.classId]) + ' / ' + p.name + ': ' + p.needed + ' copies'); }).join(' · ') : 'No paper scheduled for this room in this slot.') + '</p>' +
      '<p><b>Room copies total: ' + esc(here.reduce(function (n, p) { return n + p.needed; }, 0)) + '</b></p>')));
  });
}

/* Pure helpers exposed for local VM tests; these perform no storage/DOM writes. */
var ExTest = {
  examPick: ExExamPick, scheduleClasses: ExScheduleClasses, scheduleConflict: ExScheduleConflict,
  suggestMissing: ExSuggestMissing, buildRooms: ExBuildRooms, buildPapers: ExBuildPapers,
  aggregatePapers: ExAggregatePapers, actualSlots: ExActualSlots, attendanceHtml: ExAttendanceHtml,
  copiesNeeded: ExCopiesNeeded, paperKey: ExPaperKey, roomClassSummary: ExRoomClassSummary
};
