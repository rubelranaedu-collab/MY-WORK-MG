/* Smart School — data layer. Uses Supabase when configured, otherwise
   keeps everything in this browser (localStorage) so the app works offline. */
var APP_BUILD = 'school-2.46.0';

var TABLES = ['schools', 'teachers', 'classes', 'subjects', 'students', 'chapters', 'routine',
  'lesson_plans', 'exams', 'exam_subjects', 'marks', 'quizzes', 'quiz_scores', 'questions',
  'seat_plans', 'duty_roster', 'attendance', 'cwhw', 'cwhw_status', 'daily_cwhw', 'tasks', 'activities',
  'ctr', 'ledger', 'budgets', 'materials', 'settings', 'exam_schedules', 'scrutiny', 'conduct_records', 'class_sessions', 'holidays',
  'chapter_tests', 'chapter_test_marks'];

var CFG_KEY = 'ss_supabase_url', KEY_KEY = 'ss_supabase_key';

/* The app ships pointed at this school's own Supabase project. Settings can
   override both fields; typing them back in and Connecting takes priority. */
var SB_URL_DEFAULT = 'https://ktcbxjgsqqircqvbgjsp.supabase.co';
var SB_KEY_DEFAULT = 'sb_publishable_pHJBoG2f1uITcOirpUhW9g_sC8R1C_E';

function cfgGetLocal(k) {
  var v = localStorage.getItem(k);
  if (v) return v;
  if (k === CFG_KEY) return SB_URL_DEFAULT;
  if (k === KEY_KEY) return SB_KEY_DEFAULT;
  return '';
}
function cfgSetLocal(k, v) { localStorage.setItem(k, v); }

function mode() {
  return (window.__sb && cfgGetLocal(CFG_KEY)) ? 'cloud' : 'local';
}

function newId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function sbUrl() { return cfgGetLocal(CFG_KEY).replace(/\/+$/, ''); }
function sbHeaders() {
  var key = cfgGetLocal(KEY_KEY);
  return { 'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' };
}

async function initClient() {
  var url = cfgGetLocal(CFG_KEY), key = cfgGetLocal(KEY_KEY);
  if (!url || !key || !window.supabase) return;
  window.__sb = supabase.createClient(url, key);
  for (var attempt = 0; attempt < 2; attempt++) {
    try {
      var timeout = new Promise(function (_, reject) {
        setTimeout(function () { reject(new Error('Connection timeout')); }, 8000);
      });
      var query = window.__sb.from('students').select('id').limit(1);
      var r = await Promise.race([query, timeout]);
      if (!r.error) return;
    } catch (e) { /* one slow boot should not lock the app into local mode */ }
  }
  window.__sb = null;
}

/* ---- local storage ---- */
function localAll(t) {
  try { return JSON.parse(localStorage.getItem('ss_' + t) || '[]'); } catch (e) { return []; }
}
function localSave(t, rows) { localStorage.setItem('ss_' + t, JSON.stringify(rows)); }

/* ---- snapshot cache ----
   Every HTML file used to re-download all tables before painting, which made
   menu switching feel slow. After a cloud read we keep a snapshot in
   localStorage; the next page load paints from it instantly and refreshes in
   the background. Any write clears its table's snapshot so your own edits are
   never shown stale. */
function snapKey(t) { return 'sssnap_' + t; }
function snapLoad(t) {
  try { var s = JSON.parse(localStorage.getItem(snapKey(t)) || 'null'); return s && s.rows ? s.rows : null; } catch (e) { return null; }
}
function snapSave(t, rows) {
  try { localStorage.setItem(snapKey(t), JSON.stringify({ at: Date.now(), rows: rows })); }
  catch (e) { try { TABLES.forEach(function (x) { localStorage.removeItem(snapKey(x)); }); } catch (e2) { /* out of room: snapshots just stay off */ } }
}
function snapClear(t) { try { localStorage.removeItem(snapKey(t)); } catch (e) { /* no snapshot */ } }

/* ---- unified CRUD ---- */
async function fetchTable(t, opts) {
  opts = opts || {};
  /* Supabase hands out at most 1000 rows per request, so a 1239-student roster
     would silently show 1000. Ask for the table's size, then pull page by page
     until every row is in hand. `id` breaks created_at ties so a row can never
     land on two pages or slip between them. */
  var rows = null, PAGE = 1000, from = 0, total = null;
  for (var page = 0; page < 100; page++) {
    var q = window.__sb.from(t).select('*', { count: 'exact' })
      .order(opts.order || 'created_at', { ascending: true })
      .order('id', { ascending: true });
    var r = await q.range(from, from + PAGE - 1);
    if (r.error) throw new Error(t + ': ' + r.error.message);
    if (total === null) total = (typeof r.count === 'number' ? r.count : from + (r.data || []).length);
    var got = r.data || [];
    rows = (rows || []).concat(got);
    from += got.length;
    if (!got.length || from >= total) break;
  }
  return rows || [];
}

async function bgRefresh(t) {
  try {
    var rows = await fetchTable(t, {});
    if (!window.__cache) window.__cache = {};
    window.__cache[t] = rows;
    snapSave(t, rows);
  } catch (e) { /* offline or slow: the snapshot stays until a later load succeeds */ }
}

async function allCached(t, opts) {
  opts = opts || {};
  if (!opts.force && window.__cache && window.__cache[t] && !opts.reload) return window.__cache[t].slice();
  if (mode() === 'cloud' && !opts.force && !opts.reload) {
    var snap = snapLoad(t);
    if (snap) {
      if (!window.__cache) window.__cache = {};
      window.__cache[t] = snap;
      bgRefresh(t);
      return snap.slice();
    }
  }
  var rows;
  if (mode() === 'cloud') {
    rows = await fetchTable(t, opts);
    snapSave(t, rows);
  } else {
    rows = localAll(t);
  }
  if (!window.__cache) window.__cache = {};
  window.__cache[t] = rows;
  return rows.slice();
}
function cacheClear() { window.__cache = {}; }

async function insertRow(t, obj) {
  var row = Object.assign({}, obj);
  if (!row.id) row.id = newId();
  if (mode() === 'cloud') {
    var r = await window.__sb.from(t).insert(row).select();
    if (r.error) throw new Error(t + ': ' + r.error.message);
    if (r.data && r.data[0]) row = r.data[0];
  } else {
    var rows = localAll(t); rows.push(row); localSave(t, rows);
  }
  if (window.__cache) window.__cache[t] = null; snapClear(t);
  return row;
}

async function updateRow(t, id, patch) {
  if (mode() === 'cloud') {
    var r = await window.__sb.from(t).update(patch).eq('id', id);
    if (r.error) throw new Error(t + ': ' + r.error.message);
  } else {
    var rows = localAll(t).map(function (x) { return x.id === id ? Object.assign({}, x, patch) : x; });
    localSave(t, rows);
  }
  if (window.__cache) window.__cache[t] = null; snapClear(t);
}

async function deleteRow(t, id) {
  if (mode() === 'cloud') {
    var r = await window.__sb.from(t).delete().eq('id', id);
    if (r.error) throw new Error(t + ': ' + r.error.message);
  } else {
    localSave(t, localAll(t).filter(function (x) { return x.id !== id; }));
  }
  if (window.__cache) window.__cache[t] = null; snapClear(t);
}

async function insertMany(t, list) {
  if (!list.length) return;
  if (mode() === 'cloud') {
    var r = await window.__sb.from(t).insert(list);
    if (r.error) throw new Error(t + ': ' + r.error.message);
  } else {
    var rows = localAll(t);
    list.forEach(function (row) { if (!row.id) row.id = newId(); rows.push(row); });
    localSave(t, rows);
  }
  if (window.__cache) window.__cache[t] = null; snapClear(t);
}

async function deleteWhere(t, predicate) {
  if (mode() === 'cloud') {
    var all = await allCached(t, { force: true, reload: true });
    var ids = all.filter(predicate).map(function (x) { return x.id; });
    if (!ids.length) return ids.length;
    /* Delete in chunks of 40 UUIDs so Supabase/PostgREST URLs never hit 400 Bad Request */
    for (var i = 0; i < ids.length; i += 40) {
      var chunk = ids.slice(i, i + 40);
      var r = await window.__sb.from(t).delete().in('id', chunk);
      if (r.error) throw new Error(t + ': ' + r.error.message);
    }
    if (window.__cache) window.__cache[t] = null; snapClear(t);
    return ids.length;
  }
  var keep = localAll(t).filter(function (x) { return !predicate(x); });
  var removed = localAll(t).length - keep.length;
  localSave(t, keep);
  if (window.__cache) window.__cache[t] = null; snapClear(t);
  return removed;
}

/* ---- school settings (single row) ---- */
async function getSchool() {
  var rows = await allCached('schools');
  return rows[0] || null;
}
async function saveSchool(obj) {
  if (obj && obj.grade_rule) __gradeRule = obj.grade_rule;
  var existing = await getSchool();
  if (existing) { await updateRow('schools', existing.id, obj); return Object.assign(existing, obj); }
  return insertRow('schools', Object.assign({ name: 'My School', grade_rule: GRADE_RULE_DEFAULT }, obj));
}

/* ---- settings rows by key ---- */
async function settingGet(key) {
  var rows = await allCached('settings');
  var hit = rows.filter(function (r) { return r.key === key; })[0];
  return hit ? String(hit.value == null ? '' : hit.value) : '';
}
async function settingSet(key, value) {
  var rows = await allCached('settings', { force: true, reload: true });
  var hit = rows.filter(function (r) { return r.key === key; })[0];
  if (hit) await updateRow('settings', hit.id, { value: String(value) });
  else await insertRow('settings', { key: key, value: String(value) });
}
/* Several keys at once. Each settingSet above re-reads and re-writes, and rounds
   that overlap can lose a patch — one refresh, then every write in order. */
async function settingSetMany(pairs) {
  var rows = await allCached('settings', { force: true, reload: true });
  for (var i = 0; i < pairs.length; i++) {
    var key = pairs[i][0], val = String(pairs[i][1]);
    var hit = rows.filter(function (r) { return r.key === key; })[0];
    if (hit) { await updateRow('settings', hit.id, { value: val }); hit.value = val; }
    else rows.push(await insertRow('settings', { key: key, value: val }));
  }
}

/* ---- exam groups: one name, many dated rows ----
   `exams` holds one row per class per paper date, so a picker listing exam rows
   repeats "CT-2 (2026-09-20)" once for every date. The logistics screens (seat
   plan, duty, admit cards, copies, room reports) want the NAME once and take
   their dates from exam_schedules instead — that table has a period column,
   which is what allows two exams to sit on the same day. */
var EXAM_NAME_SUGGEST = ['Half Yearly', 'Annual', 'Test Examination', 'Model Test', 'Pre-Test', 'CT-1', 'CT-2', 'CT-3'];

/* Group id: lower-case, and every run of spaces/punctuation becomes one dash so
   the id survives the url hash untouched ("Half Yearly" -> "half-yearly"). */
function examGid(name) {
  return String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function examGroupsOf(exams) {
  var map = {}, out = [];
  (exams || []).forEach(function (e) {
    var gid = examGid(e.name);
    if (!gid) return;
    var g = map[gid];
    if (!g) {
      g = map[gid] = { gid: gid, name: String(e.name).trim(), rows: [], ids: [], classes: [], dates: [], periods: [] };
      out.push(g);
    }
    g.rows.push(e); g.ids.push(e.id);
    if (e.class_id && g.classes.indexOf(String(e.class_id)) < 0) g.classes.push(String(e.class_id));
    if (e.exam_date && g.dates.indexOf(e.exam_date) < 0) g.dates.push(e.exam_date);
  });
  out.forEach(function (g) {
    g.rows.sort(function (a, b) {
      return String(a.exam_date || '').localeCompare(String(b.exam_date || '')) || String(a.id).localeCompare(String(b.id));
    });
    g.dates.sort();
  });
  out.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true }); });
  return out;
}

/* find a group by its gid or by any exam row id inside it (old links, old params) */
function examGroupOf(groups, gidOrExamId) {
  if (!groups || !groups.length) return null;
  var key = examGid(gidOrExamId);
  var hit = groups.filter(function (g) { return g.gid === key; })[0];
  if (hit) return hit;
  return groups.filter(function (g) { return g.ids.indexOf(gidOrExamId) >= 0; })[0] || null;
}

/* the row new seat-plan / duty / copies rows are written against: the class's own
   row when the group has one, otherwise its earliest dated row */
function examGroupAnchor(g, clsId) {
  if (!g || !g.rows.length) return null;
  if (clsId) {
    var mine = g.rows.filter(function (e) { return String(e.class_id) === String(clsId); });
    if (mine.length) return mine[0];
  }
  return g.rows[0];
}

function examGroupOptions(groups) {
  return groups.map(function (g) { return { value: g.gid, label: g.name }; });
}

/* every date + period an exam group actually sits, from its routine rows and,
   for exams whose routine was never filled, the dates on the exam rows */
function examSlotsOf(scheds, g) {
  var slots = [];
  scheds.forEach(function (r) {
    if (g.ids.indexOf(r.exam_id) < 0) return;
    var d = String(r.date || ''), p = Number(r.period) || 0;
    if (!d) return;
    var hit = slots.filter(function (s) { return s.date === d && s.period === p; })[0];
    if (hit) { if (r.subject_id && hit.subjects.indexOf(r.subject_id) < 0) hit.subjects.push(r.subject_id); }
    else slots.push({ date: d, period: p, subjects: r.subject_id ? [r.subject_id] : [] });
  });
  if (!slots.length) {
    g.dates.forEach(function (d) { slots.push({ date: d, period: 1, subjects: [] }); });
  }
  return slots.sort(function (a, b) {
    return a.date.localeCompare(b.date) || a.period - b.period;
  });
}

/* ---- rooms master ----
   A room is physical: its name, kind, desk grid and invigilator slots belong to
   the room, not to one exam. Kept as JSON in the settings table so no database
   change is needed; seat_plans rows stay keyed by (exam, class, room name). */
var ROOMS_KEY = 'sp_rooms';
var ROOM_TYPE_PRESET = ['Normal', 'Science lab', 'ICT lab', 'Library', 'Hall'];

function examInt(v, min, max, def) {
  v = parseInt(v, 10);
  if (isNaN(v)) return def;
  return Math.max(min, Math.min(max, v));
}
function roomCap(r) { return (Number((r || {}).rows) || 0) * (Number((r || {}).cols) || 0); }

function roomsNorm(list) {
  var out = [], seen = {};
  (Array.isArray(list) ? list : []).forEach(function (r) {
    if (!r || !r.name) return;
    var name = String(r.name).trim();
    if (!name || seen[name.toLowerCase()]) return;
    seen[name.toLowerCase()] = true;
    out.push({
      id: String(r.id || ('rm_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_'))),
      name: name,
      type: String(r.type || 'Normal').trim() || 'Normal',
      rows: examInt(r.rows, 1, 26, 5),
      cols: examInt(r.cols, 1, 26, 6),
      invig: examInt(r.invig, 1, 6, 1),
      types: (Array.isArray(r.types) ? r.types : []).map(String)
    });
  });
  out.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true }); });
  return out;
}

async function roomsLoad() {
  var raw = await settingGet(ROOMS_KEY), list = [];
  if (raw) { try { list = JSON.parse(raw); } catch (e) { list = []; } }
  return roomsNorm(list);
}
async function roomsSave(list) {
  await settingSet(ROOMS_KEY, JSON.stringify(roomsNorm(list)));
  if (window.__cache) window.__cache.settings = null;
}
/* add or overwrite by room name; returns the saved room */
async function roomUpsert(room) {
  var list = await roomsLoad(), name = String(room.name || '').trim();
  if (!name) throw new Error('Type a room name.');
  var hit = list.filter(function (r) { return r.name.toLowerCase() === name.toLowerCase(); })[0];
  if (hit) Object.assign(hit, room, { name: name });
  else list.push(roomsNorm([Object.assign({}, room, { name: name })])[0]);
  await roomsSave(list);
  return list.filter(function (r) { return r.name.toLowerCase() === name.toLowerCase(); })[0];
}
async function roomRemove(id) {
  var list = await roomsLoad();
  await roomsSave(list.filter(function (r) { return String(r.id) !== String(id); }));
}
function roomByName(rooms, name) {
  var n = String(name || '').trim().toLowerCase();
  return rooms.filter(function (r) { return r.name.toLowerCase() === n; })[0] || null;
}
/* teacher kinds he can restrict a room to — taken from the designations his
   teachers actually carry, so the list is never full of titles he does not use */
function teacherTypesOf(teachers) {
  var out = [], seen = {};
  (teachers || []).forEach(function (t) {
    var d = String(t.designation || '').trim();
    if (!d || seen[d.toLowerCase()]) return;
    seen[d.toLowerCase()] = true;
    out.push(d);
  });
  return out.sort();
}
function teacherTypeOf(t) { return String((t || {}).designation || '').trim(); }

/* ---- whose app this is ----
   Every "my …" screen filters on this teacher: this app is one teacher's own
   workspace, not the whole school's. Stored in settings so it survives a new
   browser; falls back to matching his name so it works before he ever picks. */
var ME_KEY = 'me_teacher_id';
var ME_NAME = 'Rubel Rana';

async function meTeacher() {
  var te = await allCached('teachers');
  var id = await settingGet(ME_KEY);
  var picked = te.filter(function (t) { return t.id === id; })[0];
  if (picked) return picked;
  return te.filter(function (t) { return String(t.name).trim().toLowerCase() === ME_NAME.toLowerCase(); })[0] || null;
}

/* classes this teacher touches: he takes a period in them, runs them as section
   teacher, or owns one of their subjects. Built from raw rows so it never calls
   lookups() (lookups() calls this). */
function mineClassSet(me, cls, sub, routine) {
  var ids = {};
  if (!me) return ids;
  routine.forEach(function (r) { if (r.teacher_id === me.id && r.class_id) ids[r.class_id] = 1; });
  cls.forEach(function (c) { if (c.teacher_id === me.id) ids[c.id] = 1; });
  sub.forEach(function (s) { if (s.teacher_id === me.id && s.class_id) ids[s.class_id] = 1; });
  return ids;
}

async function myClassIds() {
  var me = await meTeacher();
  await loadClassHolds();
  var ids = applyClassHolds(mineClassSet(me, await allCached('classes'), await allCached('subjects'), await allCached('routine')));
  return Object.keys(ids);
}

/* Which classes are mine, known synchronously for the dropdown builders. */
var __myClassSet = {};
var __myTeacherId = '';

/* ---- classes I hold ----
   classes.teacher_id, the routine and the subject rows are the school's shared
   record. On top of that he keeps his own yes/no for every class: one he has
   stopped taking leaves his screens straight away, one he has just picked up
   joins them before the school record catches up. Kept in settings — no new
   database column — and it follows him to any browser he opens the app in.
   Values: 'mine' = hold it, 'notmine' = do not, absent = whatever the school
   record says. */
var HOLD_KEY = 'class_holds';
var __classHolds = {};

function holdMapOf(raw) {
  try {
    var m = JSON.parse(raw || '{}');
    return (m && typeof m === 'object') ? m : {};
  } catch (e) { return {}; }
}

/* one class row: mine or not, my own mark winning over the school record */
function isMyClass(c) {
  if (!c) return false;
  var h = __classHolds[c.id];
  if (h) return h === 'mine';
  return !!__myClassSet[c.id];
}

/* why a class counts as his, in his words — shown in the My classes dialog */
function isMyClassReason(c, sub, routine) {
  if (c.teacher_id === __myTeacherId) return 'Class teacher of this section';
  if ((sub || []).some(function (s) { return s.class_id === c.id && s.teacher_id === __myTeacherId; })) return 'You teach its subjects';
  if ((routine || []).some(function (r) { return r.class_id === c.id && r.teacher_id === __myTeacherId; })) return 'You take periods here';
  return 'The school record does not show you on this section';
}

async function loadClassHolds() {
  __classHolds = holdMapOf(await settingGet(HOLD_KEY));
  return __classHolds;
}

async function saveClassHolds(map) {
  __classHolds = (map && typeof map === 'object') ? map : {};
  await settingSet(HOLD_KEY, JSON.stringify(__classHolds));
}

function applyClassHolds(ids) {
  Object.keys(__classHolds).forEach(function (id) {
    if (__classHolds[id] === 'mine') ids[id] = 1;
    else if (__classHolds[id] === 'notmine') delete ids[id];
  });
  return ids;
}

/* Put my classes at the top of every class dropdown, so a screen opens on my
   work instead of on Play Group. */
function mineFirst(classes) {
  return (classes || []).slice().sort(function (a, b) {
    return ((__myClassSet[b.id] ? 1 : 0) - (__myClassSet[a.id] ? 1 : 0)) ||
      (Number(a.order_no) || 0) - (Number(b.order_no) || 0) ||
      String(a.name || '').localeCompare(String(b.name || ''));
  });
}

/* ---- what I see by default ----
   He runs his own class report here, not the whole staff room's. Teacher screens
   open on his classes only; the "All classes" switch in their header brings back
   every teacher's rows for exam-controller work. The choice is remembered. */
var SCOPE_KEY = 'ss_scope';
function getScope() {
  try { return localStorage.getItem(SCOPE_KEY) === 'all' ? 'all' : 'mine'; } catch (e) { return 'mine'; }
}
function setScope(v) {
  try { localStorage.setItem(SCOPE_KEY, v === 'all' ? 'all' : 'mine'); } catch (e) { /* private browser */ }
}
/* no "my class" marks yet — e.g. routine rows have no teacher on them. Showing
   everything beats showing an empty screen. */
function scopeIsLoose() { return getScope() === 'all' || !Object.keys(__myClassSet).length; }

/* class list for a teacher screen (dropdowns, chips, default picks) */
function scopeClasses(classes) {
  var list = classes || [];
  if (scopeIsLoose()) return mineFirst(list);
  return mineFirst(list.filter(function (c) { return __myClassSet[c.id]; }));
}
function inScopeClass(classId) { return scopeIsLoose() || !!__myClassSet[classId]; }

/* one row from todayClasses() / routine: my period, or an unassigned one in my class */
function inScopeRow(r) {
  if (scopeIsLoose()) return true;
  if (!r.teacherId) return !!__myClassSet[r.classId];
  return r.teacherId === __myTeacherId;
}
/* a saved plan / log row keyed by class_id */
function inScopePlan(p) { return inScopeClass(p.class_id); }

/* ---- active academic session (top bar switcher) ----
   Keeps previous years' records intact in Supabase while letting every screen
   focus on the chosen year (2026, 2027, 2028, ...). */
var SESSION_KEY = 'ss_session';
var SESSIONS_LIST_KEY = 'ss_sessions_list';
var DEFAULT_SESSIONS = ['2026', '2027', '2028'];

function getSessionList() {
  var set = {};
  var curY = new Date().getFullYear();
  DEFAULT_SESSIONS.forEach(function (y) { set[y] = true; });
  set[String(curY)] = true;
  set[String(curY + 1)] = true;
  try {
    var saved = JSON.parse(localStorage.getItem(SESSIONS_LIST_KEY) || '[]');
    if (Array.isArray(saved)) saved.forEach(function (y) {
      y = String(y || '').trim();
      if (y) set[y] = true;
    });
  } catch (e) { /* ignore bad json */ }
  try {
    var stus = (window.__cache && window.__cache.students) || [];
    stus.forEach(function (s) {
      var y = String((s && s.session) || '').trim();
      if (y) set[y] = true;
    });
  } catch (e) { /* ignore */ }
  return Object.keys(set).sort();
}

function getSession() {
  var curYear = String(new Date().getFullYear());
  try {
    var v = localStorage.getItem(SESSION_KEY);
    return v === null ? curYear : v;
  } catch (e) { return curYear; }
}

function setSession(v) {
  try { localStorage.setItem(SESSION_KEY, String(v || '')); } catch (e) { /* private browser */ }
}

function addSession(yearStr) {
  var y = String(yearStr || '').trim();
  if (!y) return getSession();
  var list = getSessionList();
  if (list.indexOf(y) < 0) {
    list.push(y);
    list.sort();
    try { localStorage.setItem(SESSIONS_LIST_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }
  setSession(y);
  return y;
}

function rowMatchesSession(row, sess) {
  var target = sess === undefined ? getSession() : sess;
  if (!target || target === 'all') return true;
  if (!row) return false;
  var rSess = String(row.session || '').trim();
  if (rSess) return rSess === target;
  /* fall back to any date field's year when a row has no explicit session column */
  if (/^\d{4}$/.test(target)) {
    var d = row.date || row.exam_date || row.given_date || row.submit_date || row.week_start || row.created_at || '';
    if (d) return String(d).slice(0, 4) === target;
    return false;
  }
  return false;
}

function filterBySession(rows, sess) {
  var target = sess === undefined ? getSession() : sess;
  if (!target || target === 'all') return (rows || []).slice();
  return (rows || []).filter(function (r) { return rowMatchesSession(r, target); });
}

/* ---- class labels ----
   He writes classes as words in capitals — EIGHT, not "Class 8" — so every
   visible class label goes through clsName(). The stored name stays as it came
   from the old sheet, so imports and joins are untouched. */
var CLASS_WORDS = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT',
  'NINE', 'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN'];

function clsWord(name) {
  var n = String(name || '').trim();
  var m = n.match(/^class\s*(\d+)\b/i);
  if (m) {
    var word = CLASS_WORDS[Number(m[1])];
    return word ? word + n.slice(m[0].length).trim() : n.toUpperCase();
  }
  if (/^(nursery|kg|play group|playgroup)$/i.test(n)) return n.toUpperCase();
  return n;
}

function clsName(c) {
  if (!c) return '';
  if (typeof c === 'string') return clsWord(c);
  return clsWord(c.name) + (c.section ? ' (' + c.section + ')' : '');
}

/* ---- class and section are two separate picks ----
   A row in `classes` IS one section (EIGHT / Prime), so one dropdown holding
   every row showed him sections where he expected classes. Group the rows by
   class name and let a screen ask for the section afterwards. */
function clsBase(c) { return clsWord((c || {}).name || ''); }
function clsSection(c) { return String((c || {}).section || '').trim(); }

/* rows grouped under their class name: my groups first, and inside a group my
   sections first, so groups[i].rows[0] is always a sensible default pick. */
function clsBaseGroups(classes) {
  var out = [], idx = {};
  mineFirst(classes || []).forEach(function (c) {
    var b = clsBase(c);
    if (idx[b] === undefined) { idx[b] = out.length; out.push({ base: b, rows: [] }); }
    out[idx[b]].rows.push(c);
  });
  return out;
}

/* A class filter value is either one classes-row id, or 'all|EIGHT' meaning
   every section of that class. These two helpers read it anywhere it lands. */
var CLS_ALL = 'all|';
function isClsAllValue(v) { return String(v || '').indexOf(CLS_ALL) === 0; }
function clsFilterRows(classes, val) {
  var list = classes || [];
  if (isClsAllValue(val)) {
    var b = String(val).slice(CLS_ALL.length);
    return list.filter(function (c) { return clsBase(c) === b; });
  }
  return list.filter(function (c) { return c.id === val; });
}
function clsFilterIds(classes, val) {
  return clsFilterRows(classes, val).map(function (c) { return c.id; });
}
/* true when the row passes a class filter (handles the all-sections value) */
function clsFilterMatch(classes, val, classId) {
  if (!val) return true;
  if (isClsAllValue(val)) {
    var b = String(val).slice(CLS_ALL.length);
    var row = (classes || []).filter(function (c) { return c.id === classId; })[0];
    return !!row && clsBase(row) === b;
  }
  return val === classId;
}

/* A chapter belongs to the CLASS, not to one section — imported and quick-added
   chapters sit on the section-less class row, so filtering chapter rows by the
   picked section id alone hides them. Every classes row of that word, including
   the section-less one. Null means "no class filter". */
function chapClassIds(classes, val) {
  if (!val) return null;
  var rows = clsFilterRows(classes, val);
  var base = rows.length ? clsBase(rows[0]) : '';
  if (!base) return clsFilterIds(classes, val);
  return (classes || []).filter(function (c) { return clsBase(c) === base; }).map(function (c) { return c.id; });
}

/* Is this chapter row mine? Under "My classes" a chapter sitting on the
   section-less class row is never in __myClassSet, so it counts as mine when any
   section of that class word is mine — otherwise his own chapters vanish. */
function inScopeChapterClass(classes, classId) {
  if (scopeIsLoose()) return true;
  if (__myClassSet[classId]) return true;
  var base = clsBase((classes || []).filter(function (c) { return c.id === classId; })[0]);
  if (!base) return false;
  return (classes || []).some(function (c) { return clsBase(c) === base && !!__myClassSet[c.id]; });
}

/* Chapter names typed in one go: one per line, separated by commas, or pasted as
   a JSON list. Order is kept, blanks and repeats are dropped. */
function chapSplitNames(raw) {
  var seen = {}, out = [];
  String(raw || '').split(/[\n,;]+/).forEach(function (part) {
    var s = part.replace(/^[\[\]"']+|[\[\]"']+$/g, '').trim();
    if (!s) return;
    var k = s.toLowerCase();
    if (seen[k]) return;
    seen[k] = 1;
    out.push(s);
  });
  return out;
}

/* ---- one chapter list per class, dates kept per section ----
   Because a classes row IS one section, chapters were stored once per section, so
   the same chapter showed up twice and he had to type its title again for every
   section. Group those rows by class + subject name + title: the group is the one
   chapter he teaches, its rows are that chapter's own dates in each section. */
function chapGroups(chapters, classes, subjects) {
  var clsById = {}, subById = {};
  (classes || []).forEach(function (c) { clsById[c.id] = c; });
  (subjects || []).forEach(function (s) { subById[s.id] = s; });
  var out = [], idx = {};
  (chapters || []).forEach(function (c) {
    var row = clsById[c.class_id] || {};
    var base = clsBase(row);
    var subName = String((subById[c.subject_id] || {}).name || '').trim();
    var key = base + '|' + subName.toLowerCase() + '|' + String(c.title || '').trim().toLowerCase();
    if (idx[key] === undefined) {
      idx[key] = { key: key, base: base, classOrder: Number(row.order_no) || 0, subjectName: subName,
        title: c.title, order_no: Number(c.order_no) || 0, rows: [] };
      out.push(idx[key]);
    }
    idx[key].rows.push({
      id: c.id, class_id: c.class_id, subject_id: c.subject_id,
      section: clsSection(row) || '(no section)',
      start_date: c.start_date || '', end_date: c.end_date || '', status: c.status || 'planned'
    });
  });
  out.forEach(function (g) {
    g.rows.sort(function (a, b) { return String(a.section).localeCompare(String(b.section)); });
    var st = g.rows.map(function (r) { return r.status; });
    g.status = st.indexOf('ongoing') >= 0 ? 'ongoing'
      : (st.length && st.every(function (s) { return s === 'done'; }) ? 'done' : 'planned');
  });
  out.sort(function (a, b) {
    return a.classOrder - b.classOrder || String(a.base).localeCompare(String(b.base)) ||
      a.order_no - b.order_no || String(a.title).localeCompare(String(b.title));
  });
  return out;
}

/* ---- school identity: name + logo ---- */
function schoolName(school) {
  var n = String((school || {}).name || '').trim();
  return (!n || n === 'My School') ? 'AFSCM Ideal School' : n;
}

function schoolShort(school) {
  var full = schoolName(school);
  if (full.length <= 30) return full;
  var words = full.split(/\s+/);
  if (words.length <= 3) return full;
  return words.map(function (w) { return w.charAt(0); }).join('').toUpperCase();
}

var LOGO_KEY = 'school_logo';
async function getLogo() { return await settingGet(LOGO_KEY); }
async function setLogo(dataUrl) { await settingSet(LOGO_KEY, dataUrl || ''); }

/* Draw an uploaded image down to a small JPEG data URL, so a phone photo or a
   big logo never bloats the database. */
function shrinkImage(file, maxSide, maxChars) {
  maxSide = maxSide || 320;
  maxChars = maxChars || 90000;
  return new Promise(function (resolve, reject) {
    if (!file || !(/^image\//.test(file.type || '') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name || ''))) return reject(new Error('Please choose an image file (jpg or png).'));
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      var s = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
      var w = Math.max(1, Math.round((img.width || 1) * s));
      var h = Math.max(1, Math.round((img.height || 1) * s));
      var cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      var quality = 0.82, out = '';
      for (var i = 0; i < 8; i++) {
        out = cv.toDataURL('image/jpeg', quality);
        if (out.length <= maxChars) break;
        quality -= 0.12;
      }
      if (out.length > maxChars) return reject(new Error('That picture is still too large — try a smaller one.'));
      resolve(out);
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not read that picture.')); };
    img.src = url;
  });
}

/* ---- joins / computed helpers ---- */
async function lookups() {
  var cls = await allCached('classes'), sub = await allCached('subjects'), stu = await allCached('students');
  var ex = await allCached('exams'), mk = await allCached('marks'), te = await allCached('teachers');
  var me = await meTeacher();
  __myTeacherId = me ? me.id : '';
  __gradeRule = (await getSchool() || {}).grade_rule || GRADE_RULE_DEFAULT;
  __classHolds = holdMapOf(await settingGet(HOLD_KEY));
  __myClassSet = applyClassHolds(mineClassSet(me, cls, sub, await allCached('routine')));
  var byId = function (arr) { var m = {}; arr.forEach(function (x) { m[x.id] = x; }); return m; };
  return { classById: byId(cls), subjectById: byId(sub), studentById: byId(stu), examById: byId(ex), teachers: te, classes: cls, subjects: sub, students: stu, exams: ex, marks: mk };
}

/* ---- grading ----
   A scale is a list of grades plus passMin, the lowest percentage that still
   passes. Anything under the pass line is F — there is no grade below it, so a
   mark of 25% can never come out as "E" and be counted as passed.
   STRICT40 is the school's scale: A+ A A- B C, and below 40% simply F. */
var GRADE_RULES = {
  STRICT40: {
    label: 'A+ A A- B C — below 40% is F',
    passMin: 40,
    list: [
      { min: 80, grade: 'A+', gp: 5.00 }, { min: 70, grade: 'A', gp: 4.00 },
      { min: 60, grade: 'A-', gp: 3.50 }, { min: 50, grade: 'B', gp: 3.00 },
      { min: 40, grade: 'C', gp: 2.00 }, { min: 0, grade: 'F', gp: 0.00 }
    ]
  },
  PASS33: {
    label: 'A+ A A- B C D — below 33% is F',
    passMin: 33,
    list: [
      { min: 80, grade: 'A+', gp: 5.00 }, { min: 70, grade: 'A', gp: 4.00 },
      { min: 60, grade: 'A-', gp: 3.50 }, { min: 50, grade: 'B', gp: 3.00 },
      { min: 40, grade: 'C', gp: 2.00 }, { min: 33, grade: 'D', gp: 1.00 },
      { min: 0, grade: 'F', gp: 0.00 }
    ]
  },
  BD2025: {
    label: 'National scale — D down to 30%, below 30% is F',
    passMin: 30,
    list: [
      { min: 80, grade: 'A+', gp: 5.00 }, { min: 70, grade: 'A', gp: 4.00 },
      { min: 60, grade: 'A-', gp: 3.50 }, { min: 50, grade: 'B', gp: 3.00 },
      { min: 40, grade: 'C', gp: 2.00 }, { min: 30, grade: 'D', gp: 1.00 },
      { min: 0, grade: 'F', gp: 0.00 }
    ]
  }
};
var GRADE_RULE_DEFAULT = 'STRICT40';

function gradeRuleOf(rule) { return GRADE_RULES[rule] || GRADE_RULES[GRADE_RULE_DEFAULT]; }
function gradeRuleLabel(rule) { return gradeRuleOf(rule).label; }
function gradeRuleKeys() { return Object.keys(GRADE_RULES); }
/* the pass line of the scale in use — what a new test's "Pass at %" starts on */
function gradePassMin() { return gradeRuleOf(gradeRuleNow()).passMin; }

/* The rule the whole app is using right now: the school's saved choice, or the
   default before the school row has been loaded. */
var __gradeRule = GRADE_RULE_DEFAULT;
function gradeRuleNow() { return __gradeRule || GRADE_RULE_DEFAULT; }
/* Screens that print or grade read the rule through this, so a change in
   Settings → School takes effect the very next time without a reload. */
async function gradeRule() {
  var saved = (await getSchool() || {}).grade_rule;
  /* a rule this build retired (PASS40) reads as the default instead of a hole */
  __gradeRule = GRADE_RULES[saved] ? saved : GRADE_RULE_DEFAULT;
  return __gradeRule;
}

/* The bands really in force: the scale's letters with the lowest passing one
   starting exactly at the pass line. passPct overrides the scale's own line, so
   a chapter test that passes at 40% fails everything under 40 — and a test that
   passes at 33% does not call 35% an F either. Both the grade and the line
   printed on the sheet come from here, so the paper can never contradict itself. */
function gradeBands(rule, passPct) {
  var r = gradeRuleOf(rule || gradeRuleNow());
  var line = (passPct === null || passPct === undefined || passPct === '' || isNaN(Number(passPct)))
    ? r.passMin : Number(passPct);
  var pass = r.list.filter(function (g) { return g.grade !== 'F' && g.min >= line; });
  var low = pass.length ? pass[pass.length - 1] : r.list[0];
  if (!pass.length) pass = [low];
  pass = pass.slice();
  pass[pass.length - 1] = { grade: low.grade, gp: low.gp, min: line };
  return { line: line, bands: pass };
}

function gradeFor(pct, rule, passPct) {
  if (pct === null || pct === undefined || isNaN(pct)) return { grade: '-', gp: null, passed: false };
  var b = gradeBands(rule, passPct);
  if (pct < b.line) return { grade: 'F', gp: 0, passed: false };
  for (var i = 0; i < b.bands.length; i++) {
    if (pct >= b.bands[i].min) return { grade: b.bands[i].grade, gp: b.bands[i].gp, passed: true };
  }
  return { grade: 'F', gp: 0, passed: false };
}

/* One line that spells the scale out on a printed sheet: every grade with the
   percentage it starts at, then the fail line. Read off the same bands gradeFor
   uses, so what the paper says and what it prints always agree. */
function gradeScaleText(passPct, rule) {
  var b = gradeBands(rule, passPct);
  /* no ctNum here — data.js loads into every page, ctNum only into academics */
  function n(v) { return String(Math.round(Number(v) * 100) / 100); }
  var parts = b.bands.map(function (g) { return g.grade + ' \u2265' + n(g.min) + '%'; });
  parts.push('below ' + n(b.line) + '% = F');
  return 'Grading: ' + parts.join(' \u00b7 ');
}

/* Per-student exam results: subject totals -> percent -> grade */
async function examResults(examId, classId) {
  var L = await lookups();
  var exams = L.exams.filter(function (e) { return e.id === examId; })[0];
  var rule = await gradeRule();
  var rows = [];
  var students = L.students.filter(function (s) { return s.status !== 'archived' && (!classId || s.class_id === classId); });
  students.forEach(function (s) {
    var perSubject = {};
    L.marks.filter(function (m) { return m.student_id === s.id && m.exam_id === examId; })
      .forEach(function (m) {
        var k = m.subject_id || '_';
        var p = perSubject[k] || (perSubject[k] = { partO: 0, partF: 0, tot: null });
        /* Marks entry saves the part rows AND one 'total' summary row per subject.
           Counting both would double every score, so the total row wins whenever it
           carries a full mark; part rows are used when only they exist. */
        if (m.part === 'total') p.tot = { obtained: Number(m.obtained) || 0, full: Number(m.full) || 0 };
        else { p.partO += Number(m.obtained) || 0; p.partF += Number(m.full) || 0; }
      });
    var subjectsList = Object.keys(perSubject);
    if (!subjectsList.length) return;
    var sumPct = 0, sumGp = 0, anyFail = false;
    var lines = subjectsList.map(function (sid) {
      var d = perSubject[sid];
      var p = (d.tot && (d.tot.full > 0 || !d.partF)) ? d.tot : { obtained: d.partO, full: d.partF };
      var pct = p.full > 0 ? p.obtained / p.full * 100 : null;
      var g = gradeFor(pct, rule);
      if (pct !== null) { sumPct += pct; sumGp += g.gp; }
      if (!g.passed) anyFail = true;
      return { subject: (L.subjectById[sid] || {}).name || '?', obtained: p.obtained, full: p.full, pct: pct, grade: g.grade, gp: g.gp };
    });
    rows.push({
      student: s, className: clsName(L.classById[s.class_id]) || '-', lines: lines,
      pct: sumPct / lines.length, gp: sumGp / lines.length, grade: gradeFor(sumPct / lines.length, rule).grade, failed: anyFail
    });
  });
  rows.sort(function (a, b) { return b.pct - a.pct; });
  return { exam: exams, rule: rule, rows: rows };
}

/* ---- local -> cloud transfer ---- */
async function pushLocalToCloud() {
  if (mode() !== 'cloud') throw new Error('Press Connect in Settings first, then transfer.');
  var report = {};
  for (var i = 0; i < TABLES.length; i++) {
    var t = TABLES[i], rows = localAll(t);
    if (rows.length) { await insertMany(t, rows); report[t] = rows.length; }
  }
  cacheClear();
  return report;
}
function exportAllLocal() {
  var out = {};
  TABLES.forEach(function (t) { out[t] = localAll(t); });
  return JSON.stringify(out, null, 1);
}
async function importBackup(text) {
  var data = JSON.parse(text);
  for (var i = 0; i < TABLES.length; i++) {
    var t = TABLES[i];
    if (Array.isArray(data[t])) {
      if (mode() === 'cloud') { await deleteWhere(t, function () { return true; }); await insertMany(t, data[t]); }
      else localSave(t, data[t]);
    }
  }
  cacheClear();
}

/* ---- shared date helpers (yyyy-mm-dd strings; avoid Date TZ traps) ---- */
function ymd(d) { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function dayName(dateStr) { var p = String(dateStr || ymd()).split('-'); var d = new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1); return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()]; }
function hhmm(d) { d = d || new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function daysBetween(a, b) { var p = function (s) { s = String(s).split('-'); return new Date(+s[0], (+s[1] || 1) - 1, +s[2] || 1); }; return Math.round((p(b) - p(a)) / 86400000); }

/* first school day on/after start, then the n-th school day (Fri/Sat off) */
function lpDateFromStart(startStr, n) {
  var d = new Date(startStr + 'T00:00:00');
  if (isNaN(d.getTime())) return '';
  function school() { var w = d.getDay(); return w !== 5 && w !== 6; }
  while (!school()) d.setDate(d.getDate() + 1);
  for (var i = 1; i < (Number(n) || 1); i++) { do { d.setDate(d.getDate() + 1); } while (!school()); }
  return ymd(d);
}

/* ---- roster: active students in a class, ordered by roll ---- */
async function rosterForClass(classId) {
  var stu = await allCached('students');
  return stu.filter(function (s) { return s.status !== 'archived' && (!classId || s.class_id === classId); })
    .sort(function (a, b) { return (String(a.roll || '') ).localeCompare(String(b.roll || ''), undefined, { numeric: true }) || String(a.name).localeCompare(String(b.name)); });
}

/* Is he marking this student's day today? A student marked Inactive or Left school
   stays on the roster and in every past record, but he is not in the class room, so
   he does not appear in the attendance list. */
function isMarkableStudent(s) {
  var st = String((s || {}).status || 'active').trim().toLowerCase();
  return st !== 'inactive' && st !== 'left';
}

async function attendanceRoster(classId) {
  return (await rosterForClass(classId)).filter(isMarkableStudent);
}

/* ---- today's classes from routine ---- */
async function todayClasses(dateStr) {
  dateStr = dateStr || ymd();
  var day = dayName(dateStr);
  var rt = await allCached('routine');
  var L = await lookups();
  return rt.filter(function (r) { return r.day === day; })
    .map(function (r) {
      return { id: r.id, period: Number(r.period) || 0, start: r.start_time || '', end: r.end_time || '',
        class: (L.classById[r.class_id] || {}).name || '?', classId: r.class_id,
        section: (L.classById[r.class_id] || {}).section || '',
        subject: (L.subjectById[r.subject_id] || {}).name || '', subjectId: r.subject_id,
        teacherId: r.teacher_id || '',
        teacher: (L.teachers.filter(function (t) { return t.id === r.teacher_id; })[0] || {}).name || '' };
    })
    .sort(function (a, b) { return a.period - b.period; });
}

/* ---- chapter progress: done/total per class+subject, plus current ---- */
async function chapterProgress(classId, subjectId) {
  var ch = (await allCached('chapters')).filter(function (c) {
    return (!classId || c.class_id === classId) && (!subjectId || c.subject_id === subjectId);
  }).sort(function (a, b) { return (a.order_no || 0) - (b.order_no || 0); });
  var done = ch.filter(function (c) { return c.status === 'done'; }).length;
  var ongoing = ch.filter(function (c) { return c.status === 'ongoing'; })[0] || null;
  return { total: ch.length, done: done, pct: ch.length ? Math.round(done / ch.length * 100) : 0, current: ongoing, list: ch };
}

/* the same chapter as it stands in every section of its class */
function chapGroupOf(chapters, classes, subjects, chapterRow) {
  if (!chapterRow) return null;
  var clsRow = (classes || []).filter(function (c) { return c.id === chapterRow.class_id; })[0];
  var sub = (subjects || []).filter(function (s) { return s.id === chapterRow.subject_id; })[0];
  var key = clsBase(clsRow) + '|' + String((sub || {}).name || '').trim().toLowerCase() +
    '|' + String(chapterRow.title || '').trim().toLowerCase();
  var gs = chapGroups(chapters, classes, subjects);
  for (var i = 0; i < gs.length; i++) { if (gs[i].key === key) return gs[i]; }
  return null;
}

/* ---- exam full marks for a subject (from exam_subjects) ---- */
async function examSubjectFull(examId, subjectId) {
  var es = (await allCached('exam_subjects')).filter(function (x) { return x.exam_id === examId && x.subject_id === subjectId; })[0];
  if (!es) return 0;
  return (Number(es.mcq_full) || 0) + (Number(es.cq_full) || 0) + (Number(es.practical_full) || 0);
}

/* ---- chapter tests (CA) ----
   A chapter test is its own record: one `chapter_tests` row per test, one
   `chapter_test_marks` row per student. It is deliberately kept out of `marks`,
   so exam results and report cards never pick up a class test. The full mark
   lives on the test row and is typed once, not per student. */
var CT_FULL_KEY = 'ct_full_memory';

async function chapterTestsAll(opts) { return await allCached('chapter_tests', opts); }
async function chapterTestMarksAll(opts) { return await allCached('chapter_test_marks', opts); }

function ctLabel(test) {
  return String((test || {}).title || '').trim() || 'Chapter test';
}

/* One test's numbers. `total` is how many students the test covers, so "not
   entered" is a real count instead of just the rows that are missing. */
function ctStatsOf(markRows, full, passPct, total) {
  full = Number(full) || 0;
  var out = {
    full: full, passPct: Number(passPct) || gradePassMin(), total: Number(total) || 0,
    entered: 0, appeared: 0, absent: 0, notEntered: 0, passed: 0,
    sum: 0, highest: null, lowest: null, avg: null, avgPct: null, passRate: null
  };
  (markRows || []).forEach(function (m) {
    out.entered++;
    if (m.absent) { out.absent++; return; }
    var n = Number(m.obtained) || 0;
    out.appeared++;
    out.sum += n;
    if (out.highest === null || n > out.highest) out.highest = n;
    if (out.lowest === null || n < out.lowest) out.lowest = n;
    if (full > 0 && (n / full * 100) >= out.passPct) out.passed++;
  });
  out.notEntered = Math.max(0, out.total - out.entered);
  if (out.appeared) {
    out.avg = out.sum / out.appeared;
    if (full > 0) {
      out.avgPct = out.avg / full * 100;
      out.passRate = out.passed / out.appeared * 100;
    }
  }
  return out;
}

/* ---- what a chapter-test marksheet shows ----
   Switches he can flip any time; all live in the settings table, so no database
   change is needed. gradeInRemark puts the letter (A+, B, F) in the Remarks
   column, remarkColumn prints that column at all, sigCm is how wide the digital
   signature picture prints. */
var CT_REMARK_GRADE_KEY = 'ct_remark_grade';
var CT_REMARK_COLUMN_KEY = 'ct_remark_column';
var CT_AUTO_SIGN_KEY = 'ct_auto_sign';
var CT_SIG_SIZE_KEY = 'ct_sig_size';

/* the signature is a wide, short scribble, so its height follows its width */
var CT_SIG_SIZES = [
  { label: 'Small', cm: 2.5 },
  { label: 'Medium', cm: 3.5 },
  { label: 'Large', cm: 4.5 },
  { label: 'Extra large', cm: 6 }
];
var CT_SIG_SIZE_DEFAULT = 3.5;
function ctSigHeightCm(cm) { return Math.round(cm * 0.4 * 100) / 100; }
function ctSigLabel(cm) {
  for (var i = 0; i < CT_SIG_SIZES.length; i++) if (CT_SIG_SIZES[i].cm === cm) return CT_SIG_SIZES[i].label;
  return cm + ' cm';
}
async function sigSizeCm() {
  var v = parseFloat(await settingGet(CT_SIG_SIZE_KEY));
  if (!v || v < 1 || v > 12) return CT_SIG_SIZE_DEFAULT;
  return v;
}
async function saveSigSizeCm(cm) { await settingSet(CT_SIG_SIZE_KEY, String(cm)); }

async function ctSheetOptions() {
  var g = await settingGet(CT_REMARK_GRADE_KEY);
  var c = await settingGet(CT_REMARK_COLUMN_KEY);
  var s = await settingGet(CT_AUTO_SIGN_KEY);
  return { gradeInRemark: g !== 'no', remarkColumn: c !== 'no', autoSign: s !== 'no', sigCm: await sigSizeCm() };
}
async function ctSaveSheetOptions(opts) {
  var pairs = [
    [CT_REMARK_GRADE_KEY, opts.gradeInRemark ? 'yes' : 'no'],
    [CT_REMARK_COLUMN_KEY, opts.remarkColumn ? 'yes' : 'no'],
    [CT_AUTO_SIGN_KEY, opts.autoSign ? 'yes' : 'no']
  ];
  if (opts.sigCm) pairs.push([CT_SIG_SIZE_KEY, String(opts.sigCm)]);
  await settingSetMany(pairs);
}

/* ---- digital signature ----
   One signature picture per teacher, kept in the settings table like the logo.
   The chapter-test marksheet prints it above "Subject Teacher". */
async function teacherSignature(teacherId) {
  return teacherId ? (await settingGet('teacher_sig_' + teacherId)) || '' : '';
}
async function saveTeacherSignature(teacherId, dataUrl) {
  await settingSet('teacher_sig_' + teacherId, dataUrl || '');
}

/* The Remarks text for one score. Below the pass line the grade is always F, so
   with the letter switched off a fail still reads as "Fail". */
function ctRemarkText(pct, passPct, showGrade) {
  var g = gradeFor(pct, gradeRuleNow(), passPct);
  if (g.grade === '-') return '—';
  if (showGrade) return g.grade;
  return g.passed ? 'Pass' : 'Fail';
}

/* Per-student upsert. Existing rows are patched, new ones inserted, and rows for
   students he cleared are removed. A save never rewrites the whole test, so a
   half-typed table can not wipe marks that are already in the database. */
async function saveChapterTestMarks(testId, entries) {
  var all = await allCached('chapter_test_marks', { force: true, reload: true });
  var byStu = {};
  all.forEach(function (m) { if (m.test_id === testId) byStu[m.student_id] = m; });
  var keep = {}, ins = [], upd = [], gone = [];
  (entries || []).forEach(function (e) {
    keep[e.student_id] = 1;
    var obtained = e.absent ? 0 : (Number(e.obtained) || 0);
    var absent = !!e.absent;
    var old = byStu[e.student_id];
    if (!old) { ins.push({ id: newId(), test_id: testId, student_id: e.student_id, obtained: obtained, absent: absent }); return; }
    if ((Number(old.obtained) || 0) === obtained && !!old.absent === absent) return;
    upd.push({ id: old.id, patch: { obtained: obtained, absent: absent } });
  });
  Object.keys(byStu).forEach(function (sid) { if (!keep[sid]) gone.push(byStu[sid].id); });

  for (var i = 0; i < upd.length; i++) await updateRow('chapter_test_marks', upd[i].id, upd[i].patch);
  if (ins.length) await insertMany('chapter_test_marks', ins);
  for (var j = 0; j < gone.length; j++) await deleteRow('chapter_test_marks', gone[j]);
  return { added: ins.length, updated: upd.length, removed: gone.length, saved: ins.length + upd.length };
}

/* Remembered full marks per subject, so the next test in that subject opens with
   the number he used last time. Settings row — no extra database column. */
function ctMemoryOf(raw) {
  try { var m = JSON.parse(raw || '{}'); return (m && typeof m === 'object') ? m : {}; }
  catch (e) { return {}; }
}
async function ctRememberedFull(subjectId) {
  if (!subjectId) return 0;
  return Number(ctMemoryOf(await settingGet(CT_FULL_KEY))[subjectId]) || 0;
}
async function ctRememberFull(subjectId, full) {
  if (!subjectId) return;
  var m = ctMemoryOf(await settingGet(CT_FULL_KEY));
  m[subjectId] = Number(full) || 0;
  await settingSet(CT_FULL_KEY, JSON.stringify(m));
}

/* This student's chapter-test lines, newest test first — used by the profile,
   the WhatsApp message and the CW/HW reports. */
async function chapterTestsForStudent(studentId) {
  var tests = await chapterTestsAll();
  var marks = await chapterTestMarksAll();
  var byId = {};
  tests.forEach(function (t) { byId[t.id] = t; });
  return marks.filter(function (m) { return m.student_id === studentId && byId[m.test_id]; })
    .map(function (m) {
      var t = byId[m.test_id];
      var full = Number(t.full_mark) || 0;
      var obtained = Number(m.obtained) || 0;
      return {
        test: t, mark: m, obtained: obtained, full: full, absent: !!m.absent,
        pct: full > 0 ? obtained / full * 100 : null
      };
    })
    .sort(function (a, b) {
      return String(b.test.date || '').localeCompare(String(a.test.date || '')) ||
        String(ctLabel(b.test)).localeCompare(String(ctLabel(a.test)));
    });
}

/* ---- daily CW/HW log ----
   Per-student upsert for one day, class and subject. Saving used to delete the
   whole day and re-insert only the rows it could see, so a score typed on its own
   was wiped. Now each student's row is patched in place, added when new, and
   removed only when he really cleared every box. */
var DAILY_CWHW_FIELDS = ['lesson', 'response_level', 'cw_status', 'hw_status', 'performance_level', 'observation'];

async function saveDailyCwhw(date, classId, subjectId, entries) {
  var all = await allCached('daily_cwhw', { force: true, reload: true });
  var byStu = {};
  all.forEach(function (r) {
    if (r.date === date && r.class_id === classId && String(r.subject_id || '') === String(subjectId || '')) byStu[r.student_id] = r;
  });
  function sig(row) {
    return DAILY_CWHW_FIELDS.map(function (k) { return String(row[k] == null ? '' : row[k]); }).join('|');
  }
  var keep = {}, ins = [], upd = [], gone = [];
  (entries || []).forEach(function (e) {
    keep[e.student_id] = 1;
    var row = {};
    DAILY_CWHW_FIELDS.forEach(function (k) { row[k] = e[k] == null ? '' : String(e[k]); });
    var old = byStu[e.student_id];
    if (!old) {
      ins.push(Object.assign({ id: newId(), date: date, class_id: classId, subject_id: subjectId || null, student_id: e.student_id }, row));
      return;
    }
    if (sig(old) === sig(row)) return;
    upd.push({ id: old.id, patch: row });
  });
  Object.keys(byStu).forEach(function (sid) { if (!keep[sid]) gone.push(byStu[sid].id); });

  for (var i = 0; i < upd.length; i++) await updateRow('daily_cwhw', upd[i].id, upd[i].patch);
  if (ins.length) await insertMany('daily_cwhw', ins);
  for (var j = 0; j < gone.length; j++) await deleteRow('daily_cwhw', gone[j]);
  return { added: ins.length, updated: upd.length, removed: gone.length, saved: ins.length + upd.length };
}

/* ---- finance totals ---- */
async function financeTotals(month) {
  var led = await allCached('ledger');
  if (month) led = led.filter(function (l) { return String(l.date || '').slice(0, 7) === month; });
  var income = 0, expense = 0;
  led.forEach(function (l) { if (l.kind === 'expense') expense += Number(l.amount) || 0; else income += Number(l.amount) || 0; });
  return { income: income, expense: expense, balance: income - expense, count: led.length };
}

/* ---- attendance summary for a student ---- */
async function attendanceSummary(studentId) {
  var a = (await allCached('attendance')).filter(function (x) { return x.student_id === studentId; });
  var out = { present: 0, absent: 0, late: 0, total: a.length };
  a.forEach(function (x) { if (out[x.status] !== undefined) out[x.status]++; });
  out.rate = a.length ? Math.round((out.present + out.late) / a.length * 100) : 0;
  return out;
}
