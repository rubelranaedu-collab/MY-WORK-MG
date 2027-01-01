/* Smart School — Academics module: Classes & sections, Subjects, Chapters,
   Lesson plans. Pattern mirrors js/screens/overview.js:
   - screen(key, { title, render }) to register
   - render(holder, params) is async, fills holder.innerHTML and wires events
   - uses only ui.js / data.js helpers (page, card, chip, statTile, tableHtml,
     filterBar, progressBar, modal, formHtml-style builder, readForm, selectHtml,
     esc, el, q, qa, go) + data.js (allCached, insertRow, updateRow, deleteRow,
     lookups, chapterProgress, todayClasses, ymd, dayName, daysBetween).

   Notes / assumptions:
   - Filters are kept in the URL via go(key, {cls, subj, date}) so state survives
     re-render (modal auto-rerender calls render(route) which re-reads params).
   - Event handlers are attached to the per-render `holder` node (a fresh element)
     instead of the shared #screen, so listeners never accumulate across renders.
   - ui.js formHtml() drops the name attribute on <select> (it calls
     selectHtml(null, ...)), so readForm() cannot read select values. This module
     therefore uses a local builder acadFormHtml() that keeps formHtml's markup but
     gives every control a proper name, so the documented readForm() still works.
   - Empty text values are normal; empty UUID-ish fields (*_id) are stored as null
     so cloud inserts do not choke on an empty uuid. */

screen('classes', { title: 'Classes & sections', render: renderClasses });
screen('subjects', { title: 'Subjects', render: renderSubjects });
screen('chapters', { title: 'Chapters', render: renderChapters });
screen('lessonplans', { title: 'Lesson plans', render: renderLessonPlans });
screen('planedit', { title: 'Lesson plan', render: renderPlanEdit });
screen('chapterperf', { title: 'Chapter Performance', render: renderChapterPerformance });

/* ============================ 1. Classes & sections ============================ */

async function renderClasses(holder, params) {
  params = params || {};
  var L = await lookups();
  var classes = mineFirst(L.classes);

  var activeStudents = L.students.filter(function (s) { return s.status !== 'archived'; }).length;
  var html = page('Classes & sections', 'Manage classes, sections and class teachers',
    '<button class="btn" data-act="add">+ Add class</button>');

  html += '<div class="stats">' +
    statTile(classes.length, 'Classes', 'blue') +
    statTile(activeStudents, 'Students', 'green') +
    '</div>';

  var cols = [
    { label: 'Class', render: function (r) {
      return '<b>' + esc(clsWord(r.name)) + '</b>' + (r.section ? ' <span class="chip gray">' + esc(r.section) + '</span>' : '');
    } },
    { label: 'Class teacher', render: function (r) {
      var t = acadTeacherOf(L, r.teacher_id); return t ? esc(t) : chip('Unassigned', 'gray');
    } },
    { label: 'Students', align: 'right', render: function (r) { return esc(acadStudentCount(L, r.id)); } },
    { label: 'Order', align: 'right', key: 'order_no', render: function (r) { return esc(Number(r.order_no) || 0); } },
    { label: 'Actions', render: function (r) { return acadEditDel(r.id); } }
  ];

  html += card('All classes', tableHtml(cols, classes, { empty: 'No classes yet. Click “+ Add class” to create your first class.' }));
  holder.innerHTML = html;

  var fields = [
    { name: 'name', label: 'Class name *', type: 'text', placeholder: 'e.g. Class 8' },
    { name: 'section', label: 'Section', type: 'text', placeholder: 'e.g. Discoverer' },
    { name: 'teacher_id', label: 'Class teacher', options: acadTeacherOpts(L) },
    { name: 'order_no', label: 'Display order', type: 'number', number: true, default: 0 }
  ];

  acadWireScreen(holder, {
    add: function () { acadClassModal('Add class', fields, L, {}); },
    edit: function (t) { acadClassModal('Edit class', fields, L, acadFind(L.classes, t.dataset.id)); },
    del: function (t) {
      var row = acadFind(L.classes, t.dataset.id); if (!row) return;
      var n = acadStudentCount(L, row.id);
      confirmBox('Delete ' + clsName(row) +
        '?' + (n ? ' ' + n + ' students will lose their class link.' : ''), function () { return deleteRow('classes', row.id); });
    }
  });
}

function acadClassModal(title, fields, L, data) {
  modal(title, acadFormHtml(fields, data), async function (bg) {
    var v = readForm(bg, fields);
    var row = { name: v.name, section: v.section || '', teacher_id: acadNull(v.teacher_id), order_no: Number(v.order_no) || 0 };
    if (!row.name) throw new Error('Class name is required.');
    if (data.id) await updateRow('classes', data.id, row); else await insertRow('classes', row);
  }, 'Save');
}

/* ============================ 2. Subjects ============================ */

async function renderSubjects(holder, params) {
  params = params || {};
  var cls = params.cls || '';
  var L = await lookups();
  var rows = L.subjects.slice()
    .filter(function (s) { return !cls || s.class_id === cls; })
    .sort(function (a, b) {
      return String(a.class_id).localeCompare(String(b.class_id)) || String(a.name).localeCompare(String(b.name));
    });

  var clsLabel = cls ? clsName(L.classById[cls]) : '';
  var html = page('Subjects', cls ? 'Subjects for ' + clsLabel : 'All subjects across classes',
    '<button class="btn ghost" data-act="dedup">Clean duplicates</button> ' +
    (L.classes.length ? '<button class="btn" data-act="add">+ Add subject</button>' : ''));

  html += filterBar(
    '<label>Class</label>' +
    '<select id="fCls">' + acadOptionsHtml(acadClassPickOpts(L, true), cls) + '</select>' +
    acadStatWrap(statTile(rows.length, cls ? 'in ' + clsLabel : 'subjects', ''))
  );

  var cols = [
    { label: 'Subject', render: function (r) { return '<b>' + esc(r.name) + '</b>'; } },
    { label: 'Code', render: function (r) { return r.short_code ? chip(r.short_code, 'blue') : '—'; } },
    { label: 'Class', render: function (r) { var c = L.classById[r.class_id]; return c ? esc(clsName(c)) : chip('General', 'gray'); } },
    { label: 'Teacher', render: function (r) { var t = acadTeacherOf(L, r.teacher_id); return t ? esc(t) : '—'; } },
    { label: 'MCQ', align: 'right', render: function (r) { return esc(Number(r.mcq_full) || 0); } },
    { label: 'CQ', align: 'right', render: function (r) { return esc(Number(r.cq_full) || 0); } },
    { label: 'Practical', align: 'right', render: function (r) { return esc(Number(r.practical_full) || 0); } },
    { label: 'Actions', render: function (r) { return acadEditDel(r.id); } }
  ];

  html += card('Subjects', tableHtml(cols, rows, {
    empty: L.classes.length ? 'No subjects' + (cls ? ' for ' + clsLabel : '') + '. Add one with “+ Add subject”.' : 'Add a class first under Academics → Classes & sections.'
  }));
  holder.innerHTML = html;

  var fc = q('#fCls', holder);
  if (fc) fc.onchange = function () { go('subjects', { cls: fc.value }); };

  var fields = [
    { name: 'name', label: 'Subject name *', type: 'text' },
    { name: 'short_code', label: 'Short code', type: 'text', placeholder: 'e.g. PHY' },
    { name: 'class_id', label: 'Class', options: acadClassPickOpts(L, true) },
    { name: 'teacher_id', label: 'Teacher', options: acadTeacherOpts(L) },
    { name: 'mcq_full', label: 'MCQ full marks', type: 'number', number: true, default: 0 },
    { name: 'cq_full', label: 'Written (CQ) full marks', type: 'number', number: true, default: 0 },
    { name: 'practical_full', label: 'Practical full marks', type: 'number', number: true, default: 0 }
  ];

  acadWireScreen(holder, {
    add: function () { acadSubjectModal('Add subject', fields, L, { class_id: cls }); },
    dedup: async function () {
      var byKey = {};
      var dups = [];
      L.subjects.forEach(function (s) {
        var k = (s.class_id || '__general__') + '|' + String(s.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (!byKey[k]) byKey[k] = s;
        else dups.push({ dup: s, keep: byKey[k] });
      });
      if (!dups.length) { showToast('No duplicate subjects found!', 'success'); return; }
      if (!confirm('Found ' + dups.length + ' duplicate subject(s). Merge their chapters, routine, tests, and marks into the main subject and remove duplicates?')) return;
      var tables = ['chapters', 'lesson_plans', 'routine', 'chapter_tests', 'cwhw', 'daily_cwhw', 'exam_subjects', 'marks'];
      for (var ti = 0; ti < tables.length; ti++) {
        var tbl = tables[ti];
        var tRows = [];
        try { tRows = await allCached(tbl); } catch (e) { tRows = []; }
        for (var di = 0; di < dups.length; di++) {
          var dId = dups[di].dup.id, kId = dups[di].keep.id;
          for (var ri = 0; ri < tRows.length; ri++) {
            if (tRows[ri].subject_id === dId) {
              await updateRow(tbl, tRows[ri].id, { subject_id: kId });
            }
          }
        }
      }
      for (var i = 0; i < dups.length; i++) {
        await deleteRow('subjects', dups[i].dup.id);
      }
      showToast('Merged and removed ' + dups.length + ' duplicate subject(s).', 'success');
      await render('subjects', params);
    },
    edit: function (t) { acadSubjectModal('Edit subject', fields, L, acadFind(L.subjects, t.dataset.id)); },
    del: function (t) {
      var row = acadFind(L.subjects, t.dataset.id); if (!row) return;
      confirmBox('Delete subject “' + row.name + '”? Its chapters and marks links are removed.', function () { return deleteRow('subjects', row.id); });
    }
  });
}

function acadSubjectModal(title, fields, L, data) {
  modal(title, acadFormHtml(fields, data), async function (bg) {
    var v = readForm(bg, fields);
    var row = {
      name: v.name, short_code: v.short_code || '',
      class_id: acadNull(v.class_id), teacher_id: acadNull(v.teacher_id),
      mcq_full: Number(v.mcq_full) || 0, cq_full: Number(v.cq_full) || 0, practical_full: Number(v.practical_full) || 0
    };
    if (!row.name) throw new Error('Subject name is required.');
    if (data.id) await updateRow('subjects', data.id, row); else await insertRow('subjects', row);
  }, 'Save');
}

/* ============================ 3. Chapters ============================ */

async function renderChapters(holder, params) {
  params = params || {};
  var cls = params.cls || '', subj = params.subj || '';
  var L = await lookups();

  var subOpts = acadSubjectOpts(L, cls, true);
  /* chapterProgress matches one exact subject row, but each section has its own —
     take every chapter and match the subject by name here instead */
  var prog = await chapterProgress();
  var chapIds = chapClassIds(L.classes, cls);
  var mine = prog.list.filter(function (c) {
    return inScopeChapterClass(L.classes, c.class_id) &&
      (!chapIds || chapIds.indexOf(c.class_id) >= 0) &&
      acadSubjectMatches(L, subj, c.subject_id);
  });
  /* one row per chapter he teaches, carrying its own dates in every section */
  var groups = chapGroups(mine, L.classes, L.subjects);
  function chapNumOf(g) {
    var o = Number(g.order_no);
    if (o > 0) return o;
    var m = String(g.title || '').match(/(?:chapter|ch\.?)\s*(\d+)/i) || String(g.title || '').match(/^(\d+)/);
    return m ? Number(m[1]) : 9999;
  }
  groups.sort(function (a, b) {
    return (chapNumOf(a) - chapNumOf(b)) || String(a.title || '').localeCompare(String(b.title || ''), undefined, { numeric: true });
  });
  var total = groups.length;
  var done = groups.filter(function (g) { return g.status === 'done'; }).length;
  prog.pct = total ? Math.round(done / total * 100) : 0;
  prog.current = groups.filter(function (g) { return g.status === 'ongoing'; })[0] || null;

  var counts = { planned: 0, ongoing: 0, done: 0 };
  groups.forEach(function (g) { if (counts[g.status] !== undefined) counts[g.status]++; });

  /* every chapter test, so each section line can show whether it has one */
  var ctTests = [], ctMarks = [];
  try { ctTests = await chapterTestsAll(); } catch (e) { ctTests = []; }
  try { ctMarks = await chapterTestMarksAll(); } catch (e) { ctMarks = []; }
  var ctByChapter = {};
  ctTests.forEach(function (t) {
    if (!t.chapter_id) return;
    (ctByChapter[t.chapter_id] = ctByChapter[t.chapter_id] || []).push(t);
  });

  function ctChipsFor(chapterRowId) {
    var ts = ctByChapter[chapterRowId] || [];
    if (!ts.length) return '<span class="muted" style="font-size:11px">no test</span>';
    return ts.map(function (t) {
      var n = ctMarks.filter(function (m) { return m.test_id === t.id; }).length;
      var total = acadStudentCount(L, t.class_id);
      return chip(ctLabel(t) + (t.date ? ' · ' + t.date : '') + ' · ' + n + '/' + total + ' marks',
        (n && total && n >= total) ? 'green' : (n ? 'amber' : 'blue'));
    }).join(' ');
  }

  var canAdd = L.classes.length > 0;
  var html = page('Chapters', 'One chapter list per class — each section gets its own start and end dates',
    (groups.length ? '<button class="btn ghost" data-act="toggle-all-ch">Select all</button> ' +
      '<button class="btn ghost" data-act="copy-ch">Copy chapters</button> ' +
      '<button class="btn ghost" data-act="print-selected-ch">Print selected</button> ' : '') +
    (canAdd ? '<button class="btn ghost" data-act="paste-ch">Paste chapters</button> ' +
      '<button class="btn ghost" data-go="chaptertest">Chapter tests</button> ' +
      '<button class="btn" data-act="add">+ Add chapter</button>' : ''));

  html += filterBar(
    scopeToggleHtml() +
    clsSectionFilterHtml(scopeClasses(L.classes), cls, { withAll: true }) +
    '<label>Subject</label><select id="fSubj">' + acadOptionsHtml(subOpts, subj) + '</select>'
  );

  var summary = '<div style="margin-bottom:10px">' + progressBar(prog.pct, done + ' / ' + total + ' chapters done') + '</div>' +
    '<div class="chip-row">' +
    '<button type="button" class="chip gray qf-chip active" data-qf="all">All (' + total + ')</button>' +
    '<button type="button" class="chip amber qf-chip" data-qf="ongoing">Ongoing (' + counts.ongoing + ')</button>' +
    '<button type="button" class="chip green qf-chip" data-qf="done">Done (' + counts.done + ')</button>' +
    '<button type="button" class="chip blue qf-chip" data-qf="has-test">Has tests</button>' +
    '<button type="button" class="chip gray qf-chip" data-qf="no-test">No tests</button>' +
    (prog.current ? chip('Now: ' + prog.current.title, 'solid') : '') +
    '</div>';
  html += card(cls || subj ? 'Progress' : (getScope() === 'mine' ? 'My overall progress' : 'Overall progress'), summary);

  var sylSubsByCh = {};
  try {
    var curSess = typeof getSession === 'function' ? getSession() : String(new Date().getFullYear());
    var sylRaw = localStorage.getItem('ss_syllabus_data_' + ((!curSess || curSess === 'all') ? String(new Date().getFullYear()) : curSess));
    if (sylRaw) sylSubsByCh = (JSON.parse(sylRaw) || {}).subs || {};
  } catch (e) { sylSubsByCh = {}; }

  var cols = [
    { label: '', render: function (g) {
        return '<input type="checkbox" class="ch-print-chk" data-key="' + esc(g.key) + '">';
      } },
    { label: '#', align: 'right', render: function (g) { var n = chapNumOf(g); return esc(n < 9999 ? n : (g.order_no || 0)); } },
    { label: 'Chapter', render: function (g) {
        var pid = g.rows[0] && g.rows[0].id;
        var subs = (pid && sylSubsByCh[pid]) ? sylSubsByCh[pid] : [];
        var subHtml = subs.length ? '<div style="margin-top:4px;padding-left:8px;border-left:2px solid #cbd5e1">' +
          subs.map(function (sc) {
            return '<div style="font-size:11.5px;color:#334155;margin:2px 0;display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
              '<span>↳ <b>' + esc(sc.code) + '</b> ' + esc(sc.title) +
              (sc.start_date || sc.end_date ? ' <span class="muted">(' + esc(sc.start_date || '?') + ' → ' + esc(sc.end_date || '?') + ')</span>' : '') + '</span>' +
              '<button type="button" class="btn small ghost" style="padding:0 5px;font-size:10px" data-act="edit-subch" data-key="' + esc(g.key) + '" data-scid="' + esc(sc.id) + '">Rename</button>' +
              '</div>';
          }).join('') + '</div>' : '';
        return '<b>' + esc(g.title) + '</b>' + (subj ? '' : '<br><span class="muted" style="font-size:11px">' + esc(g.subjectName || 'no subject') + '</span>') + subHtml;
      } },
    { label: 'Dates in each section', render: function (g) {
        return g.rows.map(function (r) {
          return '<div style="font-size:12px;margin:2px 0"><b>' + esc(r.section) + '</b> · ' +
            (r.start_date ? esc(r.start_date) : '<span class="muted">no start date</span>') +
            ' → ' + (r.end_date ? esc(r.end_date) : '<span class="muted">no end date</span>') + ' ' +
            acadStatusChip(r.status) + '<br>' + ctChipsFor(r.id) + '</div>';
        }).join('');
      } },
    { label: 'Actions', render: function (g) {
        return '<span class="chip-row" style="flex-wrap:nowrap">' +
          '<button class="btn small" data-go="chapterhub" data-cls="' + esc(g.rows[0].class_id) + '" data-sub="' + esc(g.rows[0].subject_id) + '" data-ch="' + esc(g.rows[0].id) + '">Hub</button>' +
          '<button class="btn small ghost" data-go="chaptertest" data-cls="' + esc(g.rows[0].class_id) + '" data-subj="' + esc(g.rows[0].subject_id) + '">Tests</button>' +
          '<details class="act-menu"><summary class="btn small ghost">⋯</summary>' +
            '<div class="act-menu-pop">' +
              '<button class="btn small ghost" data-act="subch" data-key="' + esc(g.key) + '">+ Sub-chapters</button>' +
              '<button class="btn small ghost" data-act="dates" data-key="' + esc(g.key) + '">Dates</button>' +
              '<button class="btn small ghost" data-act="edit" data-key="' + esc(g.key) + '">Rename</button>' +
              '<button class="btn small danger" data-act="del" data-key="' + esc(g.key) + '">Delete</button>' +
            '</div>' +
          '</details>' +
        '</span>';
      } }
  ];

  var inner;
  if (!canAdd) {
    inner = emptyState('Add a class first under Academics → Classes & sections.');
  } else if (!groups.length) {
    inner = emptyState('No chapters' + (cls ? ' for this class' : '') + (subj ? '' : ' (pick a subject to narrow down)') + '. Use “+ Add chapter”.');
  } else {
    inner = tableHtml(cols, groups);
  }
  html += card('Chapter list', inner);
  holder.innerHTML = html;

  var fsub = q('#fSubj', holder);
  wireClsSectionFilter(holder, function (v) { go('chapters', { cls: v, subj: '' }); });
  if (fsub) fsub.onchange = function () { go('chapters', { cls: cls, subj: fsub.value }); };

  /* Quick status filter chips */
  qa('.qf-chip', holder).forEach(function (btn) {
    btn.onclick = function () {
      qa('.qf-chip', holder).forEach(function (x) { x.classList.remove('active'); });
      btn.classList.add('active');
      var mode = btn.dataset.qf;
      var trs = qa('.table tbody tr', holder);
      trs.forEach(function (tr, i) {
        var g = groups[i];
        if (!g) return;
        var hasTest = g.rows.some(function (r) { return (ctByChapter[r.id] || []).length > 0; });
        var show = mode === 'all' ||
          (mode === 'ongoing' && g.status === 'ongoing') ||
          (mode === 'done' && g.status === 'done') ||
          (mode === 'has-test' && hasTest) ||
          (mode === 'no-test' && !hasTest);
        tr.style.display = show ? '' : 'none';
      });
    };
  });

  function groupOf(t) {
    for (var i = 0; i < groups.length; i++) { if (groups[i].key === t.dataset.key) return groups[i]; }
    return null;
  }

  acadWireScreen(holder, {
    add: function () { acadChapterAddModal(L, { base: clsBaseOfFilter(L.classes, cls), subject_id: subj }); },
    'copy-ch': function () {
      var keys = qa('.ch-print-chk', holder).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.key; });
      if (!keys.length) { showToast('Tick at least one chapter to copy.', 'warning'); return; }
      var chosen = groups.filter(function (g) { return keys.indexOf(g.key) >= 0; });
      var payload = chosen.map(function (g) {
        var pid = g.rows[0] && g.rows[0].id;
        return {
          title: g.title,
          order_no: Number(g.order_no) || 0,
          subs: (pid && sylSubsByCh[pid]) ? sylSubsByCh[pid] : []
        };
      });
      window.__copiedChapters = payload;
      try { localStorage.setItem('ss_copied_chapters', JSON.stringify(payload)); } catch (e) {}
      showToast('Copied ' + payload.length + ' chapter(s) (with sub-chapters). Switch to target class/subject and click Paste chapters.', 'success');
    },
    'paste-ch': async function () {
      var payload = window.__copiedChapters;
      if (!payload) {
        try { payload = JSON.parse(localStorage.getItem('ss_copied_chapters') || 'null'); } catch (e) { payload = null; }
      }
      if (!payload || !payload.length) { showToast('Copy chapters first using Copy chapters.', 'warning'); return; }
      var targetBase = clsBaseOfFilter(L.classes, cls);
      if (!targetBase) { showToast('Select a Class in the filter above first.', 'warning'); return; }
      var targetSecClasses = L.classes.filter(function (c) { return clsBase(c) === targetBase; });
      var subName = subj || (acadSubjectNames(L, targetBase)[0] || '');
      if (!subName) { showToast('Select a Subject in the filter above first.', 'warning'); return; }
      var allCh = await allCached('chapters');
      var exist = {};
      allCh.forEach(function (ch) { exist[ch.class_id + '|' + ch.subject_id + '|' + acadNormTitle(ch.title)] = true; });

      var curSess = typeof getSession === 'function' ? getSession() : String(new Date().getFullYear());
      var sylKey = 'ss_syllabus_data_' + ((!curSess || curSess === 'all') ? String(new Date().getFullYear()) : curSess);
      var sylData = { checks: {}, subs: {}, marks: {} };
      try { sylData = JSON.parse(localStorage.getItem(sylKey) || 'null') || sylData; } catch (e) {}
      if (!sylData.subs) sylData.subs = {};

      var added = 0;
      for (var i = 0; i < payload.length; i++) {
        var item = payload[i];
        var tNorm = acadNormTitle(item.title);
        for (var j = 0; j < targetSecClasses.length; j++) {
          var tc = targetSecClasses[j];
          var tSub = L.subjects.find(function (s) {
            return s.class_id === tc.id && String(s.name || '').trim().toLowerCase() === String(subName).trim().toLowerCase();
          });
          if (!tSub) continue;
          var k = tc.id + '|' + tSub.id + '|' + tNorm;
          if (exist[k]) continue;
          exist[k] = true;
          var created = await insertRow('chapters', {
            class_id: tc.id, subject_id: tSub.id, title: item.title, order_no: item.order_no || 0,
            start_date: '', end_date: '', status: 'planned'
          });
          if (item.subs && item.subs.length && created && created.id) {
            sylData.subs[created.id] = item.subs.map(function (sc, si) {
              return { id: 'sc_' + Date.now() + '_' + added + '_' + si, code: sc.code, title: sc.title, days: sc.days || '', note: sc.note || '' };
            });
          }
          added++;
        }
      }
      try { localStorage.setItem(sylKey, JSON.stringify(sylData)); } catch (e) {}
      showToast('Pasted ' + added + ' chapter(s) into ' + targetBase + ' · ' + subName + '.', 'success');
      render('chapters', params);
    },
    'toggle-all-ch': function () {
      var chks = qa('.ch-print-chk', holder);
      var anyUnchecked = chks.some(function (c) { return !c.checked; });
      chks.forEach(function (c) { c.checked = anyUnchecked; });
    },
    'print-selected-ch': async function () {
      var keys = qa('.ch-print-chk', holder).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.key; });
      if (!keys.length) { showToast('Tick at least one chapter to print.', 'warning'); return; }
      var chosen = groups.filter(function (g) { return keys.indexOf(g.key) >= 0; });
      var sess = typeof getSession === 'function' ? getSession() : '';

      /* Group chosen chapter rows by class_id so each class-section gets one
         side-by-side student matrix with all micro-tests of the selected chapters */
      var byCls = {};
      var noTestChaps = [];
      chosen.forEach(function (g) {
        g.rows.forEach(function (r) {
          var ts = (ctByChapter[r.id] || []).slice().sort(function (a, b) {
            return String(a.date || '').localeCompare(String(b.date || '')) || String(ctLabel(a)).localeCompare(String(ctLabel(b)));
          });
          if (!ts.length) { noTestChaps.push(g.title + (r.section ? ' (' + r.section + ')' : '')); return; }
          if (!byCls[r.class_id]) byCls[r.class_id] = [];
          ts.forEach(function (t) {
            byCls[r.class_id].push({ ch: g, row: r, test: t, full: Number(t.full_mark) || 0 });
          });
        });
      });

      var clsIds = Object.keys(byCls);
      var body = '<h1>Chapter Test Report (Side-by-Side)</h1>' +
        '<p class="sub">AFSCM Ideal School' + (sess && sess !== 'all' ? ' · Session ' + esc(sess) : '') +
        (subj ? ' · ' + esc(subj) : '') +
        ' · ' + chosen.length + ' chapter(s) selected</p>';

      if (!clsIds.length) {
        body += '<p>No chapter tests (CT / micro-tests) found under the selected chapter(s). Add tests under <b>Academics → Chapter tests</b> first.</p>';
      } else {
        clsIds.forEach(function (cid) {
          var cols = byCls[cid];
          var clsObj = L.classById[cid] || {};
          var stus = L.students.filter(function (s) {
            return s.class_id === cid && (s.status || 'active').toLowerCase() !== 'archived';
          }).sort(function (a, b) {
            return String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true });
          });
          var totalFull = cols.reduce(function (sum, col) { return sum + col.full; }, 0);

          /* Build mark lookup: test_id -> student_id -> mark row */
          var mMap = {};
          cols.forEach(function (col) { mMap[col.test.id] = {}; });
          ctMarks.forEach(function (m) {
            if (mMap[m.test_id]) mMap[m.test_id][m.student_id] = m;
          });

          var stuRows = stus.map(function (s) {
            var got = 0, appeared = 0;
            var cells = cols.map(function (col) {
              var m = mMap[col.test.id][s.id];
              if (!m) return { txt: '—', val: null };
              if (m.absent) return { txt: 'Ab', val: null };
              var v = Number(m.obtained) || 0;
              got += v; appeared++;
              return { txt: String(Math.round(v * 100) / 100), val: v };
            });
            var pct = totalFull > 0 && appeared > 0 ? Math.round((got / totalFull) * 1000) / 10 : null;
            return { s: s, cells: cells, got: Math.round(got * 100) / 100, appeared: appeared, pct: pct, rank: '' };
          });

          /* Assign ranks among students who appeared in at least one test */
          var ranked = stuRows.filter(function (r) { return r.appeared > 0; }).slice()
            .sort(function (a, b) { return b.got - a.got; });
          ranked.forEach(function (r, idx) {
            r.rank = (idx > 0 && ranked[idx - 1].got === r.got) ? ranked[idx - 1].rank : String(idx + 1);
          });

          /* Summary average & highest per test column */
          var colAvg = cols.map(function (col, ci) {
            var vals = stuRows.map(function (r) { return r.cells[ci].val; }).filter(function (v) { return v !== null; });
            return vals.length ? (Math.round((vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) * 10) / 10) : '—';
          });
          var colHigh = cols.map(function (col, ci) {
            var vals = stuRows.map(function (r) { return r.cells[ci].val; }).filter(function (v) { return v !== null; });
            return vals.length ? Math.max.apply(null, vals) : '—';
          });

          body += '<div class="plan"><h3>' + esc(clsName(clsObj) || 'Class') + ' — ' + cols.length + ' test(s) · Total /' + totalFull + '</h3>' +
            '<table><tr><th>Roll</th><th>Student</th>' +
            cols.map(function (col) {
              return '<th style="text-align:center">' + esc(ctLabel(col.test)) + '<br><span style="font-weight:400;font-size:10px">' +
                esc(col.ch.title.length > 22 ? col.ch.title.slice(0, 22) + '…' : col.ch.title) +
                ' · /' + col.full + '</span></th>';
            }).join('') +
            '<th style="text-align:center">Total<br><span style="font-weight:400;font-size:10px">/' + totalFull + '</span></th>' +
            '<th style="text-align:center">%</th>' +
            '<th style="text-align:center">Rank</th></tr>' +
            stuRows.map(function (r) {
              return '<tr><td>' + esc(r.s.roll || '—') + '</td><td><b>' + esc(r.s.name) + '</b></td>' +
                r.cells.map(function (c) { return '<td style="text-align:center">' + esc(c.txt) + '</td>'; }).join('') +
                '<td style="text-align:center"><b>' + (r.appeared ? esc(r.got) : '—') + '</b></td>' +
                '<td style="text-align:center">' + (r.pct !== null ? esc(r.pct + '%') : '—') + '</td>' +
                '<td style="text-align:center">' + esc(r.rank || '—') + '</td></tr>';
            }).join('') +
            '<tr style="background:#f5f5f5;font-weight:700"><td colspan="2">Average</td>' +
              colAvg.map(function (v) { return '<td style="text-align:center">' + esc(v) + '</td>'; }).join('') +
              '<td colspan="3"></td></tr>' +
            '<tr style="background:#fafafa;font-weight:700"><td colspan="2">Highest</td>' +
              colHigh.map(function (v) { return '<td style="text-align:center">' + esc(v) + '</td>'; }).join('') +
              '<td colspan="3"></td></tr>' +
            '</table></div>';
        });
      }

      if (noTestChaps.length) {
        body += '<p class="sub" style="margin-top:10px"><b>Note — no tests yet under:</b> ' + esc(noTestChaps.join(', ')) + '</p>';
      }
      lpPrintWindow('Chapter Test Report (' + chosen.length + ' chapters)', body);
    },
    'edit-subch': function (t) {
      var g = groupOf(t);
      if (!g) return;
      var scId = t.dataset.scid;
      var pid = g.rows[0] && g.rows[0].id;
      var list = (pid && sylSubsByCh[pid]) ? sylSubsByCh[pid] : [];
      var sc = list.find(function (x) { return x.id === scId; });
      if (!sc) return;
      var body = '<div class="field"><label>Sub-chapter #</label><input name="es-code" type="text" value="' + esc(sc.code || '') + '"></div>' +
        '<div class="field"><label>Sub-chapter title *</label><input name="es-title" type="text" value="' + esc(sc.title || '') + '"></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
          '<div class="field"><label>Start date</label><input name="es-st" type="date" value="' + esc(sc.start_date || '') + '"></div>' +
          '<div class="field"><label>End date</label><input name="es-en" type="date" value="' + esc(sc.end_date || '') + '"></div>' +
        '</div>';
      modal('Rename / Edit Sub-chapter', body, function (bg) {
        var title = q('[name="es-title"]', bg).value.trim();
        if (!title) { showToast('Title cannot be empty.', 'warning'); return false; }
        var patch = {
          code: q('[name="es-code"]', bg).value.trim() || sc.code,
          title: title,
          start_date: q('[name="es-st"]', bg).value || '',
          end_date: q('[name="es-en"]', bg).value || ''
        };
        var curSess = typeof getSession === 'function' ? getSession() : String(new Date().getFullYear());
        var sylKey = 'ss_syllabus_data_' + ((!curSess || curSess === 'all') ? String(new Date().getFullYear()) : curSess);
        var sylData = { checks: {}, subs: {}, marks: {} };
        try { sylData = JSON.parse(localStorage.getItem(sylKey) || 'null') || sylData; } catch (e) {}
        if (!sylData.subs) sylData.subs = {};
        g.rows.forEach(function (r) {
          (sylData.subs[r.id] || []).forEach(function (x) {
            if (x.id === scId) Object.assign(x, patch);
          });
        });
        try { localStorage.setItem(sylKey, JSON.stringify(sylData)); } catch (e) {}
        try { if (typeof settingSet === 'function') settingSet(sylKey, JSON.stringify(sylData)); } catch (e) {}
        showToast('Sub-chapter updated.');
        render('chapters', params);
      }, 'Save');
    },
    subch: function (t) {
      var g = groupOf(t);
      if (g && typeof window.sylOpenBulkSubModal === 'function') {
        window.sylOpenBulkSubModal(g.rows.map(function (r) { return { id: r.id, title: g.title, order_no: g.order_no }; }));
      } else {
        showToast('Open Syllabus once to load sub-chapter tools.', 'warning');
      }
    },
    dates: function (t) { var g = groupOf(t); if (g) acadChapterDatesModal(L, g); },
    edit: function (t) { var g = groupOf(t); if (g) acadChapterRenameModal(L, g); },
    del: function (t) {
      var g = groupOf(t); if (!g) return;
      confirmBox('Delete “' + g.title + '” from ' + g.rows.length + ' section(s)? Your lesson days stay.',
        function () { return Promise.all(g.rows.map(function (r) { return deleteRow('chapters', r.id); })); });
    }
  });
}

/* the class word behind a class filter value, for the Add chapter form */
function clsBaseOfFilter(classes, val) {
  var rows = clsFilterRows(classes, val);
  return rows.length ? clsBase(rows[0]) : '';
}

/* subject names this class offers, across all its sections */
function acadSubjectNames(L, base) {
  var ids = {};
  L.classes.forEach(function (c) { if (!base || clsBase(c) === base) ids[c.id] = 1; });
  var seen = {}, out = [];
  L.subjects.filter(function (s) { return ids[s.class_id]; })
    .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); })
    .forEach(function (s) {
      var k = String(s.name).trim().toLowerCase();
      if (!seen[k]) { seen[k] = 1; out.push(String(s.name).trim()); }
    });
  return out;
}

/* ---- NINE ↔ TEN Shared SSC Syllabus Sync ---- */
function acadIsNine(name) { return /^(nine|9|class\s*9|ix)\b/i.test(String(name || '').trim()); }
function acadIsTen(name)  { return /^(ten|10|class\s*10|x)\b/i.test(String(name || '').trim()); }
function acadNormTitle(t) { return String(t || '').trim().toLowerCase().replace(/\s+/g, ' '); }
function acadPairedBase(base, classes) {
  var isN = acadIsNine(base), isT = acadIsTen(base);
  if (!isN && !isT) return [];
  return classes.filter(function (c) {
    var b = clsBase(c);
    return isN ? acadIsTen(b) : acadIsNine(b);
  });
}

async function acadSyncNineTenChapters(L) {
  var nineCls = L.classes.filter(function (c) { return acadIsNine(clsBase(c)); });
  var tenCls  = L.classes.filter(function (c) { return acadIsTen(clsBase(c)); });
  if (!nineCls.length || !tenCls.length) {
    showToast('Both Class NINE and Class TEN must exist first.', 'warning');
    return 0;
  }
  var allCh = await allCached('chapters');
  var existing = {};
  allCh.forEach(function (ch) {
    existing[ch.class_id + '|' + ch.subject_id + '|' + acadNormTitle(ch.title)] = true;
  });

  var toInsert = [];
  function syncDir(srcClasses, dstClasses) {
    var srcIds = {};
    srcClasses.forEach(function (c) { srcIds[c.id] = true; });
    allCh.forEach(function (ch) {
      if (!srcIds[ch.class_id]) return;
      var srcSub = L.subjectById[ch.subject_id];
      if (!srcSub) return;
      var subNorm = String(srcSub.name || '').trim().toLowerCase();
      var tNorm = acadNormTitle(ch.title);
      if (!tNorm) return;
      dstClasses.forEach(function (dc) {
        var dstSub = L.subjects.find(function (s) {
          return s.class_id === dc.id && String(s.name || '').trim().toLowerCase() === subNorm;
        });
        if (!dstSub) return;
        var key = dc.id + '|' + dstSub.id + '|' + tNorm;
        if (existing[key]) return;
        existing[key] = true;
        toInsert.push({
          class_id: dc.id,
          subject_id: dstSub.id,
          title: ch.title,
          order_no: Number(ch.order_no) || 0,
          start_date: '',
          end_date: '',
          status: 'planned'
        });
      });
    });
  }

  syncDir(nineCls, tenCls);
  syncDir(tenCls, nineCls);
  if (toInsert.length) {
    if (typeof insertMany === 'function') await insertMany('chapters', toInsert);
    else for (var i = 0; i < toInsert.length; i++) await insertRow('chapters', toInsert[i]);
  }
  return toInsert.length;
}

/* Add chapters to a class: a row per section, each with its own start date.
   Several titles can be typed at once, and the dates are optional — a chapter
   exists (and shows in every dropdown) the moment it is saved. */
function acadChapterAddModal(L, preset) {
  preset = preset || {};
  var groups = clsBaseGroups(mineFirst(L.classes));
  if (!groups.length) { showToast('Add a class first.', 'warning'); return; }
  var base = preset.base || groups[0].base;
  var names = acadSubjectNames(L, base);
  var subName = names.length ? names[0] : '';
  var fields = [
    { name: 'order_no', label: 'First order number in the book', type: 'number', number: true, default: 0 }
  ];
  var isPairBase = acadIsNine(base) || acadIsTen(base);
  var body =
    '<div class="field"><label>Class</label><select id="chBase">' +
    optionsHtml(groups.map(function (g) { return { value: g.base, label: g.base }; }), base) + '</select></div>' +
    '<div class="field"><label>Subject</label><select id="chSubjName">' +
    optionsHtml(names.map(function (n) { return { value: n, label: n }; }), subName) + '</select></div>' +
    '<div class="field"><label>Chapter title(s) * — one per line, or separated by commas</label>' +
    '<textarea id="chTitles" name="title" rows="4" placeholder="Chapter 1: Pattern&#10;Chapter 2: Rational Numbers"></textarea></div>' +
    acadFormHtml(fields, preset) +
    '<div id="chPairWrap" style="display:none;margin:8px 0">' +
      '<label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:#065f46">' +
        '<input type="checkbox" id="chSyncPair"> Auto-sync to paired SSC class (NINE ↔ TEN)' +
      '</label>' +
    '</div>' +
    '<div class="field"><label>Start date in each section (optional)</label><div id="chSecs">' +
    acadSecDateRows(L, base, subName) + '</div></div>' +
    '<p class="muted" style="font-size:12.5px">Every chapter is added to every section of this class that teaches the subject, so you type each title once. Dates can be filled in later from the Dates button.</p>';

  var bg = modal('Add chapter', body, async function (b) {
    var v = readForm(b, fields);
    var titles = chapSplitNames(q('#chTitles', b).value);
    if (!titles.length) throw new Error('Type at least one chapter title.');
    var picks = qa('[data-cls]', b).filter(function (i) { return i.getAttribute('data-cls'); });
    if (!picks.length) throw new Error('That class has no ' + q('#chSubjName', b).value + ' subject yet. Add the subject first under Academics → Subjects.');
    var first = Number(v.order_no) || 0;
    var curBase = q('#chBase', b).value;
    var curSubName = q('#chSubjName', b).value;
    var syncPair = q('#chSyncPair', b) && q('#chSyncPair', b).checked && (acadIsNine(curBase) || acadIsTen(curBase));
    var pairedClasses = syncPair ? acadPairedBase(curBase, L.classes) : [];
    var existingCh = syncPair ? await allCached('chapters') : [];
    var existingMap = {};
    existingCh.forEach(function (ch) {
      existingMap[ch.class_id + '|' + ch.subject_id + '|' + acadNormTitle(ch.title)] = true;
    });
    var pairedAdded = 0;

    for (var t = 0; t < titles.length; t++) {
      var ord = titles.length > 1 && first ? first + t : first;
      for (var i = 0; i < picks.length; i++) {
        await insertRow('chapters', {
          class_id: picks[i].getAttribute('data-cls'),
          subject_id: acadNull(picks[i].getAttribute('data-sub')),
          title: titles[t], order_no: ord,
          start_date: picks[i].value || '', end_date: '', status: 'planned'
        });
      }
      if (pairedClasses.length) {
        var subNorm = String(curSubName || '').trim().toLowerCase();
        var tNorm = acadNormTitle(titles[t]);
        for (var p = 0; p < pairedClasses.length; p++) {
          var pc = pairedClasses[p];
          var pSub = L.subjects.find(function (s) {
            return s.class_id === pc.id && String(s.name || '').trim().toLowerCase() === subNorm;
          });
          if (!pSub) continue;
          var pKey = pc.id + '|' + pSub.id + '|' + tNorm;
          if (existingMap[pKey]) continue;
          existingMap[pKey] = true;
          await insertRow('chapters', {
            class_id: pc.id, subject_id: pSub.id,
            title: titles[t], order_no: ord,
            start_date: '', end_date: '', status: 'planned'
          });
          pairedAdded++;
        }
      }
    }
    showToast('Added ' + titles.length + ' chapter' + (titles.length > 1 ? 's' : '') +
      ' to ' + picks.length + ' section(s)' +
      (pairedAdded ? ' (+ ' + pairedAdded + ' auto-synced to ' + (acadIsNine(curBase) ? 'TEN' : 'NINE') + ')' : '') + '.', 'success');
  }, 'Save');

  function refresh() {
    var bn = q('#chBase', bg).value, sn = q('#chSubjName', bg).value;
    q('#chSecs', bg).innerHTML = acadSecDateRows(L, bn, sn);
    var pw = q('#chPairWrap', bg);
    if (pw) pw.style.display = (acadIsNine(bn) || acadIsTen(bn)) ? '' : 'none';
  }
  q('#chBase', bg).onchange = function () {
    var names2 = acadSubjectNames(L, this.value);
    q('#chSubjName', bg).innerHTML = optionsHtml(names2.map(function (n) { return { value: n, label: n }; }), names2[0] || '');
    refresh();
  };
  q('#chSubjName', bg).onchange = refresh;
}

/* one labelled date box per section that teaches this class + subject */
function acadSecDateRows(L, base, subjectName) {
  var out = [];
  mineFirst(L.classes).forEach(function (c) {
    if (base && clsBase(c) !== base) return;
    var sub = L.subjects.filter(function (s) {
      return s.class_id === c.id && String(s.name).trim().toLowerCase() === String(subjectName || '').trim().toLowerCase();
    })[0];
    if (!sub) return;
    out.push('<div style="display:flex;gap:8px;align-items:center;margin:4px 0">' +
      '<span style="min-width:110px"><b>' + esc(clsSection(c) || '(no section)') + '</b></span>' +
      '<input type="date" data-cls="' + esc(c.id) + '" data-sub="' + esc(sub.id) + '">' +
      '</div>');
  });
  return out.length ? out.join('') : '<p class="muted">No section of this class teaches that subject yet.</p>';
}

/* Start / end / status for one chapter across its sections */
function acadChapterDatesModal(L, g) {
  var body = '<p class="muted" style="font-size:13px">' + esc(g.title) + ' · ' + esc(g.base) +
    (g.subjectName ? ' · ' + esc(g.subjectName) : '') + '</p>' +
    '<table class="table"><tr><th>Section</th><th>Start</th><th>End / test</th><th>Status</th></tr>' +
    g.rows.map(function (r) {
      return '<tr><td><b>' + esc(r.section) + '</b></td>' +
        '<td><input type="date" data-f="start" data-id="' + esc(r.id) + '" value="' + esc(r.start_date) + '"></td>' +
        '<td><input type="date" data-f="end" data-id="' + esc(r.id) + '" value="' + esc(r.end_date) + '"></td>' +
        '<td><select data-f="status" data-id="' + esc(r.id) + '">' + acadOptionsHtml(acadStatusOpts(), r.status) + '</select></td></tr>';
    }).join('') + '</table>' +
    (g.rows.length > 1 ? '<div class="field" style="margin-top:10px"><label>Copy these dates from another section</label>' +
      '<select id="chCopy">' + optionsHtml([{ value: '', label: '— pick a section —' }].concat(
        g.rows.map(function (r) { return { value: r.id, label: r.section }; })), '') + '</select></div>' : '');

  var bg = modal('Dates for each section', body, async function (b) {
    var rows = qa('[data-f="start"]', b);
    for (var i = 0; i < rows.length; i++) {
      var id = rows[i].getAttribute('data-id');
      await updateRow('chapters', id, {
        start_date: rows[i].value || '',
        end_date: (q('[data-f="end"][data-id="' + id + '"]', b) || {}).value || '',
        status: (q('[data-f="status"][data-id="' + id + '"]', b) || {}).value || 'planned'
      });
    }
    showToast('Dates saved.', 'success');
  }, 'Save');

  var cp = q('#chCopy', bg);
  if (cp) cp.onchange = function () {
    var id = cp.value;
    if (!id) return;
    var srcOf = function (f) { var i = q('[data-f="' + f + '"][data-id="' + id + '"]', bg); return i ? i.value : ''; };
    var src = { start: srcOf('start'), end: srcOf('end'), status: srcOf('status') };
    qa('[data-f="start"]', bg).forEach(function (i) { i.value = src.start; });
    qa('[data-f="end"]', bg).forEach(function (i) { i.value = src.end; });
    qa('[data-f="status"]', bg).forEach(function (i) { i.value = src.status; });
    showToast('Copied ' + cp.options[cp.selectedIndex].text + ' — press Save to keep it.', 'success');
  };
}

/* Rename applies to the chapter in every section, because it is one chapter */
function acadChapterRenameModal(L, g) {
  var fields = [
    { name: 'title', label: 'Chapter title *', type: 'text' },
    { name: 'order_no', label: 'Order in the book', type: 'number', number: true, default: 0 }
  ];
  modal('Rename chapter', acadFormHtml(fields, { title: g.title, order_no: g.order_no }), async function (b) {
    var v = readForm(b, fields);
    if (!String(v.title || '').trim()) throw new Error('Give the chapter a title.');
    for (var i = 0; i < g.rows.length; i++) {
      await updateRow('chapters', g.rows[i].id, { title: v.title, order_no: Number(v.order_no) || 0 });
    }
    showToast('Renamed in ' + g.rows.length + ' section(s).', 'success');
  }, 'Save');
}

/* ============================ 4. Lesson plans ============================
   Two integrated systems, as in the old app:
   - "One day" tab: every lesson day on a chosen date, in a table.
   - "Whole chapter" tab: all days of one chapter in a table, dates auto from
     the chapter start date (skipping Friday/Saturday).
   The Add/Edit form carries the full DLP fields from the old "Add Lesson Day". */

var LP_FIELDS = [
  { name: 'day_no', label: 'Day', type: 'number', number: true, default: 0 },
  { name: 'date', label: 'Date (blank = auto from chapter start)', type: 'date' },
  { name: 'class_id', label: 'Class *', options: [] },
  { name: 'subject_id', label: 'Subject', options: [] },
  { name: 'chapter_id', label: 'Chapter', options: [] },
  { name: 'period', label: 'Period', type: 'number', number: true, default: 0 },
  { name: 'topic', label: 'Topic / objective', type: 'text' },
  { name: 'outcomes', label: 'Learning Outcomes', type: 'textarea' },
  { name: 'success_criteria', label: 'Success Criteria', type: 'textarea' },
  { name: 'starter', label: 'Starter / Opening Activity (min)', type: 'textarea' },
  { name: 'main_flow', label: 'Main Teaching / Lesson Flow (min)', type: 'textarea' },
  { name: 'group_work', label: 'Group / Pair / Individual Work (min)', type: 'textarea' },
  { name: 'wrapup', label: 'Wrap-up & Evaluation (min)', type: 'textarea' },
  { name: 'materials', label: 'Materials / Notes', type: 'textarea' },
  { name: 'differentiation', label: 'Differentiation (weak / average / gifted)', type: 'textarea' },
  { name: 'cw', label: 'Class Work (CW)', type: 'textarea' },
  { name: 'hw', label: 'Home Work (HW)', type: 'textarea' },
  { name: 'done', label: 'Status', options: [{ value: 'false', label: 'Not done' }, { value: 'true', label: 'Done' }], default: 'false' }
];

/* (lpDateFromStart lives in data.js — the Settings demo seeder uses it too) */

/* date window for the 'All my plans' tab */
function lpInRange(dateStr, range) {
  if (range === 'all' || !range) return true;
  var today = ymd(), d = new Date(), lim;
  if (range === 'upcoming') return !!dateStr && dateStr >= today;
  if (range === 'past') return !!dateStr && dateStr < today;
  if (range === 'week') d.setDate(d.getDate() + 7);
  if (range === 'month') d.setMonth(d.getMonth() + 1);
  lim = ymd(d);
  return !!dateStr && dateStr >= today && dateStr <= lim;
}
function lpRangeLabel(range) {
  return range === 'week' ? '· next 7 days' : range === 'month' ? '· next 30 days'
    : range === 'past' ? '· already taught' : range === 'all' ? '· everything' : '· upcoming';
}
/* a form needs one real classes row, so resolve a filter value to its first section */
function acadPickRow(classes, val) {
  var rows = clsFilterRows(classes, val);
  return rows.length ? rows[0].id : '';
}

async function renderLessonPlans(holder, params) {
  params = params || {};
  var tab = params.tab === 'chapter' ? 'chapter' : params.tab === 'plans' ? 'plans' : 'day';
  var cls = params.cls || '', date = params.date || ymd();
  var subj = params.subj || '', chId = params.ch || '';
  var range = params.range || 'upcoming';
  var L = await lookups();
  var allPlans = await allCached('lesson_plans');
  var chaptersTbl = await allCached('chapters');
  var myClasses = scopeClasses(L.classes);
  var csFilter = clsSectionFilterHtml(myClasses, cls, { withAll: true });

  var html = page('Lesson plans', 'Plan every lesson day of a chapter, or see the whole day at a glance',
    '<button class="btn" data-act="add">+ Add lesson day</button> ' +
    '<button class="btn ghost" data-act="masterlp">Master Plan</button> ' +
    '<button class="btn ghost" data-act="acadcal">Academic Calendar</button> ' +
    '<button class="btn ghost" data-act="import">Import days (JSON)</button> ' +
    '<button class="btn ghost" data-act="print-day">Print this day</button> ' +
    '<button class="btn ghost" data-act="print-chapter">Print chapter</button> ' +
    '<button class="btn ghost" data-act="print-range">Print a range</button>');

  html += tabsHtml([
    { key: 'day', label: 'One day (table)' },
    { key: 'chapter', label: 'Whole chapter (table)' },
    { key: 'plans', label: 'All my plans' }
  ], tab);

  if (tab === 'day') {
    html += filterBar(
      scopeToggleHtml() +
      '<label>Date</label><input id="fDate" type="date" value="' + esc(date) + '">' +
      csFilter
    );

    var scheduled = (await todayClasses(date)).filter(function (r) {
      return inScopeRow(r) && clsFilterMatch(L.classes, cls, r.classId);
    });
    var schedHtml = scheduled.length
      ? '<div class="list-row-wrap">' + scheduled.map(function (r) {
          var planned = allPlans.filter(function (p) { return p.date === date && p.class_id === r.classId && p.subject_id === r.subjectId; }).length;
          return '<div class="list-row"><span>P' + r.period + ' · ' + esc(clsName({ name: r.class, section: r.section })) +
            ' · ' + esc(r.subject || '—') + '</span><span class="chip-row">' +
            (r.start ? chip(r.start + '–' + r.end, 'gray') : '') +
            chip(planned ? planned + ' plan(s)' : 'no plan yet', planned ? 'green' : 'amber') +
            (r.teacher ? chip(r.teacher, 'blue') : '') + '</span></div>';
        }).join('') + '</div>'
      : emptyState('No classes on the routine for ' + dayName(date) +
          (getScope() === 'mine' ? ' in your classes — switch to “All classes” to see the rest of the school.' : '.'));
    html += card(dayName(date) + ' · ' + date + ' — ' +
      (getScope() === 'mine' ? 'my scheduled classes' : 'scheduled classes'), schedHtml);

    var dayPlans = allPlans
      .filter(function (p) { return p.date === date && inScopePlan(p) && clsFilterMatch(L.classes, cls, p.class_id); })
      .sort(function (a, b) { return (Number(a.period) || 0) - (Number(b.period) || 0) || String(a.class_id).localeCompare(String(b.class_id)); });

    var cols = [
      { label: 'P', align: 'right', render: function (r) { return esc(Number(r.period) || 0); } },
      { label: 'Class', render: function (r) { var c = L.classById[r.class_id]; return c ? '<b>' + esc(clsName(c)) + '</b>' : '—'; } },
      { label: 'Subject', render: function (r) { var s = L.subjectById[r.subject_id]; return s ? esc(s.name) : '—'; } },
      { label: 'Chapter', render: function (r) { var ch = acadFind(chaptersTbl, r.chapter_id); return ch ? esc(ch.title) : '—'; } },
      { label: 'Topic', render: function (r) { return esc(r.topic || '—'); } },
      { label: 'CW', render: function (r) { return esc(r.cw || '—'); } },
      { label: 'HW', render: function (r) { return esc(r.hw || '—'); } },
      { label: 'Done', align: 'center', render: function (r) {
        return '<input type="checkbox" data-act="done" data-id="' + esc(r.id) + '"' + (r.done ? ' checked' : '') + '>';
      } },
      { label: 'Actions', render: function (r) {
        return '<button class="btn small ghost" data-act="eval" data-id="' + esc(r.id) + '">Evaluate</button> ' + acadEditDel(r.id);
      } }
    ];
    html += card('Lesson days on ' + date, dayPlans.length ? tableHtml(cols, dayPlans)
      : emptyState('No lesson days on this date' + (cls ? ' for this class' : '') + '. Use “+ Add lesson day”, or Import days (JSON) for a whole chapter.'));
    holder.innerHTML = html;

    var fdate = q('#fDate', holder);
    if (fdate) fdate.onchange = function () { go('lessonplans', { tab: 'day', date: fdate.value || ymd(), cls: cls }); };
    wireClsSectionFilter(holder, function (v) { go('lessonplans', { tab: 'day', date: date, cls: v }); });
  } else if (tab === 'chapter') {
    var chOpts = acadChapterOpts(chaptersTbl.filter(function (c) {
      return inScopeChapterClass(L.classes, c.class_id);
    }), L, cls, subj, true);
    html += filterBar(
      scopeToggleHtml() +
      csFilter +
      '<label>Subject</label><select id="fSubj">' + acadOptionsHtml(acadSubjectOpts(L, cls, true), subj) + '</select>' +
      '<label>Chapter</label><select id="fCh">' + acadOptionsHtml(chOpts, chId) + '</select>'
    );

    var ch = acadFind(chaptersTbl, chId);
    if (!ch) {
      html += card('Whole chapter', emptyState('Pick a chapter above — its days form a table you can fill, print and track.'));
      holder.innerHTML = html;
    } else {
      var chPlans = allPlans.filter(function (p) { return p.chapter_id === ch.id; })
        .sort(function (a, b) { return (Number(a.day_no) || 0) - (Number(b.day_no) || 0) || String(a.date).localeCompare(String(b.date)); });

      /* chapter dates: set them here and day dates fill automatically */
      html += card(clsName(L.classById[ch.class_id]) + ' · ' + (L.subjectById[ch.subject_id] || {}).name + ' · ' + ch.title,
        '<div class="filterbar" style="border:0;padding:0;margin:0">' +
        '<label>Chapter starts</label><input type="date" id="chStart" value="' + esc(ch.start_date || '') + '">' +
        '<label>ends</label><input type="date" id="chEnd" value="' + esc(ch.end_date || '') + '">' +
        '<button class="btn small" data-act="chdates" data-id="' + esc(ch.id) + '">Save dates</button>' +
        '<button class="btn small ghost" data-act="secplanner" data-id="' + esc(ch.id) + '">Section planner (All sections)</button>' +
        '<button class="btn small ghost" data-act="autofill" data-id="' + esc(ch.id) + '">Schedule from Routine</button>' +
        '<button class="btn small ghost" data-act="copyplan" data-id="' + esc(ch.id) + '">Copy to other sections</button>' +
        '<button class="btn small danger" data-act="clearchplan" data-id="' + esc(ch.id) + '">Delete section plan</button>' +
        '<button class="btn small ghost" data-act="addday" data-id="' + esc(ch.id) + '">+ Add day</button>' +
        '</div>' +
        (ch.start_date ? '<p class="muted" style="margin:8px 0 0;font-size:13px">Day ' + (chPlans.length + 1) +
          ' would fall on ' + lpDateFromStart(ch.start_date, chPlans.length + 1) + ' (Friday and Saturday are skipped).</p>' : ''));

      var ccols = [
        { label: 'Day', align: 'right', render: function (r) { return '<b>' + esc(Number(r.day_no) || 0) + '</b>'; } },
        { label: 'Date', render: function (r) { return r.date ? esc(r.date) + '<br><span class="muted" style="font-size:11px">' + esc(dayName(r.date)) + '</span>' : chip('no date', 'amber'); } },
        { label: 'Topic', render: function (r) { return '<b>' + esc(r.topic || '—') + '</b>' + (r.outcomes ? '<br><span class="muted" style="font-size:12px">' + esc(r.outcomes.split('\n')[0]) + '</span>' : ''); } },
        { label: 'Main flow', render: function (r) { return esc((r.main_flow || '—').split('\n')[0]); } },
        { label: 'CW', render: function (r) { return esc(r.cw || '—'); } },
        { label: 'HW', render: function (r) { return esc(r.hw || '—'); } },
        { label: 'Done', align: 'center', render: function (r) {
          return '<input type="checkbox" data-act="done" data-id="' + esc(r.id) + '"' + (r.done ? ' checked' : '') + '>';
        } },
        { label: 'Actions', render: function (r) {
          return '<span class="chip-row" style="flex-wrap:nowrap">' +
            '<button class="btn small ghost" data-act="doneearly" data-id="' + esc(r.id) + '" title="Finished early: mark done today &amp; pull later days">Done early</button>' +
            '<button class="btn small ghost" data-act="extend1" data-id="' + esc(r.id) + '" title="Needs 1 more class: push later days +1">Extend +1</button>' +
            '<button class="btn small ghost" data-act="push1" data-id="' + esc(r.id) + '" title="Missed this class: shift this &amp; later days +1">Push +1</button>' +
            '<button class="btn small ghost" data-act="insertafter" data-id="' + esc(r.id) + '" title="Insert a new day right after this">+ Insert</button>' +
            '<button class="btn small ghost" data-act="eval" data-id="' + esc(r.id) + '">Eval</button>' +
            acadEditDel(r.id) +
          '</span>';
        } }
      ];
      html += card(chPlans.length + ' day(s) planned', chPlans.length ? tableHtml(ccols, chPlans)
        : emptyState('No days yet for this chapter. “+ Add day”, or Import days (JSON) to bring a whole chapter in at once.'));
      holder.innerHTML = html;
    }

    var fs = q('#fSubj', holder), fh = q('#fCh', holder);
    wireClsSectionFilter(holder, function (v) { go('lessonplans', { tab: 'chapter', cls: v, subj: '' }); });
    if (fs) fs.onchange = function () { go('lessonplans', { tab: 'chapter', cls: cls, subj: fs.value }); };
    if (fh) fh.onchange = function () { go('lessonplans', { tab: 'chapter', cls: cls, subj: subj, ch: fh.value }); };
  } else {
    /* ---- All my plans: every plan he has written, whether that class is on
       today's routine or not ---- */
    var plans = allPlans.filter(function (p) {
      return inScopePlan(p) && clsFilterMatch(L.classes, cls, p.class_id) &&
        acadSubjectMatches(L, subj, p.subject_id) && lpInRange(p.date, range);
    }).sort(function (a, b) {
      return String(a.date || '').localeCompare(String(b.date || '')) || (Number(a.period) || 0) - (Number(b.period) || 0);
    });

    html += filterBar(
      scopeToggleHtml() +
      '<label>Show</label><select id="fRange">' + optionsHtml([
        { value: 'upcoming', label: 'Upcoming' },
        { value: 'week', label: 'Next 7 days' },
        { value: 'month', label: 'Next 30 days' },
        { value: 'past', label: 'Past plans' },
        { value: 'all', label: 'Everything' }
      ], range) + '</select>' +
      csFilter +
      '<label>Subject</label><select id="fSubj">' + acadOptionsHtml(acadSubjectOpts(L, cls, true), subj) + '</select>'
    );

    var pcols = [
      { label: 'Date', render: function (r) { return r.date ? '<b>' + esc(r.date) + '</b><br><span class="muted" style="font-size:11px">' + esc(dayName(r.date)) + '</span>' : chip('no date', 'amber'); } },
      { label: 'P', align: 'right', render: function (r) { return esc(Number(r.period) || 0); } },
      { label: 'Class', render: function (r) { var c = L.classById[r.class_id]; return c ? '<b>' + esc(clsName(c)) + '</b>' : '—'; } },
      { label: 'Subject', render: function (r) { var s = L.subjectById[r.subject_id]; return s ? esc(s.name) : '—'; } },
      { label: 'Chapter', render: function (r) { var ch = acadFind(chaptersTbl, r.chapter_id); return ch ? esc(ch.title) : '—'; } },
      { label: 'Topic', render: function (r) { return esc(r.topic || '—'); } },
      { label: 'CW', render: function (r) { return esc(r.cw || '—'); } },
      { label: 'HW', render: function (r) { return esc(r.hw || '—'); } },
      { label: 'Done', align: 'center', render: function (r) {
        return '<input type="checkbox" data-act="done" data-id="' + esc(r.id) + '"' + (r.done ? ' checked' : '') + '>';
      } },
      { label: 'Actions', render: function (r) { return acadEditDel(r.id); } }
    ];

    html += card(plans.length + ' lesson day(s) ' + lpRangeLabel(range),
      plans.length ? tableHtml(pcols, plans)
        : emptyState('No plans in this selection' + (getScope() === 'mine' ? ' for your classes' : '') +
            '. Pick “Everything”, or switch to “All classes” to see more.'));
    holder.innerHTML = html;

    var fr = q('#fRange', holder), sp = q('#fSubj', holder);
    if (fr) fr.onchange = function () { go('lessonplans', { tab: 'plans', range: fr.value, cls: cls, subj: subj }); };
    if (sp) sp.onchange = function () { go('lessonplans', { tab: 'plans', range: range, cls: cls, subj: sp.value }); };
    wireClsSectionFilter(holder, function (v) { go('lessonplans', { tab: 'plans', range: range, cls: v, subj: '' }); });
  }

  qa('.tab', holder).forEach(function (b) {
    b.onclick = function () {
      var t = b.dataset.tab;
      if (t === tab) return;
      go('lessonplans', t === 'plans' ? { tab: 'plans', range: range, cls: cls }
        : t === 'chapter' ? { tab: 'chapter', cls: cls, subj: subj }
        : { tab: 'day', date: date, cls: cls });
    };
  });

  acadWireScreen(holder, {
    add: function () {
      var pre = { date: tab === 'day' ? date : '', class_id: acadPickRow(L.classes, cls), subject_id: subj };
      if (tab === 'chapter' && chId) {
        var c = acadFind(chaptersTbl, chId);
        var maxDay = allPlans.filter(function (p) { return p.chapter_id === chId; }).reduce(function (m, p) { return Math.max(m, Number(p.day_no) || 0); }, 0);
        pre.chapter_id = chId; pre.class_id = c.class_id; pre.subject_id = c.subject_id;
        pre.day_no = maxDay + 1;
        pre.date = c.start_date ? lpDateFromStart(c.start_date, maxDay + 1) : '';
      }
      go('planedit', pre);
    },
    addday: function (t) {
      var c = acadFind(chaptersTbl, t.dataset.id);
      var maxDay = allPlans.filter(function (p) { return p.chapter_id === c.id; }).reduce(function (m, p) { return Math.max(m, Number(p.day_no) || 0); }, 0);
      go('planedit', {
        chapter_id: c.id, class_id: c.class_id, subject_id: c.subject_id, day_no: maxDay + 1,
        date: c.start_date ? lpDateFromStart(c.start_date, maxDay + 1) : ''
      });
    },
    edit: function (t) { go('planedit', { id: t.dataset.id, from: tab }); },
    del: function (t) {
      var row = acadFind(allPlans, t.dataset.id); if (!row) return;
      confirmBox('Delete this lesson day (' + (row.topic || 'day ' + (row.day_no || '?')) + ')?', function () { return deleteRow('lesson_plans', row.id); });
    },
    done: async function (t) {
      await updateRow('lesson_plans', t.dataset.id, { done: !!t.checked });
      await render('lessonplans', params);
    },
    eval: function (t) {
      var row = acadFind(allPlans, t.dataset.id); if (!row) return;
      go('dailysubmission', { cls: row.class_id, subj: row.subject_id, date: row.date });
    },
    chdates: async function (t) {
      var s = q('#chStart', holder).value, e = q('#chEnd', holder).value;
      await updateRow('chapters', t.dataset.id, { start_date: s || '', end_date: e || '' });
      await render('lessonplans', params);
    },
    masterlp: function () {
      if (typeof window.lpMasterOpenModal === 'function') {
        window.lpMasterOpenModal(L, chaptersTbl, allPlans, function () { render('lessonplans', params); });
      }
    },
    acadcal: function () {
      if (typeof window.acadCalOpenModal === 'function') {
        window.acadCalOpenModal(function () { render('lessonplans', params); });
      }
    },
    push1: function (t) {
      var row = acadFind(allPlans, t.dataset.id);
      if (!row || typeof window.lpPushDayForwardModal !== 'function') return;
      var chDays = allPlans.filter(function (p) { return p.chapter_id === row.chapter_id; });
      window.lpPushDayForwardModal(L, row, chDays, function () { render('lessonplans', params); });
    },
    doneearly: function (t) {
      var row = acadFind(allPlans, t.dataset.id);
      if (!row || typeof window.lpDoneEarlyShift !== 'function') return;
      var chDays = allPlans.filter(function (p) { return p.chapter_id === row.chapter_id; });
      window.lpDoneEarlyShift(row, chDays, function () { render('lessonplans', params); });
    },
    extend1: function (t) {
      var row = acadFind(allPlans, t.dataset.id);
      if (!row || typeof window.lpExtendDayShift !== 'function') return;
      var chDays = allPlans.filter(function (p) { return p.chapter_id === row.chapter_id; });
      window.lpExtendDayShift(row, chDays, function () { render('lessonplans', params); });
    },
    insertafter: function (t) {
      var row = acadFind(allPlans, t.dataset.id);
      if (!row || typeof window.lpInsertDayAfterModal !== 'function') return;
      var chDays = allPlans.filter(function (p) { return p.chapter_id === row.chapter_id; });
      window.lpInsertDayAfterModal(row, chDays, function () { render('lessonplans', params); });
    },
    secplanner: async function (t) {
      var c = acadFind(chaptersTbl, t.dataset.id);
      var srcDays = allPlans.filter(function (p) { return p.chapter_id === c.id; })
        .sort(function (a, b) { return (Number(a.day_no) || 0) - (Number(b.day_no) || 0); });
      if (!srcDays.length) { showToast('Add at least 1 lesson day to this chapter first.', 'warning'); return; }
      var srcClsObj = L.classById[c.class_id] || {};
      var srcBase = clsBase(srcClsObj);
      var srcSubName = String((L.subjectById[c.subject_id] || {}).name || '').trim().toLowerCase();
      var g = chapGroupOf(chaptersTbl, L.classes, L.subjects, c);
      var existingByClsId = {};
      (g ? g.rows : [c]).forEach(function (r) { existingByClsId[r.class_id] = r; });

      /* Include EVERY section of this base class, even if the chapter hasn't been created in that section yet */
      var allSecClasses = L.classes.filter(function (cl) { return clsBase(cl) === srcBase; });
      var secRows = allSecClasses.map(function (cl) {
        if (existingByClsId[cl.id]) return existingByClsId[cl.id];
        var matchSub = L.subjects.find(function (s) {
          return s.class_id === cl.id && String(s.name || '').trim().toLowerCase() === srcSubName;
        });
        return {
          id: '__new__:' + cl.id,
          class_id: cl.id,
          subject_id: matchSub ? matchSub.id : c.subject_id,
          section: cl.section || '(no section)',
          start_date: '',
          _isNew: true
        };
      });
      var allRt = [];
      try { allRt = await allCached('routine'); } catch (e) { allRt = []; }

      var tableRows = secRows.map(function (r) {
        var rDays = allRt.filter(function (rt) {
          return rt.class_id === r.class_id && (!r.subject_id || !rt.subject_id || rt.subject_id === r.subject_id);
        }).map(function (rt) { return rt.day; }).filter(Boolean);
        var uniqDays = [];
        rDays.forEach(function (d) { if (uniqDays.indexOf(d) < 0) uniqDays.push(d); });
        var curCount = allPlans.filter(function (p) { return p.chapter_id === r.id; }).length;
        var hasMine = inScopeClass(r.class_id) || uniqDays.length > 0;
        return '<tr data-sec-ch="' + esc(r.id) + '">' +
          '<td style="text-align:center"><input type="checkbox" class="sp-chk"' + (hasMine ? ' checked' : '') + '></td>' +
          '<td><b>' + esc(r.section || '(no section)') + '</b></td>' +
          '<td>' + (uniqDays.length ? uniqDays.map(function (d) { return chip(d.slice(0, 3), 'blue'); }).join(' ') : '<span class="muted">Sun–Thu (no routine)</span>') + '</td>' +
          '<td style="text-align:center">' + chip(curCount + ' / ' + srcDays.length + 'd', curCount >= srcDays.length ? 'green' : 'amber') + '</td>' +
          '<td><input type="date" class="sp-start" value="' + esc(r.start_date || c.start_date || ymd()) + '"></td>' +
        '</tr>';
      }).join('');

      var body = '<p class="muted" style="margin-top:0;font-size:13px">Set each section\'s <b>Start date</b> below. Clicking <b>Sync &amp; Schedule All</b> copies missing master days (' + srcDays.length + ' day(s)) and assigns dates using <b>each section\'s own Routine</b>.</p>' +
        '<div class="tablewrap"><table class="table" style="margin:0;font-size:13px">' +
          '<thead><tr><th style="width:32px"></th><th>Section</th><th>Routine Days</th><th>Planned</th><th>Start Date</th></tr></thead>' +
          '<tbody>' + tableRows + '</tbody>' +
        '</table></div>';

      modal('Section-wise Lesson Plan & Schedule — ' + c.title, body, async function (bg) {
        var totalScheduled = 0;
        var rowsDom = qa('tr[data-sec-ch]', bg);
        for (var ri = 0; ri < rowsDom.length; ri++) {
          var tr = rowsDom[ri];
          var chk = q('.sp-chk', tr);
          if (chk && !chk.checked) continue;
          var chIdTarget = tr.dataset.secCh;
          var startStr = (q('.sp-start', tr) || {}).value || '';
          var targetCh = null;
          if (chIdTarget.indexOf('__new__:') === 0) {
            var newClsId = chIdTarget.slice(8);
            var matchSub = L.subjects.find(function (s) {
              return s.class_id === newClsId && String(s.name || '').trim().toLowerCase() === srcSubName;
            });
            targetCh = await insertRow('chapters', {
              class_id: newClsId,
              subject_id: matchSub ? matchSub.id : c.subject_id,
              title: c.title,
              order_no: Number(c.order_no) || 0,
              start_date: startStr,
              end_date: '',
              status: 'planned'
            });
          } else {
            targetCh = acadFind(chaptersTbl, chIdTarget);
            if (!targetCh) continue;
            if (startStr && startStr !== targetCh.start_date) {
              await updateRow('chapters', targetCh.id, { start_date: startStr });
            }
          }

          /* Copy missing master days */
          var exist = allPlans.filter(function (p) { return p.chapter_id === targetCh.id; });
          var existMap = {};
          exist.forEach(function (p) { existMap[Number(p.day_no) || 0] = p; });
          for (var di = 0; di < srcDays.length; di++) {
            var sd = srcDays[di];
            var dNo = Number(sd.day_no) || (di + 1);
            if (!existMap[dNo]) {
              var created = await insertRow('lesson_plans', {
                class_id: targetCh.class_id, subject_id: targetCh.subject_id, chapter_id: targetCh.id,
                day_no: dNo, period: sd.period || 0, date: '',
                topic: sd.topic || '', outcomes: sd.outcomes || '', success_criteria: sd.success_criteria || '',
                starter: sd.starter || '', main_flow: sd.main_flow || '', group_work: sd.group_work || '',
                wrapup: sd.wrapup || '', materials: sd.materials || '', differentiation: sd.differentiation || '',
                cw: sd.cw || '', hw: sd.hw || '', done: false
              });
              existMap[dNo] = created;
            }
          }

          /* Schedule dates using this section's Routine */
          if (startStr) {
            var rtRows = allRt.filter(function (rt) {
              return rt.class_id === targetCh.class_id && (!targetCh.subject_id || !rt.subject_id || rt.subject_id === targetCh.subject_id);
            });
            var allowed = {};
            rtRows.forEach(function (rt) { if (rt.day) allowed[String(rt.day).trim().toLowerCase()] = true; });
            var hasRt = Object.keys(allowed).length > 0;
            var orderedDays = Object.keys(existMap).map(Number).sort(function (a, b) { return a - b; });
            var cur = new Date(startStr + 'T00:00:00');
            for (var k = 0; k < orderedDays.length; k++) {
              var safety = 0;
              while (safety < 120) {
                var dn = dayName(ymd(cur)).toLowerCase();
                if (hasRt ? !!allowed[dn] : (dn !== 'friday' && dn !== 'saturday')) break;
                cur.setDate(cur.getDate() + 1);
                safety++;
              }
              await updateRow('lesson_plans', existMap[orderedDays[k]].id, { date: ymd(cur) });
              totalScheduled++;
              cur.setDate(cur.getDate() + 1);
            }
          }
        }
        showToast('Synced & scheduled ' + totalScheduled + ' lesson day(s) across ' + rowsDom.length + ' section(s)!', 'success');
        await render('lessonplans', params);
      }, 'Sync & Schedule All');
    },
    clearchplan: function (t) {
      var c = acadFind(chaptersTbl, t.dataset.id);
      if (!c) return;
      var cnt = allPlans.filter(function (p) { return p.chapter_id === c.id; }).length;
      if (!cnt) { showToast('No lesson days to delete for this section.', 'warning'); return; }
      confirmBox('Delete all ' + cnt + ' lesson day(s) for ' + clsName(L.classById[c.class_id]) + ' — ' + c.title + '?', async function () {
        await deleteWhere('lesson_plans', function (p) { return p.chapter_id === c.id; });
        showToast('Deleted ' + cnt + ' lesson day(s).');
        await render('lessonplans', params);
      });
    },
    autofill: async function (t) {
      var c = acadFind(chaptersTbl, t.dataset.id);
      var sInp = q('#chStart', holder);
      var startStr = (sInp && sInp.value) || c.start_date;
      if (!startStr) { showToast('Pick a Chapter start date first.', 'warning'); return; }
      if (sInp && sInp.value && sInp.value !== c.start_date) {
        await updateRow('chapters', c.id, { start_date: sInp.value });
      }
      var days = allPlans.filter(function (p) { return p.chapter_id === c.id; })
        .sort(function (a, b) { return (Number(a.day_no) || 0) - (Number(b.day_no) || 0); });
      if (!days.length) { showToast('No lesson days under this chapter yet.', 'warning'); return; }

      /* Match this section + subject's actual Routine days (e.g. Sun, Mon, Wed) */
      var rtRows = [];
      try {
        rtRows = (await allCached('routine')).filter(function (r) {
          return r.class_id === c.class_id && (!c.subject_id || !r.subject_id || r.subject_id === c.subject_id);
        });
      } catch (e) { rtRows = []; }
      var allowedDays = {};
      rtRows.forEach(function (r) { if (r.day) allowedDays[String(r.day).trim().toLowerCase()] = true; });
      var hasRoutine = Object.keys(allowedDays).length > 0;

      var cur = new Date(startStr + 'T00:00:00');
      var assigned = 0;
      for (var i = 0; i < days.length; i++) {
        var safety = 0;
        while (safety < 120) {
          var dn = dayName(ymd(cur)).toLowerCase();
          var isWorking = hasRoutine ? !!allowedDays[dn] : (dn !== 'friday' && dn !== 'saturday');
          if (isWorking) break;
          cur.setDate(cur.getDate() + 1);
          safety++;
        }
        await updateRow('lesson_plans', days[i].id, { date: ymd(cur) });
        assigned++;
        cur.setDate(cur.getDate() + 1);
      }
      showToast('Scheduled ' + assigned + ' day(s) using ' + (hasRoutine ? 'this section\'s Routine' : 'Sun–Thu') + '.', 'success');
      await render('lessonplans', params);
    },
    copyplan: async function (t) {
      var c = acadFind(chaptersTbl, t.dataset.id);
      var srcDays = allPlans.filter(function (p) { return p.chapter_id === c.id; })
        .sort(function (a, b) { return (Number(a.day_no) || 0) - (Number(b.day_no) || 0); });
      if (!srcDays.length) { showToast('Add lesson days to this chapter first.', 'warning'); return; }
      var g = chapGroupOf(chaptersTbl, L.classes, L.subjects, c);
      var others = (g ? g.rows : []).filter(function (r) { return r.id !== c.id; });
      if (!others.length) { showToast('No other sections have this chapter yet.', 'warning'); return; }
      var copied = 0;
      for (var oi = 0; oi < others.length; oi++) {
        var dst = others[oi];
        var exist = allPlans.filter(function (p) { return p.chapter_id === dst.id; });
        var existMap = {};
        exist.forEach(function (p) { existMap[Number(p.day_no) || 0] = true; });
        for (var di = 0; di < srcDays.length; di++) {
          var sd = srcDays[di];
          if (existMap[Number(sd.day_no) || 0]) continue;
          await insertRow('lesson_plans', {
            class_id: dst.class_id, subject_id: dst.subject_id, chapter_id: dst.id,
            day_no: sd.day_no, period: sd.period || 0, date: '',
            topic: sd.topic || '', outcomes: sd.outcomes || '', success_criteria: sd.success_criteria || '',
            starter: sd.starter || '', main_flow: sd.main_flow || '', group_work: sd.group_work || '',
            wrapup: sd.wrapup || '', materials: sd.materials || '', differentiation: sd.differentiation || '',
            cw: sd.cw || '', hw: sd.hw || '', done: false
          });
          copied++;
        }
      }
      showToast('Copied ' + copied + ' master day(s) to ' + others.length + ' other section(s).', 'success');
      await render('lessonplans', params);
    },
    import: function () { acadImportDaysModal(L, chaptersTbl, { cls: cls, subj: subj, ch: chId }); },
    'print-day': function () { lpPrintDay(L, chaptersTbl, allPlans, date, cls); },
    'print-chapter': function () {
      if (!chId && tab !== 'chapter') { showToast('Pick the chapter in the Whole chapter tab first.', 'warning'); return; }
      var c = acadFind(chaptersTbl, chId);
      if (!c) { showToast('Pick a chapter first.', 'warning'); return; }
      lpPrintChapter(L, c, allPlans.filter(function (p) { return p.chapter_id === c.id; }));
    },
    'print-range': function () { acadPrintRangeModal(L, allPlans, cls); }
  });
}

/* ============================ 4b. The lesson plan page ============================
   He asked for the plan form on a full page instead of a dialog: every field in
   sight at once, plain boxes to paste into, and the maths shown as maths. */

async function renderPlanEdit(holder, params) {
  params = params || {};
  var L = await lookups();
  var chaptersTbl = await allCached('chapters');
  var allPlans = await allCached('lesson_plans');
  var data = params.id ? acadFind(allPlans, params.id) : null;

  if (params.id && !data) {
    holder.innerHTML = page('Lesson plan', '', '') +
      emptyState('That lesson day is not in your plans any more — it may have been deleted.');
    return;
  }
  if (!data) {
    data = {
      date: params.date || '',
      class_id: params.class_id || acadPickRow(scopeClasses(L.classes), params.cls || ''),
      subject_id: params.subject_id || '',
      chapter_id: params.chapter_id || '',
      day_no: Number(params.day_no) || 0,
      period: Number(params.period) || 0
    };
  }

  var fields = LP_FIELDS.filter(function (f) { return f.name !== 'class_id'; }).map(function (f) {
    var g = Object.assign({}, f);
    if (f.name === 'subject_id') g.options = acadSubjectOpts(L, data.class_id || '', '— No subject —');
    if (f.name === 'chapter_id') g.options = acadChapterOpts(chaptersTbl, L, data.class_id || '', data.subject_id || '', true);
    if (f.name === 'date') g.label = 'Date (blank = take it from the chapter start)';
    return g;
  });

  var html = page(data.id ? 'Edit lesson day' : 'Add lesson day',
    'Everything is on this one screen — type or paste, then save.',
    '<button class="btn ghost" data-act="back">Back to lesson plans</button>');

  html += '<div class="plan-bar">' +
    clsSectionFilterHtml(mineFirst(L.classes), data.class_id || '', { single: true }) +
    '<input type="hidden" name="class_id" id="planClass" value="' + esc(data.class_id || '') + '">' +
    '</div>';

  html += card('This lesson',
    '<div class="plan-cols">' + acadFormHtml(fields, data) + '</div>' +
    '<div class="plan-math-hint" id="planHint"></div>');

  html += card('How it will read',
    '<div class="plan-math-hint">Write maths between dollar signs — <code>$x^2+3x$</code>, <code>$\\frac{a}{b}$</code>, ' +
    '<code>$\\angle ABC=90^\\circ$</code>. It shows as real maths here, on the plan, and in print.</div>' +
    '<div class="plan-preview" id="planPreview"></div>');

  html += '<div class="plan-bar">' +
    '<button class="btn" data-act="save">' + (data.id ? 'Save changes' : 'Save lesson day') + '</button>' +
    (data.id ? '' : '<button class="btn ghost" data-act="save-next">Save and add the next day</button>') +
    '<button class="btn ghost" data-act="back">Cancel</button>' +
    '<span class="scope-note" id="planMsg"></span></div>';

  holder.innerHTML = html;
  typesetMath(holder);

  var hidden = q('#planClass', holder);
  var subjSel = q('[name="subject_id"]', holder);
  var chSel = q('[name="chapter_id"]', holder);
  var dayInp = q('[name="day_no"]', holder);
  var msg = q('#planMsg', holder);
  var hint = q('#planHint', holder);

  function showHint() {
    var ch = acadFind(chaptersTbl, chSel ? chSel.value : '');
    if (!ch || !ch.start_date) { hint.textContent = ''; return; }
    var n = Number(dayInp && dayInp.value) || 1;
    hint.textContent = 'Day ' + n + ' of “' + ch.title + '” falls on ' + lpDateFromStart(ch.start_date, n) +
      ' (Friday and Saturday are skipped).';
  }
  function refreshDeps() {
    var cid = hidden ? hidden.value : '';
    if (subjSel) acadFillSelect(subjSel, acadSubjectOpts(L, cid, '— No subject —'), subjSel.value);
    if (chSel) acadFillSelect(chSel, acadChapterOpts(chaptersTbl, L, cid, subjSel ? subjSel.value : '', true), chSel.value);
    showHint();
  }
  function updatePreview() {
    var box = q('#planPreview', holder);
    if (!box) return;
    var t = (q('[name="topic"]', holder) || {}).value || '';
    var cw = (q('[name="cw"]', holder) || {}).value || '';
    var hw = (q('[name="hw"]', holder) || {}).value || '';
    box.innerHTML = '<b>' + esc(t || '— no topic yet —') + '</b>' +
      (cw ? '<div style="margin-top:6px"><span class="muted">CW:</span> ' + esc(cw) + '</div>' : '') +
      (hw ? '<div style="margin-top:4px"><span class="muted">HW:</span> ' + esc(hw) + '</div>' : '');
    typesetMath(box);
  }

  wireClsSectionFilter(holder, function (v) { if (hidden) hidden.value = v; refreshDeps(); });
  if (subjSel) subjSel.onchange = refreshDeps;
  if (chSel) chSel.onchange = showHint;
  if (dayInp) dayInp.oninput = showHint;
  qa('input, textarea', holder).forEach(function (inp) { inp.addEventListener('input', updatePreview); });
  showHint();
  updatePreview();

  function saveRow(next) {
    return (async function () {
      if (!hidden.value) { showToast('Pick a class first.', 'warning'); return; }
      msg.textContent = 'Saving…';
      try {
        var v = readForm(holder, fields);
        v.class_id = hidden.value;
        var row = lpRowFromForm(v, chaptersTbl);
        if (data.id) await updateRow('lesson_plans', data.id, row);
        else await insertRow('lesson_plans', row);
        showToast('Lesson day saved.', 'success');
        if (next) {
          go('planedit', {
            class_id: row.class_id, subject_id: row.subject_id || '', chapter_id: row.chapter_id || '',
            day_no: (Number(row.day_no) || 1) + 1, date: lpDateFromStart(row.date, 2), from: params.from || 'day'
          });
        } else {
          go('lessonplans', { tab: params.from || 'day', date: row.date, cls: row.class_id });
        }
      } catch (e) {
        msg.textContent = '';
        showToast(e && e.message || 'Could not save.', 'error');
      }
    })();
  }

  acadWireScreen(holder, {
    save: function () { return saveRow(false); },
    'save-next': function () { return saveRow(true); },
    back: function () { go('lessonplans', { tab: params.from || 'day', date: params.date || ymd(), cls: params.cls || '' }); }
  });
}

/* shared: build a lesson_plans row from form values, with auto date + day no */
function lpRowFromForm(v, chaptersTbl) {
  var row = {
    date: v.date || '', class_id: v.class_id, subject_id: acadNull(v.subject_id), chapter_id: acadNull(v.chapter_id),
    day_no: Number(v.day_no) || 0, period: Number(v.period) || 0, topic: v.topic || '',
    outcomes: v.outcomes || '', success_criteria: v.success_criteria || '',
    starter: v.starter || '', main_flow: v.main_flow || '', group_work: v.group_work || '',
    wrapup: v.wrapup || '', materials: v.materials || '', differentiation: v.differentiation || '',
    cw: v.cw || '', hw: v.hw || '', notes: '', done: (v.done === 'true')
  };
  if (!row.date && row.chapter_id) {
    var ch = acadFind(chaptersTbl, row.chapter_id);
    if (ch && ch.start_date) row.date = lpDateFromStart(ch.start_date, row.day_no || 1);
  }
  if (!row.date) throw new Error('Give a date, or pick a chapter that has a start date.');
  return row;
}

/* ---- Import days (JSON), like the old app's ChatGPT import ---- */
function acadImportDaysModal(L, chaptersTbl, ctx) {
  var ch = acadFind(chaptersTbl, ctx.ch);
  var sample = '[\n  { "day": 1, "topic": "Introduction to measurement", "outcomes": "Students will be able to read scale", "success": "Solve 3 board examples", "starter": "Recap units of length", "main": "Explain standard units, board work", "group": "Measure desk length in pairs", "wrapup": "Oral questions", "materials": "Scale, tape", "diff": "Extra help for weak", "cw": "Ex 3.1 Q1-4", "hw": "Ex 3.1 Q5-8" }\n]';
  var body =
    (ch ? '<p class="muted" style="font-size:13px">Importing into <b>' + esc((L.classById[ch.class_id] || {}).name ? clsName(L.classById[ch.class_id]) : '?') + ' · ' + esc((L.subjectById[ch.subject_id] || {}).name || '?') + ' · ' + esc(ch.title) + '</b>. Day dates fill from the chapter start date unless each row carries its own "date".</p>'
        : '<p class="muted" style="font-size:13px">Open the Whole chapter tab and pick a chapter first, so the rows know where to go.</p>') +
    '<div class="field"><label>Day rows as JSON (keys: day, date, topic, outcomes, success, starter, main, group, wrapup, materials, diff, cw, hw)</label>' +
    '<textarea name="json" rows="10" style="font-family:monospace;font-size:12px" placeholder=\'' + esc(sample) + '\'></textarea></div>';
  modal('Import days (JSON)', body, async function (bg) {
    if (!ch) throw new Error('Pick a chapter in the Whole chapter tab first.');
    var raw = q('[name=json]', bg).value.trim();
    if (!raw) throw new Error('Paste the JSON day rows first.');
    var arr;
    try { arr = JSON.parse(raw); } catch (e) { throw new Error('That is not valid JSON: ' + e.message); }
    if (!Array.isArray(arr)) arr = [arr];
    if (!arr.length) throw new Error('No rows found in the JSON.');
    var rows = arr.map(function (d, i) {
      var dayNo = Number(d.day || d.day_no || i + 1);
      var row = {
        date: d.date || (ch.start_date ? lpDateFromStart(ch.start_date, dayNo) : ''),
        class_id: ch.class_id, subject_id: acadNull(ch.subject_id), chapter_id: ch.id,
        day_no: dayNo, period: Number(d.period) || 0, topic: d.topic || '',
        outcomes: d.outcomes || d['learning outcomes'] || '', success_criteria: d.success || d.success_criteria || '',
        starter: d.starter || '', main_flow: d.main || d.main_flow || '', group_work: d.group || d.group_work || '',
        wrapup: d.wrapup || '', materials: d.materials || '', differentiation: d.diff || d.differentiation || '',
        cw: d.cw || '', hw: d.hw || '', notes: '', done: false
      };
      if (!row.date) throw new Error('Row ' + dayNo + ' has no date and the chapter has no start date to compute one.');
      return row;
    });
    await insertMany('lesson_plans', rows);
    showToast('Imported ' + rows.length + ' day(s).', 'success');
  }, 'Import ' + 'days');
}

/* ---- Print: one day, or the whole chapter table ---- */
function lpPrintWindow(title, bodyHtml) {
  var w = window.open('', '_blank');
  /* the popup is a blank document, so library paths must be absolute */
  var base = appBaseUrl();
  w.document.write('<!DOCTYPE html><html><head><title>' + esc(title) + '</title>' +
    '<script src="' + base + 'js/math.js"></script>' +
    '<script async src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js"></script>' +
    '<style>' +
    '@page{size:A4 landscape;margin:10mm}' +
    'body{font-family:Arial,sans-serif;padding:14px;color:#111}h1{font-size:19px;margin:0 0 2px}h2{font-size:15px;margin:14px 0 6px}' +
    '.sub{color:#555;font-size:12px;margin:0 0 10px}' +
    'table{width:100%;border-collapse:collapse;margin-top:6px;font-size:11px}th,td{border:1px solid #bbb;padding:4px 5px;text-align:left;vertical-align:top}' +
    'th{background:#eee}.plan{border:1px solid #999;border-radius:6px;padding:8px 10px;margin:8px 0;page-break-inside:avoid}' +
    '.plan h3{margin:0 0 6px;font-size:15px}.row2{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px;font-size:12.5px}' +
    '.k{color:#555;font-weight:700}.cw{color:#1d4ed8}.hw{color:#b91c1c}@media print{body{padding:0}}</style></head><body>' +
    bodyHtml + '</body></html>');
  w.document.close();
  w.focus();

  var printed = false;
  function startPrint() { if (printed) return; printed = true; try { w.print(); } catch (e) { /* popup closed */ } }
  setTimeout(function () {
    try {
      if (w.MathJax && w.MathJax.typesetPromise) { w.MathJax.typesetPromise([w.document.body]).then(startPrint, startPrint); }
    } catch (e) { /* no maths library — print the text as typed */ }
    setTimeout(startPrint, 2500);
  }, 250);
}
function lpBr(s) { return esc(s || '').replace(/\n/g, '<br>'); }

function lpPrintDay(L, chaptersTbl, allPlans, date, cls) {
  var plans = allPlans.filter(function (p) { return p.date === date && inScopePlan(p) && clsFilterMatch(L.classes, cls, p.class_id); });
  if (!plans.length) { showToast('No lesson days on ' + date + '.', 'warning'); return; }
  var body = '<h1>' + esc(dayName(date)) + ' · ' + esc(date) + '</h1><p class="sub">AFSCM Ideal School — lesson days plan</p>';
  plans.forEach(function (p) {
    var c = L.classById[p.class_id], s = L.subjectById[p.subject_id], ch = acadFind(chaptersTbl, p.chapter_id);
    body += '<div class="plan"><h3>' + esc(c ? clsName(c) : '?') + ' · ' + esc(s ? s.name : '—') + (ch ? ' · ' + esc(ch.title) : '') + '</h3>' +
      '<div class="row2">' +
      '<div><span class="k">Outcomes:</span> ' + lpBr(p.outcomes) + '</div>' +
      '<div><span class="k">Success criteria:</span> ' + lpBr(p.success_criteria) + '</div>' +
      '<div><span class="k">Starter:</span> ' + lpBr(p.starter) + '</div>' +
      '<div><span class="k">Main teaching:</span> ' + lpBr(p.main_flow) + '</div>' +
      '<div><span class="k">Group / pair work:</span> ' + lpBr(p.group_work) + '</div>' +
      '<div><span class="k">Wrap-up:</span> ' + lpBr(p.wrapup) + '</div>' +
      '<div><span class="k">Materials:</span> ' + lpBr(p.materials) + '</div>' +
      '<div><span class="k">Differentiation:</span> ' + lpBr(p.differentiation) + '</div>' +
      '</div>' +
      '<div style="margin-top:8px"><span class="k cw">CW:</span> ' + lpBr(p.cw) + ' &nbsp; <span class="k hw">HW:</span> ' + lpBr(p.hw) + '</div>' +
      '</div>';
  });
  lpPrintWindow('Lesson days ' + date, body);
}

function lpPrintChapter(L, ch, plans) {
  plans = plans.slice().sort(function (a, b) { return (Number(a.day_no) || 0) - (Number(b.day_no) || 0); });
  if (!plans.length) { showToast('This chapter has no days yet.', 'warning'); return; }
  var c = L.classById[ch.class_id], s = L.subjectById[ch.subject_id];
  var body = '<h1>' + esc(ch.title) + '</h1><p class="sub">' + esc(c ? clsName(c) : '?') + ' · ' + esc(s ? s.name : '?') +
    (ch.start_date ? ' · starts ' + esc(ch.start_date) : '') + (ch.end_date ? ' · ends ' + esc(ch.end_date) : '') + '</p>' +
    '<table><tr><th>Day</th><th>Date</th><th>Topic</th><th>Outcomes</th><th>Starter</th><th>Main teaching</th><th>Group work</th><th>Wrap-up</th><th>Materials</th><th>Differentiation</th><th>CW</th><th>HW</th></tr>' +
    plans.map(function (p) {
      return '<tr><td>' + esc(Number(p.day_no) || '') + '</td><td>' + esc(p.date || '') + '</td><td><b>' + lpBr(p.topic) + '</b></td>' +
        '<td>' + lpBr(p.outcomes) + '</td><td>' + lpBr(p.starter) + '</td><td>' + lpBr(p.main_flow) + '</td>' +
        '<td>' + lpBr(p.group_work) + '</td><td>' + lpBr(p.wrapup) + '</td><td>' + lpBr(p.materials) + '</td>' +
        '<td>' + lpBr(p.differentiation) + '</td><td class="cw">' + lpBr(p.cw) + '</td><td class="hw">' + lpBr(p.hw) + '</td></tr>';
    }).join('') + '</table>';
  lpPrintWindow('Chapter plan', body);
}

/* ============================ shared helpers ============================ */

/* event delegation bound to the current holder node (never to #screen), so
   listeners do not stack up across re-renders. Async handlers are trapped. */
function acadWireScreen(holder, handlers) {
  holder.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t || !holder.contains(t)) return;
    var fn = handlers[t.dataset.act];
    if (!fn) return;
    Promise.resolve().then(function () { return fn(t, e); }).catch(function (err) {
      var box = q('#screen .errorbox');
      if (!box) { box = el('<div class="errorbox"></div>'); q('#screen').prepend(box); }
      box.innerHTML = '<b>Something went wrong</b><br>' + esc(err && err.message || err);
    });
  });
  wireScopeToggle(holder);
}

/* edit + delete action buttons used by every table */
function acadEditDel(id) {
  return '<button class="btn small ghost" data-act="edit" data-id="' + esc(id) + '">Edit</button> ' +
    '<button class="btn small danger" data-act="del" data-id="' + esc(id) + '">Delete</button>';
}

/* form builder: same layout as ui.js formHtml(), but <select> keeps its name so
   readForm() can read it back. Supports text/number/date/textarea and options. */
function acadFormHtml(fields, data) {
  data = data || {};
  return fields.map(function (f) {
    var v = data[f.name] !== undefined && data[f.name] !== null ? data[f.name] : (f.default !== undefined ? f.default : '');
    var ctl;
    if (f.options) {
      ctl = selectHtml(f.name, f.options, v);
    } else if (f.type === 'textarea') {
      ctl = '<textarea name="' + esc(f.name) + '" rows="3">' + esc(v) + '</textarea>';
    } else {
      ctl = '<input name="' + esc(f.name) + '" type="' + (f.type || 'text') + '" value="' + esc(v) + '"' +
        (f.step ? ' step="' + f.step + '"' : '') + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') + '>';
    }
    return '<div class="field"><label>' + esc(f.label) + '</label>' + ctl + '</div>';
  }).join('');
}

function acadFind(arr, id) { for (var i = 0; i < (arr || []).length; i++) { if (arr[i].id === id) return arr[i]; } return null; }
function acadNull(v) { return (v === '' || v === undefined) ? null : v; }
function acadTeacherOf(L, id) { var t = (L.teachers || []).filter(function (x) { return x.id === id; })[0]; return t ? t.name : ''; }
/* heads in the room right now: a student who left or is inactive counts nowhere,
   so class sizes and chapter-test totals never include him */
function acadStudentCount(L, classId) {
  return L.students.filter(function (s) {
    return s.class_id === classId && s.status !== 'archived' && isMarkableStudent(s);
  }).length;
}

function acadTeacherOpts(L) {
  return [{ value: '', label: '— Unassigned —' }].concat((L.teachers || []).map(function (t) { return { value: t.id, label: t.name + (t.subject ? ' · ' + t.subject : '') }; }));
}
/* every class in the school, my ones on top — for forms and setup screens, where
   he is writing data rather than reading his own report */
function acadClassPickOpts(L, withAll) {
  var opts = mineFirst(L.classes).map(function (c) { return { value: c.id, label: clsName(c) }; });
  return withAll ? [{ value: '', label: 'All classes' }].concat(opts) : opts;
}
/* classVal is a class filter value: a classes-row id, 'all|EIGHT', or '' for all */
function acadSubjectOpts(L, classVal, withAll) {
  var ids = classVal ? clsFilterIds(L.classes, classVal) : null;
  var list = L.subjects.filter(function (s) { return !ids || ids.indexOf(s.class_id) >= 0; })
    .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  var opts = list.map(function (s) { return { value: s.id, label: s.name + (s.short_code ? ' [' + s.short_code + ']' : '') }; });
  /* two sections of one class each have their own subject row with the same name —
     show that name once, and let the pick mean "this subject in every section" */
  var seen = {};
  opts = opts.filter(function (o) {
    var k = String(o.label).toLowerCase();
    if (seen[k]) return false;
    seen[k] = 1; return true;
  });
  var blank = withAll === true ? 'All subjects' : (typeof withAll === 'string' ? withAll : null);
  return blank ? [{ value: '', label: blank }].concat(opts) : opts;
}
function acadSubjectName(L, subjectId) {
  var s = (L.subjectById || {})[subjectId];
  return s ? String(s.name).trim().toLowerCase() : '';
}
/* a picked subject covers the same-named subject in every section of the class */
function acadSubjectMatches(L, subj, rowSubjectId) {
  if (!subj) return true;
  if (subj === rowSubjectId) return true;
  var a = acadSubjectName(L, subj);
  return !!a && a === acadSubjectName(L, rowSubjectId);
}
function acadChapterOpts(chapters, L, classVal, subjectId, withBlank) {
  var ids = chapClassIds(L.classes, classVal);
  var pickIds = classVal ? clsFilterIds(L.classes, classVal) : null;
  var list = (chapters || []).filter(function (c) {
    return (!ids || ids.indexOf(c.class_id) >= 0) && acadSubjectMatches(L, subjectId, c.subject_id);
  });
  /* one entry per chapter name: the row of the picked section when that section
     has one, otherwise a section of his, otherwise the class-level row — so a
     name is never listed twice and the id always points at a row he can write on */
  var groups = chapGroups(list, L.classes, L.subjects);
  groups.sort(function (a, b) {
    return (Number(a.classOrder) || 0) - (Number(b.classOrder) || 0) ||
      (Number(a.order_no) || 0) - (Number(b.order_no) || 0) ||
      String(a.title).localeCompare(String(b.title));
  });
  var opts = groups.map(function (g) {
    var row = null;
    for (var i = 0; i < g.rows.length; i++) {
      if ((pickIds && pickIds.indexOf(g.rows[i].class_id) >= 0) ||
          (!pickIds && inScopeClass(g.rows[i].class_id))) { row = g.rows[i]; break; }
    }
    if (!row) row = g.rows[0];
    return { value: row.id, label: (Number(g.order_no) ? '#' + g.order_no + ' ' : '') + g.title };
  });
  return withBlank ? [{ value: '', label: '— None —' }].concat(opts) : opts;
}

function acadStatusOpts() {
  return [{ value: 'planned', label: 'Planned' }, { value: 'ongoing', label: 'Ongoing' }, { value: 'done', label: 'Done' }];
}
function acadStatusTone(s) { return s === 'done' ? 'green' : s === 'ongoing' ? 'amber' : 'gray'; }
function acadStatusChip(s) { var st = s || 'planned'; return chip(st.charAt(0).toUpperCase() + st.slice(1), acadStatusTone(st)); }
function acadNextStatus(s) {
  if (s === 'planned') return { value: 'ongoing', label: 'Ongoing' };
  if (s === 'ongoing') return { value: 'done', label: 'Done' };
  return { value: 'planned', label: 'Planned' };
}

/* render an options array to <option> markup, honouring the selected value */
function acadOptionsHtml(options, value) { return optionsHtml(options, value); }
/* replace a <select>'s options in place (used for class->subject->chapter links) */
function acadFillSelect(sel, options, value) { if (sel) sel.innerHTML = acadOptionsHtml(options, value); }

/* print every lesson day between two dates, in the same layout as 'Print this day' */
function acadPrintRangeModal(L, allPlans, cls) {
  var today = ymd();
  var weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);

  var body = '<div class="field"><label>Start date</label><input type="date" name="start" value="' + esc(ymd(weekAgo)) + '"></div>' +
    '<div class="field"><label>End date</label><input type="date" name="end" value="' + esc(today) + '"></div>' +
    '<p class="muted" style="font-size:13px">Prints ' + (getScope() === 'mine' ? 'your' : 'all') +
    ' lesson days in this range' + (cls ? ' for the class you have picked' : '') + '.</p>';

  modal('Print a range of lesson days', body, function (bg) {
    var start = q('[name="start"]', bg).value, end = q('[name="end"]', bg).value;
    if (!start || !end) throw new Error('Give both a start and an end date.');
    if (start > end) throw new Error('The start date is after the end date.');
    var chaptersTbl = null;
    return allCached('chapters').then(function (chs) {
      chaptersTbl = chs;
      var plans = allPlans.filter(function (p) {
        return p.date >= start && p.date <= end && inScopePlan(p) && clsFilterMatch(L.classes, cls, p.class_id);
      }).sort(function (a, b) {
        return String(a.date).localeCompare(String(b.date)) || (Number(a.period) || 0) - (Number(b.period) || 0);
      });
      if (!plans.length) throw new Error('No lesson days in this range. Try a wider range, or “All classes”.');
      var html = '<h1>Lesson days ' + esc(start) + ' to ' + esc(end) + '</h1>' +
        '<p class="sub">AFSCM Ideal School — ' + plans.length + ' lesson day(s)</p>';
      plans.forEach(function (p) {
        var c = L.classById[p.class_id], s = L.subjectById[p.subject_id], ch = acadFind(chaptersTbl, p.chapter_id);
        html += '<div class="plan"><h3>' + esc(p.date) + ' · ' + esc(c ? clsName(c) : '?') + ' · ' + esc(s ? s.name : '—') +
          (ch ? ' · ' + esc(ch.title) : '') + '</h3>' +
          (p.topic ? '<div class="row2"><div><span class="k">Topic:</span> ' + lpBr(p.topic) + '</div></div>' : '') +
          '<div><span class="k cw">CW:</span> ' + lpBr(p.cw) + ' &nbsp; <span class="k hw">HW:</span> ' + lpBr(p.hw) + '</div>' +
          '</div>';
      });
      lpPrintWindow('Lesson days ' + start + ' to ' + end, html);
    });
  }, 'Print');
}

/* ============================ 5. Chapter Performance ============================ */

/* Reads the real chapter-test tables: one test row per test, one mark row per
   student. A chapter with no test shows an honest dash instead of 0%. */
async function renderChapterPerformance(holder, params) {
  params = params || {};
  var cls = params.cls || '';
  var subj = params.subj || '';
  var L = await lookups();
  var chaptersTbl = await allCached('chapters');
  var tests = await chapterTestsAll();
  var allMarks = await chapterTestMarksAll();

  var ids = chapClassIds(L.classes, cls);
  var chapters = chaptersTbl
    .filter(function (c) { return inScopeChapterClass(L.classes, c.class_id) && (!ids || ids.indexOf(c.class_id) >= 0) && acadSubjectMatches(L, subj, c.subject_id); });

  /* a picked subject is one subject name, but each section has its own row —
     match the test's subject the same way so sections line up */
  var myTests = tests.filter(function (t) {
    return inScopeClass(t.class_id) && clsFilterMatch(L.classes, cls, t.class_id) && acadSubjectMatches(L, subj, t.subject_id);
  });
  var marksByTest = {};
  myTests.forEach(function (t) { marksByTest[t.id] = allMarks.filter(function (m) { return m.test_id === t.id; }); });
  /* a test hangs off one section's chapter row, but the chapter is the class's —
     so a test counts for the group whichever section row it was written on */
  function testsFor(rowIds) {
    return myTests.filter(function (t) { return rowIds.indexOf(t.chapter_id) >= 0; });
  }

  var groups = chapGroups(chapters, L.classes, L.subjects).sort(function (a, b) {
    return String(a.base).localeCompare(String(b.base)) ||
      (Number(a.classOrder) || 0) - (Number(b.classOrder) || 0) ||
      (Number(a.order_no) || 0) - (Number(b.order_no) || 0) ||
      String(a.title).localeCompare(String(b.title));
  });

  var html = page('Chapter Performance', 'How each chapter went in its chapter tests',
    '<button class="btn ghost" data-go="chaptertest">Chapter tests</button> ' +
    '<button class="btn ghost" data-go="chapters">Back to Chapters</button>');

  html += filterBar(
    scopeToggleHtml() +
    clsSectionFilterHtml(scopeClasses(L.classes), cls, { withAll: true }) +
    '<label>Subject</label><select id="cp-subj">' + acadOptionsHtml(acadSubjectOpts(L, cls, true), subj) + '</select>'
  );

  if (!groups.length) {
    html += card('Results', emptyState('No chapters found' + (cls || subj ? ' for the selected filters.' : '.')));
    holder.innerHTML = html;
  } else {
    var pickIds = cls ? clsFilterIds(L.classes, cls) : null;
    /* a class-level chapter row has no students of its own — the class word's
       biggest section says how many heads the chapter covers */
    var baseStudents = {};
    L.classes.forEach(function (c) {
      var b = clsBase(c);
      baseStudents[b] = Math.max(baseStudents[b] || 0, acadStudentCount(L, c.id));
    });
    var rows = groups.map(function (g) {
      var chTests = testsFor(g.rows.map(function (r) { return r.id; }));
      /* the row the Open button should carry: the picked section when it has one,
         otherwise a section of mine, otherwise whatever the group holds first */
      var rep = g.rows[0];
      for (var i = 0; i < g.rows.length; i++) {
        if ((pickIds && pickIds.indexOf(g.rows[i].class_id) >= 0) ||
            (!pickIds && inScopeClass(g.rows[i].class_id))) { rep = g.rows[i]; break; }
      }
      var studentCount = 0;
      g.rows.forEach(function (r) {
        studentCount = Math.max(studentCount, acadStudentCount(L, r.class_id));
      });
      if (pickIds) pickIds.forEach(function (id) {
        studentCount = Math.max(studentCount, acadStudentCount(L, id));
      });
      else if (!studentCount) studentCount = baseStudents[g.base] || 0;
      var collected = [], scores = 0, passed = 0, sumPct = 0, entered = 0, total = 0;
      chTests.forEach(function (t) {
        var full = Number(t.full_mark) || 0;
        var ms = marksByTest[t.id] || [];
        var st = ctStatsOf(ms, full, t.pass_pct, acadStudentCount(L, t.class_id) || studentCount);
        entered += st.entered; total += st.total;
        ms.forEach(function (m) {
          if (m.absent || !full) return;
          var pct = (Number(m.obtained) || 0) / full * 100;
          scores++; sumPct += pct; collected.push(pct);
          if (pct >= st.passPct) passed++;
        });
      });
      var avgPct = scores ? sumPct / scores : null;
      var passRate = scores ? passed / scores * 100 : null;
      return {
        chapter: { id: rep.id, title: g.title, class_id: rep.class_id, subject_id: rep.subject_id },
        className: g.base || '?',
        subjectName: g.subjectName || '?',
        status: g.status,
        studentCount: studentCount,
        testCount: chTests.length,
        entered: entered, total: total,
        avgPct: avgPct, passRate: passRate,
        highest: collected.length ? Math.max.apply(null, collected) : null,
        lowest: collected.length ? Math.min.apply(null, collected) : null,
        tests: chTests
      };
    });

    var tested = rows.filter(function (r) { return r.testCount; }).length;
    var withMarks = rows.filter(function (r) { return r.avgPct !== null; }).length;
    var pctSum = 0, pctN = 0;
    rows.forEach(function (r) { if (r.avgPct !== null) { pctSum += r.avgPct; pctN++; } });

    html += '<div class="stats">' +
      statTile(rows.length, 'Chapters', 'blue') +
      statTile(tested, 'With a test', 'amber') +
      statTile(withMarks, 'With marks', 'green') +
      statTile(myTests.length, 'Tests in this filter', 'gray') +
      statTile(pctN ? Math.round(pctSum / pctN) + '%' : '—', 'Average score', pctN && pctSum / pctN >= 50 ? 'green' : 'amber') +
      '</div>';

    var cols = [
      { label: 'Chapter', render: function (r) { return '<b>' + esc(r.chapter.title) + '</b>'; } },
      { label: 'Class', render: function (r) { return esc(r.className); } },
      { label: 'Subject', render: function (r) { return esc(r.subjectName); } },
      { label: 'Status', render: function (r) { return acadStatusChip(r.status); } },
      { label: 'Students', align: 'right', render: function (r) { return esc(r.studentCount); } },
      { label: 'Tests', align: 'right', render: function (r) {
          return r.testCount ? chip(String(r.testCount), 'blue') : '<span class="muted">—</span>';
        } },
      { label: 'Marks in', align: 'right', render: function (r) {
          if (!r.testCount) return '<span class="muted">—</span>';
          return chip(r.entered + ' / ' + r.total, r.entered && r.entered >= r.total ? 'green' : 'amber');
        } },
      { label: 'Avg %', align: 'right', render: function (r) {
          if (r.avgPct === null) return '<span class="muted">—</span>';
          var v = Math.round(r.avgPct);
          return chip(v + '%', v >= 70 ? 'green' : (v >= 50 ? 'amber' : 'red'));
        } },
      { label: 'Pass %', align: 'right', render: function (r) {
          if (r.passRate === null) return '<span class="muted">—</span>';
          var v = Math.round(r.passRate);
          return chip(v + '%', v >= 70 ? 'green' : (v >= 50 ? 'amber' : 'red'));
        } },
      { label: 'High / low', align: 'right', render: function (r) {
          if (r.highest === null) return '<span class="muted">—</span>';
          return esc(Math.round(r.highest)) + ' / ' + esc(Math.round(r.lowest));
        } },
      { label: '', render: function (r) {
          return '<button class="btn small ghost" data-go="chaptertest" data-cls="' + esc(r.chapter.class_id) + '" data-subj="' + esc(r.chapter.subject_id) + '">Open</button>';
        } }
    ];

    html += card('Chapter analysis', tableHtml(cols, rows, {
      empty: 'No chapters here yet.'
    }) + (myTests.length ? '' : '<p class="muted" style="font-size:13px;margin-top:10px">No chapter test in this filter yet — the percentages stay blank until you create one under Academics → Chapter test.</p>'));
    holder.innerHTML = html;
  }

  wireClsSectionFilter(holder, function (v) { go('chapterperf', { cls: v, subj: '' }); });
  var fsubj = q('#cp-subj', holder);
  if (fsubj) fsubj.onchange = function () { go('chapterperf', { cls: cls, subj: fsubj.value }); };
}

/* label + control inline inside a filter bar */
function acadStatWrap(tileHtml) { return '<span style="align-self:center;margin-left:auto">' + tileHtml + '</span>'; }

/* Registered screens: classes, subjects, chapters, lessonplans, chapterperf */
