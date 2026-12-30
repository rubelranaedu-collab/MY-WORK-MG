/* Smart School — Daily tasks module ("what work I did in school" + to-dos),
   plus the Notice board. Owns the tasks table: { id, date 'yyyy-mm-dd', title,
   kind 'task'|'note'|'weekly'|'notice', done bool, detail }. Notices are tasks
   with kind 'notice': done=false means live on the board, done=true means
   archived, "Pin to top" sets date to today so it sorts first. Pattern follows
   js/screens/overview.js: register with screen(key, {title, render}), read via
   allCached + filters, write via insertRow / updateRow / deleteRow, render only
   with ui.js helpers. */

screen('tasks', { title: 'Daily tasks', render: renderTasks });
screen('notices', { title: 'Notice board', render: renderNotices });

/* ---- module-local state (kept here so re-renders preserve it) ---- */
var TASKS_STATE = { date: ymd(), tab: 'all', handlersReady: false };

var TASK_KINDS = [
  { value: 'task', label: 'Task' },
  { value: 'note', label: 'Note' },
  { value: 'weekly', label: 'Weekly' }
];
var KIND_TONE = { task: 'blue', note: 'amber', weekly: 'green' };

function taskKindLabel(k) {
  var o = TASK_KINDS.filter(function (x) { return x.value === k; })[0];
  return o ? o.label : (k || '?');
}

/* Monday-start week range containing dateStr (yyyy-mm-dd strings, TZ-safe) */
function weekRangeFor(dateStr) {
  var p = String(dateStr || ymd()).split('-');
  var d = new Date(+p[0], +p[1] - 1, +p[2]);
  var wd = d.getDay();                       // 0=Sun..6=Sat
  var back = (wd + 6) % 7;                  // days since Monday
  d.setDate(d.getDate() - back);
  var mon = ymd(d);
  var sun = new Date(d); sun.setDate(sun.getDate() + 6);
  return { from: mon, to: ymd(sun) };
}

function isSameWeek(dateStr, refStr) {
  if (!dateStr) return false;
  var w = weekRangeFor(refStr);
  return dateStr >= w.from && dateStr <= w.to;
}

/* ---- row + modal builders ---- */
function taskRowHtml(t) {
  var done = !!t.done;
  return '<tr>' +
    '<td><input type="checkbox" data-done="' + esc(t.id) + '"' + (done ? ' checked' : '') + '></td>' +
    '<td><span' + (done ? ' style="text-decoration:line-through;opacity:.6"' : '') + '>' + esc(t.title) + '</span></td>' +
    '<td>' + chip(taskKindLabel(t.kind), KIND_TONE[t.kind] || 'gray') + '</td>' +
    '<td><div class="muted" style="font-size:12px">' + esc(t.detail || '') + '</div></td>' +
    '<td><div class="chip-row">' +
    '<button class="btn small ghost" data-edit="' + esc(t.id) + '">Edit</button>' +
    '<button class="btn small ghost" data-del="' + esc(t.id) + '">Delete</button>' +
    '</div></td>' +
    '</tr>';
}

function taskTableHtml(rows) {
  var body = rows.map(taskRowHtml).join('');
  return '<div class="tablewrap"><table class="table">' +
    '<tr><th></th><th>Title</th><th>Kind</th><th>Detail</th><th></th></tr>' +
    '<tbody>' + body + '</tbody></table></div>';
}

function taskModalFields() {
  return [
    { name: 'kind', label: 'Kind', options: TASK_KINDS },
    { name: 'title', label: 'Title', type: 'text' },
    { name: 'date', label: 'Date', type: 'date' },
    { name: 'detail', label: 'Detail', type: 'textarea' }
  ];
}

/* ui.js formHtml renders option-fields via selectHtml(null, ...), which yields
   <select name="null"> — so readForm cannot key it by 'kind'. Grab the only
   <select> in the modal directly. */
function readTaskKind(root) {
  var s = q('select', root);
  return s ? s.value : 'task';
}

function openTaskAddModal() {
  var fields = taskModalFields();
  modal('New item', formHtml(fields, { kind: 'task', date: TASKS_STATE.date || ymd() }), async function (bg) {
    var v = readForm(bg, fields);
    var kind = readTaskKind(bg);              // formHtml selects have no name=; read via kind attribute
    if (!v.title) throw new Error('Title is required.');
    if (!v.date) throw new Error('Date is required.');
    await insertRow('tasks', { date: v.date, title: v.title, kind: kind, detail: v.detail, done: false });
    TASKS_STATE.date = v.date;               // jump the view to where the item was filed
  }, 'Add');
}

function openTaskEditModal(row) {
  var fields = taskModalFields();
  modal('Edit item', formHtml(fields, Object.assign({}, row, { kind: row.kind || 'task' })), async function (bg) {
    var v = readForm(bg, fields);
    var kind = readTaskKind(bg);
    if (!v.title) throw new Error('Title is required.');
    if (!v.date) throw new Error('Date is required.');
    await updateRow('tasks', row.id, { date: v.date, title: v.title, kind: kind, detail: v.detail });
    if (String(v.date) !== TASKS_STATE.date) TASKS_STATE.date = v.date;
  }, 'Save');
}

/* ---- screen render ---- */
async function renderTasks(holder, params) {
  params = params || {};
  if (params.date) TASKS_STATE.date = params.date;
  if (params.tab && ['all', 'task', 'note', 'weekly'].indexOf(params.tab) >= 0) TASKS_STATE.tab = params.tab;

  bindTaskHandlersOnce();
  ntBindNoticeHandlersOnce();

  var date = TASKS_STATE.date || ymd();
  var tab = TASKS_STATE.tab || 'all';

  var tasks = await allCached('tasks');
  var dayEntries = tasks.filter(function (t) { return t.date === date && t.kind !== 'notice'; });
  var doneCount = dayEntries.filter(function (t) { return t.done; }).length;
  var openCount = dayEntries.length - doneCount;
  var weeklyWeek = tasks.filter(function (t) {
    return (t.kind || 'task') === 'weekly' && isSameWeek(t.date, date);
  });

  var html = page('Daily tasks', date + ' · ' + dayName(date),
    '<button class="btn" data-newtask>+ Add</button>' +
    '<button class="btn ghost" data-ntadd>+ Notice</button>' +
    '<button class="btn ghost" data-gonotices>Notice board</button>');

  html += '<div class="stats">' +
    statTile(dayEntries.length, 'Items on ' + date, 'blue') +
    statTile(doneCount, 'Done today', 'green') +
    statTile(openCount, 'Still open', openCount ? 'amber' : 'gray') +
    statTile(weeklyWeek.length, 'Weekly this week', '') +
    '</div>';

  html += filterBar(
    '<label style="margin-right:8px">Date</label>' +
    '<input type="date" id="task-date" value="' + esc(date) + '">' +
    tabsHtml([
      { key: 'all', label: 'All' },
      { key: 'task', label: 'Tasks' },
      { key: 'note', label: 'Notes' },
      { key: 'weekly', label: 'Weekly' }
    ], tab));

  if (tab === 'weekly') {
    html += card('Weekly · week of ' + weekRangeFor(date).from, weeklyPanelHtml(weeklyWeek, date));
  } else {
    html += card('Day view · ' + date, dayPanelHtml(dayEntries, tab));
    if (tab === 'all') {
      html += card('Weekly · week of ' + weekRangeFor(date).from, weeklyPanelHtml(weeklyWeek, date));
    }
  }

  holder.innerHTML = html;
}

/* Day entries grouped by kind (tasks block, then notes block). */
function dayPanelHtml(dayEntries, tab) {
  var shown = dayEntries.filter(function (t) {
    var k = t.kind || 'task';
    if (tab === 'all') return k !== 'weekly';       // weekly has its own section/tab
    return k === tab;
  });
  if (!shown.length) {
    if (tab === 'all') {
      return emptyState('Nothing logged for ' + (TASKS_STATE.date || ymd()) + '. Press “+ Add” to record what you did today — a task, a note, or a weekly to-do.');
    }
    return emptyState('No ' + taskKindLabel(tab).toLowerCase() + ' items on ' + (TASKS_STATE.date || ymd()) + '. Switch to “All” or pick another date.');
  }
  var out = '';
  var groups = [
    { kind: 'task', label: 'Tasks' },
    { kind: 'note', label: 'Notes' }
  ];
  if (tab !== 'all') groups = [{ kind: tab, label: taskKindLabel(tab) }];
  groups.forEach(function (g) {
    var rows = shown.filter(function (t) { return (t.kind || 'task') === g.kind; });
    if (!rows.length) return;
    out += '<h3 style="margin:10px 0 4px;font-size:14px">' + esc(g.label) +
      ' (' + rows.filter(function (r) { return r.done; }).length + '/' + rows.length + ' done)</h3>' +
      taskTableHtml(rows);
  });
  return out;
}

/* Weekly items belonging to the week that contains the selected date. */
function weeklyPanelHtml(weeklyWeek, date) {
  if (!weeklyWeek.length) {
    return emptyState('No weekly to-dos for the week of ' + weekRangeFor(date).from + ' to ' + weekRangeFor(date).to + '. Add one with “+ Add” and pick kind “Weekly”.');
  }
  return '<p class="muted" style="font-size:12px;margin:0 0 8px">Week ' +
    esc(weekRangeFor(date).from) + ' → ' + esc(weekRangeFor(date).to) +
    ' (' + esc(dayName(date)) + ' selected). Ticking a box marks the item done for this week.</p>' +
    taskTableHtml(weeklyWeek);
}

/* ---- delegated events (bound once; #screen survives re-renders) ---- */
function bindTaskHandlersOnce() {
  if (TASKS_STATE.handlersReady) return;
  TASKS_STATE.handlersReady = true;
  var refetch = function (id) {
    return allCached('tasks').then(function (rows) {
      return rows.filter(function (x) { return x.id === id; })[0] || null;
    });
  };

  on('click', '[data-newtask]', function () { openTaskAddModal(); });

  on('click', '[data-done]', async function (e, t) {
    var row = await refetch(t.dataset.done);
    if (!row) return render('tasks');
    await updateRow('tasks', row.id, { done: !row.done });
    return render('tasks');
  });

  on('click', '[data-edit]', async function (e, t) {
    var row = await refetch(t.dataset.edit);
    if (row) openTaskEditModal(row);
  });

  on('click', '[data-del]', async function (e, t) {
    var row = await refetch(t.dataset.del);
    if (!row) return render('tasks');
    confirmBox('Delete "' + row.title + '"?', async function () {
      await deleteRow('tasks', row.id);
    });
  });

  on('change', '#task-date', function (e, t) {
    if (t.value) TASKS_STATE.date = t.value;
    return render('tasks');
  });

  on('click', '[data-tab]', function (e, t) {
    TASKS_STATE.tab = t.dataset.tab || 'all';
    return render('tasks');
  });
}

/* ======================================================================
   Notice board — tasks with kind 'notice'.
   Live on the board: done=false. Archived: done=true. Pin to top: date=ymd().
   All private helpers are nt-prefixed so they can never collide with globals
   from other screen modules. */

var ntNoticeState = { handlersReady: false };

/* Newest date first (yyyy-mm-dd strings compare cleanly). */
function ntSortNewest(rows) {
  return rows.slice().sort(function (a, b) {
    return String(b.date || '').localeCompare(String(a.date || ''));
  });
}

function ntParseMeta(raw) {
  var s = String(raw || '');
  var out = { tag: '', deadline: '', body: s };
  var m = s.match(/^\[NT:([^\]]*)\]\n?([\s\S]*)$/);
  if (m) {
    m[1].split('|').forEach(function (part) {
      var kv = part.split('=');
      if (kv[0] === 'tag') out.tag = kv[1] || '';
      if (kv[0] === 'dl') out.deadline = kv[1] || '';
    });
    out.body = m[2] || '';
  }
  return out;
}
function ntPackMeta(tag, deadline, body) {
  var parts = [];
  if (tag) parts.push('tag=' + tag);
  if (deadline) parts.push('dl=' + deadline);
  return (parts.length ? '[NT:' + parts.join('|') + ']\n' : '') + String(body || '');
}
function ntFormatBody(raw) {
  var clean = ntParseMeta(raw).body;
  var safe = esc(clean);
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/==([^=]+)==/g, '<mark style="background:#fef08a;padding:0 3px;border-radius:3px">$1</mark>');
  return safe.replace(/\n/g, '<br>');
}

function ntOpenNoticeModal(row) {
  var meta = row ? ntParseMeta(row.detail) : { tag: '', deadline: '', body: '' };
  var bodyHtml = '<div class="field"><label>Headline *</label><input name="nt-title" type="text" value="' + esc(row ? row.title : '') + '"></div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">' +
      '<div class="field"><label>Date</label><input name="nt-date" type="date" value="' + esc(row ? (row.date || ymd()) : ymd()) + '"></div>' +
      '<div class="field"><label>Deadline (auto-archive after)</label><input name="nt-dl" type="date" value="' + esc(meta.deadline || '') + '"></div>' +
      '<div class="field"><label>Tag</label>' + selectHtml('nt-tag', [
        { value: '', label: 'Normal' },
        { value: 'urgent', label: 'Urgent' },
        { value: 'guardian', label: 'Guardian Only' }
      ], meta.tag || '') + '</div>' +
    '</div>' +
    '<div class="field"><label>Body</label>' +
      '<div class="chip-row" style="margin-bottom:6px">' +
        '<button type="button" class="btn small ghost" id="nt-btn-b"><b>B</b> Bold</button>' +
        '<button type="button" class="btn small ghost" id="nt-btn-ub">Unbold</button>' +
        '<button type="button" class="btn small ghost" id="nt-btn-hl" style="background:#fef08a">Highlight</button>' +
      '</div>' +
      '<textarea id="nt-body-ta" name="nt-detail" rows="6">' + esc(meta.body) + '</textarea>' +
    '</div>';

  var bg = modal(row ? 'Edit notice' : 'New notice', bodyHtml, async function (b) {
    var title = q('[name="nt-title"]', b).value.trim();
    if (!title) throw new Error('Please enter a headline.');
    var date = q('[name="nt-date"]', b).value || ymd();
    var dl = q('[name="nt-dl"]', b).value || '';
    var tag = q('[name="nt-tag"]', b).value || '';
    var detail = ntPackMeta(tag, dl, q('[name="nt-detail"]', b).value);
    if (row) {
      await updateRow('tasks', row.id, { title: title, date: date, detail: detail });
    } else {
      await insertRow('tasks', { date: date, title: title, kind: 'notice', detail: detail, done: false });
    }
  }, row ? 'Save' : 'Add');

  function wrapSel(prefix, suffix) {
    var ta = q('#nt-body-ta', bg);
    if (!ta) return;
    var s = ta.selectionStart, e = ta.selectionEnd, val = ta.value;
    var sel = val.slice(s, e) || 'text';
    ta.value = val.slice(0, s) + prefix + sel + suffix + val.slice(e);
    ta.focus();
  }
  q('#nt-btn-b', bg).onclick = function () { wrapSel('**', '**'); };
  q('#nt-btn-hl', bg).onclick = function () { wrapSel('==', '=='); };
  q('#nt-btn-ub', bg).onclick = function () {
    var ta = q('#nt-body-ta', bg);
    if (!ta) return;
    var s = ta.selectionStart, e = ta.selectionEnd, val = ta.value;
    if (s === e) { ta.value = val.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/==([^=]+)==/g, '$1'); return; }
    var sel = val.slice(s, e).replace(/\*\*([^*]+)\*\*/g, '$1').replace(/==([^=]+)==/g, '$1');
    ta.value = val.slice(0, s) + sel + val.slice(e);
  };
}

function ntNoticeRowHtml(n, archived, isLatest) {
  var d = n.date || '';
  var meta = ntParseMeta(n.detail);
  var borderCol = archived ? '#cbd5e1' : (meta.tag === 'urgent' ? '#dc2626' : (meta.tag === 'guardian' ? '#2563eb' : '#0e6f4a'));
  var badges = (isLatest && !archived ? chip('Latest', 'green') + ' ' : '') +
    (meta.tag === 'urgent' ? chip('Urgent', 'red') + ' ' : '') +
    (meta.tag === 'guardian' ? chip('Guardian Only', 'blue') + ' ' : '') +
    (meta.deadline ? chip('Deadline: ' + meta.deadline, meta.deadline < ymd() ? 'red' : 'amber') + ' ' : '') +
    (archived ? chip('Archived', 'gray') : '');
  return '<div class="list-row" style="display:block;border-left:4px solid ' + borderCol + ';padding:10px 12px;margin-bottom:8px;background:#fff;border-radius:6px;border-top:1px solid var(--line);border-right:1px solid var(--line);border-bottom:1px solid var(--line)">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">' +
      '<b style="font-size:14.5px">' + esc(n.title) + '</b>' +
      '<span class="chip-row">' + badges + '</span>' +
    '</div>' +
    '<div class="muted" style="font-size:12px;margin-top:2px">' + esc(d ? dayName(d) + ' · ' + d : 'No date') + '</div>' +
    (meta.body ? '<div style="margin-top:6px;line-height:1.55">' + ntFormatBody(n.detail) + '</div>' : '') +
    '<div class="chip-row" style="margin-top:8px">' +
    '<button class="btn small ghost" data-ntedit="' + esc(n.id) + '">Edit</button>' +
    (archived
      ? '<button class="btn small ghost" data-ntrestore="' + esc(n.id) + '">Restore</button>' +
        '<button class="btn small ghost" data-ntdel="' + esc(n.id) + '">Delete forever</button>'
      : '<button class="btn small ghost" data-ntpin="' + esc(n.id) + '">Pin to top</button>' +
        '<button class="btn small ghost" data-ntarchive="' + esc(n.id) + '">Archive</button>') +
    '</div></div>';
}

/* ---- screen render ---- */
async function renderNotices(holder) {
  ntBindNoticeHandlersOnce();

  var today = ymd();
  var tasks = await allCached('tasks');
  var notices = tasks.filter(function (t) { return t.kind === 'notice'; });
  function isExpired(t) {
    var dl = ntParseMeta(t.detail).deadline;
    return !!dl && dl < today;
  }
  var live = ntSortNewest(notices.filter(function (t) { return !t.done && !isExpired(t); }));
  var archived = ntSortNewest(notices.filter(function (t) { return !!t.done || isExpired(t); }));

  var html = page('Notice board', today + ' · ' + dayName(today),
    '<button class="btn" data-ntadd>+ New notice</button>');

  html += card('On the board (' + live.length + ')',
    live.length
      ? live.map(function (n, idx) { return ntNoticeRowHtml(n, false, idx === 0); }).join('')
      : emptyState('The board is empty. Press “+ New notice” to put your first notice up.'));

  if (archived.length) {
    html += '<details class="card" style="margin-top:14px"><summary style="cursor:pointer"><b>Archived (' + archived.length + ')</b></summary>' +
      '<div class="card-body">' +
      archived.map(function (n) { return ntNoticeRowHtml(n, true); }).join('') +
      '</div></details>';
  }

  holder.innerHTML = html;
}

/* Reusable loader for the home page: newest live notices, never throws. */
async function latestNotices(limit) {
  limit = (typeof limit === 'number' && limit > 0) ? limit : 5;
  try {
    var today = ymd();
    var rows = await allCached('tasks');
    return ntSortNewest(rows.filter(function (t) {
      var dl = ntParseMeta(t.detail).deadline;
      return t.kind === 'notice' && !t.done && (!dl || dl >= today);
    })).slice(0, limit).map(function (t) {
      return { id: t.id, title: t.title, detail: t.detail || '', date: t.date || '' };
    });
  } catch (e) {
    return [];
  }
}

/* ---- delegated events (bound once; #screen survives re-renders) ---- */
function ntBindNoticeHandlersOnce() {
  if (ntNoticeState.handlersReady) return;
  ntNoticeState.handlersReady = true;

  var findNotice = function (id) {
    return allCached('tasks').then(function (rows) {
      return rows.filter(function (x) { return x.id === id && x.kind === 'notice'; })[0] || null;
    });
  };

  on('click', '[data-ntadd]', function () { ntOpenNoticeModal(null); });

  on('click', '[data-ntedit]', async function (e, t) {
    var row = await findNotice(t.dataset.ntedit);
    if (row) ntOpenNoticeModal(row);
  });

  on('click', '[data-ntpin]', function (e, t) {
    var id = t.dataset.ntpin;
    guard(async function () {
      await updateRow('tasks', id, { date: ymd() });
      await render('notices');
    });
  });

  on('click', '[data-ntarchive]', function (e, t) {
    var id = t.dataset.ntarchive;
    guard(async function () {
      await updateRow('tasks', id, { done: true });
      await render('notices');
    });
  });

  on('click', '[data-ntrestore]', function (e, t) {
    var id = t.dataset.ntrestore;
    guard(async function () {
      await updateRow('tasks', id, { done: false });
      await render('notices');
    });
  });

  on('click', '[data-ntdel]', function (e, t) {
    var id = t.dataset.ntdel;
    confirmBox('Delete this notice for good?', async function () {
      await deleteRow('tasks', id);
    });
  });

  on('click', '[data-gonotices]', function () { go('notices'); });
}

/* Registered screen keys in this file: tasks, notices */
