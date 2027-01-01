/* Smart School — app shell: routing + grouped nav + boot */

/* go() and currentRoute() moved to ui.js so inline onclick handlers can use them */

function titleFor(key, fallback) { return SCREENS[key] ? SCREENS[key].title : (fallback || key); }

/* which group a route belongs to */
function groupOf(route) {
  for (var i = 0; i < NAV_GROUPS.length; i++) {
    for (var j = 0; j < NAV_GROUPS[i].items.length; j++) {
      if (NAV_GROUPS[i].items[j][0] === route) return i;
    }
  }
  return 0;
}

function available(it) { return true; }

/* Get the HTML file for the current page */
function currentHtmlFile() {
  return location.pathname.split('/').pop() || 'index.html';
}

/* Get the default route for an HTML file */
function defaultRouteForFile(file) {
  var defaults = {
    'index.html': 'dashboard',
    'students.html': 'students',
    'academics.html': 'classes',
    'exams.html': 'exams',
    'routine.html': 'routine',
    'finance.html': 'ledger',
    'tools.html': 'settings'
  };
  return defaults[file] || 'dashboard';
}

function paintNav(route) {
  var gi = groupOf(route);
  var menu = q('.menu');
  var currentFile = currentHtmlFile();
  menu.innerHTML = NAV_GROUPS.map(function (g, i) {
    var items = g.items.filter(available);
    if (!items.length) return '';
    var inGroup = i === gi;
    /* Find the HTML file for this group's first item */
    var groupFile = 'index.html';
    if (items[0][0] && HTML_FILES[items[0][0]]) groupFile = HTML_FILES[items[0][0]];
    return '<div class="menu-item' + (inGroup ? ' active' : '') + '" data-group="' + i + '">' +
      '<a class="menu-tab' + (inGroup ? ' active' : '') + '" href="' + groupFile + '#' + (items[0][0] || '') + '">' + esc(g.label) + ' <span class="caret"></span></a>' +
      '<div class="dropdown">' + items.map(function (it) {
        if (it[2]) return '<a class="drop-item" href="' + esc(it[2]) + '" target="_blank" rel="noopener">' + esc(it[1]) + ' ↗</a>';
        /* Check if this item belongs to current HTML file */
        var itemFile = HTML_FILES[it[0]] || 'index.html';
        if (itemFile !== currentFile) {
          return '<a class="drop-item" href="' + itemFile + '#' + it[0] + '">' + esc(it[1]) + '</a>';
        }
        return '<button class="drop-item' + (it[0] === route ? ' active' : '') + '" data-go="' + it[0] + '">' + esc(it[1]) + '</button>';
      }).join('') + '</div></div>';
  }).join('');
  qa('.menu-tab').forEach(function (b) {
    b.onclick = function (e) {
      e.stopPropagation();
      var item = b.closest('.menu-item');
      var wasOpen = item.classList.contains('open');
      qa('.menu-item.open').forEach(function (m) { m.classList.remove('open'); });
      if (!wasOpen) item.classList.add('open');
    };
  });
  /* hover opens the dropdown instantly — no click needed on desktop */
  var menuTimer = null;
  qa('.menu-item').forEach(function (item) {
    item.onmouseenter = function () {
      clearTimeout(menuTimer);
      qa('.menu-item.open').forEach(function (m) { if (m !== item) m.classList.remove('open'); });
      item.classList.add('open');
    };
    item.onmouseleave = function () {
      clearTimeout(menuTimer);
      menuTimer = setTimeout(function () { item.classList.remove('open'); }, 140);
    };
  });
  q('.subnav').innerHTML = '';
}

async function render(route, params) {
  var cur = route || currentRoute().route;
  var prm = params || currentRoute().params;
  /* A hash for a screen that lives in another HTML file (bookmark, back button,
     typed address) must load that file instead of failing on an unregistered screen. */
  if (!SCREENS[cur] && typeof HTML_FILES !== 'undefined' && HTML_FILES[cur] &&
      HTML_FILES[cur] !== currentHtmlFile()) {
    location.href = HTML_FILES[cur] + location.hash;
    return;
  }
  paintNav(cur);
  var box = q('#screen');
  var sameRoute = box.dataset.route === cur;
  var prevScrollY = sameRoute ? (window.scrollY || window.pageYOffset || 0) : 0;
  box.dataset.route = cur;
  if (!sameRoute) box.innerHTML = '<div class="loading">Loading...</div>';
  await guard(async function () {
    var holder = el('<div class="page"></div>');
    box.innerHTML = '';
    box.appendChild(holder);
    if (!SCREENS[cur]) {
      holder.innerHTML = emptyState('That page is not part of this section. Use the menu above to find it.');
      return;
    }
    await SCREENS[cur].render(holder, prm);
    typesetMath(holder);
    if (sameRoute && prevScrollY > 0) {
      requestAnimationFrame(function () { window.scrollTo(0, prevScrollY); });
    }
  });
}

/* Shell chrome: school name, logo, my name, build stamp, and the honest
   warning when the cloud connection is not live. */
async function paintShell() {
  var stamp = q('.buildstamp');
  if (stamp) stamp.textContent = 'build ' + APP_BUILD;
  var name = 'AFSCM Ideal School', meName = 'Rubel Rana';
  try { name = schoolName(await getSchool()); } catch (e) { /* keep the default */ }
  try { var me = await meTeacher(); if (me) meName = me.name; } catch (e) { /* keep the default */ }
  var shortName = schoolShort({ name: name });
  [['brandName', shortName], ['footName', name], ['brandMe', meName], ['footMe', meName]].forEach(function (pair) {
    var node = q('#' + pair[0]);
    if (node) node.textContent = pair[1];
  });
  var title = q('#pageTitle');
  if (title) title.textContent = name + ' · Teacher Workspace';
  document.title = name + ' · Teacher Workspace';
  try {
    var logo = await getLogo();
    if (logo) {
      window.__schoolLogo = logo;
      var img = q('#brandLogo');
      if (img) img.src = logo;
    }
  } catch (e) { /* the shipped logo stays */ }
  var bar = q('#offlineBar');
  if (bar) {
    var offline = mode() !== 'cloud';
    bar.style.display = offline ? '' : 'none';
    if (offline) bar.innerHTML = '<b>Not connected.</b> This app is saving into <b>this browser only</b>, so nothing here appears on another ' +
      'device or after a reinstall. <button class="btn small" id="retryConn" style="margin-left:8px">Reconnect now</button>';
    var retry = q('#retryConn');
    if (retry) retry.onclick = async function () {
      retry.disabled = true; retry.textContent = 'Connecting…';
      await initClient();
      if (window.__sb) { cacheClear(); paintShell(); render(); }
      else { retry.disabled = false; retry.textContent = 'Reconnect now'; }
    };
  }
  paintSessionPicker();
}

/* Top-bar academic session switcher (2026, 2027, 2028, ... + Add session) */
function paintSessionPicker() {
  var right = q('.topbar-right');
  if (!right || typeof getSessionList !== 'function') return;
  var wrap = q('#sessionPickerWrap', right);
  if (!wrap) {
    wrap = el('<div id="sessionPickerWrap" class="session-picker" style="display:flex;align-items:center;gap:6px;margin-right:8px">' +
      '<label for="globalSessionSel" style="font-size:12px;font-weight:700;opacity:.9;white-space:nowrap">Session</label>' +
      '<select id="globalSessionSel" style="height:32px;border-radius:6px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.95);color:#111;padding:0 8px;font-size:13px;font-weight:600;cursor:pointer"></select>' +
      '</div>');
    right.insertBefore(wrap, right.firstChild);
  }
  var sel = q('#globalSessionSel', wrap);
  if (!sel) return;
  var cur = getSession();
  var list = getSessionList();
  sel.innerHTML = list.map(function (y) {
    return '<option value="' + esc(y) + '"' + (cur === y ? ' selected' : '') + '>' + esc(y) + '</option>';
  }).join('') +
    '<option value="all"' + (cur === 'all' ? ' selected' : '') + '>All years</option>' +
    '<option value="__add__">+ Add session…</option>';
  sel.onchange = function () {
    var v = this.value;
    if (v === '__add__') {
      var name = prompt('Enter new session (e.g. 2029 or 2026-2027):', '');
      if (name && name.trim()) {
        addSession(name.trim());
        paintSessionPicker();
        render();
      } else {
        this.value = getSession();
      }
      return;
    }
    setSession(v);
    render();
  };
}

/* one search box for the whole app: menus, classes, students, subjects, exams */
function wireSearch() {
  var inp = q('#gsearchInput'), pop = q('#gsearchPop');
  if (!inp || !pop) return;
  var timer = null;
  function close() { pop.style.display = 'none'; pop.innerHTML = ''; }
  async function run() {
    var term = inp.value.trim();
    if (term.length < 2) return close();
    var rows = [];
    try { rows = (typeof globalSearch === 'function') ? (await globalSearch(term) || []) : []; } catch (e) { rows = []; }
    if (!rows.length) {
      pop.innerHTML = '<div class="gs-none">Nothing matches “' + esc(term) + '”. Try a student name, a class like EIGHT, or a word such as marks, attendance, notice, free.</div>';
    } else {
      pop.innerHTML = rows.map(function (r, i) {
        return '<button class="gs-row" data-i="' + i + '"><span class="gs-label">' + esc(r.label) + '</span>' +
          (r.sub ? '<span class="gs-sub">' + esc(r.sub) + '</span>' : '') + '</button>';
      }).join('');
    }
    pop.style.display = '';
    qa('.gs-row', pop).forEach(function (b) {
      b.onclick = function () {
        var r = rows[Number(b.dataset.i)];
        close(); inp.value = ''; inp.blur();
        go(r.route, r.params || {});
      };
    });
  }
  inp.oninput = function () { clearTimeout(timer); timer = setTimeout(run, 220); };
  inp.onkeydown = function (e) {
    if (e.key === 'Escape') { close(); inp.blur(); }
    if (e.key === 'Enter') { var first = q('.gs-row', pop); if (first) first.click(); }
  };
  document.addEventListener('click', function (e) { if (!e.target.closest('.gsearch')) close(); });
}

var booting = true;
window.addEventListener('hashchange', function () { if (!booting) render(); });

window.addEventListener('DOMContentLoaded', async function () {
  await initClient();
  wireSearch();
  await paintShell();
  var r = currentRoute();
  /* If no hash, use default route for this HTML file */
  if (!location.hash) {
    var defaultRoute = defaultRouteForFile(currentHtmlFile());
    location.hash = '#' + defaultRoute;
    r = currentRoute();
  }
  booting = false;
  await render(r.route, r.params);
});

/* cross-screen shortcuts + dropdown close-on-outside */
document.addEventListener('click', function (e) {
  if (!e.target.closest('.menu-item')) { qa('.menu-item.open').forEach(function (m) { m.classList.remove('open'); }); }
  var u = e.target.closest('[data-undo]');
  if (u) { if (typeof undoMissed === 'function') undoMissed(u.dataset.undo); return; }
  var t = e.target.closest('[data-go]');
  if (t) {
    var p = {};
    if (t.dataset.exam) p.exam = t.dataset.exam;
    if (t.dataset.stu) p.stu = t.dataset.stu;
    if (t.dataset.cls) p.cls = t.dataset.cls;
    if (t.dataset.subj) p.subj = t.dataset.subj;
    go(t.dataset.go, p);
  }
});

/* Keyboard shortcuts for fast classroom/marks entry:
   - Enter / ArrowDown inside a table moves to the same column in the next row
   - Ctrl+S / Cmd+S triggers the visible Save all / Save button */
document.addEventListener('keydown', function (e) {
  if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 's') {
    var saveBtn = document.querySelector('#screen [data-act="save-daily"], #screen [data-act="save-marks"], #screen [data-act="save"]');
    if (saveBtn && saveBtn.offsetParent !== null) {
      e.preventDefault();
      saveBtn.click();
    }
    return;
  }
  if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    var el = e.target;
    if (!el || !/^(INPUT|SELECT)$/.test(el.tagName)) return;
    if (el.tagName === 'SELECT' && e.key !== 'Enter') return;
    var td = el.closest('td');
    var tr = td && td.closest('tr');
    if (!tr) return;
    var colIdx = Array.prototype.indexOf.call(tr.children, td);
    var targetRow = e.key === 'ArrowUp' ? tr.previousElementSibling : tr.nextElementSibling;
    if (!targetRow || !targetRow.children[colIdx]) return;
    var nextInput = targetRow.children[colIdx].querySelector('input:not([disabled]), select:not([disabled])');
    if (nextInput) {
      e.preventDefault();
      nextInput.focus();
      if (nextInput.select) nextInput.select();
    }
  }
});
