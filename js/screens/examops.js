/* Smart School — Exam operations module: admit cards, invigilator
   duty, question paper. Reads seat_plans (the Seat planner screen owns
   them), owns duty_roster, questions (+ reads
   exams/classes/subjects/students/teachers/chapters via lookups).
   Pattern notes:
   - registers with screen(key, { title, render })
   - filter selects re-navigate with go(key, params) so screen state lives in the hash
   - event handlers are attached directly to freshly rendered nodes (never via the
     delegated on() helper) because #screen persists across renders and delegated
     listeners would stack up and double-fire on later visits.
*/

screen('admitcard', { title: 'Admit cards', render: renderAdmitCards });
screen('duty', { title: 'Invigilator duty', render: renderDuty });
screen('questionpaper', { title: 'Question paper', render: renderQuestionPaper });

/* ---------- shared bits ---------- */

/* URLs use a name-group key (old row-id links still work); writes use a real row. */
function epExamPick(exams, params) {
  var groups = examGroupsOf(exams);
  var group = examGroupOf(groups, (params || {}).exam) || groups[0] || null;
  var exam = examGroupAnchor(group);
  return { id: exam ? exam.id : '', exam: exam, group: group };
}
function epExamOptions(exams) {
  return examGroupOptions(examGroupsOf(exams));
}
function epClassOptions(classes) {
  return mineFirst(classes)
    .map(function (c) { return { value: c.id, label: clsName(c) }; });
}
function epKey(value) { return String(value == null ? '' : value).trim().toLowerCase(); }
function epCompare(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }
function epIndex(rows) {
  var out = Object.create(null);
  (rows || []).forEach(function (r) { out[r.id] = r; });
  return out;
}
function epSlotKey(row) { return String(row.date || '').trim() + '|' + (Number(row.period) || 0); }
function epSlotLabel(row) {
  return String(row.date || '') + ' · ' + (Number(row.period) ? 'P' + Number(row.period) : 'P0 (unspecified)');
}
function epScheduleClasses(row, group, subjects, exams) {
  var id = row.class_id || (subjects[row.subject_id] || {}).class_id || (exams[row.exam_id] || {}).class_id;
  return id ? [String(id)] : group.classes.slice();
}
function epNoExams(title) {
  return page(title) + emptyState('No exams yet. Create one under Assessment → Exam manager first.');
}
/* options jsonb may arrive as an array, a JSON string, or be missing */
function epParseOptions(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try { var v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  return [];
}
/* seat lookup from seat_plans layouts for exam+class: student_id -> {seat, room} */
function epSeatMap(plans) {
  var m = {};
  plans.forEach(function (p) {
    var layout = p.layout;
    if (typeof layout === 'string') { try { layout = JSON.parse(layout); } catch (e) { layout = []; } }
    (Array.isArray(layout) ? layout : []).forEach(function (cell) {
      if (cell && cell.student_id) m[cell.student_id] = { seat: cell.seat, room: p.room || '' };
    });
  });
  return m;
}

/* ---------- 1. Admit cards ---------- */

async function renderAdmitCards(holder, params) {
  var L = await lookups();
  if (!L.exams.length) { holder.innerHTML = epNoExams('Admit cards'); return; }

  var pick = epExamPick(L.exams, params), group = pick.group;
  if (!group) { holder.innerHTML = epNoExams('Admit cards'); return; }
  var classes = L.classes.filter(function (c) { return group.classes.indexOf(String(c.id)) >= 0; });
  var clsId = classes.some(function (c) { return c.id === (params || {}).cls; }) ? params.cls
    : (classes.length ? epClassOptions(classes)[0].value : '');
  var school = await getSchool() || { name: 'My School' };

  var html = page('Admit cards', group.name + ' · one card per student, ready to print');
  html += filterBar(
    selectHtml('ep_ac_exam', epExamOptions(L.exams), group.gid, 'Exam') + ' ' +
    clsSectionFilterHtml(classes, clsId, { single: true }) +
    ' <button class="btn" id="ep_ac_print">Print admit cards</button>');
  html += '<div id="ep_ac_grid">Loading cards…</div>';
  holder.innerHTML = html;

  q('#ep_ac_exam', holder).onchange = function () { go('admitcard', { exam: this.value }); };
  wireClsSectionFilter(holder, function (id) { go('admitcard', { exam: group.gid, cls: id }); });

  var cls = L.classById[clsId] || {};
  var roster = clsId ? await rosterForClass(clsId) : [];
  // A mixed-class layout need not be stored under this student's class row.
  var plans = (await allCached('seat_plans')).filter(function (p) { return group.ids.indexOf(p.exam_id) >= 0; });
  var seats = epSeatMap(plans);
  var scheds = (await allCached('exam_schedules')).filter(function (r) {
    return group.ids.indexOf(r.exam_id) >= 0 && epScheduleClasses(r, group, L.subjectById, L.examById).indexOf(String(clsId)) >= 0;
  }).sort(function (a, b) { return epCompare(epSlotKey(a), epSlotKey(b)) || epCompare(String(a.subject_id || ''), String(b.subject_id || '')); });
  var seen = {}, routineLines = [];
  scheds.forEach(function (r) {
    var text = epSlotLabel(r) + ' · ' + ((L.subjectById[r.subject_id] || {}).name || 'Subject not set') +
      (r.start_time || r.end_time ? ' · ' + (r.start_time || '?') + '–' + (r.end_time || '?') : '');
    if (!seen[text]) { seen[text] = true; routineLines.push(text); }
  });
  var routineHtml = routineLines.length ? routineLines.map(function (text) { return '<div>' + esc(text) + '</div>'; }).join('')
    : '<div>Routine not published.' + (group.dates.length ? ' Exam dates: ' + esc(group.dates.join(', ')) + ' (confirm the class routine).' : '') + '</div>';

  q('#ep_ac_grid', holder).innerHTML = roster.length
    ? '<div class="grid">' + roster.map(function (s) {
        var seatInfo = seats[s.id];
        var seatLine = seatInfo ? esc(seatInfo.seat) + (seatInfo.room ? ' (' + esc(seatInfo.room) + ')' : '') : '—';
        return '<div class="tile" style="border:2px solid #333;padding:12px 14px;break-inside:avoid">' +
          '<div style="font-weight:700;text-align:center;border-bottom:1px solid #999;padding-bottom:6px">' + esc(schoolName(school)) + '</div>' +
          '<div style="text-align:center;font-size:13px;margin:4px 0">' + esc(group.name) + '</div>' +
          '<div style="font-size:13px;line-height:1.5">' +
          '<div><b>' + esc(s.name) + '</b></div>' +
          '<div>Class: ' + esc((clsName(cls) || '—')) + ' · Roll: ' + esc(s.roll || '—') + '</div>' +
          '<div>Seat no: ' + seatLine + '</div>' +
          '<div><b>Exam routine</b></div>' + routineHtml +
          '</div></div>';
      }).join('') + '</div>'
    : emptyState(classes.length ? 'No students to make cards for. Pick a class that has students.' : 'No eligible classes are linked to this exam. Update the exam manager first.');

  q('#ep_ac_print', holder).onclick = function () {
    var node = q('#ep_ac_grid .grid', holder);
    if (node) printArea(node);
  };
}

/* ---------- 2. Invigilator duty ---------- */

/* The undo batch is deliberately kept in memory: it contains real duty row IDs,
   never a broad "delete auto rows" query. Only the latest batch is undoable. */
var epDutyUndo = null;
var epDutyNotice = null;
var epDutyBusy = false;

function epDutyDate(value) {
  var s = String(value == null ? '' : value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  var d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : '';
}
function epDutyPeriod(value) {
  var n = Number(value);
  return isFinite(n) && n >= 1 && Math.floor(n) === n ? n : 0;
}
function epDutyRoomName(value) {
  return String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
}
function epDutyRoomKey(value) { return epDutyRoomName(value).toLowerCase(); }
function epDutySlotKey(date, period) { return epDutyDate(date) + '|' + epDutyPeriod(period); }
function epDutyKey(value) { return String(value == null ? '' : value).trim().replace(/\s+/g, ' ').toLowerCase(); }
function epDutyLayout(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try { var parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed : []; } catch (e) { return []; }
  }
  return [];
}
function epDutyTypes(raw) {
  var list = raw;
  if (typeof raw === 'string' && raw.trim()) {
    try { list = JSON.parse(raw); } catch (e) { list = []; }
  }
  if (!Array.isArray(list)) return [];
  var out = [], seen = Object.create(null);
  list.forEach(function (value) {
    var key = epDutyKey(value);
    if (key && !seen[key]) { seen[key] = true; out.push(key); }
  });
  return out;
}
function epDutyTeacherActive(teacher) {
  var status = epDutyKey((teacher || {}).status);
  return status !== 'inactive' && status !== 'archived' && status !== 'disabled';
}

/* Unique, real routine slots. Exam-row dates are intentionally not a fallback. */
function epDutySlots(schedules) {
  var map = Object.create(null), out = [];
  (schedules || []).forEach(function (row) {
    var date = epDutyDate(row && row.date), period = epDutyPeriod(row && row.period);
    if (!date || !period) return;
    var key = date + '|' + period;
    if (!map[key]) {
      map[key] = { key: key, date: date, period: period, schedules: [] };
      out.push(map[key]);
    }
    map[key].schedules.push(row);
  });
  out.sort(function (a, b) { return a.date.localeCompare(b.date) || a.period - b.period; });
  return out;
}

/* Empty seat-plan placeholders are not active rooms; a room with at least one
   seated student is. Merge case/spacing variants across all classes and rows. */
function epDutyActiveRooms(plans) {
  var out = [], seen = Object.create(null);
  (plans || []).forEach(function (plan) {
    var name = epDutyRoomName(plan && plan.room);
    if (!name) return;
    var active = epDutyLayout(plan && plan.layout).some(function (cell) {
      return !!(cell && cell.student_id);
    });
    if (!active) return;
    var key = name.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push({ name: name, key: key });
  });
  out.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); });
  return out;
}

function epDutySnapshot(row) {
  return {
    id: row.id,
    exam_id: row.exam_id,
    date: row.date,
    period: epDutyPeriod(row.period),
    room: row.room,
    teacher_id: row.teacher_id,
    note: row.note || ''
  };
}
function epDutySameRow(a, b) {
  return String(a.id) === String(b.id) && String(a.exam_id || '') === String(b.exam_id || '') &&
    String(a.date || '') === String(b.date || '') && epDutyPeriod(a.period) === epDutyPeriod(b.period) &&
    epDutyRoomKey(a.room) === epDutyRoomKey(b.room) &&
    String(a.teacher_id || '') === String(b.teacher_id || '') && String(a.note || '') === String(b.note || '');
}

/* Pure planner used by the screen and VM tests. It never reads or writes
   storage. groupIds scopes room coverage; duties remains the complete roster so
   conflicts and workload balance include manual duties in other exam groups. */
function epDutyBuildPlan(input) {
  input = input || {};
  var groupIds = (input.groupIds || []).map(String);
  var schedules = (input.schedules || []).filter(function (row) {
    return !groupIds.length || groupIds.indexOf(String(row && row.exam_id)) >= 0;
  });
  var plans = (input.plans || []).filter(function (row) {
    return !groupIds.length || groupIds.indexOf(String(row && row.exam_id)) >= 0;
  });
  var slots = epDutySlots(schedules);
  var duties = input.duties || [];
  var warnings = [], missing = [], rows = [];
  var subjectById = Object.create(null);
  if (input.subjectById) Object.keys(input.subjectById).forEach(function (id) {
    subjectById[id] = input.subjectById[id];
  });
  (input.subjects || []).forEach(function (subject) { subjectById[subject.id] = subject; });

  var master = Object.create(null), masterOrder = Object.create(null);
  (input.rooms || []).forEach(function (room) {
    var key = epDutyRoomKey(room && room.name);
    if (!key || master[key]) return;
    master[key] = room;
    masterOrder[key] = Object.keys(masterOrder).length;
  });
  var active = epDutyActiveRooms(plans).map(function (room) {
    var m = master[room.key];
    if (!m) {
      warnings.push('Room "' + room.name + '" has seated students but no room master; it was skipped.');
      return null;
    }
    return {
      name: epDutyRoomName(m.name), key: room.key, order: masterOrder[room.key],
      invig: Math.max(0, Math.floor(Number(m.invig) || 0)), types: epDutyTypes(m.types)
    };
  }).filter(Boolean);
  active.sort(function (a, b) {
    return a.order - b.order || a.name.localeCompare(b.name, undefined, { numeric: true });
  });
  if (!slots.length) warnings.push('No actual exam_schedules date/period slots were found; exam-row dates are not used as a fallback.');
  if (!active.length) warnings.push('No active seat-plan rooms with seated students and a room master were found.');

  var teachers = [], teacherSeen = Object.create(null);
  (input.teachers || []).forEach(function (teacher) {
    var id = String((teacher || {}).id || '');
    if (!id || teacherSeen[id] || !epDutyTeacherActive(teacher)) return;
    teacherSeen[id] = true;
    teachers.push(teacher);
  });
  teachers.sort(function (a, b) {
    return String(a.name || '').localeCompare(String(b.name || '')) || String(a.id).localeCompare(String(b.id));
  });

  var assigned = Object.create(null), busy = Object.create(null), totals = Object.create(null);
  duties.forEach(function (duty) {
    var teacherId = String((duty || {}).teacher_id || '');
    if (teacherId) totals[teacherId] = (totals[teacherId] || 0) + 1;
    var date = epDutyDate(duty && duty.date), period = epDutyPeriod(duty && duty.period);
    if (!date || !period) return;
    var slotKey = date + '|' + period;
    if (teacherId) {
      if (!busy[slotKey]) busy[slotKey] = Object.create(null);
      busy[slotKey][teacherId] = true;
    }
    var inGroup = !groupIds.length || groupIds.indexOf(String(duty && duty.exam_id)) >= 0;
    var roomKey = epDutyRoomKey(duty && duty.room);
    if (inGroup && teacherId && roomKey) {
      var key = slotKey + '|' + roomKey;
      assigned[key] = (assigned[key] || 0) + 1;
    }
  });

  slots.forEach(function (slot) {
    var blocked = busy[slot.key] || Object.create(null);
    /* A subject teacher cannot leave their own class's paper to invigilate
       another room in the same date/period. */
    slot.schedules.forEach(function (schedule) {
      var subject = subjectById[schedule.subject_id];
      if (subject && subject.teacher_id) blocked[String(subject.teacher_id)] = true;
    });

    var positions = [];
    active.forEach(function (room) {
      var have = assigned[slot.key + '|' + room.key] || 0;
      for (var i = have; i < room.invig; i++) {
        positions.push({ room: room, slot: slot, index: i - have });
      }
    });

    var remaining = positions.slice();
    remaining.forEach(function (position) {
      position.available = teachers.filter(function (teacher) {
        var id = String(teacher.id);
        if (blocked[id]) return false;
        if (!position.room.types.length) return true;
        return position.room.types.indexOf(epDutyKey(teacher.designation)) >= 0;
      });
    });
    remaining.sort(function (a, b) {
      return a.available.length - b.available.length || a.room.order - b.room.order ||
        a.index - b.index || a.room.name.localeCompare(b.room.name, undefined, { numeric: true });
    });

    /* Maximum bipartite matching avoids leaving a room empty just because an
       earlier greedy pick took the only teacher who could cover a rarer type.
       Teacher order by current totals keeps the matching duty-balanced. */
    var teacherMatch = Object.create(null), positionMatch = [];
    function teacherPreference(a, b) {
      var ac = totals[String(a.id)] || 0, bc = totals[String(b.id)] || 0;
      return ac - bc || String(a.name || '').localeCompare(String(b.name || '')) ||
        String(a.id).localeCompare(String(b.id));
    }
    function augment(positionIndex, visited) {
      var available = remaining[positionIndex].available.slice().sort(teacherPreference);
      for (var i = 0; i < available.length; i++) {
        var teacher = available[i], teacherId = String(teacher.id);
        if (visited[teacherId]) continue;
        visited[teacherId] = true;
        var previous = teacherMatch[teacherId];
        if (previous === undefined || augment(previous, visited)) {
          teacherMatch[teacherId] = positionIndex;
          positionMatch[positionIndex] = teacher;
          return true;
        }
      }
      return false;
    }
    for (var p = 0; p < remaining.length; p++) augment(p, Object.create(null));

    remaining.forEach(function (position, positionIndex) {
      var teacher = positionMatch[positionIndex];
      if (!teacher) {
        var mk = position.slot.key + '|' + position.room.key;
        var prior = missing.filter(function (item) { return item.key === mk; })[0];
        if (prior) prior.count++;
        else missing.push({ key: mk, date: position.slot.date, period: position.slot.period,
          room: position.room.name, count: 1 });
        return;
      }
      rows.push({
        exam_id: input.examId || input.exam_id || '', date: position.slot.date,
        period: position.slot.period, room: position.room.name,
        teacher_id: teacher.id, note: 'Auto-generated'
      });
      totals[String(teacher.id)] = (totals[String(teacher.id)] || 0) + 1;
    });
  });

  rows.sort(function (a, b) {
    return a.date.localeCompare(b.date) || a.period - b.period ||
      a.room.localeCompare(b.room, undefined, { numeric: true }) ||
      String(a.teacher_id).localeCompare(String(b.teacher_id));
  });
  return { rows: rows, slots: slots, rooms: active, missing: missing, warnings: warnings };
}

function epDutyStatus(holder, message, kind) {
  var box = q('#ep_d_gen_status', holder);
  if (!box) return;
  box.className = kind === 'loading' ? 'loading' : (kind === 'error' ? 'errorbox' : (kind === 'ok' ? 'okbox' : ''));
  box.innerHTML = message ? esc(message) : '';
  if (!message) box.style.display = 'none';
  else box.style.display = '';
}
function epDutyPlanMessage(plan, generated) {
  var message = 'Generated ' + generated + ' duty row(s) across ' + plan.slots.length +
    ' actual slot(s) and ' + plan.rooms.length + ' active room(s). Existing duties were kept.';
  if (plan.missing.length) {
    var missingCount = plan.missing.reduce(function (sum, item) { return sum + item.count; }, 0);
    message += ' ' + missingCount + ' assignment(s) remain unfilled.';
  }
  if (plan.warnings.length) message += ' ' + plan.warnings.slice(0, 3).join(' ');
  return message;
}

async function renderDuty(holder, params) {
  var L = await lookups();
  if (!L.exams.length) { holder.innerHTML = epNoExams('Invigilator duty'); return; }

  var pick = epExamPick(L.exams, params);
  var exam = pick.exam, group = pick.group;
  var school = await getSchool() || { name: 'My School' };
  var allDuties = await allCached('duty_roster');
  var duties = allDuties.filter(function (d) { return group.ids.indexOf(d.exam_id) >= 0; })
    .sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')) || (Number(a.period) || 0) - (Number(b.period) || 0); });
  var schedules = (await allCached('exam_schedules')).filter(function (r) { return group.ids.indexOf(r.exam_id) >= 0; });
  var plans = (await allCached('seat_plans')).filter(function (p) { return group.ids.indexOf(p.exam_id) >= 0; });
  var rooms = await roomsLoad();
  var preview = epDutyBuildPlan({ groupIds: group.ids, examId: exam.id, schedules: schedules,
    plans: plans, rooms: rooms, teachers: L.teachers, subjects: L.subjects, duties: allDuties });
  var teacherById = {};
  L.teachers.forEach(function (t) { teacherById[t.id] = t; });
  var teacherOpts = [{ value: '', label: '— unassigned —' }].concat(L.teachers.map(function (t) {
    return { value: t.id, label: t.name + (t.designation ? ' · ' + t.designation : '') };
  }));

  var html = page('Invigilator duty', group.name + ' · who watches which room, when');
  html += filterBar(
    selectHtml('ep_d_exam', epExamOptions(L.exams), group.gid, 'Exam') +
    ' <button class="btn" id="ep_d_add">+ Add duty</button>' +
    ' <button class="btn" id="ep_d_generate">Auto-generate / top up</button>' +
    (epDutyUndo && epDutyUndo.gid === group.gid && epDutyUndo.rows.length
      ? ' <button class="btn ghost" id="ep_d_undo">Undo generated (' + epDutyUndo.rows.length + ')</button>' : '') +
    ' <button class="btn ghost" id="ep_d_print">Print duty chart</button>');
  holder.innerHTML = html;

  q('#ep_d_exam', holder).onchange = function () { go('duty', { exam: this.value }); };
  q('#ep_d_add', holder).onclick = function () { epDutyForm('Add duty', exam, teacherOpts, null); };
  q('#ep_d_generate', holder).onclick = function () { epDutyGenerate(holder, L, group, exam); };
  var undoBtn = q('#ep_d_undo', holder);
  if (undoBtn) undoBtn.onclick = function () { epDutyUndoGenerated(holder, group); };
  q('#ep_d_print', holder).onclick = function () {
    var printCols = [
      { label: 'Date', render: function (d) { return esc(d.date || '—'); } },
      { label: 'Period', render: function (d) { return esc(d.period != null && d.period !== 0 ? 'P' + d.period : '—'); } },
      { label: 'Room', render: function (d) { return esc(d.room || '—'); } },
      { label: 'Teacher', render: function (d) { return esc((teacherById[d.teacher_id] || {}).name || '—'); } },
      { label: 'Note', render: function (d) { return esc(d.note || ''); } }
    ];
    printArea(el('<div><h2>' + esc(schoolName(school)) + ' — Invigilator duty: ' + esc(group.name) + '</h2>' +
      tableHtml(printCols, duties, { empty: 'No duties for this exam.' }) + '</div>'));
  };

  var genHtml = '<p class="sub">Uses actual routine date/period slots and rooms with seated students. ' +
    'Room master invigilator counts and teacher types are respected; existing manual rows are never replaced.</p>' +
    '<div class="chip-row"><span class="chip blue">' + preview.slots.length + ' actual slot(s)</span>' +
    '<span class="chip blue">' + preview.rooms.length + ' active room(s)</span>' +
    '<span class="chip gray">' + duties.length + ' existing duty row(s)</span>' +
    '<span class="chip ' + (preview.rows.length ? 'amber' : 'green') + '">' + preview.rows.length + ' missing assignment(s)</span></div>' +
    '<div id="ep_d_gen_status"></div>';
  holder.appendChild(el(card('Automatic invigilator generator', genHtml)));
  if (epDutyNotice && epDutyNotice.gid === group.gid) {
    epDutyStatus(holder, epDutyNotice.message, epDutyNotice.type);
    epDutyNotice = null;
  }

  var cols = [
    { label: 'Date', render: function (d) { return esc(d.date || '—'); } },
    { label: 'Period', render: function (d) { return esc(d.period != null && d.period !== 0 ? 'P' + d.period : '—'); } },
    { label: 'Room', render: function (d) { return esc(d.room || '—'); } },
    { label: 'Teacher', render: function (d) { return selectHtml('ep_d_teacher', teacherOpts, d.teacher_id || ''); } },
    { label: 'Note', render: function (d) { return esc(d.note || ''); } },
    { label: '', render: function (d) {
        return '<button class="btn small ghost" data-edit="' + esc(d.id) + '">Edit</button> ' +
          '<button class="btn small ghost" data-del="' + esc(d.id) + '">Delete</button>';
      } }
  ];
  holder.appendChild(el(card('Duty roster — ' + duties.length + ' row(s)', tableHtml(cols, duties, {
    empty: 'No duties yet for this exam. Click "+ Add duty" or use the automatic generator.',
    rowAttrs: function (d) { return 'data-did="' + esc(d.id) + '"'; }
  }))));

  // quick teacher re-assign straight from the table
  qa('select[name="ep_d_teacher"]', holder).forEach(function (sel) {
    sel.onchange = function () {
      var id = sel.closest('tr').dataset.did;
      guard(async function () {
        await updateRow('duty_roster', id, { teacher_id: sel.value || null });
        render('duty', { exam: group.gid });
      });
    };
  });
  qa('[data-edit]', holder).forEach(function (b) {
    b.onclick = function () {
      var d = duties.filter(function (x) { return x.id === b.dataset.edit; })[0];
      if (d) epDutyForm('Edit duty', exam, teacherOpts, d);
    };
  });
  qa('[data-del]', holder).forEach(function (b) {
    b.onclick = function () {
      confirmBox('Delete this duty row?', async function () {
        await deleteRow('duty_roster', b.dataset.del);
        // modal() re-renders the current route after confirm
      });
    };
  });
}

async function epDutyGenerate(holder, L, group, exam) {
  if (epDutyBusy) return;
  epDutyBusy = true;
  var button = q('#ep_d_generate', holder), undoBtn = q('#ep_d_undo', holder);
  if (button) button.disabled = true;
  if (undoBtn) undoBtn.disabled = true;
  epDutyStatus(holder, 'Loading routine, seating, rooms and current duties…', 'loading');
  try {
    /* Re-read the mutable inputs so a top-up never trusts a stale roster. */
    var duties = await allCached('duty_roster', { force: true, reload: true });
    var schedules = await allCached('exam_schedules', { force: true, reload: true });
    var plans = await allCached('seat_plans', { force: true, reload: true });
    var teachers = await allCached('teachers', { force: true, reload: true });
    var subjects = await allCached('subjects', { force: true, reload: true });
    await allCached('settings', { force: true, reload: true });
    var rooms = await roomsLoad();
    var plan = epDutyBuildPlan({ groupIds: group.ids, examId: exam.id, schedules: schedules,
      plans: plans, rooms: rooms, teachers: teachers, subjects: subjects, duties: duties });
    if (!plan.rows.length) {
      var noneMessage = plan.warnings.length || plan.missing.length
        ? 'No duties were generated. ' + plan.warnings.concat(plan.missing.map(function (item) {
            return item.count + ' unfilled slot(s) in ' + item.room + ' on ' + item.date + ' P' + item.period + '.';
          })).join(' ')
        : 'No missing duties found. Existing assigned duties already cover the active rooms.';
      epDutyNotice = { gid: group.gid, type: plan.warnings.length || plan.missing.length ? 'error' : 'ok', message: noneMessage };
    } else {
      var inserted = [];
      try {
        for (var i = 0; i < plan.rows.length; i++) {
          var saved = await insertRow('duty_roster', plan.rows[i]);
          inserted.push(epDutySnapshot(saved));
        }
        epDutyUndo = { gid: group.gid, rows: inserted };
        epDutyNotice = { gid: group.gid,
          type: plan.missing.length || plan.warnings.length ? 'error' : 'ok',
          message: epDutyPlanMessage(plan, inserted.length) };
      } catch (e) {
        if (inserted.length) epDutyUndo = { gid: group.gid, rows: inserted };
        epDutyNotice = { gid: group.gid, type: 'error',
          message: 'Generated ' + inserted.length + ' of ' + plan.rows.length + ' duty row(s) before stopping: ' +
            (e && e.message || e) + (inserted.length ? ' Use Undo generated to remove exactly those rows.' : '') };
      }
    }
  } catch (e) {
    epDutyNotice = { gid: group.gid, type: 'error', message: 'Could not generate duties: ' + (e && e.message || e) };
  } finally {
    epDutyBusy = false;
    if (button) button.disabled = false;
    if (undoBtn) undoBtn.disabled = false;
  }
  render('duty', { exam: group.gid });
}

async function epDutyUndoGenerated(holder, group) {
  if (epDutyBusy || !epDutyUndo || epDutyUndo.gid !== group.gid || !epDutyUndo.rows.length) return;
  var batch = epDutyUndo;
  return confirmBox('Undo exactly the ' + batch.rows.length + ' duty row(s) generated by the last automatic run? Manual duties will not be touched.', async function () {
    epDutyBusy = true;
    var button = q('#ep_d_undo', holder), generateBtn = q('#ep_d_generate', holder);
    if (button) button.disabled = true;
    if (generateBtn) generateBtn.disabled = true;
    epDutyStatus(holder, 'Checking the exact generated rows before undo…', 'loading');
    var deleted = 0, removable = [], changed = [], deletionStarted = false;
    try {
      var fresh = await allCached('duty_roster', { force: true, reload: true });
      var byId = epIndex(fresh);
      batch.rows.forEach(function (row) {
        var current = byId[row.id];
        if (!current) return;
        if (epDutySameRow(row, current)) removable.push(row);
        else changed.push(row);
      });
      if (changed.length) {
        epDutyNotice = { gid: group.gid, type: 'error',
          message: 'Undo cancelled because ' + changed.length + ' generated row(s) were edited. No rows were deleted.' };
      } else {
        for (var i = 0; i < removable.length; i++) {
          deletionStarted = true;
          await deleteRow('duty_roster', removable[i].id);
          deleted++;
        }
        epDutyUndo = null;
        epDutyNotice = { gid: group.gid, type: 'ok',
          message: 'Undo complete: deleted exactly ' + deleted + ' generated duty row(s). Manual duties were not touched.' +
            (deleted < batch.rows.length ? ' ' + (batch.rows.length - deleted) + ' generated row(s) were already absent.' : '') };
      }
    } catch (e) {
      epDutyUndo = { gid: group.gid, rows: deletionStarted ? removable.slice(deleted) : batch.rows };
      epDutyNotice = { gid: group.gid, type: 'error',
        message: 'Undo stopped after deleting ' + deleted + ' generated row(s): ' + (e && e.message || e) };
    } finally {
      epDutyBusy = false;
      if (button) button.disabled = false;
      if (generateBtn) generateBtn.disabled = false;
    }
    /* confirmBox's modal re-renders the current duty route after this resolves. */
  });
}

/* Add/edit duty modal. formHtml's options path emits name="null", so the
   teacher picker is built with selectHtml directly to keep a readable name. */
function epDutyForm(title, exam, teacherOpts, row) {
  row = row || {};
  var fields = [
    { name: 'date', label: 'Date (yyyy-mm-dd)', type: 'text' },
    { name: 'period', label: 'Period', type: 'number', number: true },
    { name: 'room', label: 'Room', type: 'text' },
    { name: 'note', label: 'Note', type: 'text' }
  ];
  var body = formHtml(fields, {
    date: row.date || exam.exam_date || ymd(), period: row.period, room: row.room || '', note: row.note || ''
  }) + '<div class="field">' + selectHtml('teacher_id', teacherOpts, row.teacher_id || '', 'Teacher') + '</div>';
  modal(title, body, async function (bg) {
    var v = readForm(bg, fields.concat([{ name: 'teacher_id' }]));
    if (!v.date) throw new Error('Date is required.');
    var obj = {
      date: v.date,
      period: v.period == null ? 0 : Number(v.period),
      room: v.room,
      teacher_id: v.teacher_id || null,
      note: v.note
    };
    if (row.id) await updateRow('duty_roster', row.id, obj);
    else { obj.exam_id = exam.id; await insertRow('duty_roster', obj); }
  });
}

/* Pure helpers exposed for local VM tests; none perform storage/DOM writes. */
var EpTest = {
  date: epDutyDate, period: epDutyPeriod, roomKey: epDutyRoomKey,
  slots: epDutySlots, activeRooms: epDutyActiveRooms, plan: epDutyBuildPlan,
  sameRow: epDutySameRow
};

/* ---------- 3. Question paper ---------- */

/* questions table has no per-question marks column, so type defaults are used */
var EP_MARKS_DEFAULT = { mcq: 1, sq: 2, cq: 4 };

async function renderQuestionPaper(holder, params) {
  params = params || {};
  var L = await lookups();
  var school = await getSchool() || { name: 'My School' };
  var clsId = params.cls && L.classById[params.cls] ? params.cls
    : (L.classes.length ? epClassOptions(L.classes)[0].value : '');
  var subjects = L.subjects.filter(function (s) { return !s.class_id || !clsId || s.class_id === clsId; });
  var subId = params.sub && subjects.some(function (s) { return s.id === params.sub; }) ? params.sub
    : (subjects.length ? subjects[0].id : '');
  var chId = '';
  var chOpts = [{ value: '', label: 'All chapters' }];
  if (clsId || subId) {
    var chapters = (await allCached('chapters')).filter(function (c) {
      return (!clsId || c.class_id === clsId) && (!subId || c.subject_id === subId);
    }).sort(function (a, b) { return (a.order_no || 0) - (b.order_no || 0); });
    chOpts = chOpts.concat(chapters.map(function (c) {
      return { value: c.id, label: (c.order_no ? c.order_no + '. ' : '') + (c.title || c.name || 'Chapter') };
    }));
    if (params.ch && chapters.some(function (c) { return c.id === params.ch; })) chId = params.ch;
  }
  var qtype = ['mcq', 'cq', 'sq'].indexOf(params.type) >= 0 ? params.type : '';

  var html = page('Question paper', 'Pick questions from the bank, then preview & print');
  html += filterBar(
    selectHtml('ep_qp_cls', epClassOptions(L.classes), clsId, 'Class') + ' ' +
    selectHtml('ep_qp_sub', subjects.map(function (s) { return { value: s.id, label: s.name }; }), subId, 'Subject') + ' ' +
    selectHtml('ep_qp_ch', chOpts, chId, 'Chapter') + ' ' +
    selectHtml('ep_qp_type', [
      { value: '', label: 'All types' }, { value: 'mcq', label: 'MCQ' },
      { value: 'sq', label: 'Short' }, { value: 'cq', label: 'Creative' }
    ], qtype, 'Type'));
  holder.innerHTML = html;

  var sCls = q('#ep_qp_cls', holder), sSub = q('#ep_qp_sub', holder),
      sCh = q('#ep_qp_ch', holder), sType = q('#ep_qp_type', holder);
  function renav() { go('questionpaper', { cls: sCls.value, sub: sSub.value, ch: sCh.value, type: sType.value }); }
  sCls.onchange = renav; sSub.onchange = renav; sCh.onchange = renav; sType.onchange = renav;

  var qs = (await allCached('questions')).filter(function (qq) {
    return (!clsId || !qq.class_id || qq.class_id === clsId) &&
      (!subId || !qq.subject_id || qq.subject_id === subId) &&
      (!chId || qq.chapter_id === chId) &&
      (!qtype || qq.type === qtype);
  }).sort(function (a, b) { return String(a.created_at || '').localeCompare(String(b.created_at || '')); });

  if (!qs.length) {
    holder.appendChild(el(card('', emptyState('No questions match these filters. Add some under Assessment → Question bank.') +
      '<div class="chip-row" style="margin-top:8px"><button class="btn small" onclick="window.open(\'https://mathzenqb.netlify.app\',\'_blank\')">Open Question bank ↗</button></div>')));
    return;
  }

  var cls = L.classById[clsId] || {}, sub = L.subjectById[subId] || {};
  var defaultTitle = clsName(cls) +
    (sub.name ? ' — ' + sub.name : '') + ' Question Paper';
  var setup = formHtml([
    { name: 'qp_title', label: 'Paper title', type: 'text' },
    { name: 'qp_instr', label: 'Instructions', type: 'textarea' }
  ], {
    qp_title: defaultTitle,
    qp_instr: 'Read all questions carefully. Marks are shown beside each question in brackets. Answer every question on the answer sheet provided.'
  });

  var list = qs.map(function (qq) {
    var opts = epParseOptions(qq.options);
    return '<div class="list-row" style="display:block">' +
      '<div style="display:flex;gap:8px;align-items:flex-start">' +
      '<input type="checkbox" class="ep_qp_pick" data-qid="' + esc(qq.id) + '" checked style="margin-top:4px">' +
      '<div><b>' + esc(qq.body || '(no text)') + '</b>' +
      (opts.length ? '<div class="t-sub" style="margin-top:4px">' + opts.map(function (o, i) {
        return String.fromCharCode(65 + i) + '. ' + esc(o);
      }).join(' &nbsp; ') + '</div>' : '') +
      '<div class="chip-row" style="margin-top:6px">' +
      chip((qq.type || 'mcq').toUpperCase(), qq.type === 'cq' ? 'amber' : 'blue') +
      (qq.difficulty ? chip(qq.difficulty, 'gray') : '') +
      '<span class="muted">' + (EP_MARKS_DEFAULT[qq.type] || 1) + ' mark(s)</span>' +
      '</div></div></div></div>';
  }).join('');

  holder.appendChild(el(card('Paper setup', setup +
    '<div class="chip-row" style="margin-top:10px">' +
    '<button class="btn small ghost" id="ep_qp_all">Select all</button>' +
    '<button class="btn small ghost" id="ep_qp_none">Clear</button>' +
    '<button class="btn" id="ep_qp_print">Preview &amp; Print</button></div>')));
  holder.appendChild(el(card(qs.length + ' question(s) — tick the ones to include', list)));

  q('#ep_qp_all', holder).onclick = function () { qa('.ep_qp_pick', holder).forEach(function (c) { c.checked = true; }); };
  q('#ep_qp_none', holder).onclick = function () { qa('.ep_qp_pick', holder).forEach(function (c) { c.checked = false; }); };
  q('#ep_qp_print', holder).onclick = function () {
    var chosen = qa('.ep_qp_pick', holder).filter(function (c) { return c.checked; }).map(function (c) {
      return qs.filter(function (qq) { return qq.id === c.dataset.qid; })[0];
    }).filter(Boolean);
    var old = q('#ep_qp_err'); if (old) old.remove();
    if (!chosen.length) {
      holder.prepend(el('<div class="errorbox" id="ep_qp_err">Tick at least one question to print.</div>'));
      return;
    }
    var title = q('[name="qp_title"]', holder).value.trim() || defaultTitle;
    var instr = q('[name="qp_instr"]', holder).value.trim();
    var totalMarks = chosen.reduce(function (a, qq) { return a + (EP_MARKS_DEFAULT[qq.type] || 1); }, 0);
    var head = [];
    if (cls.name) head.push(clsName(cls));
    head.push('Date: ____________', 'Full marks: ' + totalMarks);
    var bodyHtml = chosen.map(function (qq, i) {
      var marks = EP_MARKS_DEFAULT[qq.type] || 1;
      var opts = epParseOptions(qq.options);
      var h = '<li style="margin-bottom:10px">' + esc(qq.body || '') +
        ' <i>[' + marks + (qq.type === 'mcq' ? ', no negative marking' : '') + ']</i>';
      if (qq.type === 'mcq' && opts.length) {
        h += '<div style="margin:4px 0 0 16px">' + opts.map(function (o, k) {
          return String.fromCharCode(97 + k) + ') ' + esc(o);
        }).join('&nbsp;&nbsp;&nbsp;') + '</div>';
      }
      return h + '</li>';
    }).join('');
    printArea(el('<div style="max-width:720px;margin:0 auto;font-family:serif">' +
      '<h1 style="text-align:center;margin:0">' + esc(schoolName(school)) + '</h1>' +
      '<h2 style="text-align:center;margin:4px 0 2px">' + esc(title) + '</h2>' +
      '<p style="text-align:center;margin:0 0 12px">' + esc(head.join(' · ')) + '</p>' +
      (instr ? '<p><b>Instructions:</b> ' + esc(instr) + '</p>' : '') +
      '<ol style="line-height:1.5">' + bodyHtml + '</ol>' +
      '<p style="text-align:center;margin-top:20px">— End of paper —</p></div>'));
  };
}

/* Registered screen keys: seatplan, admitcard, duty, questionpaper */
