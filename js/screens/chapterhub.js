/* Smart School — Chapter Hub: one page per chapter, everything about it in one place.
   Shows lesson plans, materials, CW/HW, questions, and performance data scoped to
   the chapter's class + subject. */

screen('chapterhub', { title: 'Chapter Hub', render: renderChapterHub });

var CHUB_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'plans', label: 'Lesson plans' },
  { key: 'materials', label: 'Materials' },
  { key: 'cwhw', label: 'CW / HW' },
  { key: 'questions', label: 'Questions' },
  { key: 'performance', label: 'Performance' }
];

function chubTabOf(k) {
  for (var i = 0; i < CHUB_TABS.length; i++) if (CHUB_TABS[i].key === k) return k;
  return 'overview';
}

async function renderChapterHub(holder, params) {
  params = params || {};
  var L = await lookups();
  if (!L.classes.length) {
    holder.innerHTML = page('Chapter Hub', '') +
      emptyState('No classes yet. Add one under Academics first.');
    return;
  }

  var clsRows = clsFilterRows(L.classes, params.cls);
  var clsId = (clsRows[0] || scopeClasses(L.classes)[0] || mineFirst(L.classes)[0]).id;
  var subjects = L.subjects.filter(function (s) { return s.class_id === clsId; });
  var subId = params.sub || (subjects.length ? subjects[0].id : '');
  var chapters = (await allCached('chapters')).filter(function (c) {
    return c.class_id === clsId && c.subject_id === subId;
  }).sort(function (a, b) { return (a.order_no || 0) - (b.order_no || 0); });

  var chId = params.ch || (chapters.length ? chapters[0].id : '');
  var ch = chapters.filter(function (c) { return c.id === chId; })[0] || null;

  var cls = L.classById[clsId] || {};
  var sub = L.subjectById[subId] || {};
  var tab = chubTabOf(params.tab);

  var html = page('Chapter Hub',
    (ch ? '#' + (ch.order_no || '?') + ' ' + ch.title : 'Pick a chapter') +
    ' — ' + (clsName(cls) || '?') + ' · ' + (sub.name || '?'),
    '<button class="btn ghost" data-go="chapters">All chapters</button>');

  var subOpts = subjects.map(function (s) {
    return { value: s.id, label: s.name };
  });
  var chOpts = chapters.map(function (c) {
    return { value: c.id, label: '#' + (c.order_no || '?') + ' ' + c.title };
  });

  html += filterBar(
    scopeToggleHtml() +
    clsSectionFilterHtml(scopeClasses(L.classes), clsId, { single: true }) +
    '<div class="field" style="margin:0;min-width:160px"><label>Subject</label>' +
    selectHtml('chub-sub', subOpts, subId) + '</div>' +
    '<div class="field" style="margin:0;min-width:200px"><label>Chapter</label>' +
    selectHtml('chub-ch', chOpts, chId) + '</div>'
  );

  if (!ch) {
    holder.innerHTML = html + emptyState('No chapters for this class + subject yet. Add one under Academics → Chapters.');
    chubBindFilters(holder, clsId, subId, chId, tab);
    return;
  }

  html += tabsHtml(CHUB_TABS, tab);
  if (params.flash) html += '<div class="okbox">' + esc(params.flash) + '</div>';

  var inner;
  if (tab === 'plans') inner = await chubPlans(L, ch, clsId, subId);
  else if (tab === 'materials') inner = await chubMaterials(L, ch, clsId, subId);
  else if (tab === 'cwhw') inner = await chubCwhw(L, ch, clsId, subId);
  else if (tab === 'questions') inner = await chubQuestions(L, ch, clsId, subId);
  else if (tab === 'performance') inner = await chubPerformance(L, ch, clsId, subId);
  else inner = await chubOverview(L, ch, cls, sub);

  holder.innerHTML = html + inner;
  chubBindFilters(holder, clsId, subId, chId, tab, L, ch);
}

function chubBindFilters(holder, clsId, subId, chId, tab, L, ch) {
  wireScopeToggle(holder);
  wireClsSectionFilter(holder, function (v) { go('chapterhub', { cls: v, tab: tab }); });
  var ss = q('#chub-sub', holder);
  if (ss) ss.onchange = function () { go('chapterhub', { cls: clsId, sub: this.value, tab: tab }); };
  var hs = q('#chub-ch', holder);
  if (hs) hs.onchange = function () { go('chapterhub', { cls: clsId, sub: subId, ch: this.value, tab: tab }); };
  qa('.tab', holder).forEach(function (b) {
    b.onclick = function () { go('chapterhub', { cls: clsId, sub: subId, ch: chId, tab: b.dataset.tab }); };
  });
  var addMtBtn = q('[data-act="chub-add-mt"]', holder);
  if (addMtBtn && ch) {
    addMtBtn.onclick = function () {
      var body = '<div class="field"><label>Test title (e.g. Micro Test 1, CT-1)</label><input name="mt-title" type="text" placeholder="CT-1"></div>' +
        '<div class="field"><label>Topic (shown on Student Report)</label><input name="mt-topic" type="text" placeholder="e.g. Venn diagrams"></div>' +
        '<div class="field"><label>Date</label><input name="mt-date" type="date" value="' + esc(ymd()) + '"></div>' +
        '<div class="field"><label>Full mark</label><input name="mt-full" type="number" min="1" value="10"></div>' +
        '<div class="field"><label>Pass %</label><input name="mt-pass" type="number" min="0" max="100" value="40"></div>';
      modal('Add micro-test for ' + ch.title, body, async function (bg) {
        var title = q('[name="mt-title"]', bg).value.trim() || 'Micro Test';
        var topic = q('[name="mt-topic"]', bg).value.trim();
        var date = q('[name="mt-date"]', bg).value;
        var full = Number(q('[name="mt-full"]', bg).value) || 10;
        var pass = Number(q('[name="mt-pass"]', bg).value) || 40;
        await insertRow('chapter_tests', {
          class_id: clsId,
          subject_id: subId,
          chapter_id: ch.id,
          title: title,
          note: topic,
          date: date,
          full_mark: full,
          pass_pct: pass
        });
        toast('Micro-test "' + title + '" added.');
      }, 'Create test');
    };
  }
  var printMtBtn = q('[data-act="chub-print-mt"]', holder);
  if (printMtBtn && ch && L) {
    printMtBtn.onclick = async function () {
      var tests = (await chapterTestsAll()).filter(function (t) { return t.chapter_id === ch.id; })
        .sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')) || String(ctLabel(a)).localeCompare(String(ctLabel(b))); });
      if (!tests.length) { toast('No micro-tests under this chapter yet.'); return; }
      var allMarks = await chapterTestMarksAll();
      var mMap = {};
      tests.forEach(function (t) { mMap[t.id] = {}; });
      allMarks.forEach(function (m) { if (mMap[m.test_id]) mMap[m.test_id][m.student_id] = m; });
      var stus = L.students.filter(function (s) {
        return s.class_id === clsId && (s.status || 'active').toLowerCase() !== 'archived';
      }).sort(function (a, b) {
        return String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true });
      });
      var totalFull = tests.reduce(function (s, t) { return s + (Number(t.full_mark) || 0); }, 0);
      var rows = stus.map(function (s) {
        var got = 0, app = 0;
        var cells = tests.map(function (t) {
          var m = mMap[t.id][s.id];
          if (!m) return '—';
          if (m.absent) return 'Ab';
          var v = Number(m.obtained) || 0;
          got += v; app++;
          return String(Math.round(v * 100) / 100);
        });
        var pct = totalFull > 0 && app > 0 ? Math.round((got / totalFull) * 1000) / 10 + '%' : '—';
        return { s: s, cells: cells, got: Math.round(got * 100) / 100, app: app, pct: pct, rank: '' };
      });
      var ranked = rows.filter(function (r) { return r.app > 0; }).slice().sort(function (a, b) { return b.got - a.got; });
      ranked.forEach(function (r, idx) { r.rank = (idx > 0 && ranked[idx - 1].got === r.got) ? ranked[idx - 1].rank : String(idx + 1); });
      var w = window.open('', '_blank');
      w.document.write('<!DOCTYPE html><html><head><title>' + esc(ch.title) + ' — Micro-Tests</title>' +
        '<style>@page{size:A4 landscape;margin:10mm}body{font-family:Arial,sans-serif;padding:12px;color:#111}h1{font-size:18px;margin:0 0 4px}.sub{color:#555;font-size:12px;margin:0 0 10px}' +
        'table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #bbb;padding:4px 5px;text-align:center}th{background:#eee}td:nth-child(2){text-align:left}@media print{body{padding:0}}</style></head><body>' +
        '<h1>' + esc(ch.title) + ' — Chapter Micro-Test Report</h1>' +
        '<p class="sub">' + esc(clsName(L.classById[clsId]) || '') + ' · ' + esc((L.subjectById[subId] || {}).name || '') + ' · ' + tests.length + ' test(s) · Total /' + totalFull + '</p>' +
        '<table><tr><th>Roll</th><th>Student</th>' +
        tests.map(function (t) { return '<th>' + esc(ctLabel(t)) + '<br><span style="font-weight:400;font-size:10px">/' + (Number(t.full_mark) || 0) + '</span></th>'; }).join('') +
        '<th>Total<br><span style="font-weight:400;font-size:10px">/' + totalFull + '</span></th><th>%</th><th>Rank</th></tr>' +
        rows.map(function (r) {
          return '<tr><td>' + esc(r.s.roll || '—') + '</td><td><b>' + esc(r.s.name) + '</b></td>' +
            r.cells.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') +
            '<td><b>' + (r.app ? esc(r.got) : '—') + '</b></td><td>' + esc(r.pct) + '</td><td>' + esc(r.rank || '—') + '</td></tr>';
        }).join('') + '</table></body></html>');
      w.document.close(); w.focus();
      setTimeout(function () { try { w.print(); } catch (e) {} }, 250);
    };
  }
}

/* ---- Overview tab ---- */
async function chubOverview(L, ch, cls, sub) {
  var stLabel = ch.status === 'done' ? 'Done' : (ch.status === 'ongoing' ? 'Ongoing' : 'Planned');
  var stTone = ch.status === 'done' ? 'green' : (ch.status === 'ongoing' ? 'amber' : 'gray');
  var days = '';
  if (ch.start_date && ch.end_date) {
    var d1 = new Date(ch.start_date), d2 = new Date(ch.end_date);
    var diff = Math.ceil((d2 - d1) / 86400000) + 1;
    days = diff > 0 ? diff + ' days' : 'Date issue';
  }

  var html = '<div class="stats">' +
    statTile(ch.order_no || '—', 'Chapter #', 'blue') +
    statTile(stLabel, 'Status', stTone) +
    statTile(ch.start_date || '—', 'Start date', 'gray') +
    statTile(ch.end_date || '—', 'End date', 'gray') +
    statTile(days || '—', 'Duration', 'gray') +
    '</div>';

  html += card('Chapter details', '<div class="list-row-wrap">' +
    '<div class="list-row"><span>Title</span><span><b>' + esc(ch.title) + '</b></span></div>' +
    '<div class="list-row"><span>Class</span><span>' + esc(clsName(cls) || '—') + '</span></div>' +
    '<div class="list-row"><span>Subject</span><span>' + esc(sub.name || '—') + '</span></div>' +
    '</div>');

  var g = chapGroupOf(await allCached('chapters'), L.classes, L.subjects, ch);
  if (g && g.rows.length > 1) {
    html += card('This chapter in every section', '<div class="list-row-wrap">' + g.rows.map(function (r) {
      return '<div class="list-row"><span>' + esc(r.section) + (r.id === ch.id ? ' <b>(this one)</b>' : '') + '</span>' +
        '<span>' + (r.start_date ? esc(r.start_date) : 'no start date') + ' → ' +
        (r.end_date ? esc(r.end_date) : 'no end date') + ' ' +
        chip(r.status.charAt(0).toUpperCase() + r.status.slice(1),
          r.status === 'done' ? 'green' : r.status === 'ongoing' ? 'amber' : 'gray') + '</span></div>';
    }).join('') + '</div>');
  }

  var chTests = [];
  try { chTests = (await chapterTestsAll()).filter(function (t) { return t.chapter_id === ch.id; }); } catch (e) { chTests = []; }
  var chMarks = [];
  try { chMarks = await chapterTestMarksAll(); } catch (e) { chMarks = []; }
  var mtHtml = chTests.length
    ? tableHtml([
        { label: 'Date', render: function (t) { return esc(t.date || '—'); } },
        { label: 'Test', render: function (t) { return '<b>' + esc(ctLabel(t)) + '</b>'; } },
        { label: 'Full', align: 'right', render: function (t) { return esc(Number(t.full_mark) || 0); } },
        { label: 'Entered', align: 'right', render: function (t) {
            return chMarks.filter(function (m) { return m.test_id === t.id; }).length;
          } },
        { label: '', render: function (t) {
            return '<button class="btn small ghost" data-go="chaptertest" data-test="' + esc(t.id) + '">Marks</button>';
          } }
      ], chTests)
    : emptyState('No micro-tests linked to this chapter yet.');
  html += card('Chapter micro-tests (' + chTests.length + ')',
    '<div class="chip-row" style="margin-bottom:10px">' +
      '<button class="btn small" data-act="chub-add-mt">+ Add micro-test</button>' +
      (chTests.length ? '<button class="btn small ghost" data-act="chub-print-mt">Print chapter report</button>' : '') +
    '</div>' + mtHtml);

  var links = '<div class="chip-row">' +
    '<button class="btn small" data-go="lessonplans" data-cls="' + esc(ch.class_id) + '" data-sub="' + esc(ch.subject_id) + '">Lesson plans</button>' +
    '<button class="btn small ghost" data-go="cwhw" data-cls="' + esc(ch.class_id) + '">CW / HW</button>' +
    '<button class="btn small ghost" data-go="chapters">All chapters</button>' +
    '</div>';
  html += card('Quick links', links);

  return html;
}

/* ---- Lesson plans tab ---- */
async function chubPlans(L, ch) {
  var plans = (await allCached('lesson_plans')).filter(function (p) {
    return p.chapter_id === ch.id;
  }).sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });

  if (!plans.length) {
    return card('Lesson plans for this chapter',
      emptyState('No lesson plans linked to this chapter yet.') +
      '<div class="chip-row"><button class="btn small" data-go="lessonplans" data-cls="' + esc(ch.class_id) + '">Add lesson plan</button></div>');
  }

  var cols = [
    { label: 'Date', render: function (r) { return esc(r.date || '—'); } },
    { label: 'Period', align: 'right', render: function (r) { return esc(r.period || '—'); } },
    { label: 'Topic', render: function (r) { return esc(r.topic || '—'); } },
    { label: 'Notes', render: function (r) { return esc(r.notes || '—'); } },
    { label: 'Status', render: function (r) { return r.done ? chip('Done', 'green') : chip('Pending', 'gray'); } }
  ];
  return card('Lesson plans · ' + plans.length + ' entries', tableHtml(cols, plans));
}

/* ---- Materials tab ---- */
async function chubMaterials(L, ch, clsId, subId) {
  var mats = (await allCached('materials')).filter(function (m) {
    return m.class_id === clsId && m.subject_id === subId;
  });

  if (!mats.length) {
    return card('Materials for ' + clsName(L.classById[clsId]) + ' · ' + (L.subjectById[subId] || {}).name,
      emptyState('No materials for this class + subject yet.') +
      '<div class="chip-row"><button class="btn small" data-go="materials">Add material</button></div>');
  }

  var cols = [
    { label: 'Title', render: function (r) { return esc(r.title || '—'); } },
    { label: 'Kind', render: function (r) { return chip(r.kind || 'link', 'blue'); } },
    { label: 'Link', render: function (r) {
      return r.url ? '<a href="' + esc(r.url) + '" target="_blank" rel="noopener">Open ↗</a>' : '—';
    } }
  ];
  return card('Materials · ' + mats.length, tableHtml(cols, mats));
}

/* ---- CW/HW tab ---- */
async function chubCwhw(L, ch, clsId, subId) {
  var entries = (await allCached('cwhw')).filter(function (e) {
    return e.class_id === clsId && e.subject_id === subId;
  }).sort(function (a, b) { return String(b.given_date || '').localeCompare(String(a.given_date || '')); });

  if (!entries.length) {
    return card('CW / HW for this subject',
      emptyState('No CW/HW entries for this class + subject yet.') +
      '<div class="chip-row"><button class="btn small" data-go="cwhw" data-cls="' + esc(clsId) + '">Add CW/HW</button></div>');
  }

  var statuses = await allCached('cwhw_status');
  var cols = [
    { label: 'Type', render: function (r) { return chip(r.type === 'cw' ? 'CW' : 'HW', r.type === 'cw' ? 'blue' : 'amber'); } },
    { label: 'Title', render: function (r) { return esc(r.title || '—'); } },
    { label: 'Given', render: function (r) { return esc(r.given_date || '—'); } },
    { label: 'Submit', render: function (r) { return esc(r.submit_date || '—'); } },
    { label: 'Done / Total', align: 'right', render: function (r) {
      var done = statuses.filter(function (s) { return s.entry_id === r.id && s.status === 'done'; }).length;
      var total = statuses.filter(function (s) { return s.entry_id === r.id; }).length;
      return esc(done) + ' / ' + esc(total);
    } }
  ];
  return card('CW / HW · ' + entries.length + ' entries', tableHtml(cols, entries));
}

/* ---- Questions tab ---- */
async function chubQuestions(L, ch) {
  var qs = (await allCached('questions')).filter(function (q) {
    return q.chapter_id === ch.id;
  }).sort(function (a, b) { return String(a.type || '').localeCompare(String(b.type || '')); });

  if (!qs.length) {
    return card('Questions for this chapter',
      emptyState('No questions linked to this chapter yet.') +
      '<div class="chip-row"><button class="btn small" data-go="quiz">Add questions</button></div>');
  }

  var cols = [
    { label: 'Type', render: function (r) { return chip((r.type || 'mcq').toUpperCase(), r.type === 'cq' ? 'green' : 'blue'); } },
    { label: 'Difficulty', render: function (r) { return esc(r.difficulty || '—'); } },
    { label: 'Body', render: function (r) { return esc((r.body || '').substring(0, 80)) + ((r.body || '').length > 80 ? '...' : ''); } },
    { label: 'Answer', render: function (r) { return esc(r.answer || '—'); } }
  ];
  return card('Questions · ' + qs.length, tableHtml(cols, qs));
}

/* ---- Performance tab ---- */
async function chubPerformance(L, ch, clsId, subId) {
  var roster = await rosterForClass(clsId);
  var exams = L.exams.filter(function (e) { return e.class_id === clsId; });
  var marks = await allCached('marks');

  var subMarks = marks.filter(function (m) {
    return m.subject_id === subId && roster.some(function (s) { return s.id === m.student_id; });
  });

  if (!subMarks.length) {
    return card('Performance for this subject',
      emptyState('No marks recorded yet for ' + (L.subjectById[subId] || {}).name + ' in this class.'));
  }

  var examPerf = {};
  subMarks.forEach(function (m) {
    if (!examPerf[m.exam_id]) examPerf[m.exam_id] = { obtained: 0, full: 0, count: 0 };
    if (m.part === 'total') {
      examPerf[m.exam_id].obtained += Number(m.obtained) || 0;
      examPerf[m.exam_id].full += Number(m.full) || 0;
      examPerf[m.exam_id].count++;
    }
  });

  var rows = Object.keys(examPerf).map(function (eid) {
    var exam = L.examById[eid] || {};
    var p = examPerf[eid];
    var pct = p.full > 0 ? (p.obtained / p.full * 100) : 0;
    return { exam: exam.name || '—', date: exam.exam_date || '—', avg: pct.toFixed(1) + '%', students: p.count };
  }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });

  var cols = [
    { label: 'Exam', render: function (r) { return esc(r.exam); } },
    { label: 'Date', render: function (r) { return esc(r.date); } },
    { label: 'Students', align: 'right', render: function (r) { return esc(r.students); } },
    { label: 'Class avg', align: 'right', render: function (r) {
      var pct = parseFloat(r.avg);
      return chip(r.avg, pct >= 60 ? 'green' : (pct >= 40 ? 'amber' : 'red'));
    } }
  ];
  return card('Exam performance · ' + (L.subjectById[subId] || {}).name, tableHtml(cols, rows));
}
