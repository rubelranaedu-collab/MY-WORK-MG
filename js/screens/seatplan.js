/* js/screens/seatplan.js — Smart School — seat planner + exam rooms.
   The exam picker lists each exam NAME once (CT-2, Half Yearly…): `exams` carries
   one row per class per paper date, and those dates belong to the routine screen,
   not to this one. Rooms are master data (css/seatplan.css, js/data.js roomsLoad):
   name, kind, desk grid — rows × columns is the capacity — how many invigilators
   fit, and which teacher kinds may sit there. Seating itself saves to seat_plans
   as [{student_id, seat, roll}] per (exam, class, room).
   All top-level names start with Sp. */

screen('seatplan', { title: 'Seat Planner', render: function (holder, params) { return SpRender(holder, params); } });
screen('examrooms', { title: 'Exam Rooms', render: function (holder, params) { return SpRoomsScreen(holder, params); } });

var Sp = { state: null, cache: null, ctx: null, roomCtx: null };

/* ---------- exam + room helpers ---------- */

function SpDecode(s) { try { return decodeURIComponent(String(s || '')); } catch (e) { return String(s || ''); } }
function SpClamp(v, min, max, def) { v = parseInt(v, 10); if (isNaN(v)) return def; return Math.max(min, Math.min(max, v)); }
function SpRoomKey(name) { return String(name || '').trim().toLowerCase(); }
function SpParams(ctx, room, row) {
  return { exam: ctx.group.gid, cls: ctx.clsId, room: encodeURIComponent(room == null ? ctx.room : room),
    extra: ctx.extraId || '', plan: row == null ? (Sp.state && Sp.state.rowId || '') : row };
}
function SpModal(title, body, onSave, label) {
  var bg = modal(title, body, onSave, label);
  q('[data-save]', bg).onclick = async function () {
    var btn = this;
    btn.disabled = true; btn.textContent = 'Saving...';
    try {
      var next = await onSave(bg);
      bg.remove();
      if (next) go(next.route, next.params);
      else await render();
    } catch (e) {
      btn.disabled = false; btn.textContent = label || 'Save';
      var old = q('.errorbox', bg); if (old) old.remove();
      q('.modal-body', bg).prepend(el('<div class="errorbox">' + esc(e && e.message || e) + '</div>'));
    }
  };
  return bg;
}
function SpConfirm(msg, onYes) {
  return SpModal('Please confirm', '<p>' + esc(msg) + '</p>', onYes, 'Yes, do it');
}

/* seat ids: rows lettered A,B,C... (A = back row near the stage), columns numbered 1,2,3... */
var SpLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function SpSeatList(rows, cols) {
  var out = [];
  for (var r = 0; r < rows; r++) {
    for (var c = 1; c <= cols; c++) out.push(SpLetters[r] + c);
  }
  return out;
}

/* per-plan desk grid, remembered against the exam NAME. The old keys were built
   from a single dated exam row, so every row of the group is still read. */
function SpGridKey(gid, clsId, room) { return 'sp_grid_' + gid + '_' + clsId + '_' + room; }

function SpTemplate(settings, g, clsId, room, masterRoom) {
  var def = { rows: masterRoom ? masterRoom.rows : 5, cols: masterRoom ? masterRoom.cols : 6 };
  var keys = [SpGridKey(g.gid, clsId, room)];
  g.ids.forEach(function (id) { keys.push(SpGridKey(id, clsId, room)); });
  var hit = null;
  keys.some(function (key) {
    hit = settings.filter(function (x) { return x.key === key; })[0];
    return !!hit;
  });
  var m = hit ? String(hit.value || '').match(/^(\d+)\s*,\s*(\d+)$/) : null;
  return { rows: m ? SpClamp(m[1], 1, 26, def.rows) : def.rows, cols: m ? SpClamp(m[2], 1, 26, def.cols) : def.cols,
    custom: !!m };
}

async function SpSaveTemplate(st, useMaster) {
  var rows = await allCached('settings', { force: true, reload: true });
  var key = SpGridKey(st.gid, st.clsId, st.room);
  var value = useMaster ? 'master' : st.rows + ',' + st.cols;
  var ex = rows.filter(function (x) { return x.key === key; })[0];
  if (ex) await updateRow('settings', ex.id, { value: value });
  else await insertRow('settings', { key: key, value: value });
  if (window.__cache) window.__cache.settings = null;
}

function SpCheckGrid(layout, rows, cols) {
  var seats = SpSeatList(rows, cols);
  var outside = layout.filter(function (cell) { return cell && cell.student_id && seats.indexOf(cell.seat) < 0; });
  if (outside.length) throw new Error('Grid would hide ' + outside.length + ' seated student(s) at ' +
    outside.map(function (cell) { return cell.seat || '(missing seat)'; }).join(', ') + '. Move them or enlarge the grid first.');
}

async function SpCheckRoomGrid(name, rows, cols) {
  var plans = await allCached('seat_plans', { force: true, reload: true });
  plans.filter(function (p) { return SpRoomKey(p.room) === SpRoomKey(name); }).forEach(function (p) {
    SpCheckGrid(SpParseLayout(p.layout), rows, cols);
  });
  Object.keys(Sp.cache || {}).forEach(function (key) {
    var st = Sp.cache[key];
    if (SpRoomKey(st.room) === SpRoomKey(name)) SpCheckGrid(SpStateLayout(st), rows, cols);
  });
}

function SpStateLayout(st) {
  return Object.keys(st.seating).map(function (seat) { return { seat: seat, student_id: st.seating[seat] }; });
}

/* rooms this exam and class already has a saved plan for, in master order first */
function SpUsedRooms(plans, master) {
  var names = [];
  plans.forEach(function (p) {
    var r = String(p.room || '').trim();
    if (r && names.indexOf(r) < 0) names.push(r);
  });
  names.sort(function (a, b) {
    var ia = -1, ib = -1;
    master.forEach(function (m, i) {
      if (m.name.toLowerCase() === a.toLowerCase()) ia = i;
      if (m.name.toLowerCase() === b.toLowerCase()) ib = i;
    });
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b, undefined, { numeric: true });
  });
  return names;
}

/* ---------- seating state + PURE placement functions (probe can call these) ---------- */

function SpMakeState(key, gid, clsId, room, row, byId, rows, cols) {
  var seating = {}, seen = {}, loadError = '';
  var layout = SpParseLayout(row ? row.layout : []);
  if (row && row.layout != null && !Array.isArray(row.layout)) {
    try { if (!Array.isArray(JSON.parse(row.layout))) loadError = 'Saved layout is not a list.'; }
    catch (e) { loadError = 'Saved layout contains invalid JSON.'; }
  }
  layout.forEach(function (cell) {
    if (!cell || !cell.student_id || !cell.seat || seating[cell.seat] || seen[cell.student_id]) {
      loadError = 'Saved layout has missing or duplicate seats/students. It is read-only to preserve the original record.';
      return;
    }
    seating[cell.seat] = cell.student_id;
    seen[cell.student_id] = true;
    if (!byId[cell.student_id]) byId[cell.student_id] = { id: cell.student_id, name: 'Saved student (unavailable)', roll: cell.roll || '' };
  });
  return { key: key, gid: gid, clsId: clsId, room: room, rows: rows, cols: cols,
    rowId: row ? row.id : '', sourceLayout: JSON.stringify(layout), loadError: loadError,
    seating: seating, dirty: false, pick: null, filter: '', left: 0, sort: 'roll' };
}

/* layout jsonb may arrive as an array or a JSON string */
function SpParseLayout(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try { var v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  return [];
}

function SpSeatOf(st, studentId) {
  var found = '';
  Object.keys(st.seating).forEach(function (seat) { if (st.seating[seat] === studentId) found = seat; });
  return found;
}

/* Place a student on a seat. Empty seat -> move. Occupied seat -> swap the
   two students (exactly like the old planner). Returns what happened. */
function SpPlace(st, studentId, seatId) {
  if (!studentId || !seatId) return 'noop';
  var old = SpSeatOf(st, studentId);
  if (old === seatId) return 'same';
  var occupant = st.seating[seatId] || '';
  if (old) delete st.seating[old];
  st.seating[seatId] = studentId;
  if (occupant && old) st.seating[old] = occupant;
  st.dirty = true;
  return occupant ? 'swap' : 'place';
}

function SpUnseat(st, seatId) {
  if (st.seating[seatId]) { delete st.seating[seatId]; st.dirty = true; return true; }
  return false;
}

function SpUnseatStudent(st, studentId) {
  var seat = SpSeatOf(st, studentId);
  if (seat) return SpUnseat(st, seat);
  return false;
}

/* Auto-arrange every student by roll, desks filled in row order (A1, A2...).
   Returns how many students had nowhere to sit. */
function SpAutoArrange(st, roster, reserved) {
  reserved = reserved || { seats: {}, students: {} };
  st.seating = {};
  var seats = SpSeatList(st.rows, st.cols).filter(function (seat) { return !reserved.seats[seat]; });
  var list = roster.filter(function (s) { return !reserved.students[s.id]; }).slice().sort(function (a, b) {
    return String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true }) || String(a.name).localeCompare(String(b.name));
  });
  var i = 0;
  list.forEach(function (s) { if (i < seats.length) { st.seating[seats[i]] = s.id; i++; } });
  st.left = list.length - i;
  st.dirty = true;
  return st.left;
}

/* Grow rows (then columns) until every student has a desk. */
function SpFitDesks(st, needed) {
  while (st.rows * st.cols < needed && st.rows < 26) st.rows++;
  while (st.rows * st.cols < needed && st.cols < 26) st.cols++;
}

/* Build the persisted layout: EXACTLY [{student_id, seat, roll}] */
function SpBuildLayout(st, byId) {
  var out = [];
  Object.keys(st.seating).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }).forEach(function (seat) {
    var sid = st.seating[seat];
    if (!sid) return;
    out.push({ student_id: sid, seat: seat, roll: String((byId[sid] || {}).roll || '') });
  });
  return out;
}

/* the pool: this class's students, plus any extra section he pulled in */
function SpPoolStudents(ctx) {
  var list = ctx.roster.slice();
  (ctx.extra || []).concat(ctx.savedStudents || []).forEach(function (s) {
    if (!list.some(function (x) { return x.id === s.id; })) list.push(s);
  });
  return list;
}

function SpReserved(st, plans) {
  var out = { seats: {}, students: {} };
  (plans || []).forEach(function (p) {
    if (st.rowId && String(p.id) === String(st.rowId)) return;
    SpParseLayout(p.layout).forEach(function (cell) {
      if (!cell || !cell.student_id) return;
      out.students[cell.student_id] = p.room || 'another plan';
      if (SpRoomKey(p.room) === SpRoomKey(st.room) && cell.seat) out.seats[cell.seat] = cell.student_id;
    });
  });
  return out;
}

function SpConflicts(st, plans) {
  var reserved = SpReserved(st, plans), seen = {}, errors = [];
  Object.keys(st.seating).forEach(function (seat) {
    var sid = st.seating[seat];
    if (reserved.seats[seat]) errors.push('Desk ' + seat + ' is occupied in another saved plan for ' + st.room + '.');
    if (reserved.students[sid]) errors.push('Student at ' + seat + ' is also seated in ' + reserved.students[sid] + '.');
    if (seen[sid]) errors.push('Student is seated more than once (' + seen[sid] + ', ' + seat + ').');
    seen[sid] = seat;
  });
  return errors;
}

function SpTryPlace(st, ctx, sid, seat) {
  if (st.loadError) { SpFlash(st.loadError); return false; }
  if (!ctx.byId[sid] || SpSeatList(st.rows, st.cols).indexOf(seat) < 0) return false;
  var reserved = SpReserved(st, ctx.groupPlans), old = SpSeatOf(st, sid), occupant = st.seating[seat];
  if (reserved.students[sid] || (occupant && reserved.students[occupant]) || reserved.seats[seat] ||
      (old && reserved.seats[old])) {
    SpFlash('That student or physical desk is already used in another saved plan for this exam. Resolve that plan first; no historical rows were changed.');
    return false;
  }
  SpPlace(st, sid, seat);
  return true;
}

/* ---------- seat planner screen ---------- */

async function SpRender(holder, params) {
  params = params || {};
  var L = await lookups();
  var groups = examGroupsOf(L.exams);
  var newBtn = '<button class="btn" id="sp_new_exam">+ New exam</button>' +
    '<button class="btn ghost" id="sp_rooms_link">Exam rooms</button>';

  if (!groups.length) {
    holder.innerHTML = page('Seat Planner', 'Seat the students room by room before the papers start.', newBtn) +
      emptyState('No exams yet. Press “+ New exam” here, or create one under Exam Manager → Exam manager.');
    q('#sp_new_exam', holder).onclick = function () { xmExamWizard(L, {}); };
    q('#sp_rooms_link', holder).onclick = function () { go('examrooms'); };
    return;
  }
  if (!L.classes.length) {
    holder.innerHTML = page('Seat Planner') +
      emptyState('No classes yet. Add one under Academics → Classes & sections first.');
    return;
  }

  var g = examGroupOf(groups, params.exam) || groups[0];
  var classRows = L.classes.filter(function (c) { return g.classes.indexOf(String(c.id)) >= 0; });
  var clsIds = classRows.map(function (c) { return String(c.id); });
  var requestedCls = params.cls ? clsFilterIds(classRows, params.cls)[0] : '';
  var clsId = clsIds.indexOf(String(requestedCls || '')) >= 0 ? String(requestedCls) : (clsIds[0] || '');
  var anchor = examGroupAnchor(g, clsId);

  var master = await roomsLoad();
  var settings = await allCached('settings');
  var scheds = (await allCached('exam_schedules')).filter(function (r) { return g.ids.indexOf(r.exam_id) >= 0; });
  var groupPlans = (await allCached('seat_plans', { force: true, reload: true }))
    .filter(function (p) { return g.ids.indexOf(p.exam_id) >= 0; });
  var plans = groupPlans.filter(function (p) { return String(p.class_id) === String(clsId); });
  var rooms = SpUsedRooms(plans, master);
  var room = SpDecode(params.room || '');
  if (rooms.indexOf(room) < 0) room = rooms[0] || '';

  var cls = L.classById[clsId] || {};
  var roster = clsId ? await rosterForClass(clsId) : [];
  var extraClasses = classRows.filter(function (c) { return String(c.id) !== String(clsId); });
  var requestedExtra = params.extra ? clsFilterIds(extraClasses, params.extra)[0] : '';
  var extraId = requestedExtra && String(requestedExtra) !== String(clsId) ? String(requestedExtra) : '';
  var extraRoster = extraId ? await rosterForClass(extraId) : [];
  var byId = {};
  roster.concat(extraRoster).forEach(function (s) { byId[s.id] = s; });

  var row = plans.filter(function (p) {
    return String(p.room || '').trim().toLowerCase() === String(room).toLowerCase();
  })[0] || null;
  var savedStudents = [];
  SpParseLayout(row ? row.layout : []).forEach(function (cell) {
    if (!cell || !cell.student_id || byId[cell.student_id]) return;
    var saved = { id: cell.student_id, name: 'Saved student (unavailable)', roll: cell.roll || '', class_id: clsId };
    byId[cell.student_id] = saved;
    savedStudents.push(saved);
  });

  var mRoom = roomByName(master, room);
  var tmpl = SpTemplate(settings, g, clsId, room, mRoom);
  var key = g.gid + '|' + clsId + '|' + room;
  var st = Sp.cache && Sp.cache[key];
  if (!st || !st.dirty) {
    if (!Sp.cache) Sp.cache = {};
    st = SpMakeState(key, g.gid, clsId, room, row, byId, tmpl.rows, tmpl.cols);
    Sp.cache[key] = st;
  }
  Sp.state = st;
  Sp.scheds = scheds;
  Sp.ctx = { holder: holder, L: L, group: g, anchor: anchor, cls: cls, clsId: clsId, room: room, rooms: rooms,
    master: master, mRoom: mRoom, plans: plans, groupPlans: groupPlans, roster: roster, extraId: extraId,
    extra: extraRoster, extraClasses: extraClasses, byId: byId, savedStudents: savedStudents,
    school: await getSchool(), customGrid: tmpl.custom, slots: examSlotsOf(scheds, g) };

  var dates = g.dates.slice();
  var sub = 'Examination papers sit on the routine dates — pick the exam, then the class and section, then a room.';
  var html = page('Seat Planner — ' + g.name, sub, newBtn);
  html += filterBar(
    selectHtml('sp_exam', examGroupOptions(groups), g.gid, 'Exam') + ' ' +
    (classRows.length ? '<span id="sp_class_filter">' + clsSectionFilterHtml(classRows, clsId, { single: true }) + '</span>' : '') +
    (dates.length ? '<span class="chip gray">' + esc(dates.length + ' paper date' + (dates.length === 1 ? '' : 's') +
      ' in the routine') + '</span>' : ''));
  if (!clsIds.length) {
    html += emptyState('“' + g.name + '” has no class attached yet. Press “+ New exam”, tick the classes, and it will be set up.');
    holder.innerHTML = html;
    SpWireTop(holder, L, g, clsId, classRows);
    return;
  }
  html += filterBar(
    '<span id="sp_room_filter">' +
    (rooms.length ? selectHtml('sp_room', rooms.map(function (r) {
      return { value: r, label: SpRoomLabel(r, master) };
    }), room, 'Room') : '<span class="chip gray">no room added yet</span>') + '</span> ' +
    '<button class="btn ghost" id="sp_add_room">+ Add room</button>' +
    '<button class="btn ghost" id="sp_edit_room"' + (room ? '' : ' disabled') + '>Room setup</button>');
  html += '<div id="Sp_main"></div>';
  holder.innerHTML = html;
  SpWireTop(holder, L, g, clsId, classRows);

  var main = q('#Sp_main', holder);
  if (!roster.length) {
    main.innerHTML = card('', emptyState('No students in ' + clsName(cls) + ' yet. Add them under Students → Roster, then come back here.'));
    return;
  }
  if (!rooms.length) {
    main.innerHTML = card('', emptyState('No room added to this seat plan yet. Press “+ Add room” above — pick one of your saved rooms ' +
      (master.length ? '(' + master.length + ' set up, with their capacity shown)' : 'or set up a new one') + '.'));
    return;
  }

  SpDraw();
}

function SpRoomLabel(name, master) {
  var m = roomByName(master, name);
  return m ? name + ' — ' + m.rows + '×' + m.cols + ' = ' + roomCap(m) + ' desks' : name;
}

function SpWireTop(holder, L, g, clsId, classes) {
  var selE = q('#sp_exam', holder), selR = q('#sp_room', holder);
  if (selE) selE.onchange = function () { go('seatplan', { exam: selE.value, cls: '', room: '' }); };
  var classWrap = q('#sp_class_filter', holder);
  if (classWrap) wireClsSectionFilter(classWrap, function (value) {
    go('seatplan', { exam: g.gid, cls: value, room: '' });
  });
  if (selR) selR.onchange = function () {
    go('seatplan', { exam: g.gid, cls: clsId, room: selR.value, extra: Sp.ctx ? Sp.ctx.extraId : '' });
  };
  var nb = q('#sp_new_exam', holder);
  if (nb) nb.onclick = function () { xmExamWizard(L, { name: g ? g.name : '' }); };
  var rl = q('#sp_rooms_link', holder);
  if (rl) rl.onclick = function () { go('examrooms'); };
  var ar = q('#sp_add_room', holder);
  if (ar) ar.onclick = function () { SpRoomPick(); };
  var er = q('#sp_edit_room', holder);
  if (er) er.onclick = function () {
    var c = Sp.ctx, s = Sp.state || {};
    if (!c || !c.room) return;
    SpRoomForm(c.mRoom || { name: c.room, rows: s.rows || 5, cols: s.cols || 6, invig: 1, types: [] });
  };
}

/* pick an existing room (capacity shown) or set up a new one, then add it to this plan */
function SpRoomPick() {
  var ctx = Sp.ctx;
  if (!ctx) return;
  var rows = ctx.master.map(function (m) {
    var used = ctx.rooms.map(function (r) { return r.toLowerCase(); }).indexOf(m.name.toLowerCase()) >= 0;
    return '<button class="btn ghost Sp-roombtn" data-room="' + esc(m.name) + '"' + (used ? ' disabled' : '') + '>' +
      '<b>' + esc(m.name) + '</b>' + (used ? ' (already added)' : '') +
      '<span class="Sp-roomcap">' + esc(m.type) + ' · ' + m.rows + ' × ' + m.cols + ' = <b>' + roomCap(m) + ' desks</b> · ' +
      m.invig + ' invigilator slot' + (m.invig === 1 ? '' : 's') + '</span></button>';
  }).join('');
  var body = (ctx.master.length
      ? '<p class="sub">Tap a room to seat your ' + esc(clsName(ctx.cls)) + ' students in it. Your rooms keep their own desk grid.</p>' + rows
      : emptyState('No rooms are set up yet. Press “+ Set up a new room” and give it a name, a size and its invigilator slots.')) +
    '<div class="chip-row" style="margin-top:12px"><button class="btn" id="sp_new_room">+ Set up a new room</button>' +
    '<button class="btn ghost" id="sp_rooms_screen">All rooms setup</button></div>';
  var bg = modal('Add a room — ' + ctx.group.name, body, async function () { }, 'Close');
  q('[data-save]', bg).onclick = function () { bg.remove(); };
  qa('[data-room]', bg).forEach(function (b) {
    b.onclick = function () {
      var name = b.dataset.room;
      bg.remove();
      SpAddRoom(b.dataset.room);
    };
  });
  var nrb = q('#sp_new_room', bg);
  if (nrb) nrb.onclick = function () { bg.remove(); SpRoomForm(null, true); };
  var rs = q('#sp_rooms_screen', bg);
  if (rs) rs.onclick = function () { bg.remove(); go('examrooms'); };
}

/* create the (empty) seat_plans row for a room and open it, grid from the master */
async function SpEnsureRoomRow(ctx, name) {
  var fresh = await allCached('seat_plans', { force: true, reload: true });
  var hit = fresh.filter(function (p) {
    return ctx.group.ids.indexOf(p.exam_id) >= 0 && String(p.class_id) === String(ctx.clsId) &&
      String(p.room || '').trim().toLowerCase() === String(name).toLowerCase();
  })[0];
  if (hit) return hit;
  return insertRow('seat_plans', { exam_id: ctx.anchor.id, class_id: ctx.clsId, room: name, layout: [] });
}

function SpAddRoom(name) {
  var ctx = Sp.ctx;
  if (!ctx) return;
  guard(async function () {
    await SpEnsureRoomRow(ctx, name);
    if (Sp.cache) Sp.cache = null;
    go('seatplan', { exam: ctx.group.gid, cls: ctx.clsId, room: name, extra: ctx.extraId || '' });
  });
}

/* ---------- room master form (new room, or overwrite an existing one) ---------- */

function SpRoomForm(room, addAfter) {
  room = room || {};
  var editing = !!room.id;
  var ctx = Sp.ctx || Sp.roomCtx || {};
  var L = ctx.L || { teachers: [] };
  var tTypes = teacherTypesOf(L.teachers);
  var typeList = ROOM_TYPE_PRESET.slice();
  ((ctx.master || Sp.masterCache || []).concat([room])).forEach(function (m) {
    if (m && m.type && typeList.indexOf(m.type) < 0) typeList.push(m.type);
  });
  var fields = [
    { name: 'sp_rm_name', label: 'Room name (Room 1, Science Lab…)', type: 'text' },
    { name: 'sp_rm_type', label: 'Room type', type: 'text' },
    { name: 'sp_rm_rows', label: 'Rows of desks', type: 'number', number: true },
    { name: 'sp_rm_cols', label: 'Columns of desks', type: 'number', number: true },
    { name: 'sp_rm_invig', label: 'Invigilators in this room', type: 'number', number: true }
  ];
  var body = formHtml(fields, {
    sp_rm_name: room.name || '', sp_rm_type: room.type || 'Normal',
    sp_rm_rows: room.rows || 5, sp_rm_cols: room.cols || 6, sp_rm_invig: room.invig || 1
  }) +
    '<div class="field"><label>Which teacher kinds may invigilate here? (nothing ticked = any teacher)</label>' +
    (tTypes.length ? '<div class="xw-pick" id="sp_rm_types">' + tTypes.map(function (t) {
      return '<label class="xw-row"><input type="checkbox" value="' + esc(t) + '"' +
      ((room.types || []).some(function (x) { return String(x).toLowerCase() === t.toLowerCase(); }) ? ' checked' : '') +
      '><span>' + esc(t) + '</span></label>';
    }).join('') + '</div>' : '<p class="muted">None of your teachers has a designation yet — add one under Tools &amp; Admin → Teachers to restrict a room by teacher kind.</p>') +
    '</div>' +
    '<p class="sub">Capacity is worked out by itself: <b id="sp_rm_cap">—</b> desks.</p>' +
    (editing ? '<p class="sub">Saving overwrites the saved room ' + esc(room.name) + ', so every seat plan using it takes the new grid.</p>' : '') +
    (editing ? '<div class="chip-row"><button type="button" class="btn danger" id="sp_rm_del">Delete this room</button></div>' : '');

  var bg = SpModal(editing ? 'Room setup — ' + room.name : 'Set up a room', body, async function (b) {
    var v = readForm(b, fields);
    var name = String(v.sp_rm_name || '').trim();
    if (!name) throw new Error('Type a room name.');
    var rows = SpClamp(v.sp_rm_rows, 1, 26, 5), cols = SpClamp(v.sp_rm_cols, 1, 26, 6);
    var clash = (ctx.master || []).filter(function (m) {
      return String(m.name).toLowerCase() === name.toLowerCase() && (!editing || m.id !== room.id);
    })[0];
    if (clash) throw new Error('A room called “' + clash.name + '” already exists. Edit that room instead of creating a second copy.');
    await SpCheckRoomGrid(name, rows, cols);
    if (editing && name.toLowerCase() !== String(room.name).toLowerCase()) await SpCheckRoomGrid(room.name, rows, cols);
    var types = qa('#sp_rm_types input:checked', b).map(function (i) { return i.value; });
    var saved = await roomUpsert({ id: room.id, name: name, type: String(v.sp_rm_type || 'Normal').trim() || 'Normal',
      rows: rows, cols: cols, invig: SpClamp(v.sp_rm_invig, 1, 6, 1), types: types });
    showToast('Room ' + saved.name + ' saved — ' + saved.rows + ' × ' + saved.cols + ' = ' + roomCap(saved) + ' desks.');
    Sp.cache = null;
    if (addAfter && Sp.ctx) {
      await SpEnsureRoomRow(Sp.ctx, saved.name);
      return { route: 'seatplan', params: { exam: Sp.ctx.group.gid, cls: Sp.ctx.clsId,
        room: saved.name, extra: Sp.ctx.extraId || '' } };
    }
    return null;
  }, 'Save room');

  function cap() {
    var node = q('#sp_rm_cap', bg);
    if (!node) return;
    var r = SpClamp(q('[name="sp_rm_rows"]', bg).value, 1, 26, 0);
    var c = SpClamp(q('[name="sp_rm_cols"]', bg).value, 1, 26, 0);
    node.textContent = r + ' × ' + c + ' = ' + (r * c);
  }
  qa('[name="sp_rm_rows"],[name="sp_rm_cols"]', bg).forEach(function (i) { i.oninput = cap; i.onchange = cap; });
  cap();
  var del = q('#sp_rm_del', bg);
  if (del) del.onclick = function () {
    confirmBox('Remove ' + room.name + ' from your rooms? Seated students in past seat plans stay as they are.', async function () {
      await roomRemove(room.id);
      Sp.cache = null;
      bg.remove();
    });
  };
  return bg;
}

/* ---------- main draw (grid + pool + cards) ---------- */

function SpFlash(msg) {
  var main = Sp.ctx && Sp.ctx.holder ? q('#Sp_main', Sp.ctx.holder) : null;
  if (main) main.prepend(el('<div class="errorbox">' + esc(msg) + '</div>'));
}

function SpDraw() {
  var ctx = Sp.ctx, st = Sp.state;
  var main = q('#Sp_main', ctx.holder);
  if (!main) return;
  var pool = SpPoolStudents(ctx);
  var seatedCount = Object.keys(st.seating).length;
  var desks = st.rows * st.cols;
  var cap = ctx.mRoom ? roomCap(ctx.mRoom) : desks;
  var dis = st.loadError ? ' disabled' : '';

  var h = (st.loadError ? '<div class="errorbox">' + esc(st.loadError) + '</div>' : '') +
    '<div class="Sp-layout"><div class="Sp-leftcol">';
  h += '<div class="Sp-savebar noprint">' +
    '<button class="btn" id="sp_save"' + dis + '>Save seating</button>' +
    '<button class="btn ghost" id="sp_reset"' + dis + '>Reset to saved</button>' +
    '<span class="chip gray">' + seatedCount + ' / ' + desks + ' desks used</span>' +
    (st.dirty ? '<span class="chip amber">unsaved changes</span>' : '<span class="chip green">saved</span>') +
    '</div>';
  h += card('Desks — ' + st.room + (ctx.mRoom ? ' · ' + ctx.mRoom.type : ''), SpGridHtml(st, ctx), 'Sp-roomcard');
  h += '</div><div class="Sp-rightcol">';
  h += card('Students — ' + clsName(ctx.cls) + ' · ' + ctx.roster.length + (ctx.extra.length ? ' +' + ctx.extra.length : ''),
    SpPoolHtml(st, ctx));
  h += '</div></div>';

  h += card('Room setup — ' + st.room, SpSetupHtml(st, ctx));
  h += card('Rooms in this seat plan', SpBusHtml(st, ctx));
  h += card('Print', '<div class="chip-row noprint">' +
    '<button class="btn ghost" id="sp_p_tags">Desk tags</button>' +
    '<button class="btn ghost" id="sp_p_map">Seat map</button>' +
    '<button class="btn ghost" id="sp_p_list">Room list</button></div>' +
    '<div class="muted" style="font-size:13px;margin-top:6px">Prints the current screen seating for ' +
    esc(st.room) + ' (' + seatedCount + ' seated).</div>');

  main.innerHTML = h;
  SpBind(main, ctx, st);
}

function SpGridHtml(st, ctx) {
  var hint = st.pick
    ? 'Placing ' + ((ctx.byId[st.pick] || {}).name || 'student') + ' — tap a desk. Tap them again to cancel.'
    : 'Drag a student onto a desk, or tap a student then tap a desk. Dragging a seated student onto another desk swaps them.';
  var h = '<div class="Sp-stage">Stage / teacher desk</div>' +
    '<div class="Sp-backnote">Row A is at the back of the room, nearest the stage</div>' +
    '<div class="Sp-hint">' + esc(hint) + '</div>';
  h += '<div class="Sp-grid" style="grid-template-columns:repeat(' + st.cols + ', minmax(0, 1fr))">';
  SpSeatList(st.rows, st.cols).forEach(function (seat) {
    var sid = st.seating[seat];
    var s = sid ? ctx.byId[sid] : null;
    h += '<div class="Sp-desk' + (s ? ' Sp-occ' : '') + (st.pick && st.pick === sid ? ' Sp pick' : '') + '"' +
      ' data-seat="' + esc(seat) + '"' + (s && !st.loadError ? ' draggable="true"' : '') + '>' +
      '<div class="Sp-seat-id">' + esc(seat) + '</div>' +
      (s ? '<div class="Sp-desk-name">' + esc(s.name) + '</div><div class="Sp-desk-roll">Roll ' + esc(s.roll || '—') + '</div>' : '') +
      '</div>';
  });
  h += '</div>';
  if (st.left > 0) {
    h += '<div class="Sp-note-amber">' + st.left +
      ' student(s) had nowhere to sit. <button class="btn small" id="sp_fit">Add desks to fit</button></div>';
  }
  return h;
}

function SpPoolHtml(st, ctx) {
  return '<div class="Sp-pooltools noprint">' +
    '<input id="sp_search" type="text" placeholder="Search by name or roll" value="' + esc(st.filter || '') + '">' +
    '<div class="field" style="margin-top:8px"><label>Sort the list by</label>' +
    selectHtml('sp_sort', [{ value: 'roll', label: 'Roll' }, { value: 'name', label: 'Name' },
      { value: 'seated', label: 'Seated first' }, { value: 'free', label: 'Not seated yet' }], st.sort) + '</div>' +
    '<div class="field" style="margin-top:8px"><label>Pull in another section as well (optional)</label>' +
    (ctx.extraClasses.length ? '<span id="sp_extra_filter">' +
      clsSectionFilterHtml(ctx.extraClasses, ctx.extraId, { single: true, withAll: true, allLabel: 'Nobody else',
        clsLabel: 'Extra class', secLabel: 'Extra section' }) + '</span>' :
      '<span class="muted">No other section is attached to this exam.</span>') + '</div>' +
    '<div class="chip-row" style="margin-top:8px">' +
    '<button class="btn small" id="sp_auto"' + (st.loadError ? ' disabled' : '') + '>Auto-arrange by roll</button>' +
    '<button class="btn small danger" id="sp_clear"' + (st.loadError ? ' disabled' : '') + '>Clear this room</button></div></div>' +
    '<div class="Sp-pool" id="sp_pool"><div id="sp_pool_items">' + SpPoolItemsHtml(st, ctx) + '</div></div>';
}

function SpPoolItemsHtml(st, ctx) {
  var f = String(st.filter || '').trim().toLowerCase();
  var list = SpPoolStudents(ctx).filter(function (s) {
    if (!f) return true;
    return String(s.name || '').toLowerCase().indexOf(f) >= 0 || String(s.roll || '').toLowerCase().indexOf(f) >= 0;
  });
  if (st.sort === 'free') list = list.filter(function (s) { return !SpSeatOf(st, s.id); });
  list.sort(function (a, b) {
    if (st.sort === 'name') return String(a.name).localeCompare(String(b.name));
    if (st.sort === 'seated') {
      var sa = SpSeatOf(st, a.id) ? 0 : 1, sb = SpSeatOf(st, b.id) ? 0 : 1;
      if (sa !== sb) return sa - sb;
    }
    return String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true }) || String(a.name).localeCompare(String(b.name));
  });
  if (!list.length) return emptyState(f ? 'No students match that search.' : 'Everyone is seated — clear the search to see the list.');
  var others = {};
  (ctx.groupPlans || ctx.plans || []).filter(function (p) {
    return String(p.room || '').trim().toLowerCase() !== String(st.room).toLowerCase();
  }).forEach(function (p) {
    SpParseLayout(p.layout).forEach(function (c) { if (c && c.student_id) others[c.student_id] = p.room; });
  });
  return list.map(function (s) {
    var seat = SpSeatOf(st, s.id);
    var elsewhere = !seat && others[s.id];
    var tag = seat ? '<span class="chip green">' + esc(seat) + '</span>'
      : (elsewhere ? '<span class="chip blue">' + esc(elsewhere) + '</span>' : '');
    return '<div class="Sp-item' + (seat ? ' Sp-seated' : '') + (st.pick === s.id ? ' Sp pick' : '') + '"' +
      ' data-sid="' + esc(s.id) + '"' + (st.loadError ? '' : ' draggable="true"') + '>' +
      '<span class="Sp-item-name"><b>' + esc(s.name) + '</b> <span class="muted">Roll ' + esc(s.roll || '—') +
      (s.class_id && s.class_id !== ctx.clsId ? ' · ' + esc(clsName(ctx.L.classById[s.class_id] || {})) : '') + '</span></span>' +
      tag + '</div>';
  }).join('');
}

function SpSetupHtml(st, ctx) {
  var seatedCount = Object.keys(st.seating).length;
  var cap = ctx.mRoom ? roomCap(ctx.mRoom) : 0;
  var dis = st.loadError ? ' disabled' : '';
  var h = '<div class="row">' +
    '<div class="field"><label>Rows</label><input id="sp_rows" type="number" min="1" max="26" value="' + esc(st.rows) + '"' + dis + '></div>' +
    '<div class="field"><label>Columns</label><input id="sp_cols" type="number" min="1" max="26" value="' + esc(st.cols) + '"' + dis + '></div>' +
    '<div class="field"><label>Capacity</label><div class="Sp-capnum" id="sp_capnum">' + (st.rows * st.cols) + ' desks</div></div>' +
    '</div>' +
    '<div class="chip-row">' +
    '<button class="btn small" id="sp_updgrid"' + dis + '>Save grid for this exam only</button>' +
    '<button class="btn small ghost" id="sp_saveroom"' + dis + '>Overwrite the saved room</button>' +
    (ctx.mRoom ? '<button class="btn small ghost" id="sp_usemaster"' + dis + '>Use room master grid</button>' : '') +
    '<span class="chip ' + (seatedCount > (st.rows * st.cols) ? 'red' : 'gray') + '">' + seatedCount + ' seated / ' + (st.rows * st.cols) + ' desks</span>' +
    (ctx.mRoom ? '<span class="chip blue">' + esc(ctx.mRoom.type) + ' · ' + ctx.mRoom.invig + ' invigilator slot' +
      (ctx.mRoom.invig === 1 ? '' : 's') + (ctx.customGrid ? ' · own grid for this exam' : ' · from the room master') + '</span>' : '<span class="chip amber">not in your room list</span>') +
    (ctx.rooms.length > 1 ? selectHtml('sp_room2', ctx.rooms.map(function (r) { return { value: r, label: r }; }), st.room, '') : '') +
    '<button class="btn small ghost" id="sp_copy"' + dis + '>Copy layout to another room</button>' +
    '</div>' +
    (cap && cap !== st.rows * st.cols ? '<p class="sub">Your saved room ' + esc(st.room) + ' holds ' + cap +
      ' desks; this exam is using ' + (st.rows * st.cols) + '.</p>' : '');
  if (ctx.group) {
    var slots = ctx.slots || examSlotsOf(Sp.scheds || [], ctx.group);
    if (slots.length) {
      h += '<p class="sub">Papers for ' + esc(ctx.group.name) + ': ' + slots.map(function (s) {
        return esc(s.date + ' P' + s.period);
      }).join(' · ') + '. Invigilators are assigned under Exam Manager → Invigilator duty.</p>';
    } else {
      h += '<p class="sub">No routine dates for ' + esc(ctx.group.name) + ' yet — set them under Exam Manager → Exam routine.</p>';
    }
  }
  return h;
}

function SpBusHtml(st, ctx) {
  if (!ctx.rooms.length) return emptyState('No room added to this seat plan yet.');
  return ctx.rooms.map(function (r) {
    var n;
    if (r === st.room) n = Object.keys(st.seating).length;
    else {
      var p = ctx.plans.filter(function (x) { return String(x.room || '').trim() === r; })[0];
      n = SpParseLayout(p ? p.layout : []).length;
    }
    var m = roomByName(ctx.master, r);
    return '<div class="list-row"><span><b>' + esc(r) + '</b>' +
      (r === st.room ? ' ' + chip('current', 'blue') : '') +
      (m ? ' <span class="muted">' + esc(m.type) + ' · ' + m.rows + '×' + m.cols + '</span>' : '') + '</span>' +
      '<span class="chip' + (n ? ' green' : ' gray') + '">' + n + (m ? ' / ' + roomCap(m) : '') + ' seated</span></div>';
  }).join('');
}

/* ---------- event binding (direct on fresh nodes only) ---------- */

function SpBind(main, ctx, st) {
  if (st.loadError) return;
  qa('.Sp-desk', main).forEach(function (d) {
    var seat = d.dataset.seat;
    d.ondragstart = function (e) {
      if (e.dataTransfer && st.seating[seat]) e.dataTransfer.setData('text/plain', 'd:' + seat);
    };
    d.ondragover = function (e) { e.preventDefault(); d.classList.add('Sp-over'); };
    d.ondragleave = function () { d.classList.remove('Sp-over'); };
    d.ondrop = function (e) {
      e.preventDefault(); d.classList.remove('Sp-over');
      SpHandleDrop(seat, e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');
    };
    d.onclick = function () { SpDeskClick(seat); };
  });

  SpBindPoolItems(main, st);

  var extraWrap = q('#sp_extra_filter', main);
  if (extraWrap) wireClsSectionFilter(extraWrap, function (value) {
    go('seatplan', { exam: ctx.group.gid, cls: ctx.clsId, room: st.room, extra: value });
  });

  var pool = q('#sp_pool', main);
  if (pool && pool.ondragover !== undefined) {
    pool.ondragover = function (e) { e.preventDefault(); pool.classList.add('Sp-over'); };
    pool.ondragleave = function () { pool.classList.remove('Sp-over'); };
    pool.ondrop = function (e) {
      e.preventDefault(); pool.classList.remove('Sp-over');
      SpHandleDrop('pool', e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');
    };
  }

  var search = q('#sp_search', main);
  if (search && search.oninput !== undefined) {
    search.oninput = function () {
      st.filter = search.value;
      var box = q('#sp_pool_items', main);
      if (box) {
        box.innerHTML = SpPoolItemsHtml(st, ctx);
        SpBindPoolItems(main, st);
      }
    };
  }

  var b;
  b = q('#sp_save', main); if (b) b.onclick = function () { SpSave(st, ctx); };
  b = q('#sp_reset', main); if (b) b.onclick = function () {
    confirmBox('Reset ' + st.room + ' back to the last saved seating? Your unsaved moves will be lost.', async function () {
      if (Sp.cache) delete Sp.cache[st.key];
      render('seatplan', { exam: st.gid, cls: st.clsId, room: st.room });
    });
  };
  b = q('#sp_auto', main); if (b) b.onclick = function () {
    st.left = SpAutoArrange(st, SpPoolStudents(ctx), SpReserved(st, ctx.groupPlans));
    st.pick = null;
    SpDraw();
  };
  b = q('#sp_clear', main); if (b) b.onclick = function () {
    confirmBox('Clear every seat in ' + st.room + '? (Saving still decides what stays in the records.)', async function () {
      st.seating = {}; st.left = 0; st.pick = null; st.dirty = true; SpDraw();
    });
  };
  b = q('#sp_fit', main);
  if (b) b.onclick = function () {
    guard(async function () {
      var reserved = SpReserved(st, ctx.groupPlans);
      var needed = SpPoolStudents(ctx).filter(function (s) { return !reserved.students[s.id]; }).length +
        Object.keys(reserved.seats).length;
      SpFitDesks(st, needed);
      st.left = SpAutoArrange(st, SpPoolStudents(ctx), reserved);
      await SpSaveTemplate(st, false);
      SpDraw();
    });
  };
  var sortSel = q('[name="sp_sort"]', main);
  if (sortSel && sortSel.onchange !== undefined) sortSel.onchange = function () { st.sort = sortSel.value; SpDraw(); };
  var rowsIn = q('#sp_rows', main), colsIn = q('#sp_cols', main), capNum = q('#sp_capnum', main);
  function liveCap() {
    if (!capNum) return;
    var r = SpClamp(rowsIn.value, 1, 26, st.rows), c = SpClamp(colsIn.value, 1, 26, st.cols);
    capNum.textContent = (r * c) + ' desks';
  }
  if (rowsIn) { rowsIn.oninput = liveCap; rowsIn.onchange = liveCap; }
  if (colsIn) { colsIn.oninput = liveCap; colsIn.onchange = liveCap; }
  b = q('#sp_updgrid', main); if (b) b.onclick = function () { SpApplyGrid(st, ctx, false); };
  b = q('#sp_saveroom', main); if (b) b.onclick = function () { SpApplyGrid(st, ctx, true); };
  b = q('#sp_usemaster', main); if (b) b.onclick = function () {
    if (!ctx.mRoom) return;
    guard(async function () {
      SpCheckGrid(SpStateLayout(st), ctx.mRoom.rows, ctx.mRoom.cols);
      st.rows = ctx.mRoom.rows; st.cols = ctx.mRoom.cols;
      await SpSaveTemplate(st, true);
      ctx.customGrid = false;
      showToast('This exam is using the room master grid again.');
      SpDraw();
    });
  };
  var sel2 = q('[name="sp_room2"]', main);
  if (sel2 && sel2.onchange !== undefined) {
    sel2.onchange = function () { go('seatplan', { exam: ctx.group.gid, cls: ctx.clsId, room: sel2.value }); };
  }
  b = q('#sp_copy', main); if (b) b.onclick = function () { SpCopyLayout(st, ctx); };
  b = q('#sp_p_tags', main); if (b) b.onclick = function () { SpPrintTags(st, ctx); };
  b = q('#sp_p_map', main); if (b) b.onclick = function () { SpPrintMap(st, ctx); };
  b = q('#sp_p_list', main); if (b) b.onclick = function () { SpPrintList(st, ctx); };
}

function SpApplyGrid(st, ctx, toMaster) {
  guard(async function () {
    var rowsIn = q('#sp_rows', ctx.holder), colsIn = q('#sp_cols', ctx.holder);
    var r = SpClamp(rowsIn ? rowsIn.value : '', 1, 26, st.rows);
    var c = SpClamp(colsIn ? colsIn.value : '', 1, 26, st.cols);
    SpCheckGrid(SpStateLayout(st), r, c);
    if (toMaster) await SpCheckRoomGrid(st.room, r, c);
    st.rows = r; st.cols = c; st.dirty = true;
    if (toMaster) {
      var m = ctx.mRoom || { name: st.room, type: 'Normal', invig: 1, types: [] };
      var saved = await roomUpsert(Object.assign({}, m, { rows: r, cols: c }));
      ctx.mRoom = saved;
      var li = ctx.master.map(function (x) { return x.name.toLowerCase(); }).indexOf(saved.name.toLowerCase());
      if (li >= 0) ctx.master[li] = saved; else ctx.master.push(saved);
      await SpSaveTemplate(st, true);
      ctx.customGrid = false;
      showToast('Room ' + saved.name + ' now holds ' + roomCap(saved) + ' desks in every seat plan.');
    } else {
      await SpSaveTemplate(st, false);
      ctx.customGrid = true;
      showToast('This exam uses ' + r + ' × ' + c + ' in ' + st.room + '; the saved room keeps its own size.');
    }
    SpDraw();
  });
}

function SpBindPoolItems(main, st) {
  qa('#sp_pool_items .Sp-item', main).forEach(function (it) {
    var sid = it.dataset.sid;
    it.ondragstart = function (e) { if (e.dataTransfer) e.dataTransfer.setData('text/plain', 's:' + sid); };
    it.onclick = function () { st.pick = (st.pick === sid) ? null : sid; SpDraw(); };
  });
}

function SpHandleDrop(target, data) {
  var st = Sp.state, ctx = Sp.ctx;
  if (!st || !ctx || !data || data.length < 3) return;
  var kind = data.slice(0, 2), val = data.slice(2);
  if (kind === 's:') {
    if (target === 'pool') SpUnseatStudent(st, val);
    else if (!SpTryPlace(st, ctx, val, target)) return;
  } else if (kind === 'd:') {
    var mover = st.seating[val];
    if (!mover) return;
    if (target === 'pool') SpUnseat(st, val);
    else if (!SpTryPlace(st, ctx, mover, target)) return;
  }
  st.pick = null;
  SpDraw();
}

function SpDeskClick(seat) {
  var st = Sp.state, ctx = Sp.ctx;
  if (!st || !ctx) return;
  var sid = st.seating[seat];
  if (st.pick && sid && st.pick === sid) { SpUnseat(st, seat); st.pick = null; SpDraw(); return; }
  if (st.pick) { if (SpTryPlace(st, ctx, st.pick, seat)) { st.pick = null; SpDraw(); } return; }
  if (sid) { st.pick = sid; SpDraw(); }
}

/* ---------- save / copy ---------- */

function SpSave(st, ctx) {
  guard(async function () {
    var layout = SpBuildLayout(st, ctx.byId);
    SpCheckGrid(layout, st.rows, st.cols);
    var fresh = (await allCached('seat_plans', { force: true, reload: true }))
      .filter(function (p) { return ctx.group.ids.indexOf(p.exam_id) >= 0; });
    var row = fresh.filter(function (p) {
      return String(p.class_id) === String(st.clsId) &&
        String(p.room || '').trim().toLowerCase() === String(st.room).toLowerCase();
    })[0] || null;
    if (row) st.rowId = row.id;
    var conflicts = SpConflicts(st, fresh);
    if (conflicts.length) throw new Error('Not saved — resolve these exam-wide seating conflicts first:\n' + conflicts.join('\n'));
    if (row) await updateRow('seat_plans', row.id, { layout: layout });
    else await insertRow('seat_plans', { exam_id: ctx.anchor.id, class_id: st.clsId, room: st.room, layout: layout });
    st.dirty = false;
    st.left = 0;
    if (Sp.cache) delete Sp.cache[st.key];
    go('seatplan', { exam: st.gid, cls: st.clsId, room: st.room });
  });
}

function SpCopyLayout(st, ctx) {
  if (st.loadError) { SpFlash(st.loadError); return; }
  try { SpCheckGrid(SpStateLayout(st), st.rows, st.cols); }
  catch (e) { SpFlash(e.message || e); return; }
  var others = ctx.rooms.filter(function (r) { return r !== st.room; });
  if (!others.length) { SpFlash('No other room in this seat plan yet. Press “+ Add room” first.'); return; }
  confirmBox('Copy the ' + st.rows + '×' + st.cols + ' desk grid of ' + st.room +
    ' to another room? The other room keeps its desks but its saved seating will be cleared.', async function () {
    modal('Copy layout to another room',
      '<p>Same desk grid, seating cleared in the target room.</p>' +
      selectHtml('sp_target', others.map(function (r) { return { value: r, label: r }; }), others[0], 'Target room'),
      async function (bg) {
        var v = readForm(bg, [{ name: 'sp_target' }]);
        var target = String(v.sp_target || '').trim();
        if (!target || target === st.room) throw new Error('Pick a different room.');
        await settingSet(SpGridKey(st.gid, st.clsId, target), st.rows + ',' + st.cols);
        var fresh = await allCached('seat_plans', { force: true, reload: true });
        var trow = fresh.filter(function (p) {
          return ctx.group.ids.indexOf(p.exam_id) >= 0 && String(p.class_id) === String(st.clsId) &&
            String(p.room || '').trim().toLowerCase() === target.toLowerCase();
        })[0];
        if (trow) await updateRow('seat_plans', trow.id, { layout: [] });
        else await insertRow('seat_plans', { exam_id: ctx.anchor.id, class_id: st.clsId, room: target, layout: [] });
        if (Sp.cache) delete Sp.cache[st.gid + '|' + st.clsId + '|' + target];
        go('seatplan', { exam: st.gid, cls: st.clsId, room: target });
      }, 'Copy grid');
  });
}

/* ---------- exam rooms screen (the room master) ---------- */

async function SpRoomsScreen(holder) {
  var L = await lookups();
  var master = await roomsLoad();
  Sp.masterCache = master;
  Sp.ctx = null;
  var teacherOpts = teacherTypesOf(L.teachers);
  var plans = await allCached('seat_plans');
  Sp.roomCtx = { holder: holder, L: L, master: master, plans: plans };

  var html = page('Exam rooms', 'Your rooms once: name, kind, how many desks fit, how many invigilators ' +
    'you want in the room and which teacher kinds may take it. The Seat planner uses these — change a room here ' +
    'and every seat plan using it follows.',
    '<button class="btn" id="rm_new">+ New room</button>');
  html += '<div class="stats">' +
    statTile(master.length, 'Rooms', 'green') +
    statTile(master.reduce(function (a, m) { return a + roomCap(m); }, 0), 'Total desks', 'blue') +
    statTile(master.reduce(function (a, m) { return a + (Number(m.invig) || 0); }, 0), 'Invigilator slots', 'gray') +
    '</div>';
  if (!master.length) {
    html += card('', emptyState('No rooms yet. Press “+ New room” — for example Room 1, 6 rows of 5 desks, 1 invigilator.'));
  } else {
    var cols = [
      { label: 'Room', render: function (m) { return '<b>' + esc(m.name) + '</b>'; } },
      { label: 'Type', render: function (m) { return chip(m.type, 'gray'); } },
      { label: 'Grid', render: function (m) { return esc(m.rows + ' rows × ' + m.cols + ' columns'); } },
      { label: 'Capacity', align: 'right', render: function (m) { return '<b>' + roomCap(m) + '</b> students'; } },
      { label: 'Invigilators', align: 'center', render: function (m) { return esc(m.invig); } },
      { label: 'Teacher kinds', render: function (m) {
          return m.types && m.types.length ? esc(m.types.join(', ')) : '<span class="muted">any teacher</span>'; } },
      { label: 'Used by', render: function (m) {
          var n = plans.filter(function (p) { return String(p.room || '').trim().toLowerCase() === m.name.toLowerCase(); }).length;
          return n ? chip(n + ' seat plan' + (n === 1 ? '' : 's'), 'blue') : '<span class="muted">not used yet</span>'; } },
      { label: '', render: function (m) { return '<button class="btn small ghost" data-rm="' + esc(m.id) + '">Edit</button>'; } }
    ];
    html += card('All rooms', tableHtml(cols, master, { empty: 'No rooms yet.' }));
  }
  if (!teacherOpts.length) {
    html += card('Teacher kinds', emptyState('None of your teachers has a designation yet (Senior Teacher, Lecturer…). ' +
      'Add them under Tools & Admin → Teachers if you want to restrict which kind of teacher may invigilate a room.'));
  }
  holder.innerHTML = html;

  q('#rm_new', holder).onclick = function () { SpRoomForm(null); };
  qa('[data-rm]', holder).forEach(function (b) {
    b.onclick = function () {
      var m = master.filter(function (x) { return x.id === b.dataset.rm; })[0];
      if (m) SpRoomForm(m);
    };
  });
}

/* ---------- print outputs (style.css classes only — print window loads just style.css) ---------- */

function SpPrintTags(st, ctx) {
  var list = SpBuildLayout(st, ctx.byId);
  if (!list.length) { SpFlash('Nobody is seated in ' + st.room + ' yet.'); return; }
  var clsLabel = clsName(ctx.cls);
  var examLine = ctx.group.name + (ctx.anchor && ctx.anchor.exam_date ? ' · from ' + ctx.anchor.exam_date : '');
  var node = el('<div><h2 style="text-align:center">' + esc(schoolName(ctx.school)) +
    ' — ' + esc(examLine) + ' — ' + esc(st.room) + '</h2><div class="grid">' +
    list.map(function (e) {
      var s = ctx.byId[e.student_id] || {};
      return '<div class="tile" style="border:2px solid #333;text-align:center;padding:12px">' +
        '<div style="font-size:28px;font-weight:800">' + esc(e.seat) + '</div>' +
        '<div style="font-weight:700;font-size:17px">' + esc(s.name || '') + '</div>' +
        '<div>Roll: ' + esc(e.roll || '—') + '</div>' +
        '<div>Class: ' + esc(clsLabel || '—') + '</div>' +
        '<div style="font-size:12px">' + esc(examLine) + '</div></div>';
    }).join('') + '</div></div>');
  printArea(node);
}

function SpPrintMap(st, ctx) {
  var head = '<tr><th></th>';
  for (var c = 1; c <= st.cols; c++) head += '<th>' + c + '</th>';
  head += '</tr>';
  var body = '';
  for (var r = 0; r < st.rows; r++) {
    body += '<tr><td style="font-weight:800">' + SpLetters[r] + '</td>';
    for (var c2 = 1; c2 <= st.cols; c2++) {
      var seat = SpLetters[r] + c2;
      var sid = st.seating[seat];
      var s = sid ? ctx.byId[sid] : null;
      body += '<td' + (s ? '' : ' style="color:#999"') + '><b>' + esc(seat) + '</b>' +
        (s ? '<br>' + esc(s.name) + ' <span style="font-size:11px">(' + esc(s.roll || '—') + ')</span>' : '<br>—') + '</td>';
    }
    body += '</tr>';
  }
  var clsLabel = clsName(ctx.cls);
  var node = el('<div class="reportcard"><div class="rc-head">' + reportLogos() + '<h2>Seat map — ' + esc(st.room) + '</h2>' +
    '<div>' + esc(ctx.group.name) + ' · ' + esc(clsLabel) + '</div></div>' +
    '<div class="tablewrap"><table class="table">' + head + body + '</table></div>' +
    '<p style="text-align:center">Stage / teacher desk is at the top; row A is at the back.</p></div>');
  printArea(node);
}

function SpPrintList(st, ctx) {
  var list = SpBuildLayout(st, ctx.byId);
  if (!list.length) { SpFlash('Nobody is seated in ' + st.room + ' yet.'); return; }
  var clsLabel = clsName(ctx.cls);
  var cols = [
    { label: 'Seat', render: function (e) { return esc(e.seat); } },
    { label: 'Roll', render: function (e) { return esc(e.roll || '—'); } },
    { label: 'Name', render: function (e) { return esc((ctx.byId[e.student_id] || {}).name || ''); } }
  ];
  var node = el('<div class="reportcard"><div class="rc-head">' + reportLogos() + '<h2>Room list — ' + esc(st.room) + '</h2>' +
    '<div>' + esc(ctx.group.name) + ' · ' + esc(clsLabel) + ' · ' + list.length + ' student(s)</div></div>' +
    tableHtml(cols, list, { empty: 'No seats filled.' }) + '</div>');
  printArea(node);
}

/* Registered screen keys: seatplan, examrooms */
