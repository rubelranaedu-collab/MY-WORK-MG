/* Smart School — My materials: a Google Drive style tree of his own folders.

   He keeps lesson plans, notes, questions and slides in Drive folders and only
   wants this app to remember where they live. So the screen stores one folder
   link per session + class + subject + kind, in the settings rows under the key
   'my_materials_v1'. Nothing is uploaded and no Drive account is connected: the
   tree only holds links, and opening one goes straight to Drive.

   - screen(key, { title, render }) to register; render(holder, params) fills a
     fresh holder and binds its handlers to that holder, never to document.
   - ES5 only, like the rest of the app.
   - Every piece of his text goes through esc(), and a stored link only becomes
     an href when it starts with http:// or https:// (matSafeHref below, same
     rule as admSafeHref in admin.js), so a hand typed javascript: address can
     never run. */

screen('mymaterials', { title: 'My materials', render: renderMyMaterials });

var MAT_KEY = 'my_materials_v1';
var MAT_KINDS = ['lesson plan', 'notes', 'question', 'ppt', 'other'];
var MAT_KIND_TONE = { 'lesson plan': 'blue', 'notes': 'green', 'question': 'amber', 'ppt': 'gray', 'other': 'gray' };
var MAT_ALL_CLASSES = 'All classes';
var MAT_EVERY_SUBJECT = 'Every subject';

/* ============================ storage ============================ */

/* One id for a new folder link. */
function matNewId() {
  return String(Date.now()) + '-' + Math.floor(Math.random() * 1e6);
}

/* A kind he typed must be one of the five, anything else lands on 'other'. */
function matKindOf(k) {
  var s = String(k || '').trim().toLowerCase();
  for (var i = 0; i < MAT_KINDS.length; i++) if (MAT_KINDS[i] === s) return s;
  return 'other';
}

function matKindIndex(k) {
  var i = MAT_KINDS.indexOf(matKindOf(k));
  return i < 0 ? MAT_KINDS.length : i;
}

/* Keep only the fields this screen writes, and make each of them a string, so a
   half written or old entry can never break the tree. */
function matCleanEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  var name = String(raw.name || '').trim();
  var url = String(raw.url || '').trim();
  if (!name && !url) return null;
  return {
    id: String(raw.id || '') || matNewId(),
    session: String(raw.session || '').trim(),
    cls: String(raw.cls || '').trim() || MAT_ALL_CLASSES,
    subject: String(raw.subject || '').trim(),
    kind: matKindOf(raw.kind),
    name: name,
    url: url
  };
}

/* Read his folder links. An empty or damaged value reads as "nothing saved", so
   the screen never dies on it. */
async function matList() {
  var txt = '';
  try { txt = await settingGet(MAT_KEY); } catch (e) { txt = ''; }
  if (!txt) return [];
  var parsed = null;
  try { parsed = JSON.parse(txt); } catch (e) { return []; }
  if (!parsed || !(Object.prototype.toString.call(parsed) === '[object Array]')) return [];
  var out = [];
  parsed.forEach(function (raw) {
    var item = matCleanEntry(raw);
    if (item) out.push(item);
  });
  return out;
}

async function matSave(list) {
  await settingSet(MAT_KEY, JSON.stringify(list || []));
}

function matFind(list, id) {
  for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i];
  return null;
}

/* ============================ small helpers ============================ */

/* What he can click: only a real http(s) address. */
function matSafeHref(url) {
  var s = String(url || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

/* He pastes either a whole Drive link or just the folder id from the address
   bar. A bare id becomes the Drive folder link; a full link is kept as typed. */
function matNormalizeUrl(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[A-Za-z0-9_-]{20,60}$/.test(s)) return 'https://drive.google.com/drive/folders/' + s;
  return '';
}

/* Bangladesh school year runs July to June. */
function matSchoolYear(d) {
  var y = d.getFullYear();
  return d.getMonth() >= 6 ? String(y) + '-' + String(y + 1) : String(y - 1) + '-' + String(y);
}

/* The session he is in: the year most of his students are saved under, or this
   year's school year when no student carries one. */
function matDefaultSession(L) {
  var counts = {}, best = '', bestN = 0;
  ((L || {}).students || []).forEach(function (s) {
    var v = String((s || {}).session || '').trim();
    if (!v) return;
    counts[v] = (counts[v] || 0) + 1;
    if (counts[v] > bestN) { bestN = counts[v]; best = v; }
  });
  return best || matSchoolYear(new Date());
}

/* Session pick list: the sessions he already saved folders under, plus the
   current one, newest first. */
function matSessionOpts(list, current) {
  var seen = {}, out = [];
  function push(s) {
    s = String(s || '').trim();
    if (!s || seen[s]) return;
    seen[s] = 1;
    out.push({ value: s, label: s });
  }
  push(current);
  (list || []).forEach(function (m) { push(m.session); });
  out.sort(function (a, b) { return String(b.value).localeCompare(String(a.value)); });
  return out;
}

/* Class words for the tree and the form: his own classes first, then any other
   word he has saved, then 'All classes' last. */
function matClassWords(L, rows) {
  var out = [], seen = {};
  function push(w) {
    w = String(w || '').trim();
    if (!w || w === MAT_ALL_CLASSES || seen[w]) return;
    seen[w] = 1;
    out.push(w);
  }
  mineFirst((L || {}).classes || []).forEach(function (c) { push(clsBase(c)); });
  var extra = [];
  (rows || []).forEach(function (m) {
    var w = String(m.cls || '').trim();
    if (w && w !== MAT_ALL_CLASSES && !seen[w]) { seen[w] = 1; extra.push(w); }
  });
  extra.sort(function (a, b) { return String(a).localeCompare(String(b)); });
  return out.concat(extra).concat([MAT_ALL_CLASSES]);
}

/* Class words for the dropdowns, from the classes table only. */
function matClassOpts(L) {
  return matClassWords(L, []).map(function (w) { return { value: w, label: w }; });
}

/* Subject names he uses, doubled names folded away, plus 'Every subject'. */
function matSubjectOpts(L) {
  var seen = {}, names = [];
  ((L || {}).subjects || []).forEach(function (s) {
    var n = String((s || {}).name || '').trim();
    if (!n || seen[n]) return;
    seen[n] = 1;
    names.push(n);
  });
  names.sort(function (a, b) { return String(a).localeCompare(String(b)); });
  var out = [{ value: '', label: MAT_EVERY_SUBJECT }];
  names.forEach(function (n) { out.push({ value: n, label: n }); });
  return out;
}

/* ui.js formHtml() loses the name on a <select>, so readForm() could not read
   it back. This builder keeps names on every control. */
function matFormHtml(fields, data) {
  data = data || {};
  var parts = [];
  fields.forEach(function (f) {
    var v = data[f.name] !== undefined && data[f.name] !== null ? data[f.name] : (f.value !== undefined ? f.value : '');
    var ctl;
    if (f.options) {
      ctl = selectHtml(f.name, f.options, v);
    } else if (f.type === 'textarea') {
      ctl = '<textarea name="' + esc(f.name) + '" rows="3" placeholder="' + esc(f.placeholder || '') + '">' + esc(v) + '</textarea>';
    } else {
      ctl = '<input name="' + esc(f.name) + '" type="' + esc(f.type || 'text') + '" value="' + esc(v) + '"' +
        (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') + '>';
    }
    parts.push('<div class="field"><label>' + esc(f.label) + '</label>' + ctl + '</div>');
  });
  return parts.join('');
}

function matFields(L) {
  var kindOpts = [];
  MAT_KINDS.forEach(function (k) { kindOpts.push({ value: k, label: k }); });
  return [
    { name: 'session', label: 'Session (year) *', type: 'text', placeholder: '2025-2026' },
    { name: 'cls', label: 'Class', options: matClassOpts(L) },
    { name: 'subject', label: 'Subject', options: matSubjectOpts(L) },
    { name: 'kind', label: 'Kind of work', options: kindOpts },
    { name: 'name', label: 'What is it? *', type: 'text', placeholder: 'e.g. Circle chapter sheets' },
    { name: 'url', label: 'Drive folder link or id *', type: 'textarea', placeholder: 'https://drive.google.com/drive/folders/1AbCdEf... or just 1AbCdEf...' }
  ];
}

/* showToast() ships with the students screen only, so here it falls back to the
   same .toast box instead of failing quietly. */
function matNotify(msg, tone) {
  if (typeof showToast === 'function') { showToast(msg, tone); return; }
  var old = document.querySelector('.toast');
  if (old) old.remove();
  var t = el('<div class="toast' + (tone ? ' ' + esc(tone) : '') + '">' + esc(msg) + '</div>');
  document.body.appendChild(t);
  setTimeout(function () { if (t.parentNode) t.remove(); }, 3000);
}

/* ============================ render ============================ */

async function renderMyMaterials(holder, params) {
  params = params || {};
  var L = await lookups();
  var all = await matList();
  var session = String(params.s || '').trim() || matDefaultSession(L);

  var html = page('My materials',
    'Your own folders for lesson plans, notes, questions and slides — straight from Google Drive',
    '<button class="btn" data-act="add">+ Add a folder</button>');

  html += '<p class="muted" style="margin:0 0 10px;font-size:13px">Paste a Drive folder link, or only the id ' +
    'after /folders/ in its address bar. The files stay in your Drive; this page is just your own list of shortcuts.</p>';

  html += filterBar('<label>Session (year)</label>' +
    '<select id="mm-session">' + optionsHtml(matSessionOpts(all, session), session) + '</select>');

  var rows = [];
  all.forEach(function (m) { if (m.session === session) rows.push(m); });

  if (!rows.length) {
    holder.innerHTML = html + emptyState('No folders saved for ' + session + ' yet. Use “Add a folder”.');
    matBind(holder, L, session, all);
    return;
  }

  holder.innerHTML = html + matTreeHtml(L, rows);
  matBind(holder, L, session, all);
}

/* class word -> subject -> one line per folder link */
function matTreeHtml(L, rows) {
  var words = matClassWords(L, rows);
  var parts = ['<div class="mat-tree">'];
  words.forEach(function (word) {
    var mine = [];
    rows.forEach(function (m) { if (m.cls === word) mine.push(m); });
    if (!mine.length) return;
    parts.push('<div class="mat-group"><h3>' + esc(word) + ' ' + chip(String(mine.length), 'gray') + '</h3>');
    matSubjectBlocks(mine).forEach(function (block) {
      parts.push('<div class="mat-kind"><h4>' + esc(block.label) + '</h4>');
      block.rows.forEach(function (m) { parts.push(matItemHtml(m)); });
      parts.push('</div>');
    });
    parts.push('</div>');
  });
  parts.push('</div>');
  return parts.join('');
}

function matSubjectBlocks(rows) {
  var keys = {}, blocks = [];
  rows.forEach(function (m) {
    var s = String(m.subject || '');
    if (!keys[s]) {
      keys[s] = { subject: s, label: s || MAT_EVERY_SUBJECT, rows: [] };
      blocks.push(keys[s]);
    }
    keys[s].rows.push(m);
  });
  blocks.sort(function (a, b) {
    if (!a.subject) return -1;
    if (!b.subject) return 1;
    return String(a.subject).localeCompare(String(b.subject));
  });
  blocks.forEach(function (b) {
    b.rows.sort(function (x, y) {
      return matKindIndex(x.kind) - matKindIndex(y.kind) || String(x.name).localeCompare(String(y.name));
    });
  });
  return blocks;
}

function matItemHtml(m) {
  var href = matSafeHref(m.url);
  var label = m.name || 'Untitled folder';
  var main = href
    ? '<a href="' + esc(href) + '" target="_blank" rel="noopener" title="' + esc(href) + '">' + esc(label) + '</a>'
    : '<span style="flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
      esc(label) + ' <i class="mat-empty">— no web address saved</i></span>';
  var actions = '';
  if (href) actions += '<a class="btn small ghost" href="' + esc(href) + '" target="_blank" rel="noopener">Open</a>';
  actions += '<button class="btn small ghost" data-act="edit" data-id="' + esc(m.id) + '">Edit</button>';
  actions += '<button class="btn small danger" data-act="del" data-id="' + esc(m.id) + '">Delete</button>';
  return '<div class="mat-item">' + main + chip(m.kind, MAT_KIND_TONE[m.kind] || 'gray') +
    '<span class="mat-actions">' + actions + '</span></div>';
}

function matBind(holder, L, session, all) {
  var pick = q('#mm-session', holder);
  if (pick) pick.onchange = function () { go('mymaterials', { s: pick.value }); };

  holder.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t || !holder.contains(t)) return;
    var act = t.dataset.act;
    if (act === 'add') { matFormModal(L, session, null); return; }
    var item = matFind(all, t.dataset.id);
    if (!item) { matNotify('That folder is not in the list any more. Reload the page.', 'warning'); return; }
    if (act === 'edit') { matFormModal(L, session, item); return; }
    if (act === 'del') matDeleteModal(item);
  });
}

/* ============================ add / edit / delete ============================ */

function matFormModal(L, session, item) {
  var fields = matFields(L);
  var data = item
    ? { session: item.session || session, cls: item.cls, subject: item.subject, kind: item.kind, name: item.name, url: item.url }
    : { session: session, subject: '', name: '', url: '' };

  modal(item ? 'Edit folder' : 'Add a folder', matFormHtml(fields, data), async function (bg) {
    var v = readForm(bg, fields);
    if (!v.session) throw new Error('Give the session year, like 2025-2026.');
    if (!v.name) throw new Error('Give this folder a name, so you know what is inside it.');
    var url = matNormalizeUrl(v.url);
    if (!url) throw new Error('That is neither a link nor a folder id. Paste the whole Drive link, or only the id after /folders/.');
    var entry = {
      id: item ? item.id : matNewId(),
      session: v.session,
      cls: v.cls || MAT_ALL_CLASSES,
      subject: v.subject || '',
      kind: matKindOf(v.kind),
      name: v.name,
      url: url
    };
    var list = await matList();
    var changed = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === entry.id) { list[i] = entry; changed = true; }
    }
    if (!changed) list.push(entry);
    await matSave(list);
    matNotify('Saved.', 'success');
  }, item ? 'Save changes' : 'Save folder');
}

function matDeleteModal(item) {
  confirmBox('Remove “' + (item.name || 'this folder') + '” from My materials? The folder stays in your Drive.', async function () {
    var list = await matList();
    var keep = [];
    list.forEach(function (m) { if (m.id !== item.id) keep.push(m); });
    if (keep.length === list.length) throw new Error('That folder is not in the list any more.');
    await matSave(keep);
    matNotify('Removed.', 'success');
  });
}
