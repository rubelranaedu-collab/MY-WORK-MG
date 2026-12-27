/* Smart School — Syllabus module (Class-level, shared across ALL sections):
   - No Section dropdown — one Syllabus per Class + Subject across all sections
   - Running Term switcher (CT-1, Half-Yearly, CT-2, Annual)
   - KPI summary strip (Chapters, Sub-chapters, Ticked in Running Term, Lesson Plan %, Total Marks)
   - Full Edit for both Chapters (updates Supabase across all matching sections) and Sub-chapters (code, title, days, note)
   - Bulk-add sub-chapters (paste 1.1, 1.2... one per line)
   - 4-Term Checklist Matrix with column Select-All / Clear buttons
   - Copy Syllabus & Mark Distribution between classes (e.g. NINE ↔ TEN)
   - Mark Distribution: MCQ | SQ | CQ | Practical | CA / CT | CW / HW | Total
   - Printable A4 Syllabus sheet with school header & mark distribution
   Persisted per active session in localStorage + Supabase settings backup. */

screen('syllabus', { title: 'Syllabus', render: renderSyllabusScreen });

var SYL_TERMS = ['CT-1', 'Half-Yearly', 'CT-2', 'Annual'];

function sylCurSession() {
  var s = typeof getSession === 'function' ? getSession() : String(new Date().getFullYear());
  return (!s || s === 'all') ? String(new Date().getFullYear()) : String(s);
}
function sylKey(suffix) { return 'ss_syllabus_' + suffix + '_' + sylCurSession(); }

function sylLoadJson(suffix, fallback) {
  try {
    var v = JSON.parse(localStorage.getItem(sylKey(suffix)) || 'null');
    return v !== null ? v : fallback;
  } catch (e) { return fallback; }
}
function sylSaveJson(suffix, val) {
  try { localStorage.setItem(sylKey(suffix), JSON.stringify(val)); } catch (e) {}
  try { if (typeof updateSetting === 'function') updateSetting(sylKey(suffix), JSON.stringify(val)); } catch (e) {}
}

function sylGetRunningTerm() { return sylLoadJson('running_term', 'CT-1'); }
function sylSetRunningTerm(t) { sylSaveJson('running_term', t); }

function sylLoadData() {
  return sylLoadJson('data', { checks: {}, subs: {}, marks: {} });
}
function sylSaveData(d) { sylSaveJson('data', d); }

function sylChapNum(ch) {
  var o = Number(ch.order_no);
  if (o > 0) return o;
  var m = String(ch.title || '').match(/(?:chapter|ch\.?)\s*(\d+)/i) || String(ch.title || '').match(/^(\d+)/);
  return m ? Number(m[1]) : 9999;
}

function sylNorm(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }
function sylBaseOf(c) { return (typeof clsBase === 'function' ? clsBase(c) : clsWord((c || {}).name || '')) || String((c || {}).name || '').trim(); }

async function renderSyllabusScreen(holder, params) {
  params = params || {};
  var L = await lookups();
  var allCls = mineFirst(L.classes);
  if (!allCls.length) {
    holder.innerHTML = page('Syllabus', 'One Syllabus per Class + Subject (shared across all sections)') +
      emptyState('No classes yet. Add one under Academics → Classes & sections first.');
    return;
  }

  // Unique base classes (NO section dropdown)
  var baseSeen = {};
  var baseList = [];
  allCls.forEach(function (c) {
    var b = sylBaseOf(c);
    var bk = sylNorm(b);
    if (!b || baseSeen[bk]) return;
    baseSeen[bk] = true;
    baseList.push(b);
  });

  // Resolve active base class (supports either params.base or legacy params.cls id)
  var curBase = params.base || '';
  if (!curBase && params.cls && L.classById[params.cls]) curBase = sylBaseOf(L.classById[params.cls]);
  if (!curBase || baseList.every(function (b) { return sylNorm(b) !== sylNorm(curBase); })) curBase = baseList[0];

  var secClasses = L.classes.filter(function (c) { return sylNorm(sylBaseOf(c)) === sylNorm(curBase); });
  var secClassIds = {};
  secClasses.forEach(function (c) { secClassIds[c.id] = true; });

  // Deduplicated subject names across ALL sections of this base class
  var subSeen = {};
  var subNames = [];
  L.subjects.forEach(function (s) {
    if (!secClassIds[s.class_id]) return;
    var sn = String(s.name || '').trim();
    var sk = sylNorm(sn);
    if (!sn || subSeen[sk]) return;
    subSeen[sk] = true;
    subNames.push(sn);
  });
  subNames.sort(function (a, b) { return a.localeCompare(b); });

  var curSubName = params.sub || '';
  if (curSubName && L.subjectById[curSubName]) curSubName = L.subjectById[curSubName].name;
  if (!curSubName || subNames.every(function (n) { return sylNorm(n) !== sylNorm(curSubName); })) {
    curSubName = subNames.length ? subNames[0] : '';
  }

  var termView = params.term || 'all';
  var runningTerm = sylGetRunningTerm();

  var data = sylLoadData();
  if (!data.checks) data.checks = {};
  if (!data.subs) data.subs = {};
  if (!data.marks) data.marks = {};

  var allChEvery = await allCached('chapters');
  var allPlans = [];
  try { allPlans = await allCached('lesson_plans'); } catch (e) { allPlans = []; }
  var planCountByCh = {};
  allPlans.forEach(function (p) {
    if (p.chapter_id) planCountByCh[p.chapter_id] = (planCountByCh[p.chapter_id] || 0) + 1;
  });

  // Group chapters by normalized title across ALL sections of this class + subject
  var chGroupsMap = {};
  var chGroups = [];
  allChEvery.forEach(function (ch) {
    if (!secClassIds[ch.class_id]) return;
    var subObj = L.subjectById[ch.subject_id];
    if (curSubName && (!subObj || sylNorm(subObj.name) !== sylNorm(curSubName))) return;
    var key = sylNorm(ch.title);
    if (!chGroupsMap[key]) {
      chGroupsMap[key] = { key: key, title: ch.title, order_no: ch.order_no, rows: [], planCount: 0 };
      chGroups.push(chGroupsMap[key]);
    }
    chGroupsMap[key].rows.push(ch);
    chGroupsMap[key].planCount += (planCountByCh[ch.id] || 0);
  });
  chGroups.sort(function (a, b) {
    return (sylChapNum(a) - sylChapNum(b)) || String(a.title || '').localeCompare(String(b.title || ''), undefined, { numeric: true });
  });

  // Helper: read merged checks/subs using first row as canonical ID
  function primaryId(g) { return g.rows[0].id; }

  var sess = sylCurSession();
  var totalSubs = 0, runCount = 0, plannedCh = 0;
  chGroups.forEach(function (g) {
    if (g.planCount > 0) plannedCh++;
    var pid = primaryId(g);
    if ((data.checks['ch:' + pid] || {})[runningTerm]) runCount++;
    var sl = data.subs[pid] || [];
    totalSubs += sl.length;
    sl.forEach(function (sc) {
      if ((data.checks['sub:' + sc.id] || {})[runningTerm]) runCount++;
    });
  });

  var mdTerm = termView === 'all' ? runningTerm : termView;
  var mdKey = sylNorm(curBase) + '|' + sylNorm(curSubName) + '|' + mdTerm;
  var md = data.marks[mdKey] || { mcq: 20, sq: 10, cq: 50, prac: 0, ca: 10, cw: 10 };
  if (md.sq === undefined) md.sq = 0;
  var mdTotal = (Number(md.mcq) || 0) + (Number(md.sq) || 0) + (Number(md.cq) || 0) + (Number(md.prac) || 0) + (Number(md.ca) || 0) + (Number(md.cw) || 0);

  var html = page('Syllabus',
    'Session ' + sess + ' · Running term: ' + runningTerm + ' · Shared across all ' + secClasses.length + ' section(s) of ' + curBase,
    '<button class="btn ghost" data-act="syl-copy">Copy to another class (NINE↔TEN)</button> ' +
    '<button class="btn ghost" data-act="syl-print">Print syllabus</button> ' +
    '<button class="btn ghost" data-go="chapters">Chapters</button> ' +
    '<button class="btn" data-act="syl-add-ch">+ Add chapter</button>');

  html += filterBar(
    '<label>Class</label>' + selectHtml('syl-base', baseList.map(function (b) { return { value: b, label: b }; }), curBase) +
    '<label>Subject</label>' + selectHtml('syl-sub', subNames.map(function (n) { return { value: n, label: n }; }), curSubName) +
    '<label>Running Term</label>' + selectHtml('syl-running', SYL_TERMS.map(function (t) { return { value: t, label: t }; }), runningTerm)
  );

  // KPI summary strip
  html += '<div class="stats" style="margin-bottom:12px">' +
    statTile(chGroups.length, 'Chapters', 'blue') +
    statTile(totalSubs, 'Sub-chapters', 'gray') +
    statTile(runCount, 'In ' + runningTerm + ' ★', 'green') +
    statTile(plannedCh + ' / ' + chGroups.length, 'Have Lesson Plan', plannedCh ? 'green' : 'amber') +
    statTile(mdTotal, mdTerm + ' Total Marks', 'gold') +
  '</div>';

  // Term filter chips
  html += '<div class="chip-row" style="margin-bottom:12px">' +
    ['all'].concat(SYL_TERMS).map(function (t) {
      var lbl = t === 'all' ? 'All terms' : (t + (t === runningTerm ? ' ★' : ''));
      var clsN = 'chip qf-chip ' + (termView === t ? 'green active' : (t === runningTerm ? 'amber' : 'gray'));
      return '<button type="button" class="' + clsN + '" data-syl-term="' + esc(t) + '">' + esc(lbl) + '</button>';
    }).join(' ') +
  '</div>';

  // Mark distribution card
  html += card('Mark Distribution — ' + esc(curBase) + ' · ' + esc(curSubName || 'Subject') + ' · ' + esc(mdTerm),
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:10px;align-items:end">' +
      '<div class="field" style="margin:0"><label>MCQ</label><input type="number" min="0" class="syl-md" data-k="mcq" value="' + esc(md.mcq) + '"></div>' +
      '<div class="field" style="margin:0"><label>SQ</label><input type="number" min="0" class="syl-md" data-k="sq" value="' + esc(md.sq) + '"></div>' +
      '<div class="field" style="margin:0"><label>CQ</label><input type="number" min="0" class="syl-md" data-k="cq" value="' + esc(md.cq) + '"></div>' +
      '<div class="field" style="margin:0"><label>Practical</label><input type="number" min="0" class="syl-md" data-k="prac" value="' + esc(md.prac) + '"></div>' +
      '<div class="field" style="margin:0"><label>CA / CT</label><input type="number" min="0" class="syl-md" data-k="ca" value="' + esc(md.ca) + '"></div>' +
      '<div class="field" style="margin:0"><label>CW / HW</label><input type="number" min="0" class="syl-md" data-k="cw" value="' + esc(md.cw) + '"></div>' +
      '<div class="field" style="margin:0"><label>Total</label><div id="syl-md-total" style="font-size:18px;font-weight:800;color:#0e6f4a;padding:6px 0">' + mdTotal + '</div></div>' +
    '</div>');

  // Chapters & sub-chapters editable checklist table
  if (!chGroups.length) {
    html += card('Syllabus Editor', emptyState('No chapters found for ' + esc(curBase) + ' · ' + esc(curSubName) + '. Click “+ Add chapter” above to start.'));
  } else {
    var rowsHtml = '';
    chGroups.forEach(function (g) {
      var pid = primaryId(g);
      var chKey = 'ch:' + pid;
      var chChecks = data.checks[chKey] || {};
      var subList = data.subs[pid] || [];

      if (termView !== 'all') {
        var chInTerm = !!chChecks[termView];
        var anySubInTerm = subList.some(function (sc) { return !!(data.checks['sub:' + sc.id] || {})[termView]; });
        if (!chInTerm && !anySubInTerm) return;
      }

      rowsHtml += '<tr style="background:#f8fafc">' +
        '<td>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
            '<b>' + esc(g.title) + '</b>' +
            '<button type="button" class="btn small ghost" style="padding:1px 6px;font-size:11px" data-edit-ch="' + esc(g.key) + '">Edit</button>' +
            '<button type="button" class="btn small ghost" style="padding:1px 6px;font-size:11px" data-add-sub="' + esc(g.key) + '">+ Sub</button>' +
            '<button type="button" class="btn small ghost" style="padding:1px 6px;font-size:11px" data-bulk-sub="' + esc(g.key) + '">+ Bulk</button>' +
          '</div>' +
        '</td>' +
        '<td style="text-align:center;white-space:nowrap">' +
          '<button type="button" class="chip ' + (g.planCount ? 'green' : 'gray') + '" style="cursor:pointer;border:0" data-go="lessonplans">Plan: ' + g.planCount + 'd</button>' +
        '</td>' +
        SYL_TERMS.map(function (t) {
          return '<td style="text-align:center"><input type="checkbox" class="syl-chk" data-gkey="' + esc(g.key) + '" data-kind="ch" data-term="' + esc(t) + '"' + (chChecks[t] ? ' checked' : '') + '></td>';
        }).join('') +
      '</tr>';

      subList.forEach(function (sc) {
        var sKey = 'sub:' + sc.id;
        var sChecks = data.checks[sKey] || {};
        if (termView !== 'all' && !sChecks[termView]) return;
        rowsHtml += '<tr>' +
          '<td style="padding-left:26px">' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
              '<span class="muted">↳</span> <b>' + esc(sc.code) + '</b> ' + esc(sc.title) +
              (sc.days ? ' <span class="chip gray" style="font-size:10px">' + esc(sc.days) + 'd</span>' : '') +
              (sc.note ? ' <span class="muted" style="font-size:11px">(' + esc(sc.note) + ')</span>' : '') +
              '<button type="button" class="btn small ghost" style="padding:0 6px;font-size:10.5px" data-edit-sub="' + esc(sc.id) + '" data-gkey="' + esc(g.key) + '">Edit</button>' +
              '<button type="button" class="btn small danger" style="padding:0 5px;font-size:10.5px" data-del-sub="' + esc(sc.id) + '" data-gkey="' + esc(g.key) + '">✕</button>' +
            '</div>' +
          '</td>' +
          '<td style="text-align:center;font-size:11px" class="muted">' + (sc.days ? esc(sc.days) + ' plan d' : '—') + '</td>' +
          SYL_TERMS.map(function (t) {
            return '<td style="text-align:center"><input type="checkbox" class="syl-chk" data-skey="' + esc(sKey) + '" data-kind="sub" data-term="' + esc(t) + '"' + (sChecks[t] ? ' checked' : '') + '></td>';
          }).join('') +
        '</tr>';
      });
    });

    html += card('Syllabus Editor — ' + esc(curBase) + ' (All Sections) · ' + (termView === 'all' ? 'All Terms' : esc(termView)),
      '<div class="tablewrap"><table class="table" style="font-size:13px">' +
        '<thead><tr>' +
          '<th>Chapter / Sub-chapter</th>' +
          '<th style="text-align:center">Lesson Plan</th>' +
          SYL_TERMS.map(function (t) {
            return '<th style="text-align:center' + (t === runningTerm ? ';background:#dcfce7;color:#065f46' : '') + '">' +
              esc(t) + (t === runningTerm ? ' ★' : '') +
              '<div style="margin-top:3px"><button type="button" class="btn small ghost" style="padding:0 5px;font-size:9.5px" data-col-toggle="' + esc(t) + '">All</button></div>' +
            '</th>';
          }).join('') +
        '</tr></thead>' +
        '<tbody>' + (rowsHtml || '<tr><td colspan="6" class="muted" style="text-align:center;padding:16px">No chapters ticked for ' + esc(termView) + ' yet. Switch to “All terms” to tick them.</td></tr>') + '</tbody>' +
      '</table></div>');
  }

  holder.innerHTML = html;

  q('[name="syl-base"]', holder).onchange = function () { go('syllabus', { base: this.value, term: termView }); };
  var subSel = q('[name="syl-sub"]', holder);
  if (subSel) subSel.onchange = function () { go('syllabus', { base: curBase, sub: this.value, term: termView }); };
  var runSel = q('[name="syl-running"]', holder);
  if (runSel) runSel.onchange = function () {
    sylSetRunningTerm(this.value);
    showToast('Running term set to ' + this.value + '.');
    go('syllabus', { base: curBase, sub: curSubName, term: termView });
  };

  qa('[data-syl-term]', holder).forEach(function (b) {
    b.onclick = function () { go('syllabus', { base: curBase, sub: curSubName, term: b.dataset.sylTerm }); };
  });

  function groupByKey(k) { return chGroupsMap[k] || null; }

  // Add chapter to ALL sections of this base class
  var addChBtn = q('[data-act="syl-add-ch"]', holder);
  if (addChBtn) addChBtn.onclick = function () {
    var nextNo = chGroups.length ? (Math.max.apply(null, chGroups.map(function (c) { var n = sylChapNum(c); return n < 9999 ? n : 0; })) + 1) : 1;
    var body = '<div class="field"><label>Chapter #</label><input name="nc-no" type="number" min="1" value="' + nextNo + '"></div>' +
      '<div class="field"><label>Chapter title *</label><input name="nc-title" type="text" placeholder="e.g. Chapter ' + nextNo + ': Real Numbers"></div>' +
      '<div class="field"><label>Sub-chapters (optional, one per line)</label><textarea name="nc-subs" rows="3" placeholder="' + nextNo + '.1 Topic one&#10;' + nextNo + '.2 Topic two"></textarea></div>';
    modal('Add chapter to ' + curBase + ' (all sections) · ' + curSubName, body, async function (bg) {
      var ord = Number(q('[name="nc-no"]', bg).value) || nextNo;
      var title = q('[name="nc-title"]', bg).value.trim();
      if (!title) throw new Error('Type a chapter title.');
      var createdRows = [];
      for (var i = 0; i < secClasses.length; i++) {
        var sc = secClasses[i];
        var subRow = L.subjects.find(function (s) { return s.class_id === sc.id && sylNorm(s.name) === sylNorm(curSubName); });
        if (!subRow && curSubName) continue;
        var cr = await insertRow('chapters', {
          class_id: sc.id, subject_id: subRow ? subRow.id : null, title: title, order_no: ord, start_date: '', end_date: '', status: 'planned'
        });
        createdRows.push(cr);
      }
      var rawSubs = q('[name="nc-subs"]', bg).value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      if (rawSubs.length && createdRows.length) {
        var subsBuilt = rawSubs.map(function (line, i) {
          var m = line.match(/^(\d+(?:\.\d+)+)\s+(.*)$/);
          return {
            id: 'sc_' + Date.now() + '_' + i + '_' + Math.floor(Math.random() * 999),
            code: m ? m[1] : (ord + '.' + (i + 1)),
            title: m ? m[2].trim() : line,
            days: '', note: ''
          };
        });
        createdRows.forEach(function (cr) { data.subs[cr.id] = subsBuilt.map(function (x) { return Object.assign({}, x); }); });
        sylSaveData(data);
      }
      showToast('Added "' + title + '" to ' + createdRows.length + ' section(s).');
      go('syllabus', { base: curBase, sub: curSubName, term: termView });
    }, 'Save chapter');
  };

  // Edit chapter title across ALL sections
  qa('[data-edit-ch]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var g = groupByKey(btn.dataset.editCh);
      if (!g) return;
      var body = '<div class="field"><label>Chapter #</label><input name="ec-no" type="number" value="' + esc(g.order_no || 0) + '"></div>' +
        '<div class="field"><label>Chapter title *</label><input name="ec-title" type="text" value="' + esc(g.title || '') + '"></div>';
      modal('Edit chapter (updates all sections)', body, async function (bg) {
        var title = q('[name="ec-title"]', bg).value.trim();
        if (!title) throw new Error('Chapter title cannot be empty.');
        var ord = Number(q('[name="ec-no"]', bg).value) || 0;
        await Promise.all(g.rows.map(function (r) { return updateRow('chapters', r.id, { title: title, order_no: ord }); }));
        showToast('Chapter updated across ' + g.rows.length + ' section(s).');
        go('syllabus', { base: curBase, sub: curSubName, term: termView });
      }, 'Save changes');
    };
  });

  // Term checklist instant save (syncs across all sections of the chapter group)
  qa('.syl-chk', holder).forEach(function (chk) {
    chk.onchange = function () {
      var term = chk.dataset.term;
      if (chk.dataset.kind === 'ch') {
        var g = groupByKey(chk.dataset.gkey);
        if (!g) return;
        g.rows.forEach(function (r) {
          var k = 'ch:' + r.id;
          if (!data.checks[k]) data.checks[k] = {};
          data.checks[k][term] = chk.checked;
        });
      } else {
        var k = chk.dataset.skey;
        if (!data.checks[k]) data.checks[k] = {};
        data.checks[k][term] = chk.checked;
      }
      sylSaveData(data);
    };
  });

  qa('[data-col-toggle]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var term = btn.dataset.colToggle;
      var chks = qa('.syl-chk[data-term="' + term + '"]', holder);
      var turnOn = chks.some(function (c) { return !c.checked; });
      chks.forEach(function (c) {
        c.checked = turnOn;
        c.onchange();
      });
      showToast((turnOn ? 'Ticked all' : 'Cleared all') + ' for ' + term + '.');
    };
  });

  // Mark distribution instant save
  qa('.syl-md', holder).forEach(function (inp) {
    inp.oninput = function () {
      var cur = data.marks[mdKey] || { mcq: 0, sq: 0, cq: 0, prac: 0, ca: 0, cw: 0 };
      cur[inp.dataset.k] = Number(inp.value) || 0;
      data.marks[mdKey] = cur;
      sylSaveData(data);
      var tot = (Number(cur.mcq) || 0) + (Number(cur.sq) || 0) + (Number(cur.cq) || 0) + (Number(cur.prac) || 0) + (Number(cur.ca) || 0) + (Number(cur.cw) || 0);
      if (q('#syl-md-total', holder)) q('#syl-md-total', holder).textContent = tot;
    };
  });

  // Add single sub-chapter (synced across all sections)
  qa('[data-add-sub]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var g = groupByKey(btn.dataset.addSub);
      if (!g) return;
      var pid = primaryId(g);
      var curSubs = data.subs[pid] || [];
      var chNo = sylChapNum(g);
      var defCode = (chNo < 9999 ? chNo : 1) + '.' + (curSubs.length + 1);
      var body = '<div class="field"><label>Sub-chapter #</label><input name="sc-code" type="text" value="' + esc(defCode) + '"></div>' +
        '<div class="field"><label>Sub-chapter title *</label><input name="sc-title" type="text" placeholder="e.g. Irrational Numbers"></div>' +
        '<div class="field"><label>Target classes / days (optional)</label><input name="sc-days" type="number" min="0" placeholder="e.g. 3"></div>' +
        '<div class="field"><label>Note (optional)</label><input name="sc-note" type="text" placeholder="e.g. Include board examples"></div>';
      modal('Add sub-chapter under ' + g.title, body, function (bg) {
        var code = q('[name="sc-code"]', bg).value.trim() || defCode;
        var title = q('[name="sc-title"]', bg).value.trim();
        if (!title) { showToast('Type a sub-chapter title.', 'warning'); return false; }
        var item = {
          id: 'sc_' + Date.now() + '_' + Math.floor(Math.random() * 999),
          code: code, title: title,
          days: q('[name="sc-days"]', bg).value.trim(),
          note: q('[name="sc-note"]', bg).value.trim()
        };
        g.rows.forEach(function (r) {
          if (!data.subs[r.id]) data.subs[r.id] = [];
          data.subs[r.id].push(Object.assign({}, item));
        });
        sylSaveData(data);
        showToast('Added ' + code + ' ' + title);
        go('syllabus', { base: curBase, sub: curSubName, term: termView });
      }, 'Add sub-chapter');
    };
  });

  // Bulk add sub-chapters
  qa('[data-bulk-sub]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var g = groupByKey(btn.dataset.bulkSub);
      if (g) window.sylOpenBulkSubModal(g.rows, function () { go('syllabus', { base: curBase, sub: curSubName, term: termView }); });
    };
  });

  // Edit sub-chapter (across all sections)
  qa('[data-edit-sub]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var g = groupByKey(btn.dataset.gkey);
      if (!g) return;
      var scId = btn.dataset.editSub;
      var pid = primaryId(g);
      var sc = (data.subs[pid] || []).find(function (x) { return x.id === scId; });
      if (!sc) return;
      var body = '<div class="field"><label>Sub-chapter #</label><input name="es-code" type="text" value="' + esc(sc.code || '') + '"></div>' +
        '<div class="field"><label>Sub-chapter title *</label><input name="es-title" type="text" value="' + esc(sc.title || '') + '"></div>' +
        '<div class="field"><label>Target classes / days (optional)</label><input name="es-days" type="number" min="0" value="' + esc(sc.days || '') + '"></div>' +
        '<div class="field"><label>Note (optional)</label><input name="es-note" type="text" value="' + esc(sc.note || '') + '"></div>';
      modal('Edit sub-chapter', body, function (bg) {
        var title = q('[name="es-title"]', bg).value.trim();
        if (!title) { showToast('Title cannot be empty.', 'warning'); return false; }
        var patch = {
          code: q('[name="es-code"]', bg).value.trim() || sc.code,
          title: title,
          days: q('[name="es-days"]', bg).value.trim(),
          note: q('[name="es-note"]', bg).value.trim()
        };
        g.rows.forEach(function (r) {
          (data.subs[r.id] || []).forEach(function (x) {
            if (x.id === scId) Object.assign(x, patch);
          });
        });
        sylSaveData(data);
        showToast('Sub-chapter updated.');
        go('syllabus', { base: curBase, sub: curSubName, term: termView });
      }, 'Save changes');
    };
  });

  // Delete sub-chapter (across all sections)
  qa('[data-del-sub]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var g = groupByKey(btn.dataset.gkey);
      if (!g) return;
      var scId = btn.dataset.delSub;
      if (!confirm('Remove this sub-chapter from syllabus?')) return;
      g.rows.forEach(function (r) {
        data.subs[r.id] = (data.subs[r.id] || []).filter(function (x) { return x.id !== scId; });
      });
      delete data.checks['sub:' + scId];
      sylSaveData(data);
      go('syllabus', { base: curBase, sub: curSubName, term: termView });
    };
  });

  // Copy syllabus to another class (e.g. NINE ↔ TEN)
  var copyBtn = q('[data-act="syl-copy"]', holder);
  if (copyBtn) copyBtn.onclick = function () {
    var otherBases = baseList.filter(function (b) { return sylNorm(b) !== sylNorm(curBase); });
    if (!otherBases.length) { showToast('No other class to copy to.', 'warning'); return; }
    var body = '<p class="muted" style="margin-top:0;font-size:13px">Copies sub-chapters, term checkboxes, and mark distribution for <b>' + esc(curSubName) + '</b> to all matching chapters in the destination class:</p>' +
      '<div class="field"><label>Copy to class</label>' +
      selectHtml('cp-base', otherBases.map(function (b) { return { value: b, label: b }; }), otherBases[0]) + '</div>';
    modal('Copy syllabus', body, function (bg) {
      var dstBase = q('[name="cp-base"]', bg).value;
      var dstClsIds = {};
      L.classes.forEach(function (c) { if (sylNorm(sylBaseOf(c)) === sylNorm(dstBase)) dstClsIds[c.id] = true; });
      var copied = 0;
      chGroups.forEach(function (g) {
        var pid = primaryId(g);
        var srcSubs = data.subs[pid] || [];
        var srcChecks = data.checks['ch:' + pid] || {};
        var dstMatches = allChEvery.filter(function (dc) {
          if (!dstClsIds[dc.class_id]) return false;
          var dSub = L.subjectById[dc.subject_id];
          return dSub && sylNorm(dSub.name) === sylNorm(curSubName) && sylNorm(dc.title) === g.key;
        });
        if (!dstMatches.length) return;
        dstMatches.forEach(function (dc) {
          data.checks['ch:' + dc.id] = Object.assign({}, srcChecks);
          data.subs[dc.id] = srcSubs.map(function (sc, i) {
            var newId = 'sc_' + Date.now() + '_' + copied + '_' + i;
            data.checks['sub:' + newId] = Object.assign({}, data.checks['sub:' + sc.id] || {});
            return { id: newId, code: sc.code, title: sc.title, days: sc.days || '', note: sc.note || '' };
          });
        });
        copied++;
      });
      SYL_TERMS.forEach(function (t) {
        var sk = sylNorm(curBase) + '|' + sylNorm(curSubName) + '|' + t;
        var dk = sylNorm(dstBase) + '|' + sylNorm(curSubName) + '|' + t;
        if (data.marks[sk]) data.marks[dk] = Object.assign({}, data.marks[sk]);
      });
      sylSaveData(data);
      showToast('Copied syllabus for ' + copied + ' chapter(s) to ' + dstBase + '.');
    }, 'Copy syllabus');
  };

  // Print syllabus
  var prBtn = q('[data-act="syl-print"]', holder);
  if (prBtn) prBtn.onclick = async function () {
    var school = null;
    try { school = await getSchool(); } catch (e) {}
    var schName = (typeof schoolName === 'function' && school) ? schoolName(school) : 'AFSCM Ideal School';
    var printTerms = termView === 'all' ? SYL_TERMS : [termView];
    var pRows = '';
    chGroups.forEach(function (g) {
      var pid = primaryId(g);
      var chChecks = data.checks['ch:' + pid] || {};
      var subList = data.subs[pid] || [];
      if (termView !== 'all' && !chChecks[termView] && !subList.some(function (sc) { return !!(data.checks['sub:' + sc.id] || {})[termView]; })) return;
      pRows += '<tr style="background:#f8fafc"><td><b>' + esc(g.title) + '</b></td>' +
        printTerms.map(function (t) { return '<td style="text-align:center">' + (chChecks[t] ? '✔' : '') + '</td>'; }).join('') + '</tr>';
      subList.forEach(function (sc) {
        var sChecks = data.checks['sub:' + sc.id] || {};
        if (termView !== 'all' && !sChecks[termView]) return;
        pRows += '<tr><td style="padding-left:22px">↳ ' + esc(sc.code) + ' ' + esc(sc.title) +
          (sc.days ? ' <span style="color:#666">(' + esc(sc.days) + 'd)</span>' : '') + '</td>' +
          printTerms.map(function (t) { return '<td style="text-align:center">' + (sChecks[t] ? '✔' : '') + '</td>'; }).join('') + '</tr>';
      });
    });
    var w = window.open('', '_blank');
    w.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Syllabus — ' + esc(curBase) + '</title>' +
      '<style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;color:#111;margin:0;padding:12px}' +
      'h1{margin:0;font-size:19px;color:#0e6f4a;text-align:center;border-bottom:3px double #0e6f4a;padding-bottom:6px}' +
      '.sub{text-align:center;font-size:12px;color:#444;margin:6px 0 12px}' +
      'table{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px}th,td{border:1px solid #888;padding:5px 7px}th{background:#ecfdf5;color:#064e3b}</style></head><body>' +
      '<h1>' + esc(schName) + '</h1>' +
      '<div class="sub"><b>Syllabus</b> · Class: ' + esc(curBase) + ' (All Sections) · Subject: ' + esc(curSubName || '—') +
      ' · Session: ' + esc(sess) + ' · Term: ' + esc(termView === 'all' ? 'All Terms' : termView) + '</div>' +
      '<table><thead><tr><th>Chapter / Sub-chapter</th>' + printTerms.map(function (t) { return '<th style="width:90px;text-align:center">' + esc(t) + '</th>'; }).join('') + '</tr></thead><tbody>' + pRows + '</tbody></table>' +
      '<h3>Mark Distribution (' + esc(mdTerm) + ')</h3>' +
      '<table><thead><tr><th>MCQ</th><th>SQ</th><th>CQ</th><th>Practical</th><th>CA / CT</th><th>CW / HW</th><th>Total</th></tr></thead>' +
      '<tbody><tr><td style="text-align:center">' + (md.mcq || 0) + '</td><td style="text-align:center">' + (md.sq || 0) + '</td><td style="text-align:center">' + (md.cq || 0) + '</td><td style="text-align:center">' + (md.prac || 0) + '</td><td style="text-align:center">' + (md.ca || 0) + '</td><td style="text-align:center">' + (md.cw || 0) + '</td><td style="text-align:center"><b>' + mdTotal + '</b></td></tr></tbody></table>' +
      '</body></html>');
    w.document.close(); w.focus();
    setTimeout(function () { try { w.print(); } catch (e) {} }, 250);
  };
}

/* Global helper so the Chapters list can bulk-add sub-chapters straight into Syllabus */
window.sylOpenBulkSubModal = function (chRows, onDone) {
  if (!chRows || !chRows.length) return;
  var first = chRows[0];
  var chNo = sylChapNum(first);
  var prefix = chNo < 9999 ? chNo : 1;
  var data = sylLoadData();
  if (!data.subs) data.subs = {};
  var body = '<p class="muted" style="margin-top:0;font-size:13px">Add sub-chapters under <b>' + esc(first.title) + '</b> (' + chRows.length + ' section(s)). Paste one per line:</p>' +
    '<div class="field"><textarea name="bs-list" rows="6" placeholder="' + prefix + '.1 Basic concepts&#10;' + prefix + '.2 Formulas and proofs&#10;' + prefix + '.3 Board problems"></textarea></div>';
  modal('Bulk add sub-chapters — ' + first.title, body, function (bg) {
    var lines = q('[name="bs-list"]', bg).value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) { showToast('Paste at least one line.', 'warning'); return false; }
    chRows.forEach(function (ch) {
      if (!data.subs[ch.id]) data.subs[ch.id] = [];
      var startIdx = data.subs[ch.id].length;
      lines.forEach(function (line, i) {
        var m = line.match(/^(\d+(?:\.\d+)+)\s+(.*)$/);
        data.subs[ch.id].push({
          id: 'sc_' + Date.now() + '_' + Math.floor(Math.random() * 9999) + '_' + i,
          code: m ? m[1] : (prefix + '.' + (startIdx + i + 1)),
          title: m ? m[2].trim() : line,
          days: '', note: ''
        });
      });
    });
    sylSaveData(data);
    showToast('Added ' + lines.length + ' sub-chapter(s) across ' + chRows.length + ' section(s).');
    if (onDone) onDone();
  }, 'Add all');
};
