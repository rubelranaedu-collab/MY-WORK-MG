/* Smart School — Chapter test (CA) module.
   One home for class tests: create the test once with its full mark, enter every
   student's score in a single column, come back and edit it any time, see every
   test a class has ever had, and print the marksheet.

   Lives in academics.html next to Chapters, so it reuses that file's helpers
   (acadFormHtml, acadFind, acadNull, acadSubjectOpts, acadChapterOpts,
   acadWireScreen, readForm, modal, confirmBox). All the storage work is in
   js/data.js (chapterTestsAll, chapterTestMarksAll, ctStatsOf,
   saveChapterTestMarks, ctRememberedFull, ctRememberFull) so the Daily CW/HW
   screen writes to the very same two tables and the two never drift apart. */

screen('chaptertest', { title: 'Chapter test', render: renderChapterTestScreen });

async function renderChapterTestScreen(holder, params) {
  params = params || {};
  var L = await lookups();
  if (params.test) return await ctMarksView(holder, params, L);
  return await ctListView(holder, params, L);
}

/* ============================ 1. Every test of a class ============================ */

async function ctListView(holder, params, L) {
  var cls = params.cls || '';
  var subj = params.subj || '';
  var chapters = await allCached('chapters');
  var tests = await chapterTestsAll();
  var allMarks = await chapterTestMarksAll();

  var rows = tests.filter(function (t) {
    return inScopeClass(t.class_id) && clsFilterMatch(L.classes, cls, t.class_id) &&
      acadSubjectMatches(L, subj, t.subject_id);
  }).map(function (t) {
    var marks = allMarks.filter(function (m) { return m.test_id === t.id; });
    var total = acadStudentCount(L, t.class_id);
    var ch = acadFind(chapters, t.chapter_id);
    return {
      test: t, marks: marks, stats: ctStatsOf(marks, t.full_mark, t.pass_pct, total),
      className: clsName(L.classById[t.class_id]) || '?',
      subjectName: (L.subjectById[t.subject_id] || {}).name || '—',
      chapterTitle: ch ? ch.title : ''
    };
  }).sort(function (a, b) {
    return String(b.test.date || '').localeCompare(String(a.test.date || '')) ||
      String(a.className).localeCompare(String(b.className)) ||
      String(ctLabel(a.test)).localeCompare(String(ctLabel(b.test)));
  });

  var html = page('Chapter test', 'Create a test, enter the marks once, print the marksheet — chapter tests stay out of exam results',
    '<button class="btn ghost" data-go="chapters">Chapters</button> ' +
    '<button class="btn ghost" data-act="combined">Print combined</button> ' +
    '<button class="btn ghost" data-act="opts">Marksheet options</button> ' +
    '<button class="btn" data-act="add">+ New chapter test</button>');

  html += filterBar(
    scopeToggleHtml() +
    clsSectionFilterHtml(scopeClasses(L.classes), cls, { withAll: true }) +
    '<label>Subject</label><select id="ct-subj">' + acadOptionsHtml(acadSubjectOpts(L, cls, true), subj) + '</select>'
  );

  var entered = rows.filter(function (r) { return r.stats.entered; }).length;
  var waiting = rows.length - entered;
  var sumAppeared = 0, sumPct = 0, pctN = 0;
  rows.forEach(function (r) {
    sumAppeared += r.stats.appeared;
    if (r.stats.avgPct !== null) { sumPct += r.stats.avgPct; pctN++; }
  });

  html += '<div class="stats">' +
    statTile(rows.length, 'Tests' + (cls || subj ? ' in this filter' : ''), 'blue') +
    statTile(entered, 'Marks entered', 'green') +
    statTile(waiting, 'Waiting for marks', waiting ? 'amber' : 'gray') +
    statTile(sumAppeared, 'Scores saved', 'gray') +
    statTile(pctN ? Math.round(sumPct / pctN) + '%' : '—', 'Average score', pctN && sumPct / pctN >= 50 ? 'green' : 'amber') +
    '</div>';

  var cols = [
    { label: 'Date', render: function (r) {
        return r.test.date ? '<b>' + esc(r.test.date) + '</b><br><span class="muted" style="font-size:11px">' + esc(dayName(r.test.date)) + '</span>'
          : '<span class="muted">no date</span>';
      } },
    { label: 'Test', render: function (r) {
        return '<b>' + esc(ctLabel(r.test)) + '</b>' +
          (r.chapterTitle ? '<br><span class="muted" style="font-size:11px">' + esc(r.chapterTitle) + '</span>' : '');
      } },
    { label: 'Class', render: function (r) { return esc(r.className); } },
    { label: 'Subject', render: function (r) { return esc(r.subjectName); } },
    { label: 'Full', align: 'right', render: function (r) { return esc(Number(r.test.full_mark) || 0); } },
    { label: 'Entered', align: 'right', render: function (r) {
        var s = r.stats;
        if (!s.entered) return chip('0 / ' + s.total, 'gray');
        return chip(s.entered + ' / ' + s.total, s.notEntered ? 'amber' : 'green');
      } },
    { label: 'Avg %', align: 'right', render: function (r) { return ctPctChip(r.stats.avgPct); } },
    { label: 'Pass %', align: 'right', render: function (r) { return ctPctChip(r.stats.passRate); } },
    { label: 'Highest', align: 'right', render: function (r) {
        return r.stats.highest === null ? '<span class="muted">—</span>' : esc(ctNum(r.stats.highest));
      } },
    { label: '', render: function (r) {
        return '<button class="btn small" data-act="open" data-id="' + esc(r.test.id) + '">' + (r.stats.entered ? 'Open marks' : 'Enter marks') + '</button> ' +
          '<button class="btn small ghost" data-act="print" data-id="' + esc(r.test.id) + '">Print</button> ' +
          '<button class="btn small ghost" data-act="png" data-id="' + esc(r.test.id) + '">PNG</button> ' +
          '<button class="btn small ghost" data-act="edit" data-id="' + esc(r.test.id) + '">Edit</button> ' +
          '<button class="btn small danger" data-act="del" data-id="' + esc(r.test.id) + '">Delete</button>';
      } }
  ];

  html += card(cls || subj ? 'Tests in this filter' : (getScope() === 'mine' ? 'My chapter tests' : 'All chapter tests'),
    tableHtml(cols, rows, {
      empty: 'No chapter test yet. Click “+ New chapter test”, pick the class, subject, chapter and the full mark — then enter the scores in one column.'
    }));

  holder.innerHTML = html;
  wireClsSectionFilter(holder, function (v) { go('chaptertest', { cls: v, subj: '' }); });
  var fsubj = q('#ct-subj', holder);
  if (fsubj) fsubj.onchange = function () { go('chaptertest', { cls: cls, subj: fsubj.value }); };

  function rowOf(t) { for (var i = 0; i < rows.length; i++) { if (rows[i].test.id === t.dataset.id) return rows[i]; } return null; }

  acadWireScreen(holder, {
    add: function () { ctTestModal(L, chapters, null, cls); },
    combined: function () { ctCombinedReportModal(L, rows, allMarks, cls, subj); },
    opts: function () { ctSheetOptionsModal(); },
    open: function (t) { go('chaptertest', { test: t.dataset.id }); },
    edit: function (t) { var r = rowOf(t); if (r) ctTestModal(L, chapters, r.test, cls); },
    print: function (t) { var r = rowOf(t); if (r) ctPrintSheet(L, r.test, r.marks); },
    png: function (t) {
      var r = rowOf(t); if (!r) return;
      ctExportPng(L, r.test, r.marks).catch(function (e) {
        showToast('Could not build the PNG: ' + (e && e.message || e), 'error');
      });
    },
    del: function (t) {
      var r = rowOf(t); if (!r) return;
      confirmBox('Delete “' + ctLabel(r.test) + '” (' + r.className + ')? Its ' + r.stats.entered +
        ' saved score(s) go with it. This cannot be undone.',
        function () { return deleteRow('chapter_tests', r.test.id); });
    }
  });
}

function ctNum(n) { return String(Math.round(Number(n) * 100) / 100); }

function ctPctChip(pct) {
  if (pct === null || pct === undefined) return '<span class="muted">—</span>';
  var v = Math.round(pct);
  return chip(v + '%', v >= 70 ? 'green' : (v >= 50 ? 'amber' : 'red'));
}

/* ============================ Combined Multi-Chapter Test Report ============================ */

function ctCombinedReportModal(L, rows, allMarks, clsFilter, subjFilter) {
  /* Show ONLY tests that actually have marks entered — no empty chapters/topics */
  var taken = rows.filter(function (r) { return r.stats && r.stats.entered > 0; })
    .sort(function (a, b) {
      return String(a.test.date || '').localeCompare(String(b.test.date || '')) ||
        String(ctLabel(a.test)).localeCompare(String(ctLabel(b.test)));
    });

  if (!taken.length) {
    showToast('No completed chapter tests found in this filter yet. Enter marks first.', 'warning');
    return;
  }

  var listHtml = taken.map(function (r) {
    var full = Number(r.test.full_mark) || 0;
    return '<tr>' +
      '<td style="width:32px;text-align:center"><input type="checkbox" class="cc-chk" data-tid="' + esc(r.test.id) + '" checked></td>' +
      '<td><b>' + esc(ctLabel(r.test)) + '</b>' +
        (r.chapterTitle ? '<br><span class="muted" style="font-size:11.5px">' + esc(r.chapterTitle) + '</span>' : '') + '</td>' +
      '<td>' + esc(r.className) + '</td>' +
      '<td>' + esc(r.subjectName) + '</td>' +
      '<td style="text-align:center">' + esc(r.test.date || '—') + '</td>' +
      '<td style="text-align:right">' + esc(full) + '</td>' +
      '<td style="text-align:right">' + esc(r.stats.entered) + '</td>' +
    '</tr>';
  }).join('');

  var body = '<p class="muted" style="margin-top:0;font-size:13px">Only tests with saved marks are listed below. Check the tests you want to combine into one side-by-side report.</p>' +
    '<div style="max-height:340px;overflow:auto;border:1px solid var(--line);border-radius:8px">' +
      '<table class="table" style="margin:0;font-size:13px">' +
        '<thead><tr>' +
          '<th style="width:32px;text-align:center"><input type="checkbox" id="cc-all" checked></th>' +
          '<th>Test / Chapter</th><th>Class</th><th>Subject</th><th style="text-align:center">Date</th>' +
          '<th style="text-align:right">Full</th><th style="text-align:right">Marks In</th>' +
        '</tr></thead>' +
        '<tbody>' + listHtml + '</tbody>' +
      '</table>' +
    '</div>' +
    '<p class="muted" id="cc-summary" style="margin:10px 0 0;font-weight:600;font-size:13px"></p>';

  var bg = modal('Print combined chapter test report', body, async function (m) {
    var ids = qa('.cc-chk', m).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.tid; });
    if (!ids.length) {
      showToast('Tick at least one test to print.', 'warning');
      return false;
    }
    var picked = taken.filter(function (r) { return ids.indexOf(r.test.id) >= 0; });
    var rule = await gradeRule();
    var school = null;
    try { school = await getSchool(); } catch (e) { school = null; }
    ctPrintCombinedReport(L, picked, allMarks, rule, school, subjFilter);
  }, 'Print report');

  function updateSum() {
    var ids = qa('.cc-chk', bg).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.tid; });
    var full = taken.filter(function (r) { return ids.indexOf(r.test.id) >= 0; })
      .reduce(function (s, r) { return s + (Number(r.test.full_mark) || 0); }, 0);
    var el = q('#cc-summary', bg);
    if (el) el.textContent = ids.length + ' test(s) selected · Combined Total Full Marks: ' + full;
  }
  var allChk = q('#cc-all', bg);
  if (allChk) allChk.onchange = function () {
    var on = this.checked;
    qa('.cc-chk', bg).forEach(function (c) { c.checked = on; });
    updateSum();
  };
  qa('.cc-chk', bg).forEach(function (c) { c.onchange = updateSum; });
  updateSum();
}

function ctPrintCombinedReport(L, picked, allMarks, rule, school, subjFilter) {
  var schName = (typeof schoolName === 'function' && school) ? schoolName(school) : 'AFSCM Ideal School';
  var logo = window.__schoolLogo || '';
  var sess = typeof getSession === 'function' ? getSession() : '';
  var printedOn = ymd();

  /* Group picked tests by class_id so each class-section gets its own clean sheet */
  var byCls = {};
  picked.forEach(function (r) {
    var cid = r.test.class_id;
    if (!byCls[cid]) byCls[cid] = [];
    byCls[cid].push(r);
  });

  var sections = Object.keys(byCls).map(function (cid, sIdx) {
    var cols = byCls[cid];
    var clsObj = L.classById[cid] || {};
    var subjNames = [];
    cols.forEach(function (r) {
      if (r.subjectName && r.subjectName !== '—' && subjNames.indexOf(r.subjectName) < 0) subjNames.push(r.subjectName);
    });
    var subjLine = subjNames.length ? subjNames.join(', ') : (subjFilter || 'All subjects');
    var totalFull = cols.reduce(function (s, r) { return s + (Number(r.test.full_mark) || 0); }, 0);

    var mMap = {};
    cols.forEach(function (r) { mMap[r.test.id] = {}; });
    allMarks.forEach(function (m) {
      if (mMap[m.test_id]) mMap[m.test_id][m.student_id] = m;
    });

    var stus = L.students.filter(function (s) {
      return s.class_id === cid && (s.status || 'active').toLowerCase() !== 'archived';
    }).sort(function (a, b) {
      return String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true });
    });

    var stuRows = stus.map(function (s) {
      var got = 0, appeared = 0;
      var cells = cols.map(function (r) {
        var m = mMap[r.test.id][s.id];
        if (!m) return { txt: '—', val: null, cls: 'muted' };
        if (m.absent) return { txt: 'Ab', val: null, cls: 'ab' };
        var v = Number(m.obtained) || 0;
        var full = Number(r.test.full_mark) || 0;
        var pass = full * ((Number(r.test.pass_pct) || 40) / 100);
        got += v; appeared++;
        return { txt: ctNum(v), val: v, cls: (full > 0 && v < pass) ? 'low' : '' };
      });
      var pct = (totalFull > 0 && appeared > 0) ? (got / totalFull) * 100 : null;
      var gr = (pct !== null && typeof gradeFor === 'function') ? gradeFor(pct, rule, 40).grade : '—';
      return {
        s: s, cells: cells,
        got: Math.round(got * 100) / 100,
        appeared: appeared,
        pct: pct !== null ? Math.round(pct * 10) / 10 : null,
        grade: gr,
        rank: ''
      };
    });

    var ranked = stuRows.filter(function (r) { return r.appeared > 0; }).slice()
      .sort(function (a, b) { return b.got - a.got; });
    ranked.forEach(function (r, i) {
      r.rank = (i > 0 && ranked[i - 1].got === r.got) ? ranked[i - 1].rank : String(i + 1);
    });

    var avgCells = cols.map(function (col, ci) {
      var vals = stuRows.map(function (r) { return r.cells[ci].val; }).filter(function (v) { return v !== null; });
      return vals.length ? (Math.round((vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) * 10) / 10) : '—';
    });
    var highCells = cols.map(function (col, ci) {
      var vals = stuRows.map(function (r) { return r.cells[ci].val; }).filter(function (v) { return v !== null; });
      return vals.length ? ctNum(Math.max.apply(null, vals)) : '—';
    });
    var passCells = cols.map(function (col, ci) {
      var full = Number(col.test.full_mark) || 0;
      var cut = full * ((Number(col.test.pass_pct) || 40) / 100);
      var vals = stuRows.map(function (r) { return r.cells[ci].val; }).filter(function (v) { return v !== null; });
      if (!vals.length) return '—';
      var ok = vals.filter(function (v) { return v >= cut; }).length;
      return Math.round((ok / vals.length) * 100) + '%';
    });

    var totVals = stuRows.filter(function (r) { return r.appeared > 0; }).map(function (r) { return r.got; });
    var totAvg = totVals.length ? (Math.round((totVals.reduce(function (a, b) { return a + b; }, 0) / totVals.length) * 10) / 10) : '—';
    var totHigh = totVals.length ? ctNum(Math.max.apply(null, totVals)) : '—';
    var pctVals = stuRows.filter(function (r) { return r.pct !== null; }).map(function (r) { return r.pct; });
    var pctAvg = pctVals.length ? (Math.round((pctVals.reduce(function (a, b) { return a + b; }, 0) / pctVals.length) * 10) / 10) + '%' : '—';

    /* Dynamic font size so wide sheets (9+ tests) stay crisp on A4 landscape */
    var tblFont = cols.length >= 10 ? '9.5px' : (cols.length >= 7 ? '10.5px' : '11.5px');
    var nameW = cols.length >= 9 ? '145px' : '180px';

    return '<section class="sheet' + (sIdx > 0 ? ' pb' : '') + '">' +
      '<header class="hdr">' +
        (logo ? '<img class="logo" src="' + esc(logo) + '" alt="">' : '') +
        '<div class="hdr-txt">' +
          '<div class="sch">' + esc(schName) + '</div>' +
          '<div class="ttl">Combined Chapter Test Result Sheet</div>' +
          '<div class="meta">' +
            '<b>Class:</b> ' + esc(clsName(clsObj) || '—') +
            ' &nbsp;|&nbsp; <b>Subject:</b> ' + esc(subjLine) +
            (sess && sess !== 'all' ? ' &nbsp;|&nbsp; <b>Session:</b> ' + esc(sess) : '') +
            ' &nbsp;|&nbsp; <b>Tests:</b> ' + cols.length +
            ' &nbsp;|&nbsp; <b>Total Marks:</b> ' + totalFull +
            ' &nbsp;|&nbsp; <b>Printed:</b> ' + esc(printedOn) +
          '</div>' +
        '</div>' +
      '</header>' +
      '<table style="font-size:' + tblFont + '">' +
        '<colgroup>' +
          '<col style="width:42px">' +
          '<col style="width:' + nameW + '">' +
          cols.map(function () { return '<col>'; }).join('') +
          '<col style="width:58px">' +
          '<col style="width:52px">' +
          '<col style="width:48px">' +
          '<col style="width:44px">' +
        '</colgroup>' +
        '<thead><tr>' +
          '<th>Roll</th>' +
          '<th class="left">Student Name</th>' +
          cols.map(function (r) {
            var ch = r.chapterTitle ? (r.chapterTitle.length > 20 ? r.chapterTitle.slice(0, 20) + '…' : r.chapterTitle) : '';
            return '<th>' + esc(ctLabel(r.test)) +
              (ch ? '<div class="chsub">' + esc(ch) + '</div>' : '') +
              '<div class="fm">/' + (Number(r.test.full_mark) || 0) + '</div></th>';
          }).join('') +
          '<th class="sumh">Total<div class="fm">/' + totalFull + '</div></th>' +
          '<th class="sumh">%</th>' +
          '<th class="sumh">Grade</th>' +
          '<th class="sumh">Rank</th>' +
        '</tr></thead>' +
        '<tbody>' +
          stuRows.map(function (r) {
            return '<tr>' +
              '<td>' + esc(r.s.roll || '—') + '</td>' +
              '<td class="left nm">' + esc(r.s.name) + '</td>' +
              r.cells.map(function (c) { return '<td class="' + c.cls + '">' + esc(c.txt) + '</td>'; }).join('') +
              '<td class="sumc">' + (r.appeared ? esc(r.got) : '—') + '</td>' +
              '<td class="sumc">' + (r.pct !== null ? esc(r.pct + '%') : '—') + '</td>' +
              '<td class="sumc">' + esc(r.grade) + '</td>' +
              '<td class="sumc">' + esc(r.rank || '—') + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody>' +
        '<tfoot>' +
          '<tr class="stat"><td colspan="2" class="left">Class Average</td>' +
            avgCells.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') +
            '<td>' + esc(totAvg) + '</td><td>' + esc(pctAvg) + '</td><td colspan="2"></td></tr>' +
          '<tr class="stat"><td colspan="2" class="left">Highest Score</td>' +
            highCells.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') +
            '<td>' + esc(totHigh) + '</td><td colspan="3"></td></tr>' +
          '<tr class="stat"><td colspan="2" class="left">Pass Rate %</td>' +
            passCells.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') +
            '<td colspan="4"></td></tr>' +
        '</tfoot>' +
      '</table>' +
      '<footer class="sigs">' +
        '<div><span>Subject Teacher</span></div>' +
        '<div><span>Class Teacher</span></div>' +
        '<div><span>Principal / Headmaster</span></div>' +
      '</footer>' +
    '</section>';
  }).join('');

  var css = '@page{size:A4 landscape;margin:10mm}' +
    '*{box-sizing:border-box}' +
    'body{font-family:Inter,"Segoe UI",Arial,sans-serif;color:#111827;margin:0;padding:12px;background:#fff}' +
    '.pb{page-break-before:always}' +
    '.hdr{display:flex;align-items:center;gap:14px;border-bottom:2.5px solid #0e6f4a;padding-bottom:8px;margin-bottom:10px}' +
    '.logo{width:46px;height:46px;border-radius:50%;object-fit:cover;border:1px solid #d1d5db}' +
    '.hdr-txt{flex:1;text-align:center}' +
    '.sch{font-size:17px;font-weight:800;color:#0b5539;letter-spacing:.02em;text-transform:uppercase}' +
    '.ttl{font-size:13px;font-weight:700;color:#1f2937;margin-top:2px}' +
    '.meta{font-size:11px;color:#4b5563;margin-top:4px}' +
    'table{width:100%;border-collapse:collapse;table-layout:fixed}' +
    'th,td{border:1px solid #9ca3af;padding:4px 3px;text-align:center;vertical-align:middle;word-wrap:break-word}' +
    'thead th{background:#ecfdf5;color:#064e3b;font-weight:700;border-bottom:2px solid #0e6f4a}' +
    'th.sumh{background:#dbeafe;color:#1e3a8a}' +
    '.chsub{font-size:9px;font-weight:400;color:#374151;line-height:1.15;margin-top:1px}' +
    '.fm{font-size:9.5px;font-weight:600;color:#0e6f4a;margin-top:1px}' +
    'th.sumh .fm{color:#1d4ed8}' +
    'tbody tr:nth-child(even){background:#f9fafb}' +
    '.left{text-align:left;padding-left:6px}' +
    '.nm{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.sumc{font-weight:700;background:#f8fafc}' +
    '.muted{color:#9ca3af}' +
    '.ab{color:#b91c1c;font-weight:700;background:#fef2f2}' +
    '.low{color:#b91c1c;font-weight:600}' +
    'tfoot tr.stat td{background:#f3f4f6;font-weight:700;color:#111827;border-top:1.5px solid #6b7280}' +
    '.sigs{display:flex;justify-content:space-between;margin-top:34px;padding:0 18px;font-size:11px;font-weight:600;color:#374151}' +
    '.sigs div{width:180px;text-align:center;border-top:1px solid #374151;padding-top:4px}' +
    '@media print{body{padding:0}.sheet{margin:0}}';

  var w = window.open('', '_blank');
  w.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Combined Chapter Test Report</title><style>' + css + '</style></head><body>' + sections + '</body></html>');
  w.document.close();
  w.focus();
  setTimeout(function () { try { w.print(); } catch (e) {} }, 250);
}

/* ============================ 2. Create / edit one test ============================ */

/* the Chapter dropdown also offers to write a new chapter right there — no dates
   needed, a chapter exists as soon as it has a name */
var CT_NEW_CHAPTER = '__new_chapter__';

function ctChapOpts(chapters, L, classVal, subjectId) {
  return acadChapterOpts(chapters, L, classVal, subjectId, true)
    .concat([{ value: CT_NEW_CHAPTER, label: '+ Add a new chapter…' }]);
}

/* Pack/unpack Test Type + Topic + Note into the existing `note` column
   so no Supabase schema migration is required. */
var CT_TYPES = [
  'Chapter test',
  'Micro test',
  'Class test (CT)',
  'Quiz',
  'Model test',
  'Oral / Viva',
  'Practical'
];
function ctParseMeta(raw) {
  var s = String(raw || '').trim();
  var out = { type: 'Chapter test', topic: '', note: '' };
  if (!s) return out;
  var m = s.match(/^\[([^\]]+)\]\s*(.*)$/s);
  if (m && CT_TYPES.indexOf(m[1].trim()) >= 0) {
    out.type = m[1].trim();
    s = m[2].trim();
  }
  var parts = s.split(/\s*\|\|\s*/);
  out.topic = (parts[0] || '').trim();
  out.note = (parts.slice(1).join(' || ') || '').trim();
  return out;
}
function ctPackMeta(type, topic, note) {
  var t = String(type || 'Chapter test').trim();
  var tp = String(topic || '').trim();
  var nt = String(note || '').trim();
  var body = tp + (nt ? ' || ' + nt : '');
  if (t && t !== 'Chapter test') return '[' + t + '] ' + body;
  return body;
}

function ctTestModal(L, chapters, test, clsFilter) {
  var myCls = scopeClasses(L.classes);
  var firstCls = myCls.filter(function (c) { return !clsFilter || clsFilterMatch(L.classes, clsFilter, c.id); })[0] || myCls[0] || null;
  var classId = test ? test.class_id : (firstCls ? firstCls.id : '');
  var subjectId = test ? (test.subject_id || '') : '';
  var meta = ctParseMeta(test ? test.note : '');

  var fields = [
    { name: 'test_type', label: 'Test type', options: CT_TYPES.map(function (t) { return { value: t, label: t }; }) },
    { name: 'title', label: 'Test name *', type: 'text', placeholder: 'e.g. CT-1 · Chapter 3' },
    { name: 'date', label: 'Test date', type: 'date', default: ymd() },
    { name: 'class_id', label: 'Class and section *', options: myCls.map(function (c) { return { value: c.id, label: clsName(c) }; }) },
    { name: 'subject_id', label: 'Subject *', options: acadSubjectOpts(L, classId, '— Pick a subject —') },
    { name: 'chapter_id', label: 'Chapter', options: ctChapOpts(chapters, L, classId, subjectId) },
    { name: 'topic', label: 'Topic (shown on Student Report)', type: 'text', placeholder: 'e.g. Venn diagrams, Chords and arcs' },
    { name: 'full_mark', label: 'Full marks (typed once for the whole test)', type: 'number', number: true, default: 25 },
    { name: 'pass_pct', label: 'Pass at % — anything below this is F', type: 'number', number: true, default: gradePassMin() },
    { name: 'note', label: 'Extra note (optional)', type: 'textarea' }
  ];

  var data = test ? {
    test_type: meta.type, title: test.title || '', date: test.date || '', class_id: test.class_id || '',
    subject_id: test.subject_id || '', chapter_id: test.chapter_id || '',
    topic: meta.topic, full_mark: Number(test.full_mark) || 0, pass_pct: Number(test.pass_pct) || gradePassMin(), note: meta.note
  } : { test_type: 'Chapter test', date: ymd(), class_id: classId, pass_pct: gradePassMin(), full_mark: 25 };

  var bg = modal(test ? 'Edit chapter test' : 'New chapter test', acadFormHtml(fields, data), async function (box) {
    var v = readForm(box, fields);
    if (!String(v.title || '').trim()) throw new Error('Give the test a name, e.g. “CT-1 · Chapter 3”.');
    if (!v.class_id) throw new Error('Pick the class and section.');
    if (!v.subject_id) throw new Error('Pick the subject.');
    var full = Number(v.full_mark) || 0;
    if (full <= 0) throw new Error('Full marks must be more than 0 — every score is measured against it.');

    var row = {
      title: String(v.title).trim(), date: v.date || '', class_id: v.class_id, subject_id: v.subject_id,
      chapter_id: acadNull(v.chapter_id === CT_NEW_CHAPTER ? '' : v.chapter_id),
      full_mark: full, pass_pct: Number(v.pass_pct) || gradePassMin(),
      note: ctPackMeta(v.test_type, v.topic, v.note)
    };
    var me = await meTeacher();
    if (test) {
      await updateRow('chapter_tests', test.id, row);
      await ctRememberFull(row.subject_id, full);
      showToast('Test updated.');
      return;
    }
    row.teacher_id = me ? me.id : null;
    var saved = await insertRow('chapter_tests', row);
    await ctRememberFull(row.subject_id, full);
    showToast('Test created — enter the marks now.');
    go('chaptertest', { test: saved.id });
  }, test ? 'Save changes' : 'Create and enter marks');

  /* class -> subject -> chapter stay in step, and the full mark he used last time
     in that subject comes back on its own */
  var classSel = q('[name="class_id"]', bg);
  var subjSel = q('[name="subject_id"]', bg);
  var chapSel = q('[name="chapter_id"]', bg);
  var fullSel = q('[name="full_mark"]', bg);

  async function rememberInto() {
    if (!subjSel || !fullSel) return;
    var remembered = await ctRememberedFull(subjSel.value);
    if (remembered > 0) {
      fullSel.value = remembered;
      fullSel.dataset.fromMemory = '1';
    }
  }

  if (subjSel && !test) rememberInto();

  if (classSel) classSel.onchange = function () {
    acadFillSelect(subjSel, acadSubjectOpts(L, classSel.value, '— Pick a subject —'), '');
    acadFillSelect(chapSel, ctChapOpts(chapters, L, classSel.value, ''), '');
    rememberInto();
  };
  if (subjSel) subjSel.onchange = function () {
    acadFillSelect(chapSel, ctChapOpts(chapters, L, classSel ? classSel.value : '', subjSel.value), '');
    rememberInto();
  };
  /* picking a chapter offers its end date as the test day; picking "add" opens
     the quick chapter writer and lands on the chapter just written */
  if (chapSel) chapSel.onchange = function () {
    if (chapSel.value === CT_NEW_CHAPTER) {
      var cv = classSel ? classSel.value : classId;
      var sv = subjSel ? subjSel.value : subjectId;
      acadFillSelect(chapSel, ctChapOpts(chapters, L, cv, sv), '');
      if (!cv || !sv) { showToast('Pick the class and the subject first.', 'warning'); return; }
      ctChapterQuickAdd(L, chapters, cv, sv, function (title) {
        var row = ctChapRowByName(chapters, L, classSel ? classSel.value : '', subjSel ? subjSel.value : '', title);
        acadFillSelect(chapSel, ctChapOpts(chapters, L, classSel ? classSel.value : '', subjSel ? subjSel.value : ''), row ? row.id : '');
      });
      return;
    }
    var ch = acadFind(chapters, chapSel.value);
    var dateSel = q('[name="date"]', bg);
    if (ch && ch.end_date && dateSel && !test) dateSel.value = ch.end_date;
  };
  if (fullSel) fullSel.oninput = function () { delete fullSel.dataset.fromMemory; };
}

/* ============================ 2b. Quick chapter writer ============================ */

/* the chapter row behind a name: the picked section's row when it has one, else
   the class-level row the quick writer made */
function ctChapRowByName(chapters, L, classVal, subjectId, title) {
  var key = String(title || '').trim().toLowerCase();
  var ids = chapClassIds(L.classes, classVal);
  var pickIds = classVal ? clsFilterIds(L.classes, classVal) : [];
  var any = null;
  for (var i = 0; i < (chapters || []).length; i++) {
    var c = chapters[i];
    if (String(c.title || '').trim().toLowerCase() !== key) continue;
    if (ids && ids.indexOf(c.class_id) < 0) continue;
    if (!acadSubjectMatches(L, subjectId, c.subject_id)) continue;
    if (pickIds.indexOf(c.class_id) >= 0) return c;
    if (!any) any = c;
  }
  return any;
}

/* Add chapters without leaving the test form. A chapter belongs to the class, so
   one name is written to every section of that class which teaches the subject —
   with no dates, which are filled in later under Academics → Chapters. */
function ctChapterQuickAdd(L, chapters, classId, subjectId, done) {
  var clsRow = L.classById[classId] || {};
  var base = clsBase(clsRow);
  var subjName = String((L.subjectById[subjectId] || {}).name || '').trim();
  var key = subjName.toLowerCase();

  var targets = (L.classes || []).map(function (c) {
    if (clsBase(c) !== base) return null;
    var s = (L.subjects || []).filter(function (x) {
      return x.class_id === c.id && String(x.name || '').trim().toLowerCase() === key;
    })[0];
    return s ? { class_id: c.id, subject_id: s.id, section: clsSection(c) } : null;
  }).filter(function (t) { return t; });

  var ids = chapClassIds(L.classes, classId) || [];
  var same = (chapters || []).filter(function (c) {
    return ids.indexOf(c.class_id) >= 0 && acadSubjectMatches(L, subjectId, c.subject_id);
  });
  var existing = {}, nextOrder = 0;
  same.forEach(function (c) {
    existing[String(c.title || '').trim().toLowerCase()] = 1;
    nextOrder = Math.max(nextOrder, Number(c.order_no) || 0);
  });

  var body =
    '<p class="muted" style="font-size:13px">' + esc(base || clsName(clsRow)) + ' · ' + esc(subjName || 'subject') + '</p>' +
    '<div class="field"><label>Chapter names * — one per line, or separated by commas</label>' +
    '<textarea id="ctChNames" rows="5" placeholder="Chapter 12: Surface Areas and Volumes&#10;Chapter 13: Events and Probability"></textarea></div>' +
    '<div class="field"><label>Added to</label><div class="muted" style="font-size:12.5px">' +
    (targets.length ? targets.map(function (t) { return esc(t.section || '(no section)'); }).join(' · ')
      : 'no section of this class teaches that subject yet') + '</div></div>' +
    '<p class="muted" style="font-size:12.5px">No start or end date is needed — the chapter joins the dropdown straight away. Dates can be added later under Academics → Chapters → Dates.</p>';

  var bg = modal('Add chapters', body, async function (b) {
    if (!targets.length) throw new Error('No section of ' + (base || 'this class') + ' teaches ' + (subjName || 'that subject') +
      ' yet. Add the subject first under Academics → Subjects.');
    var typed = chapSplitNames(q('#ctChNames', b).value);
    if (!typed.length) throw new Error('Type at least one chapter name.');
    var names = typed.filter(function (n) { return !existing[n.toLowerCase()]; });
    if (!names.length) throw new Error('Those names are already in this class — pick one from the dropdown instead.');

    for (var i = 0; i < names.length; i++) {
      var ord = nextOrder > 0 ? nextOrder + i + 1 : 0;
      for (var j = 0; j < targets.length; j++) {
        await insertRow('chapters', {
          class_id: targets[j].class_id, subject_id: targets[j].subject_id,
          title: names[i], order_no: ord, start_date: '', end_date: '', status: 'planned'
        });
      }
    }
    /* the test form reads this same array, so refill it in place — re-rendering
       the screen would leave the half-written test form behind */
    var fresh = await allCached('chapters');
    chapters.length = 0;
    Array.prototype.push.apply(chapters, fresh);
    showToast(names.length + ' chapter' + (names.length > 1 ? 's' : '') + ' added to ' + targets.length + ' section(s).', 'success');
    if (done) done(names[0]);
  }, 'Add chapters');

  var ta = q('#ctChNames', bg);
  if (ta) ta.focus();
}

/* ============================ 3. Enter / update the marks ============================ */

async function ctMarksView(holder, params, L) {
  var tests = await chapterTestsAll();
  var test = acadFind(tests, params.test);

  if (!test) {
    holder.innerHTML = page('Chapter test', '') +
      emptyState('That chapter test is not in the database any more. It may have been deleted.') +
      '<div class="chip-row" style="margin-top:12px"><button class="btn" data-go="chaptertest">Back to the test list</button></div>';
    return;
  }

  var chapters = await allCached('chapters');
  var allMarks = await chapterTestMarksAll();
  var marks = allMarks.filter(function (m) { return m.test_id === test.id; });
  var savedBy = {};
  marks.forEach(function (m) { savedBy[m.student_id] = m; });

  /* a student who left the school or is marked inactive is no longer in the class
     room, so he is not on this test's list and not in its counts */
  var roster = await attendanceRoster(test.class_id);

  var full = Number(test.full_mark) || 0;
  var stats = ctStatsOf(marks, full, test.pass_pct, roster.length);
  var ch = acadFind(chapters, test.chapter_id);
  var className = clsName(L.classById[test.class_id]) || '?';
  var subjectName = (L.subjectById[test.subject_id] || {}).name || '—';

  var html = page(ctLabel(test), className + ' · ' + subjectName + (ch ? ' · ' + ch.title : '') +
    (test.date ? ' · ' + dayName(test.date) + ', ' + test.date : ' · no date yet'),
    '<button class="btn ghost" data-go="chaptertest">Back to the list</button> ' +
    '<button class="btn ghost" data-act="print">Print marksheet</button> ' +
    '<button class="btn ghost" data-act="png">Export PNG</button> ' +
    '<button class="btn ghost" data-act="opts">Marksheet options</button> ' +
    '<button class="btn ghost" data-act="edit">Edit test</button>');

  html += '<div class="card" style="background:#f9f9f9;border-left:4px solid var(--green)">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">' +
    '<div><b style="font-size:16px">Full marks ' + esc(full) + '</b> · pass at ' + esc(stats.passPct) + '%</div>' +
    '<div class="muted" style="font-size:13px" id="ct-live">' + esc(stats.entered) + ' of ' + esc(roster.length) + ' entered</div>' +
    '</div>' +
    (test.note ? '<div class="muted" style="font-size:13px;margin-top:6px">' + esc(test.note) + '</div>' : '') +
    '</div>';

  if (!roster.length) {
    html += card('Students', emptyState('This section has no active students. Add them under Students → Roster first.'));
    holder.innerHTML = html;
    wireCtTopButtons(holder, L, chapters, test, clsFilterOf(L, test));
    return;
  }

  var body = roster.map(function (s, i) {
    var cur = savedBy[s.id];
    var absent = !!(cur && cur.absent);
    var val = cur && !absent ? ctNum(cur.obtained) : '';
    return '<tr data-sid="' + esc(s.id) + '">' +
      '<td class="r muted">' + esc(i + 1) + '</td>' +
      '<td><b>' + esc(s.name) + '</b><br><span class="muted" style="font-size:11px">' + esc(s.roll || '—') + '</span></td>' +
      '<td><input name="ct_' + esc(s.id) + '" type="number" min="0" max="' + esc(full) + '" step="0.25" value="' + esc(val) + '"' +
        ' placeholder="—" style="width:80px" data-ct-score></td>' +
      '<td class="c"><input type="checkbox" name="ab_' + esc(s.id) + '"' + (absent ? ' checked' : '') + ' data-ct-absent></td>' +
      '<td class="ct-pct muted" style="font-size:12px">' + (cur ? (absent ? 'absent' : ctScoreText(val, full, stats.passPct)) : '<span class="muted">not entered</span>') + '</td>' +
      '</tr>';
  }).join('');

  html += card('Marks',
    '<p class="muted" style="font-size:13px;margin:0 0 10px">Type each score out of ' + esc(full) +
    '. Leave a box empty for a student you have not marked yet, or tick <b>Absent</b>. ' +
    'Saving keeps every score that is already in the database.</p>' +
    '<div id="ct-err"></div>' +
    '<div class="tablewrap"><table class="table" style="font-size:13px">' +
    '<tr><th class="r">SL</th><th>Student</th><th>Marks / ' + esc(full) + '</th><th class="c">Absent</th><th>%</th></tr>' +
    '<tbody>' + body + '</tbody></table></div>' +
    '<div class="chip-row" style="margin-top:14px">' +
    '<button class="btn" data-act="save">Save marks</button>' +
    '<button class="btn ghost" data-act="all-absent">Mark everyone absent</button>' +
    '<button class="btn ghost danger" data-act="clear">Clear the whole table</button>' +
    '</div>');

  holder.innerHTML = html;
  wireCtTopButtons(holder, L, chapters, test, clsFilterOf(L, test));

  var errBox = q('#ct-err', holder);
  function sayErr(msg) {
    errBox.innerHTML = msg ? '<div class="errorbox">' + msg + '</div>' : '';
  }

  /* live feedback: the count and each row's percentage follow what he types */
  function refresh() {
    var n = 0;
    qa('[data-ct-score]', holder).forEach(function (inp) {
      var sid = inp.name.slice(3);
      var ab = q('[name="ab_' + sid + '"]', holder);
      var cell = inp.closest('tr').querySelector('.ct-pct');
      if (ab && ab.checked) { cell.textContent = 'absent'; n++; return; }
      var v = inp.value.trim();
      if (v === '') { cell.innerHTML = '<span class="muted">not entered</span>'; return; }
      n++;
      var num = Number(v);
      cell.innerHTML = full > 0 ? ctScoreText(v, full, test.pass_pct) : esc(ctNum(num));
      inp.style.borderColor = (full > 0 && num > full) ? 'var(--red)' : '';
    });
    var live = q('#ct-live', holder);
    if (live) live.textContent = n + ' of ' + roster.length + ' entered';
  }
  qa('[data-ct-score], [data-ct-absent]', holder).forEach(function (inp) { inp.oninput = refresh; inp.onchange = refresh; });

  q('[data-act="save"]', holder).onclick = async function () {
    var btn = this;
    var entries = [], tooBig = [], bad = [];
    roster.forEach(function (s) {
      var inp = q('[name="ct_' + s.id + '"]', holder);
      var ab = q('[name="ab_' + s.id + '"]', holder);
      var absent = !!(ab && ab.checked);
      var raw = inp ? inp.value.trim() : '';
      if (absent) { entries.push({ student_id: s.id, absent: true }); return; }
      if (raw === '') return;
      var n = Number(raw);
      if (isNaN(n) || n < 0) { bad.push(s.name); return; }
      if (full > 0 && n > full) { tooBig.push(s.name + ' (' + ctNum(n) + ')'); return; }
      entries.push({ student_id: s.id, obtained: n, absent: false });
    });

    if (bad.length) {
      sayErr('<b>Not a number:</b> ' + esc(bad.join(', ')));
      return;
    }
    if (tooBig.length) {
      sayErr('<b>More than the full mark of ' + esc(full) + ':</b> ' + esc(tooBig.join(', ')) +
        '<br>Fix those scores, or raise the full mark with “Edit test”.');
      return;
    }
    sayErr('');
    btn.disabled = true; btn.textContent = 'Saving...';
    try {
      var res = await saveChapterTestMarks(test.id, entries);
      await ctRememberFull(test.subject_id, full);
      showToast('Saved — ' + res.added + ' new, ' + res.updated + ' changed' +
        (res.removed ? ', ' + res.removed + ' cleared' : '') + '.');
      await render('chaptertest', { test: test.id });
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Save marks';
      sayErr('<b>Save failed</b><br>' + esc(e && e.message || e) +
        '<br>Nothing was changed. Your typed scores are still on screen — copy them out if you need to.');
    }
  };

  q('[data-act="all-absent"]', holder).onclick = function () {
    confirmBox('Tick “Absent” for all ' + roster.length + ' students? Untick the ones who did sit the test before saving.', function () {
      qa('[data-ct-absent]', holder).forEach(function (c) { c.checked = true; });
      qa('[data-ct-score]', holder).forEach(function (i) { i.value = ''; });
      refresh();
      return Promise.resolve();
    });
  };

  q('[data-act="clear"]', holder).onclick = function () {
    confirmBox('Empty every box on this page? Saved scores stay in the database until you press “Save marks”.', function () {
      qa('[data-ct-absent]', holder).forEach(function (c) { c.checked = false; });
      qa('[data-ct-score]', holder).forEach(function (i) { i.value = ''; });
      refresh();
      return Promise.resolve();
    });
  };
}

/* the class filter value that puts this test's section back into the picker */
function clsFilterOf(L, test) { return test && test.class_id ? test.class_id : ''; }

function ctScoreText(val, full, passPct) {
  var n = Number(val) || 0;
  if (!full) return esc(ctNum(n));
  var pct = n / full * 100;
  var g = gradeFor(pct, gradeRuleNow(), passPct);
  return '<span class="chip ' + (g.passed ? 'green' : 'red') + '" style="font-size:11px">' +
    Math.round(pct) + '% · ' + esc(g.grade) + '</span>';
}

/* the three buttons above the table, wired without the list's row lookup */
function wireCtTopButtons(holder, L, chapters, test, clsFilter) {
  var printBtn = q('[data-act="print"]', holder);
  if (printBtn) printBtn.onclick = function () {
    printBtn.disabled = true; printBtn.textContent = 'Opening...';
    ctPrintSheet(L, test, null).catch(function (e) {
      showToast('Could not build the marksheet: ' + (e && e.message || e), 'error');
    }).then(function () {
      printBtn.disabled = false; printBtn.textContent = 'Print marksheet';
    });
  };
  var pngBtn = q('[data-act="png"]', holder);
  if (pngBtn) pngBtn.onclick = function () {
    pngBtn.disabled = true; pngBtn.textContent = 'Drawing...';
    ctExportPng(L, test, null).catch(function (e) {
      showToast('Could not build the PNG: ' + (e && e.message || e), 'error');
    }).then(function () {
      pngBtn.disabled = false; pngBtn.textContent = 'Export PNG';
    });
  };
  var editBtn = q('[data-act="edit"]', holder);
  if (editBtn) editBtn.onclick = function () { ctTestModal(L, chapters, test, clsFilter); };
  var optBtn = q('[data-act="opts"]', holder);
  if (optBtn) optBtn.onclick = function () { ctSheetOptionsModal(); };
}

/* ============================ 3b. Marksheet options ============================ */

/* Two switches for the printed marksheet. They live in the settings table, so
   they follow him to any browser without any database change. */
async function ctSheetOptionsModal() {
  var opts = await ctSheetOptions();
  var me = await meTeacher();
  var sig = me ? await teacherSignature(me.id) : '';
  /* the app's form CSS sizes every input full-width, so the boxes get a fixed size */
  var cbStyle = ' style="margin-top:3px;width:16px;height:16px;flex:0 0 16px"';
  var sizeOpts = CT_SIG_SIZES.map(function (s) {
    return '<option value="' + s.cm + '"' + (s.cm === opts.sigCm ? ' selected' : '') + '>' +
      s.label + ' — ' + s.cm + ' cm wide</option>';
  }).join('');
  var body =
    '<p class="sub" style="margin:0 0 12px">These switches change every chapter-test marksheet you print or export as PNG. Marks already saved are untouched.</p>' +
    '<label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:12px;cursor:pointer">' +
    '<input type="checkbox" id="ctOptGrade"' + (opts.gradeInRemark ? ' checked' : '') + cbStyle + '>' +
    '<span><b>Show the grade letter in Remarks</b><br>' +
    '<span class="muted" style="font-size:12px">On: A+, A, A-, B, C, F. Off: only “Pass” or “Fail”. An absent student always says Absent.</span></span></label>' +
    '<label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer">' +
    '<input type="checkbox" id="ctOptCol"' + (opts.remarkColumn ? ' checked' : '') + cbStyle + '>' +
    '<span><b>Print the Remarks column</b><br>' +
    '<span class="muted" style="font-size:12px">Off: the marksheet ends at Percentage.</span></span></label>' +
    '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;cursor:pointer">' +
    '<input type="checkbox" id="ctOptSign"' + (opts.autoSign ? ' checked' : '') + cbStyle + '>' +
    '<span><b>Add my digital signature</b><br>' +
    '<span class="muted" style="font-size:12px">' +
    (sig ? 'Your signature prints above “Subject Teacher”, at the bottom left.'
         : 'No signature uploaded yet — upload one under Tools & Admin → My Profile, then it prints above “Subject Teacher”.') +
    ' Off: a blank space is left for signing by hand.</span></span></label>' +
    '<div class="field" style="margin-top:12px"><label>Signature size on the sheet</label>' +
    '<select id="ctOptSigSize">' + sizeOpts + '</select>' +
    '<div class="muted" style="font-size:12px;margin-top:4px">This is the printed width; the height follows your picture. ' +
    'The same size is used on Tools & Admin → My Profile.</div></div>' +
    (sig ? '<div style="border:1px dashed #bbb;border-radius:8px;padding:10px;background:#fff;text-align:left">' +
      '<div class="muted" style="font-size:12px;margin-bottom:6px">Printed size preview</div>' +
      '<img id="ctSigPrev" src="' + esc(sig) + '" alt="Signature preview" style="display:block;max-height:' +
      ctSigHeightCm(opts.sigCm) * 3 + 'cm;width:' + opts.sigCm + 'cm;object-fit:contain">' +
      '<div style="border-top:1px solid #111;width:' + opts.sigCm + 'cm;margin-top:2px"></div>' +
      '<div style="font-size:12px;width:' + opts.sigCm + 'cm;text-align:center">Subject Teacher</div></div>' : '') +
    '<div class="okbox" style="margin-top:14px">Grading in use: <b>' + esc(gradeRuleLabel(gradeRuleNow())) + '</b>. ' +
    'A mark below the pass line is always F. Change the scale under Settings → School → Grade rule.</div>';

  modal('Marksheet options', body, async function (box) {
    var g = q('#ctOptGrade', box), c = q('#ctOptCol', box), s = q('#ctOptSign', box), z = q('#ctOptSigSize', box);
    await ctSaveSheetOptions({
      gradeInRemark: !!(g && g.checked), remarkColumn: !!(c && c.checked), autoSign: !!(s && s.checked),
      sigCm: z ? parseFloat(z.value) : opts.sigCm
    });
    showToast('Marksheet options saved.');
  }, 'Save options');

  /* the preview follows the picker so he can see the size before he prints */
  var pick = q('#ctOptSigSize');
  var prev = q('#ctSigPrev');
  if (pick && prev) pick.onchange = function () {
    var cm = parseFloat(pick.value) || CT_SIG_SIZE_DEFAULT;
    prev.style.width = cm + 'cm';
    prev.style.maxHeight = ctSigHeightCm(cm) * 3 + 'cm';
    var rule = prev.nextElementSibling, role = rule && rule.nextElementSibling;
    if (rule) rule.style.width = cm + 'cm';
    if (role) role.style.width = cm + 'cm';
  };
}

/* ============================ 4. The sheet, gathered once ============================ */

/* Everything the marksheet shows, collected in one place so the printed page and
   the PNG picture can never disagree. The roster is the attendance roster, so a
   student who left the school or is marked inactive is neither counted nor
   printed, and a student with no mark entered stays off the paper silently. */
async function ctSheetData(L, test, markRows) {
  if (!markRows) markRows = (await chapterTestMarksAll()).filter(function (m) { return m.test_id === test.id; });
  var savedBy = {};
  markRows.forEach(function (m) { savedBy[m.student_id] = m; });

  var roster = await attendanceRoster(test.class_id);
  var full = Number(test.full_mark) || 0;
  var stats = ctStatsOf(markRows, full, test.pass_pct, roster.length);
  var school = schoolName(await getSchool());
  var logoSrc = await printLogoSrc();
  var cls = L.classById[test.class_id] || {};
  var subj = (L.subjectById[test.subject_id] || {}).name || '—';
  var chapters = await allCached('chapters');
  var ch = acadFind(chapters, test.chapter_id);
  var me = await meTeacher();
  var teacher = (L.teachers || []).filter(function (t) { return t.id === test.teacher_id; })[0] || me || null;
  var opts = await ctSheetOptions();
  var sigSrc = (opts.autoSign && teacher) ? await teacherSignature(teacher.id) : '';

  var rows = roster.filter(function (s) { return !!savedBy[s.id]; }).map(function (s, i) {
    var m = savedBy[s.id];
    var out = { sl: i + 1, roll: s.roll || '—', name: s.name, marks: '—', pct: '—', remark: 'Absent', absent: true, fail: false };
    if (!m.absent) {
      out.absent = false;
      var n = Number(m.obtained) || 0;
      out.marks = ctNum(n);
      if (full > 0) {
        var p = n / full * 100;
        out.pct = p.toFixed(1) + '%';
        out.remark = ctRemarkText(p, stats.passPct, opts.gradeInRemark);
        out.fail = p < stats.passPct;
      } else { out.remark = '—'; }
    }
    return out;
  });

  var sums = [
    { k: 'Students', v: String(stats.total) },
    { k: 'Appeared', v: String(stats.appeared) },
    { k: 'Absent', v: String(stats.absent) }
  ];
  if (stats.notEntered) sums.push({ k: 'Not entered', v: String(stats.notEntered) });
  sums.push({ k: 'Highest', v: stats.highest === null ? '—' : ctNum(stats.highest) });
  sums.push({ k: 'Lowest', v: stats.lowest === null ? '—' : ctNum(stats.lowest) });
  sums.push({ k: 'Average', v: stats.avg === null ? '—' : ctNum(stats.avg) + (stats.avgPct === null ? '' : ' (' + Math.round(stats.avgPct) + '%)') });
  sums.push({ k: 'Passed', v: String(stats.passed) + (stats.passRate === null ? '' : ' (' + Math.round(stats.passRate) + '%)') });

  return {
    test: test, school: school, logoSrc: logoSrc, cls: cls, subj: subj, chapter: ch,
    full: full, stats: stats, opts: opts, sigSrc: sigSrc, rows: rows, sums: sums,
    info1: [
      { k: 'Class', v: clsWord(cls.name) },
      { k: 'Section', v: clsSection(cls) || '—' },
      { k: 'Subject', v: subj },
      { k: 'Chapter', v: ch ? ch.title : '—' }
    ],
    info2: [
      { k: 'Test', v: ctLabel(test) },
      { k: 'Exam Date', v: test.date ? dayName(test.date) + ', ' + test.date : '—' },
      { k: 'Full marks', v: String(full || '—') },
      { k: 'Pass mark', v: stats.passPct + '%' }
    ],
    scaleText: (opts.remarkColumn && opts.gradeInRemark) ? gradeScaleText(stats.passPct) : ''
  };
}

/* ============================ 5. Printed marksheet ============================ */

/* The school name has to sit on one line beside the crest. The page leaves 182 mm
   of content width; the crest takes 20 mm and the gap 4 mm, so the name gets what
   is left and its type shrinks to fit instead of wrapping or running into the
   logo. Widths are measured in 300 dpi pixels, the unit the PNG uses too. */
var CT_PRINT_NAME_AVAIL = Math.round((182 - 20 - 4) / 25.4 * 300);
function ctBrandPt(name, availPx) {
  var room = (availPx || CT_PRINT_NAME_AVAIL) * 0.95; /* keep a visible gap either side */
  var probe = document.createElement('canvas').getContext('2d');
  probe.font = ctFont(20, true);
  var w = probe.measureText(String(name || '')).width;
  if (!w) return 20;
  return Math.max(9, Math.min(20, Math.round(20 * room / w * 10) / 10));
}

async function ctPrintSheet(L, test, markRows) {
  var d = await ctSheetData(L, test, markRows);
  var opts = d.opts;
  var cols = opts.remarkColumn ? 6 : 5;
  var namePt = ctBrandPt(d.school);
  var sigCm = opts.sigCm, sigHCm = ctSigHeightCm(sigCm);
  var sigBlockCm = Math.max(sigCm + 0.5, 4);

  function kv(list, sep) {
    return list.map(function (p) { return '<b>' + esc(p.k) + ':</b> ' + esc(p.v); }).join(sep);
  }

  var rows = d.rows.map(function (r) {
    var cls = r.absent ? ' class="abs"' : (r.fail ? ' class="fail"' : '');
    return '<tr' + cls + '><td class="c">' + r.sl + '</td>' +
      '<td class="c">' + esc(r.roll) + '</td><td>' + esc(r.name) + '</td>' +
      '<td class="c res">' + esc(r.marks) + '</td><td class="c res">' + esc(r.pct) + '</td>' +
      (opts.remarkColumn ? '<td class="c res">' + esc(r.remark) + '</td>' : '') + '</tr>';
  }).join('');

  var body =
    '<div class="brand"><img src="' + esc(d.logoSrc) + '" alt="">' +
    '<h1 style="font-size:' + namePt + 'pt">' + esc(d.school) + '</h1></div>' +
    '<div class="tt">Chapter Test Result</div>' +
    '<div class="info">' +
    '<div>' + kv(d.info1, ' &nbsp;|&nbsp; ') + '</div>' +
    '<div>' + kv(d.info2, ' &nbsp;|&nbsp; ') + '</div>' +
    '</div>' +
    '<table><thead><tr><th class="c">SL</th><th class="c">ID</th><th>Student name</th>' +
    '<th class="c">Obtained Mark</th><th class="c">Percentage</th>' +
    (opts.remarkColumn ? '<th class="c">Remarks</th>' : '') + '</tr></thead><tbody>' +
    (rows || '<tr><td colspan="' + cols + '" class="c">No marks entered for this test yet.</td></tr>') +
    '</tbody></table>' +
    '<div class="sum">' + kv(d.sums, ' &nbsp;·&nbsp; ') + '</div>' +
    (d.scaleText ? '<div class="note">' + esc(d.scaleText) + '</div>' : '') +
    '<div class="sig"><div style="min-width:' + sigBlockCm + 'cm">' +
    (d.sigSrc ? '<img src="' + esc(d.sigSrc) + '" alt="" style="max-width:' + sigCm + 'cm;max-height:' + sigHCm + 'cm">' : '') +
    '<div class="rl">Subject Teacher</div></div></div>';

  ctPrintWindow(ctLabel(test) + ' · ' + clsName(d.cls), body);
}

/* Point sizes throughout: the sheet goes to a parents' group and to paper, and
   anything under 12pt reads as fine print. */
function ctPrintWindow(title, bodyHtml) {
  var w = window.open('', '_blank');
  if (!w) { showToast('Your browser blocked the print window. Allow pop-ups for this file and try again.', 'error'); return; }
  w.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' +
    '@page{size:A4 portrait;margin:14mm}' +
    'body{font-family:Arial,Helvetica,sans-serif;font-size:12pt;color:#111;margin:0;padding:0 2px}' +
    '.brand{display:flex;align-items:center;justify-content:center;gap:14px;flex-wrap:nowrap}' +
    '.brand img{max-width:2cm;max-height:2cm;object-fit:contain;flex:0 0 auto}' +
    '.brand h1{font-size:20pt;margin:0;text-align:center;white-space:nowrap}' +
    '.tt{text-align:center;font-size:16pt;font-weight:bold;margin:10px 0 6px}' +
    '.info{text-align:center;line-height:1.7;margin-bottom:10px;font-size:12pt}' +
    'table{width:100%;border-collapse:collapse;font-size:12pt}' +
    'th,td{border:1px solid #333;padding:5px 8px;text-align:left;vertical-align:middle}' +
    'th{background:#f0f0f0}.c{text-align:center}' +
    /* a failed or absent student keeps a black name — only his result goes red */
    'tr.abs td.res,tr.fail td.res{color:#c00000}' +
    '.sum{margin-top:10px;font-size:12pt;line-height:1.7}' +
    '.note{margin-top:4px;font-size:12pt;color:#444}' +
    '.sig{margin-top:56px;display:flex;justify-content:flex-start}' +
    '.sig>div{text-align:center}' +
    /* the picker in Marksheet options sets the real size inline; this is the fallback */
    '.sig img{display:block;margin:0 auto 2px;max-width:3.5cm;max-height:1.4cm;object-fit:contain}' +
    '.sig .rl{font-size:12pt;border-top:1px solid #111;padding-top:4px}' +
    '@media print{body{padding:0}}' +
    '</style></head><body>' + bodyHtml + '</body></html>');
  w.document.close();
  printWindowRun(w, 1500);
}

/* ============================ 6. The same sheet as a HQ PNG ============================ */

/* Drawn by hand on a 300 dpi canvas (A4 width) so it can go straight into a
   parents' WhatsApp group — no library, and the layout mirrors the print CSS.
   A picture the browser counts as cross-origin would taint the canvas and block
   the download, so the crest is probed on a scratch canvas first and left out
   when it cannot be read back. */
function ctLoadImage(src) {
  return new Promise(function (resolve) {
    if (!src) return resolve(null);
    var img = new Image();
    img.onload = function () { resolve(img); };
    img.onerror = function () { resolve(null); };
    img.src = src;
  });
}

function ctImageReadable(img) {
  try {
    var cv = document.createElement('canvas');
    cv.width = 1; cv.height = 1;
    var cx = cv.getContext('2d');
    cx.drawImage(img, 0, 0, 1, 1);
    cx.getImageData(0, 0, 1, 1);
    return true;
  } catch (e) { return false; }
}

function ctFont(pt, bold) {
  return (bold ? 'bold ' : '') + Math.round(pt * 300 / 72) + 'px Arial, Helvetica, sans-serif';
}

/* one mixed-style line as drawable runs: bold label, plain value, plain separator */
function ctRuns(pairs, sep) {
  var runs = [];
  pairs.forEach(function (p, i) {
    if (i) runs.push({ t: sep, bold: false });
    runs.push({ t: p.k + ': ', bold: true });
    runs.push({ t: String(p.v), bold: false });
  });
  return runs;
}

/* greedy wrap of mixed runs into lines that fit maxW */
function ctWrapRuns(cx, runs, maxW) {
  var lines = [], cur = [], curW = 0;
  runs.forEach(function (r) {
    cx.font = ctFont(12, r.bold);
    var w = cx.measureText(r.t).width;
    if (curW && curW + w > maxW) { lines.push({ runs: cur, w: curW }); cur = []; curW = 0; }
    cur.push(r); curW += w;
  });
  if (cur.length) lines.push({ runs: cur, w: curW });
  return lines;
}

function ctWrapText(cx, text, maxW, pt) {
  cx.font = ctFont(pt, false);
  var words = String(text).split(/\s+/), lines = [], line = '';
  for (var i = 0; i < words.length; i++) {
    var t = line ? line + ' ' + words[i] : words[i];
    if (line && cx.measureText(t).width > maxW) { lines.push(line); line = words[i]; }
    else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

async function ctExportPng(L, test, markRows) {
  var d = await ctSheetData(L, test, markRows);
  /* a browser may refuse to read a file:// picture back out of a canvas, which
     would silently drop the crest — the packaged data URL can never be refused,
     and an uploaded Settings logo (already a data URL) still wins */
  var logoSrc = d.logoSrc;
  if (!/^data:/.test(logoSrc) && window.SCHOOL_CREST_B64) logoSrc = window.SCHOOL_CREST_B64;
  var logo = await ctLoadImage(logoSrc);
  if (logo && !ctImageReadable(logo)) logo = null;
  var sig = await ctLoadImage(d.sigSrc);

  var DPI = 300, PT = DPI / 72;
  var W = 2480, M = Math.round(14 / 25.4 * DPI);
  var IW = W - M * 2;
  var probe = document.createElement('canvas').getContext('2d');
  function tw(t, pt, bold) { probe.font = ctFont(pt, bold); return probe.measureText(t).width; }

  var cols = d.opts.remarkColumn
    ? [0.06, 0.10, 0.40, 0.15, 0.15, 0.14]
    : [0.07, 0.12, 0.46, 0.17, 0.18];
  var cw = cols.map(function (f) { return Math.round(IW * f); });
  var padV = Math.round(5 / 96 * DPI), padH = Math.round(8 / 96 * DPI);
  var cellLH = Math.round(12 * PT * 1.35), textLH = Math.round(12 * PT * 1.7);

  /* name wrapping decides each row's height */
  var rowLines = d.rows.map(function (r) {
    return ctWrapText(probe, r.name, cw[2] - padH * 2, 12);
  });
  var rowH = d.rows.map(function (r, i) {
    return Math.max(cellLH, rowLines[i].length * cellLH) + padV * 2;
  });
  var headH = cellLH + padV * 2;

  var info1Lines = ctWrapRuns(probe, ctRuns(d.info1, '  |  '), IW);
  var info2Lines = ctWrapRuns(probe, ctRuns(d.info2, '  |  '), IW);
  var sumLines = ctWrapRuns(probe, ctRuns(d.sums, '  ·  '), IW);
  var scaleLines = d.scaleText ? ctWrapText(probe, d.scaleText, IW, 12) : [];

  var logoH = 0, logoW = 0;
  if (logo) {
    var ls = Math.min(236 / logo.width, 236 / logo.height, 1);
    logoW = Math.round(logo.width * ls); logoH = Math.round(logo.height * ls);
  }
  /* the same rule as on paper: the name stays on one line beside the crest */
  var namePt = ctBrandPt(d.school, IW - logoW - (logo ? 44 : 0));
  var nameW = tw(d.school, namePt, true);
  var brandH = Math.max(logoH, Math.round(namePt * PT * 1.3));

  var sigCm = d.opts.sigCm;
  var sigMaxW = Math.round(sigCm / 2.54 * DPI);
  var sigMaxH = Math.round(ctSigHeightCm(sigCm) / 2.54 * DPI);
  var sigW = 0, sigH = 0;
  if (sig) {
    var ss = Math.min(sigMaxW / sig.width, sigMaxH / sig.height);
    sigW = Math.round(sig.width * ss); sigH = Math.round(sig.height * ss);
  }
  var sigBlockW = Math.max(Math.round((sigCm + 0.5) / 2.54 * DPI), Math.round(4 / 2.54 * DPI));

  var y = M;
  y += brandH;
  y += Math.round(10 * PT);
  y += Math.round(16 * PT * 1.3);                 /* title line */
  y += Math.round(6 * PT);
  y += info1Lines.length * textLH + info2Lines.length * textLH;
  y += Math.round(10 * PT);
  var tableTop = y;
  y += headH;
  rowH.forEach(function (h) { y += h; });
  y += Math.round(10 * PT);
  y += sumLines.length * textLH;
  if (scaleLines.length) y += Math.round(4 * PT) + scaleLines.length * textLH;
  y += Math.round(56 / 96 * DPI);
  y += sigH;
  y += Math.round(4 * PT) + textLH;               /* rule + Subject Teacher */
  y += M;

  var cv = document.createElement('canvas');
  cv.width = W; cv.height = y;
  var cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, y);
  cx.textBaseline = 'top';

  function runsLine(lines, top, color) {
    lines.forEach(function (ln, i) {
      var x = Math.round((W - ln.w) / 2);
      var ty = top + i * textLH;
      ln.runs.forEach(function (r) {
        cx.font = ctFont(12, r.bold);
        cx.fillStyle = color;
        cx.textAlign = 'left';
        cx.fillText(r.t, x, ty);
        x += cx.measureText(r.t).width;
      });
    });
  }

  /* brand */
  var bx = Math.round((W - (logoW + (logo ? 44 : 0) + nameW)) / 2);
  if (logo) {
    cx.drawImage(logo, bx, Math.round(M + (brandH - logoH) / 2), logoW, logoH);
    bx += logoW + 44;
  }
  cx.font = ctFont(namePt, true); cx.fillStyle = '#111'; cx.textAlign = 'left';
  cx.fillText(d.school, bx, Math.round(M + (brandH - namePt * PT * 1.3) / 2));

  y = M + brandH + Math.round(10 * PT);
  cx.font = ctFont(16, true); cx.fillStyle = '#111'; cx.textAlign = 'center';
  cx.fillText('Chapter Test Result', Math.round(W / 2), y);
  y += Math.round(16 * PT * 1.3) + Math.round(6 * PT);

  cx.textAlign = 'left';
  runsLine(info1Lines, y, '#111'); y += info1Lines.length * textLH;
  runsLine(info2Lines, y, '#111'); y += info2Lines.length * textLH;
  y += Math.round(10 * PT);

  /* table */
  var lw = Math.max(2, Math.round(DPI / 96));
  var xs = [M];
  cw.forEach(function (w) { xs.push(xs[xs.length - 1] + w); });
  var ty0 = y;
  cx.fillStyle = '#f0f0f0'; cx.fillRect(M, ty0, IW, headH);
  var heads = ['SL', 'ID', 'Student name', 'Obtained Mark', 'Percentage'].concat(d.opts.remarkColumn ? ['Remarks'] : []);
  heads.forEach(function (h, i) {
    cx.font = ctFont(12, true); cx.fillStyle = '#111';
    if (i === 2) { cx.textAlign = 'left'; cx.fillText(h, xs[i] + padH, ty0 + padV); }
    else { cx.textAlign = 'center'; cx.fillText(h, Math.round(xs[i] + cw[i] / 2), ty0 + padV); }
  });
  var ry = ty0 + headH;
  d.rows.forEach(function (r, ri) {
    var h = rowH[ri];
    /* the name stays black; only a failed or absent student's result goes red */
    var resCol = (r.absent || r.fail) ? '#c00000' : '#111';
    var cells = [String(r.sl), r.roll, null, r.marks, r.pct].concat(d.opts.remarkColumn ? [r.remark] : []);
    cells.forEach(function (c, i) {
      if (i === 2) return;
      cx.font = ctFont(12, false); cx.fillStyle = (i >= 3) ? resCol : '#111'; cx.textAlign = 'center';
      cx.fillText(c, Math.round(xs[i] + cw[i] / 2), ry + padV);
    });
    cx.font = ctFont(12, false); cx.fillStyle = '#111'; cx.textAlign = 'left';
    rowLines[ri].forEach(function (ln, li) {
      cx.fillText(ln, xs[2] + padH, ry + padV + li * cellLH);
    });
    ry += h;
  });
  cx.strokeStyle = '#333'; cx.lineWidth = lw;
  for (var gi = 0; gi <= cols.length; gi++) {
    cx.beginPath(); cx.moveTo(xs[gi] + 0.5, ty0); cx.lineTo(xs[gi] + 0.5, ry); cx.stroke();
  }
  cx.beginPath(); cx.moveTo(M, ty0 + 0.5); cx.lineTo(M + IW, ty0 + 0.5); cx.stroke();
  cx.beginPath(); cx.moveTo(M, ty0 + headH + 0.5); cx.lineTo(M + IW, ty0 + headH + 0.5); cx.stroke();
  var hy = ty0 + headH;
  rowH.forEach(function (h) {
    hy += h;
    cx.beginPath(); cx.moveTo(M, hy + 0.5); cx.lineTo(M + IW, hy + 0.5); cx.stroke();
  });
  y = ry + Math.round(10 * PT);

  /* summary + grading note */
  cx.textAlign = 'left';
  runsLine(sumLines, y, '#111'); y += sumLines.length * textLH;
  if (scaleLines.length) {
    y += Math.round(4 * PT);
    scaleLines.forEach(function (ln, i) {
      cx.font = ctFont(12, false); cx.fillStyle = '#444'; cx.textAlign = 'left';
      cx.fillText(ln, M, y + i * textLH);
    });
    y += scaleLines.length * textLH;
  }

  /* signature at the bottom left, above the rule and the role */
  y += Math.round(56 / 96 * DPI);
  if (sig) {
    cx.drawImage(sig, Math.round(M + (sigBlockW - sigW) / 2), y, sigW, sigH);
    y += sigH;
  }
  cx.strokeStyle = '#111'; cx.lineWidth = Math.max(2, Math.round(DPI / 150));
  cx.beginPath(); cx.moveTo(M, y + 0.5); cx.lineTo(M + sigBlockW, y + 0.5); cx.stroke();
  y += Math.round(4 * PT);
  cx.font = ctFont(12, false); cx.fillStyle = '#111'; cx.textAlign = 'center';
  cx.fillText('Subject Teacher', Math.round(M + sigBlockW / 2), y);

  var fname = (ctLabel(test) + ' ' + clsName(d.cls) + ' marksheet').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() + '.png';
  await new Promise(function (resolve, reject) {
    function fire(url) {
      var a = document.createElement('a');
      a.href = url; a.download = fname;
      document.body.appendChild(a); a.click(); a.remove();
      resolve();
    }
    if (cv.toBlob) {
      cv.toBlob(function (b) {
        if (!b) return reject(new Error('The browser could not encode the picture.'));
        var url = URL.createObjectURL(b);
        fire(url);
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      }, 'image/png');
    } else { fire(cv.toDataURL('image/png')); }
  });

  if (logoSrc && !logo) {
    showToast('PNG saved without the crest — this browser will not let a local picture into an export. Upload a logo under Settings → School to include it.', 'warning');
  } else {
    showToast('High-quality PNG downloaded (' + Math.round(W / DPI * 25.4) + ' × ' + Math.round(cv.height / DPI * 25.4) + ' mm at 300 dpi).', 'success');
  }
}
