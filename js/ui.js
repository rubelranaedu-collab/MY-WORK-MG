/* Smart School — shared UI helpers (no framework, just functions) */

function el(html) {
  var d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild;
}
function esc(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function q(sel, root) { return (root || document).querySelector(sel); }
function qa(sel, root) { return [].slice.call((root || document).querySelectorAll(sel)); }
function on(ev, sel, fn) {
  q('#screen').addEventListener(ev, function (e) {
    var t = e.target.closest(sel);
    if (t && q('#screen').contains(t)) fn(e, t);
  });
}

/* go('results', {exam:'id'}) -> #results/exam/id or navigate to HTML file */
function go(route, params) {
  /* Check if route belongs to a different HTML file */
  if (HTML_FILES && HTML_FILES[route]) {
    var targetFile = HTML_FILES[route];
    var currentFile = location.pathname.split('/').pop() || 'index.html';
    if (targetFile !== currentFile) {
      /* Navigate to different HTML file with hash */
      var h = '#' + route;
      if (params) Object.keys(params).forEach(function (k) {
        if (params[k] != null && params[k] !== '') h += '/' + k + '/' + params[k];
      });
      location.href = targetFile + h;
      return;
    }
  }
  /* Same file - use hash routing */
  var h = '#' + route;
  if (params) Object.keys(params).forEach(function (k) {
    if (params[k] != null && params[k] !== '') h += '/' + k + '/' + params[k];
  });
  if (location.hash === h) render(); else location.hash = h;
}

function currentRoute() {
  var parts = (location.hash || '#dashboard').slice(1).split('/').filter(function (s) { return s !== ''; });
  var route = parts[0] || 'dashboard';
  /* A route that lives in another HTML file must stay as-is so render() can load
     that file; only truly unknown routes (or ones for this file) fall back. */
  if (!SCREENS[route] && !(typeof HTML_FILES !== 'undefined' && HTML_FILES[route] &&
      HTML_FILES[route] !== (location.pathname.split('/').pop() || 'index.html'))) {
    route = 'dashboard';
  }
  var params = {};
  for (var i = 1; i + 1 < parts.length; i += 2) params[parts[i]] = parts[i + 1];
  return { route: route, params: params };
}

function setBusy(on_) {
  var b = q('#busy');
  if (b) b.style.display = on_ ? '' : 'none';
}

/* every screen wrapper: shows a red box instead of dying silently */
async function guard(fn) {
  setBusy(true);
  try {
    await fn();
  } catch (e) {
    var box = el('<div class="errorbox"><b>Something went wrong</b><br>' + esc(e && e.message || e) + '</div>');
    var old = q('#screen .errorbox'); if (old) old.remove();
    q('#screen').prepend(box);
  } finally {
    setBusy(false);
  }
}

/* every control gets id = name, because screens look controls up with q('#name') */
function selectHtml(name, options, value, label) {
  var h = (label ? '<label>' + esc(label) + '</label>' : '') + '<select' + (name ? ' id="' + esc(name) + '"' : '') + ' name="' + esc(name) + '">';
  options.forEach(function (o) {
    var v = typeof o === 'string' ? o : o.value;
    var t = typeof o === 'string' ? o : o.label;
    h += '<option value="' + esc(v) + '"' + (String(v) === String(value || '') ? ' selected' : '') + '>' + esc(t) + '</option>';
  });
  return h + '</select>';
}

function modal(title, bodyHtml, onSave, saveLabel) {
  var bg = el('<div class="modal-bg"><div class="modal"><h3>' + esc(title) + '</h3>' +
    '<div class="modal-body">' + bodyHtml + '</div>' +
    '<div class="modal-actions"><button class="btn ghost" data-x>Cancel</button>' +
    '<button class="btn" data-save>' + esc(saveLabel || 'Save') + '</button></div></div></div>');
  document.body.appendChild(bg);
  q('[data-x]', bg).onclick = function () { bg.remove(); };
  bg.onclick = function (e) { if (e.target === bg) bg.remove(); };
  q('[data-save]', bg).onclick = async function () {
    var btn = this;
    btn.disabled = true; btn.textContent = 'Saving...';
    try {
      await onSave(bg);
      bg.remove();
      render(q('#screen').dataset.route || 'dashboard');
    } catch (e) {
      btn.disabled = false; btn.textContent = saveLabel || 'Save';
      var old = q('.modal .errorbox'); if (old) old.remove();
      q('.modal-body', bg).prepend(el('<div class="errorbox">' + esc(e && e.message || e) + '</div>'));
    }
  };
  return bg;
}

function confirmBox(msg, onYes) {
  modal('Please confirm', '<p>' + esc(msg) + '</p>', async function (bg) { await onYes(); }, 'Yes, do it');
}

/* one-line feedback that never blocks the screen — every HTML file loads ui.js,
   so any screen can call it */
function showToast(msg, type) {
  var existing = document.querySelector('.toast');
  if (existing) existing.remove();
  var t = document.createElement('div');
  t.className = 'toast' + (type ? ' ' + type : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(function () { if (t.parentNode) t.remove(); }, 3000);
}

function formHtml(fields, data) {
  data = data || {};
  return fields.map(function (f) {
    var v = data[f.name] !== undefined && data[f.name] !== null ? data[f.name] : (f.default !== undefined ? f.default : '');
    var inner;
    if (f.options) {
      inner = f.options.length ? selectHtml(f.name, f.options, v, f.label) : (f.label ? '<label>' + esc(f.label) + '</label>' : '');
    } else if (f.type === 'textarea') {
      inner = '<label>' + esc(f.label) + '</label><textarea id="' + esc(f.name) + '" name="' + esc(f.name) + '" rows="3">' + esc(v) + '</textarea>';
    } else {
      inner = '<label>' + esc(f.label) + '</label><input id="' + esc(f.name) + '" name="' + esc(f.name) + '" type="' + (f.type || 'text') + '" value="' + esc(v) + '"' + (f.step ? ' step="' + f.step + '"' : '') + '>';
    }
    return '<div class="field">' + inner + '</div>';
  }).join('');
}
function readForm(root, fields) {
  var out = {};
  fields.forEach(function (f) {
    var inp = q('[name="' + f.name + '"]', root);
    if (!inp) return;
    var v = inp.value.trim();
    out[f.name] = f.number ? (v === '' ? null : Number(v)) : v;
  });
  return out;
}

/* A print window is `about:blank`, so every asset it needs must carry an absolute
   url. The hash has to go first: a route hash holds slashes
   (#chapters/tab/…), and cutting at the last '/' inside it points nowhere — that
   is why printed sheets lost their logo and their stylesheet. */
function appBaseUrl() {
  return String(location.href).split('#')[0].split('?')[0].replace(/[^/]*$/, '');
}

/* the school crest for a print window: his uploaded logo when there is one, else
   the packaged file */
async function printLogoSrc() {
  var logo = '';
  try { logo = await getLogo(); } catch (e) { logo = ''; }
  if (logo) return logo;
  return appBaseUrl() + 'assets/school-logo.png';
}

/* print header logo: school crest on the left only, exact shape, max 2cm×2cm */
function reportLogos() {
  var crest = window.__schoolLogo || (appBaseUrl() + 'assets/school-logo.png');
  return '<img src="' + esc(crest) + '" alt="">';
}

/* Print only once the pictures are really there — a 400 ms guess printed the
   sheet before the crest had loaded, so the paper came out without a logo. */
function printWindowRun(w, fallbackMs) {
  var done = false;
  function run() {
    if (done) return;
    done = true;
    try { w.focus(); w.print(); } catch (e) { /* he closed the window */ }
  }
  var imgs = w.document.images || [], waiting = 0;
  for (var i = 0; i < imgs.length; i++) {
    if (imgs[i].complete) continue;
    waiting++;
    imgs[i].onload = imgs[i].onerror = function () { waiting--; if (waiting <= 0) run(); };
  }
  setTimeout(run, fallbackMs || 1500);
}

function printArea(node) {
  var base = appBaseUrl();
  var css = '<link rel="stylesheet" href="' + base + 'style.css">' +
    '<link rel="stylesheet" href="' + base + 'css/routine.css">';
  var w = window.open('', '_blank');
  w.document.write('<html><head><title>Print</title>' + css + '<' + 'style>body{background:#fff}@page{size:landscape;margin:10mm}</style></head><body>' + node.outerHTML + '</body></html>');
  w.document.close();
  printWindowRun(w, 1200);
}

/* ---- shared building blocks (used by every screen module) ---- */

/* page header with title, subtitle, and right-aligned action buttons */
function page(title, subtitle, actionsHtml) {
  return '<div class="page-head"><div><h1>' + esc(title) + '</h1>' +
    (subtitle ? '<p class="sub">' + esc(subtitle) + '</p>' : '') + '</div>' +
    (actionsHtml ? '<div class="page-actions">' + actionsHtml + '</div>' : '') + '</div>';
}

/* small coloured pill */
function chip(label, tone) {
  return '<span class="chip' + (tone ? ' ' + tone : '') + '">' + esc(label) + '</span>';
}

/* stat tile for dashboards; pass a route to make it a one-click jump */
function statTile(value, label, tone, route) {
  return '<div class="stat' + (tone ? ' ' + tone : '') + '"' + (route ? ' data-go="' + esc(route) + '" style="cursor:pointer"' : '') + '><b>' + esc(value) + '</b><span>' + esc(label) + '</span></div>';
}

/* table: cols = [{label, key, render(row)}], rows = array */
function tableHtml(cols, rows, opts) {
  opts = opts || {};
  if (!rows.length) return emptyState(opts.empty || 'Nothing here yet.');
  var head = '<tr>' + cols.map(function (c) { return '<th' + (c.align === 'right' ? ' class="r"' : '') + '>' + esc(c.label) + '</th>'; }).join('') + '</tr>';
  var body = rows.map(function (r, i) {
    return '<tr' + (opts.rowAttrs ? ' ' + opts.rowAttrs(r, i) : '') + '>' + cols.map(function (c) {
      var v = c.render ? c.render(r, i) : esc(r[c.key]);
      return '<td' + (c.align === 'right' ? ' class="r"' : '') + '>' + v + '</td>';
    }).join('') + '</tr>';
  }).join('');
  return '<div class="tablewrap"><table class="table">' + head + '<tbody>' + body + '</tbody></table></div>';
}

function emptyState(msg) {
  return '<div class="empty">' + esc(msg) + '</div>';
}

/* tab bar: tabs = [{key,label}], active key */
function tabsHtml(tabs, active) {
  return '<div class="tabs">' + tabs.map(function (t) {
    return '<button class="tab' + (t.key === active ? ' active' : '') + '" data-tab="' + esc(t.key) + '">' + esc(t.label) + '</button>';
  }).join('') + '</div>';
}

/* filter bar wrapper for select/input controls */
function filterBar(innerHtml) {
  return '<div class="filterbar">' + innerHtml + '</div>';
}

/* <option> markup from [{value, label}], honouring the selected value */
function optionsHtml(options, value) {
  return (options || []).map(function (o) {
    return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(value || '') ? ' selected' : '') + '>' + esc(o.label) + '</option>';
  }).join('');
}

/* Typeset maths inside a node. MathJax is loaded from a CDN (js/math.js); when it
   is not there the text simply stays as he typed it, so this must never throw. */
function typesetMath(root) {
  if (!root) return;
  try {
    if (window.MathJax && window.MathJax.typesetPromise) window.MathJax.typesetPromise([root]);
  } catch (e) { /* maths stays as written */ }
}

/* a titled card section */
function card(title, innerHtml, cls) {
  return '<section class="card' + (cls ? ' ' + cls : '') + '">' +
    (title ? '<h2>' + esc(title) + '</h2>' : '') + '<div class="card-body">' + innerHtml + '</div></section>';
}

/* "My classes / All classes" switch for teacher screens; scope is remembered in
   localStorage, not the URL, so wiring it re-renders the current screen. */
function scopeToggleHtml(note) {
  var all = getScope() === 'all';
  return '<span class="scope-switch">' +
    '<button class="seg' + (all ? '' : ' on') + '" data-scope="mine">My classes</button>' +
    '<button class="seg' + (all ? ' on' : '') + '" data-scope="all">All classes</button>' +
    '</span>' + (note ? '<span class="scope-note">' + esc(note) + '</span>' : '');
}
function wireScopeToggle(holder) {
  qa('[data-scope]', holder).forEach(function (b) {
    b.onclick = function () {
      if (b.dataset.scope === getScope()) return;
      setScope(b.dataset.scope);
      render();
    };
  });
}

/* Class then Section selects. Both carry a class filter value (a classes-row id,
   or 'all|EIGHT'), so a screen keeps dealing with one value. opts.single = the
   screen can only work on one section at a time (attendance, entry forms). */
function clsSectionFilterHtml(classes, value, opts) {
  opts = opts || {};
  var groups = clsBaseGroups(classes || []);
  if (!groups.length) return '';
  var wanted = String(value || '');
  var g = groups.filter(function (x) {
    return wanted === CLS_ALL + x.base || x.base === wanted.slice(CLS_ALL.length) ||
      x.rows.some(function (r) { return r.id === wanted; });
  })[0] || groups[0];
  var row = g.rows.filter(function (r) { return r.id === wanted; })[0] || g.rows[0];
  var secValue = opts.single ? row.id : (g.rows.some(function (r) { return r.id === wanted; }) ? wanted : CLS_ALL + g.base);
  var none = !!opts.withAll && !wanted;

  var clsOpts = (opts.withAll
    ? [{ value: '', label: opts.allLabel || (getScope() === 'all' ? 'All classes' : 'All my classes'), on: none }]
    : []
  ).concat(groups.map(function (x) {
    return { value: opts.single ? x.rows[0].id : CLS_ALL + x.base, label: x.base, on: !none && x.base === g.base };
  }));

  var h = '<label>' + esc(opts.clsLabel || 'Class') + '</label>' +
    '<select data-csf="class">' + clsOpts.map(function (o) {
      return '<option value="' + esc(o.value) + '"' + (o.on ? ' selected' : '') + '>' + esc(o.label) + '</option>';
    }).join('') + '</select>';

  if (!none) {
    var secOpts = [];
    if (!opts.single && g.rows.length > 1) secOpts.push({ value: CLS_ALL + g.base, label: 'All sections' });
    g.rows.forEach(function (r) {
      secOpts.push({ value: r.id, label: clsSection(r) || '(no section)' });
    });
    if (secOpts.length > 1 || opts.single) {
      h += '<label>' + esc(opts.secLabel || 'Section') + '</label>' +
        '<select data-csf="section">' + optionsHtml(secOpts, secValue) + '</select>';
    }
  }
  return h;
}
function wireClsSectionFilter(holder, onPick) {
  qa('[data-csf]', holder).forEach(function (sel) {
    sel.onchange = function () { onPick(sel.value); };
  });
}

/* simple bar for progress */
function progressBar(pct, label) {
  pct = Math.max(0, Math.min(100, Math.round(pct || 0)));
  return '<div class="progress" title="' + pct + '%"><div class="bar" style="width:' + pct + '%"></div>' +
    '<span>' + esc(label != null ? label : pct + '%') + '</span></div>';
}

/* Base header search so the box works on all 7 HTML files. help.js declares its
   own richer globalSearch (manual descriptions); on tools.html that one loads
   later and wins. Contract: async globalSearch(term) -> [{label, sub, route, params}] */
async function globalSearch(term) {
  try {
    var t = String(term === null || term === undefined ? '' : term).trim().toLowerCase();
    if (t.length < 2) return [];
    var MAX = 25, out = [];
    function push(label, sub, route, params) {
      if (out.length < MAX) out.push({ label: label, sub: sub, route: route, params: params || {} });
    }
    var screens = 0;
    NAV_GROUPS.forEach(function (g) {
      g.items.forEach(function (it) {
        if (screens >= 6 || out.length >= MAX) return;
        if ((String(it[1]) + ' ' + String(g.label)).toLowerCase().indexOf(t) < 0) return;
        screens++;
        push('Screen · ' + it[1], g.label, it[0], {});
      });
    });
    var L = await lookups();
    var n = 0;
    mineFirst(L.classes).forEach(function (c) {
      if (n >= 4 || out.length >= MAX) return;
      if (clsName(c).toLowerCase().indexOf(t) < 0) return;
      n++;
      push('Class · ' + clsName(c), 'My Routine', 'routine', {});
    });
    var s = 0;
    L.students.forEach(function (st) {
      if (s >= 8 || out.length >= MAX) return;
      if (st.status === 'archived') return;
      if (String(st.name || '').toLowerCase().indexOf(t) < 0 && String(st.roll || '').toLowerCase().indexOf(t) < 0) return;
      s++;
      push('Student · ' + (st.name || '?'), clsName(L.classById[st.class_id] || {}) + (st.roll ? ' · Roll ' + st.roll : ''), 'profile', { stu: st.id });
    });
    var j = 0;
    L.teachers.forEach(function (x) {
      if (j >= 3 || out.length >= MAX) return;
      if (String(x.name || '').toLowerCase().indexOf(t) < 0) return;
      j++;
      push('Teacher · ' + (x.name || '?'), x.designation || x.subject || 'Staff', 'teachers', {});
    });
    var k = 0;
    L.exams.forEach(function (e) {
      if (k >= 3 || out.length >= MAX) return;
      if (String(e.name || '').toLowerCase().indexOf(t) < 0) return;
      k++;
      push('Exam · ' + (e.name || '?'), (e.exam_date || ''), 'results', { exam: e.id });
    });
    return out;
  } catch (e) { return []; }
}
