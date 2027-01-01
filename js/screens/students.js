/* Smart School — Students module: Roster, Student profile, Attendance, CW/HW.
   Pattern follows js/screens/overview.js:
   - screen(key, { title, render }) at top level
   - render fills holder.innerHTML then binds real handlers on the nodes
   - CRUD via modal + formHtml/readForm; selects are built with selectHtml and
     read manually because formHtml's <select> loses its name attribute.
   - Filter state survives re-render (modal saves re-render without params)
     by putting it in the hash via go(key, params). */

screen('students', { title: 'Roster', render: renderStudentsScreen });
screen('profile', { title: 'Student profile', render: renderStudentProfileScreen });
screen('attendance', { title: 'Attendance', render: renderAttendanceScreen });
screen('cwhw', { title: 'CW / HW', render: renderCwhwScreen });
screen('dailysubmission', { title: 'Daily CW/HW', render: renderDailySubmissionScreen });
screen('cwhwreport', { title: 'CW/HW Report', render: renderCwhwReportScreen });
screen('studentcwhwreport', { title: 'Student CW/HW', render: renderStudentCwhwReportScreen });
screen('whatsappparent', { title: 'WhatsApp Parent', render: renderWhatsAppParentScreen });

/* ---------- shared bits ---------- */

var STU_BASE_FIELDS = [
  { name: 'name', label: 'Name' },
  { name: 'roll', label: 'Roll' },
  { name: 'guardian_phone', label: 'Guardian phone' },
  { name: 'religion', label: 'Religion' },
  { name: 'birth_date', label: 'Birth date', type: 'date' }
];
var GENDER_OPTIONS = ['Male', 'Female', 'Other'];

/* ---- where a student stands ----
   Nothing is ever deleted: a student who stops coming is Inactive or Left, and
   only "Removed from the list" takes him off the roster view. Any of the four
   can be set back to Active from the same control. */
var STU_STATUS_OPTS = [
  { value: 'active', label: 'Active — coming to class' },
  { value: 'inactive', label: 'Inactive — on the list, not coming right now' },
  { value: 'left', label: 'Left school' },
  { value: 'archived', label: 'Removed from the list' }
];
var STU_SHOW_OPTS = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'left', label: 'Left school' },
  { value: 'archived', label: 'Removed' },
  { value: 'all', label: 'Everyone' }
];

function stuStatus(s) { return String((s || {}).status || 'active').trim().toLowerCase(); }

function stuStatusWord(st) {
  if (st === 'archived') return 'Removed';
  if (st === 'inactive') return 'Inactive';
  if (st === 'left') return 'Left';
  return 'Active';
}

/* the roster's Show filter: no filter means the active list, which is his work */
function stuShowRows(rows, show) {
  if (show === 'all') return rows;
  if (!show || show === 'active') {
    return rows.filter(function (s) { var st = stuStatus(s); return st === 'active' || st === ''; });
  }
  return rows.filter(function (s) { return stuStatus(s) === show; });
}

/* ---- photo: pick it right where you are adding or editing the student ----
   The picture is shrunk in the browser (about 20 KB) and then saved in its own
   step, so a database that has no photo column yet still keeps every other part
   of his edit instead of losing the whole form. */
function stuHasPhoto(s) { return /^data:image\//.test(String((s || {}).photo || '')); }

function stuLocalPhotoPath(s, ext) {
  var key = String((s && (s.roll || s.id)) || '').trim();
  return key ? ('assets/students/' + encodeURIComponent(key) + '.' + (ext || 'jpeg')) : '';
}

function stuThumbHtml(s, size) {
  if (stuHasPhoto(s)) {
    return '<img class="stu-thumb" style="width:' + size + 'px;height:' + size + 'px;object-fit:cover;border-radius:50%" src="' + esc(s.photo) + '" alt="">';
  }
  var j = stuLocalPhotoPath(s, 'jpeg');
  var p = stuLocalPhotoPath(s, 'png');
  if (j) {
    return '<img class="stu-thumb" style="width:' + size + 'px;height:' + size + 'px;object-fit:cover;border-radius:50%" src="' + esc(j) + '" onerror="if(!this.dataset.png){this.dataset.png=1;this.src=\'' + esc(p) + '\';}else{this.style.display=\'none\';}" alt="">';
  }
  return '<span class="stu-thumb stu-thumb-none" style="width:' + size + 'px;height:' + size + 'px"></span>';
}

function stuPhotoFieldHtml(s) {
  return '<div class="field"><label>Photo</label>' +
    '<div class="stu-photo-row">' + stuThumbHtml(s, 56) +
      '<button class="btn small ghost" type="button" data-act="photo-pick">' +
        (stuHasPhoto(s) ? 'Change picture' : 'Choose picture') + '</button>' +
      (stuHasPhoto(s) ? '<button class="btn small ghost" type="button" data-act="photo-clear">Remove picture</button>' : '') +
    '</div>' +
    '<input type="file" accept="image/*" data-act="photo-file" style="display:none">' +
    '<p class="muted" style="font-size:12.5px">Any picture from the phone or laptop works. It is shrunk down to about 20 KB before saving, so the database stays light.</p>' +
  '</div>';
}

/* keeps the chosen picture in `picked` (closure) until the form is saved */
function wireStuPhotoPicker(bg, student, setPicked) {
  var btn = q('[data-act="photo-pick"]', bg);
  var file = q('[data-act="photo-file"]', bg);
  var clear = q('[data-act="photo-clear"]', bg);
  if (!btn || !file) return;
  btn.onclick = function () { file.click(); };
  file.onchange = async function () {
    var f = this.files && this.files[0];
    file.value = '';
    if (!f) return;
    btn.disabled = true; btn.textContent = 'Working...';
    try {
      var dataUrl = await shrinkImage(f, 260, 27000);
      setPicked(dataUrl);
      var row = q('.stu-photo-row', bg);
      if (row) row.innerHTML = '<img class="stu-thumb" style="width:56px;height:56px" src="' + esc(dataUrl) + '" alt="">' +
        '<button class="btn small ghost" type="button" data-act="photo-pick">Change picture</button>' +
        '<button class="btn small ghost" type="button" data-act="photo-clear">Remove picture</button>';
      wireStuPhotoPicker(bg, student, setPicked);
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Choose picture';
      setPicked(null);
      var old = q('.modal .errorbox'); if (old) old.remove();
      q('.modal-body', bg).prepend(el('<div class="errorbox">' + esc(e && e.message || e) + '</div>'));
    }
  };
  if (clear) clear.onclick = function () {
    setPicked('');
    var row = q('.stu-photo-row', bg);
    if (row) row.innerHTML = '<span class="stu-thumb stu-thumb-none" style="width:56px;height:56px"></span>' +
      '<button class="btn small ghost" type="button" data-act="photo-pick">Choose picture</button>';
    wireStuPhotoPicker(bg, student, setPicked);
  };
}

/* Plain text on purpose: the dialog prints this inside a red box that cannot
   hold HTML. The photo is saved in its own step, so this never costs him the
   rest of the form — that is already in the database. */
function stuPhotoSaveText(err) {
  var msg = String((err && err.message) || err || '');
  if (/photo/i.test(msg) && /(does not exist|column|schema cache)/i.test(msg)) {
    return 'Everything else saved — only the photo is waiting. Your database has no place for student photos yet, ' +
      'so it needs one line of SQL. Open Supabase, go to SQL Editor, paste this and press Run, then save the photo again:\n\n' +
      "alter table public.students add column if not exists photo text default '';\n\n" +
      'Nothing else changes and nothing you typed is lost.';
  }
  return 'Your changes saved, but the photo did not: ' + (msg || 'something went wrong.') +
    ' Try saving the picture once more from the student profile page.';
}

/* ---- adding a class from where he works ----
   A class or section that is not in the list yet is created here, on the roster,
   instead of sending him off to Academics. */
var STU_CLASS_NEW = '__new__';

function openClassQuickAdd(L, onDone) {
  var te = L.teachers || [];
  var body =
    '<div class="field"><label>Class name *</label><input type="text" id="qcName" placeholder="e.g. EIGHT"></div>' +
    '<div class="field"><label>Section</label><input type="text" id="qcSection" placeholder="e.g. Prime (leave empty for one-section classes)"></div>' +
    '<div class="field"><label>Class teacher</label>' + selectHtml('qcTeacher',
      [{ value: '', label: '— none —' }].concat(te.map(function (t) { return { value: t.id, label: t.name }; })), '') + '</div>' +
    '<label class="myhold-row"><input type="checkbox" id="qcMine" checked> I take this class — keep it in my screens</label>' +
    '<p class="muted" style="font-size:12.5px">Use the same class name you already use (Play Group, NURSERY … SIX) so the class stays in one group.</p>';
  modal('Add a class or section', body, async function (bg) {
    var name = String(q('#qcName', bg).value || '').trim();
    if (!name) throw new Error('Give the class a name, for example EIGHT.');
    var max = 0;
    (L.classes || []).forEach(function (c) { max = Math.max(max, Number(c.order_no) || 0); });
    var row = await insertRow('classes', {
      name: name,
      section: String(q('#qcSection', bg).value || '').trim(),
      teacher_id: q('[name="qcTeacher"]', bg).value || null,
      order_no: max + 10
    });
    if (q('#qcMine', bg).checked) {
      var map = Object.assign({}, __classHolds);
      map[row.id] = 'mine';
      await saveClassHolds(map);
    }
    showToast('Added ' + clsName(row) + '.', 'success');
    if (onDone) await onDone(row);
  }, 'Add class');
}

/* ---- which classes I hold ----
   "This class is no longer mine" is his own mark, not a change to the school's
   record: the section keeps existing, its students keep their class, and other
   teachers still see it in All classes. One click brings it back. */
async function openMyClassesDialog(L) {
  var groups = clsBaseGroups(L.classes);
  var subs = await allCached('subjects');
  var rt = await allCached('routine');
  /* the school's own record, before his personal marks — so a tick that simply
     repeats the record is not stored as an override */
  var rawSet = mineClassSet({ id: __myTeacherId }, L.classes, subs, rt);
  var body = '<p class="muted" style="font-size:13px">Tick every section you take. Unticked ones leave your My-classes screens; ' +
    'the school record and every other teacher view stay as they are.</p>' +
    '<div class="myhold-groups">' + groups.map(function (g) {
      return '<div class="myhold-group"><div class="myhold-base">' + esc(g.base) + '</div>' +
        g.rows.map(function (c) {
          var mine = isMyClass(c);
          return '<label class="myhold-row"><input type="checkbox" data-hold="' + esc(c.id) + '"' + (mine ? ' checked' : '') + '>' +
            '<span class="myhold-name">' + esc(clsSection(c) || '(no section)') + '</span>' +
            '<span class="muted myhold-why">' + esc(mine ? isMyClassReason(c, subs, rt) : 'not yours') + '</span></label>';
        }).join('') + '</div>';
    }).join('') + '</div>';
  modal('Which classes I hold', body, async function (bg) {
    var map = {};
    qa('[data-hold]', bg).forEach(function (box) {
      var id = box.getAttribute('data-hold');
      if (box.checked === !!rawSet[id]) return;
      map[id] = box.checked ? 'mine' : 'notmine';
    });
    await saveClassHolds(map);
    showToast(Object.keys(map).length ? 'Saved — ' + Object.keys(map).length + ' class(es) changed for you.' : 'Saved — nothing to change.', 'success');
    await render('students', {});
  }, 'Save');
}

function stuClassOptions(classes) {
  return mineFirst(classes).map(function (c) {
    return { value: c.id, label: clsName(c) };
  });
}
/* class dropdown on a teacher screen: his classes, unless he switched to All */
function stuScopeOptions(classes) {
  return scopeClasses(classes).map(function (c) {
    return { value: c.id, label: clsName(c) };
  });
}

/* default pick for the Class+Section pair. A list/report screen opens on the
   first class across all its sections; a single-section screen opens on the
   first class's first section. Falls back to every class if he has none marked
   as his yet, so the screen never opens on nothing. */
function stuDefaultGroups(classes) {
  var groups = clsBaseGroups(scopeClasses(classes));
  return groups.length ? groups : clsBaseGroups(mineFirst(classes));
}
function stuDefaultClsAllFilter(classes) {
  var groups = stuDefaultGroups(classes);
  return groups.length ? CLS_ALL + groups[0].base : '';
}
function stuDefaultClsRowFilter(classes) {
  var groups = stuDefaultGroups(classes);
  return groups.length ? groups[0].rows[0].id : '';
}

function stuFormBody(L, data) {
  data = data || {};
  var html = formHtml(STU_BASE_FIELDS, data);
  var opts = stuClassOptions(L.classes).concat([{ value: STU_CLASS_NEW, label: '+ New class or section…' }]);
  html += '<div class="field">' + selectHtml('class_id', opts, data.class_id, 'Class') + '</div>';
  html += '<div class="field" id="newClsRow" style="display:none">' +
    '<label>New class name * / section</label>' +
    '<div style="display:flex;gap:8px"><input type="text" id="newClsName" placeholder="e.g. SIX">' +
    '<input type="text" id="newClsSection" placeholder="e.g. Prime"></div>' +
    '<p class="muted" style="font-size:12.5px">Use the same class name you already use so the sections stay in one group.</p></div>';
  html += '<div class="field"><label>Session (e.g. 2026-2027)</label><input type="text" name="session" value="' + esc(data.session || '') + '" placeholder="2026-2027"></div>';
  html += '<div class="field">' + selectHtml('gender', GENDER_OPTIONS, data.gender, 'Gender') + '</div>';
  if (data.id) html += '<div class="field">' + selectHtml('status', STU_STATUS_OPTS, stuStatus(data), 'Status') + '</div>';
  html += stuPhotoFieldHtml(data);
  return html;
}

function readStuForm(bg) {
  var v = readForm(bg, STU_BASE_FIELDS);
  var cls = q('[name="class_id"]', bg);
  var gen = q('[name="gender"]', bg);
  var ses = q('[name="session"]', bg);
  var st = q('[name="status"]', bg);
  if (cls) v.class_id = cls.value;
  if (gen) v.gender = gen.value;
  if (ses) v.session = ses.value.trim();
  if (st) v.status = st.value;
  return v;
}

function openStudentForm(L, student) {
  var isEdit = !!student;
  var picked = null;
  var bg = modal(isEdit ? 'Edit student' : 'Add student', stuFormBody(L, student), async function (b) {
    var v = readStuForm(b);
    if (!v.name) throw new Error('Please give the student a name.');
    if (v.class_id === STU_CLASS_NEW) {
      var nm = String(q('#newClsName', b).value || '').trim();
      if (!nm) throw new Error('The new class needs a name, for example SIX.');
      var max = 0;
      (L.classes || []).forEach(function (c) { max = Math.max(max, Number(c.order_no) || 0); });
      var created = await insertRow('classes', {
        name: nm, section: String(q('#newClsSection', b).value || '').trim(),
        teacher_id: __myTeacherId || null, order_no: max + 10
      });
      v.class_id = created.id;
    }
    var photo = picked;
    delete v.photo;
    var row;
    if (isEdit) await updateRow('students', student.id, v);
    else { v.status = v.status || 'active'; row = await insertRow('students', v); }
    var id = isEdit ? student.id : (row && row.id);
    if (photo === null) return;
    try {
      await updateRow('students', id, { photo: photo });
    } catch (e) {
      /* the rest of the form is already safely in the database */
      await render('students', {});
      throw new Error(stuPhotoSaveText(e));
    }
  }, isEdit ? 'Save changes' : 'Add');
  wireStuPhotoPicker(bg, student, function (v) { picked = v; });
  var clsSel = q('[name="class_id"]', bg);
  if (clsSel) clsSel.onchange = function () {
    q('#newClsRow', bg).style.display = this.value === STU_CLASS_NEW ? '' : 'none';
  };
}

function openPromoteForm(L, student) {
  var classes = mineFirst(L.classes);
  var body = '<div class="field">' + selectHtml('promote-class', classes.map(function (c) {
    return { value: c.id, label: clsName(c) };
  }), student.class_id, 'Promote to class') + '</div>' +
    '<div class="field"><label>Session (e.g. 2026-2027)</label>' +
    '<input type="text" name="promote-session" value="' + esc(student.session || '') + '" placeholder="2026-2027"></div>' +
    '<div class="field"><label>Leave date (if student left)</label>' +
    '<input type="date" name="promote-leave" value="' + esc(student.leave_date || '') + '"></div>' +
    '<div class="field"><label>Status</label>' +
    selectHtml('promote-status', [
      { value: 'active', label: 'Active' },
      { value: 'inactive', label: 'Inactive' },
      { value: 'archived', label: 'Archived' }
    ], student.status || 'active') + '</div>';
  modal('Promote / update ' + student.name, body, async function (bg) {
    var classId = q('[name="promote-class"]', bg).value;
    var session = q('[name="promote-session"]', bg).value.trim();
    var leaveDate = q('[name="promote-leave"]', bg).value;
    var status = q('[name="promote-status"]', bg).value;
    await updateRow('students', student.id, {
      class_id: classId,
      session: session,
      leave_date: leaveDate,
      status: status
    });
  }, 'Save');
}

function suggestNextClassId(srcClass, allClasses) {
  var name = String((srcClass || {}).name || '').trim().toLowerCase();
  var sec = String((srcClass || {}).section || '').trim().toLowerCase();
  var nextMap = [
    [/^(play|pg|playgroup)$/, ['nursery']],
    [/^(nursery|nur)$/, ['kg', 'kg-1', 'kg 1', 'prep']],
    [/^(kg|kg-1|kg 1|prep)$/, ['one', '1', 'class 1', 'class one']],
    [/^(one|1|class 1|class one|i)$/, ['two', '2', 'class 2', 'class two', 'ii']],
    [/^(two|2|class 2|class two|ii)$/, ['three', '3', 'class 3', 'class three', 'iii']],
    [/^(three|3|class 3|class three|iii)$/, ['four', '4', 'class 4', 'class four', 'iv']],
    [/^(four|4|class 4|class four|iv)$/, ['five', '5', 'class 5', 'class five', 'v']],
    [/^(five|5|class 5|class five|v)$/, ['six', '6', 'class 6', 'class six', 'vi']],
    [/^(six|6|class 6|class six|vi)$/, ['seven', '7', 'class 7', 'class seven', 'vii']],
    [/^(seven|7|class 7|class seven|vii)$/, ['eight', '8', 'class 8', 'class eight', 'viii']],
    [/^(eight|8|class 8|class eight|viii)$/, ['nine', '9', 'class 9', 'class nine', 'ix']],
    [/^(nine|9|class 9|class nine|ix)$/, ['ten', '10', 'class 10', 'class ten', 'x']],
    [/^(ten|10|class 10|class ten|x)$/, ['ssc']]
  ];
  var targets = null;
  for (var i = 0; i < nextMap.length; i++) {
    if (nextMap[i][0].test(name)) { targets = nextMap[i][1]; break; }
  }
  if (!targets) return '';
  var matches = allClasses.filter(function (c) {
    return targets.indexOf(String(c.name || '').trim().toLowerCase()) >= 0;
  });
  if (matches.length) {
    var exactSec = matches.find(function (c) {
      return String(c.section || '').trim().toLowerCase() === sec;
    });
    return (exactSec || matches[0]).id;
  }
  if (targets.indexOf('ssc') >= 0) return '__SSC__';
  return '';
}

function openBulkPromoteModal(L) {
  var allClasses = mineFirst(L.classes);
  var srcClasses = scopeClasses(L.classes);
  if (!srcClasses.length) {
    toast('No classes found in this view.');
    return;
  }

  var activeByCls = {};
  stuShowRows(L.students, 'active').forEach(function (s) {
    if (!activeByCls[s.class_id]) activeByCls[s.class_id] = [];
    activeByCls[s.class_id].push(s);
  });

  var destOpts = allClasses.map(function (c) {
    return { value: c.id, label: clsName(c) };
  });
  var hasSsc = allClasses.some(function (c) {
    return String(c.name || '').trim().toLowerCase() === 'ssc';
  });
  if (!hasSsc) {
    destOpts.push({ value: '__SSC__', label: 'SSC (Create SSC class)' });
  }

  var rowsHtml = srcClasses.map(function (c) {
    var count = (activeByCls[c.id] || []).length;
    var suggested = suggestNextClassId(c, allClasses);
    var checked = count > 0 ? ' checked' : '';
    return '<tr data-src-cls="' + esc(c.id) + '">' +
      '<td><input type="checkbox" class="bp-chk" data-cls="' + esc(c.id) + '"' + checked + '></td>' +
      '<td><b>' + esc(clsName(c)) + '</b> <span class="muted">(' + count + ' active)</span></td>' +
      '<td>' + selectHtml('bp-dest-' + c.id, destOpts, suggested) + '</td>' +
    '</tr>';
  }).join('');

  var curSess = typeof getSession === 'function' ? getSession() : '';
  var nextSess = /^\d{4}$/.test(curSess) ? String(Number(curSess) + 1) : '';
  var body = '<p class="muted" style="margin-top:0">Select class-sections and choose each destination. All active students in the checked sections will be promoted at once.</p>' +
    '<div class="field"><label>New Session (optional, e.g. 2027)</label>' +
    '<input type="text" name="bp-session" value="' + esc(nextSess) + '" placeholder="Leave blank to keep existing session"></div>' +
    '<div style="max-height:340px;overflow:auto;border:1px solid var(--line);border-radius:8px">' +
      '<table class="table" style="margin:0">' +
        '<thead><tr>' +
          '<th style="width:34px"><input type="checkbox" id="bp-all" checked></th>' +
          '<th>Current Class &amp; Section</th>' +
          '<th>Promote To</th>' +
        '</tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>' +
    '</div>' +
    '<p class="muted" id="bp-summary" style="margin:10px 0 0;font-weight:600"></p>';

  var bg = modal('Promote all class-sections', body, async function (m) {
    var session = q('[name="bp-session"]', m).value.trim();
    var plans = [];
    qa('tr[data-src-cls]', m).forEach(function (tr) {
      var chk = q('.bp-chk', tr);
      if (!chk || !chk.checked) return;
      var srcId = tr.dataset.srcCls;
      var destId = q('select', tr).value;
      var stus = activeByCls[srcId] || [];
      if (stus.length && destId && destId !== srcId) {
        plans.push({ srcId: srcId, destId: destId, students: stus });
      }
    });
    if (!plans.length) {
      toast('Select at least one section with active students and a different destination.');
      return false;
    }

    var sscCache = {};
    for (var i = 0; i < plans.length; i++) {
      var p = plans[i];
      var targetId = p.destId;
      if (targetId === '__SSC__') {
        var srcCls = L.classById[p.srcId] || {};
        var secKey = String(srcCls.section || '').trim();
        if (!sscCache[secKey]) {
          var existing = allClasses.find(function (c) {
            return String(c.name || '').trim().toLowerCase() === 'ssc' &&
              String(c.section || '').trim() === secKey;
          });
          if (existing) {
            sscCache[secKey] = existing.id;
          } else {
            var created = await insertRow('classes', { name: 'SSC', section: secKey });
            sscCache[secKey] = created.id;
          }
        }
        targetId = sscCache[secKey];
      }

      var patchBase = { class_id: targetId };
      if (session) patchBase.session = session;
      await Promise.all(p.students.map(function (s) {
        return updateRow('students', s.id, patchBase);
      }));
    }

    var totalMoved = plans.reduce(function (sum, p) { return sum + p.students.length; }, 0);
    toast(totalMoved + ' student(s) promoted across ' + plans.length + ' section(s).');
  }, 'Promote selected');

  function updateSummary() {
    var secCount = 0, stuCount = 0;
    qa('tr[data-src-cls]', bg).forEach(function (tr) {
      var chk = q('.bp-chk', tr);
      var destId = q('select', tr).value;
      var srcId = tr.dataset.srcCls;
      if (chk && chk.checked && destId && destId !== srcId) {
        secCount++;
        stuCount += (activeByCls[srcId] || []).length;
      }
    });
    var el = q('#bp-summary', bg);
    if (el) el.textContent = secCount + ' section(s) selected · ' + stuCount + ' active student(s) will be promoted.';
  }

  var allChk = q('#bp-all', bg);
  if (allChk) {
    allChk.onchange = function () {
      var on = this.checked;
      qa('.bp-chk', bg).forEach(function (c) { c.checked = on; });
      updateSummary();
    };
  }
  qa('.bp-chk, select', bg).forEach(function (el) {
    el.onchange = updateSummary;
  });
  updateSummary();
}

function openConductForm(L, student) {
  var body = '<div class="field"><label>Date</label>' +
    '<input type="date" name="conduct-date" value="' + esc(ymd()) + '"></div>' +
    '<div class="field">' + selectHtml('conduct-type', [
      { value: 'issue', label: 'Issue (behaviour concern)' },
      { value: 'step', label: 'Step taken (action)' },
      { value: 'support', label: 'Extra support given' },
      { value: 'achievement', label: 'Achievement (positive)' }
    ], 'issue', 'Type') + '</div>' +
    '<div class="field"><label>Title</label>' +
    '<input type="text" name="conduct-title" placeholder="Brief description..."></div>' +
    '<div class="field"><label>Details</label>' +
    '<textarea name="conduct-detail" rows="4" placeholder="What happened, what you did, what support you gave..."></textarea></div>';
  modal('Log conduct record for ' + student.name, body, async function (bg) {
    var date = q('[name="conduct-date"]', bg).value;
    var type = q('[name="conduct-type"]', bg).value;
    var title = q('[name="conduct-title"]', bg).value.trim();
    var detail = q('[name="conduct-detail"]', bg).value.trim();
    if (!title) throw new Error('Please give it a title.');
    await insertRow('conduct_records', {
      student_id: student.id,
      date: date,
      type: type,
      title: title,
      detail: detail
    });
  }, 'Save');
}

function stuStatusChip(status) {
  var st = stuStatus({ status: status });
  if (st === 'archived') return chip('Removed', 'gray');
  if (st === 'inactive') return chip('Inactive', 'amber');
  if (st === 'left') return chip('Left', 'red');
  return chip('Active', 'green');
}

/* the small dialog behind the roster's Status button */
function openStudentStatusForm(L, student) {
  var st = stuStatus(student);
  var body = '<p class="muted" style="font-size:13px">' + esc(student.name) +
    ' — ' + esc(clsName(L.classById[student.class_id]) || 'no class') + '</p>' +
    '<div class="field">' + selectHtml('stu-status', STU_STATUS_OPTS, st, 'Status') + '</div>' +
    '<div class="field" id="leaveRow"' + (st === 'left' ? '' : ' style="display:none"') + '><label>Leave date</label>' +
    '<input type="date" id="stu-leave" value="' + esc(student.leave_date || ymd()) + '"></div>' +
    '<p class="muted" style="font-size:12.5px">“Removed from the list” only hides him from the roster — nothing is deleted, and the same button brings him back.</p>';
  var mb = modal('Status of ' + student.name, body, async function (b) {
    var to = q('[name="stu-status"]', b).value;
    var patch = { status: to };
    if (to === 'left') patch.leave_date = q('#stu-leave', b).value || student.leave_date || '';
    await updateRow('students', student.id, patch);
    showToast(student.name + ' is now ' + stuStatusWord(to).toLowerCase() + '.', 'success');
  }, 'Save');
  var sel = q('[name="stu-status"]', mb);
  if (sel) sel.onchange = function () {
    var lr = q('#leaveRow', mb);
    if (lr) lr.style.display = this.value === 'left' ? '' : 'none';
  };
}

/* ---------- 1. Roster ---------- */

async function renderStudentsScreen(holder, params) {
  params = params || {};
  var L = await lookups();
  var classId = params.cls || '';
  var show = params.st || 'active';

  /* every class row is one section, so the chips count sections the way he sees them */
  var allSessStudents = typeof filterBySession === 'function' ? filterBySession(L.students) : L.students;
  var pool = allSessStudents.filter(function (s) { return inScopeClass(s.class_id); });
  if (classId) pool = pool.filter(function (s) { return clsFilterMatch(L.classes, classId, s.class_id); });
  var rows = stuShowRows(pool, show);
  rows.sort(function (a, b) {
    var ca = (L.classById[a.class_id] || {}).name || '', cb = (L.classById[b.class_id] || {}).name || '';
    return ca.localeCompare(cb) || String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true });
  });

  var notMine = getScope() === 'mine';
  var html = page('Roster', getScope() === 'mine'
    ? 'My classes, class by class — switch to All classes for the whole school'
    : 'Everyone on the student list, class by class',
    '<button class="btn" data-act="add-stu">+ Add student</button>' +
    '<button class="btn ghost" data-act="sync-stu-photos">Sync photos</button>' +
    '<button class="btn ghost" data-act="bulk-promote">Promote all</button>' +
    '<button class="btn ghost" data-act="add-cls">+ Add class</button>' +
    '<button class="btn ghost" data-act="my-holds">My classes</button>');

  /* chip row: how many in each status, then class by class */
  var chips = chip('Active: ' + stuShowRows(pool, 'active').length, 'green') + ' ' +
    chip('Inactive: ' + stuShowRows(pool, 'inactive').length, 'amber') + ' ' +
    chip('Left: ' + stuShowRows(pool, 'left').length, 'red') + ' ' +
    chip('Removed: ' + stuShowRows(pool, 'archived').length, 'gray');
  scopeClasses(L.classes).forEach(function (c) {
    var n = stuShowRows(L.students.filter(function (s) { return s.class_id === c.id; }), show).length;
    chips += ' ' + chip(clsName(c) + ': ' + n, 'gray');
  });
  html += '<div class="chip-row" style="margin-bottom:12px">' + chips + '</div>';

  html += filterBar(
    scopeToggleHtml() +
    clsSectionFilterHtml(scopeClasses(L.classes), classId, { withAll: true }) +
    '<label>Show</label>' + selectHtml('flt-show', STU_SHOW_OPTS, show) +
    '<input type="search" data-act="name-search" placeholder="Search name...">');

  html += card('Students', tableHtml([
    { label: '', render: function (s) { return stuThumbHtml(s, 34); } },
    { label: 'Roll', key: 'roll' },
    { label: 'Name', render: function (s) {
        return '<b>' + esc(s.name) + '</b> ' + stuStatusChip(s.status) +
          ' <span class="muted">' + esc(clsName(L.classById[s.class_id]) || '') + '</span>';
      } },
    { label: 'Gender', render: function (s) { return esc(s.gender || '—'); } },
    { label: 'Guardian phone', render: function (s) { return esc(s.guardian_phone || '—'); } },
    { label: 'Actions', render: function (s) {
        return '<span class="chip-row">' +
          '<button class="btn small ghost" data-go="profile" data-stu="' + esc(s.id) + '">Profile</button>' +
          '<button class="btn small ghost" data-edit-stu="' + esc(s.id) + '">Edit</button>' +
          '<button class="btn small ghost" data-status-stu="' + esc(s.id) + '">Status</button>' +
          '</span>';
      } }
  ], rows, { empty: show === 'active'
    ? (notMine
      ? 'No active students in your classes. Use “+ Add student” to enter one, “+ Add class” if a section is missing, or switch to All classes.'
      : 'No active students here. Use “+ Add student” to enter one, or check the Show filter if he is marked inactive or left.')
    : 'Nobody is marked “' + stuStatusWord(show) + '” in this selection.' }));

  holder.innerHTML = html;
  wireScopeToggle(holder);

  // keep class and status filter in the hash so they survive re-renders
  wireClsSectionFilter(holder, function (v) { go('students', { cls: v, st: show }); });
  q('[name="flt-show"]', holder).onchange = function () {
    go('students', { cls: classId, st: this.value });
  };

  // name search: pure DOM filter, no re-render needed
  q('[data-act="name-search"]', holder).oninput = function () {
    var kw = this.value.trim().toLowerCase();
    qa('.table tbody tr', holder).forEach(function (tr) {
      tr.style.display = tr.textContent.toLowerCase().indexOf(kw) >= 0 ? '' : 'none';
    });
  };

  q('[data-act="add-stu"]', holder).onclick = function () { openStudentForm(L, null); };
  var syncPhBtn = q('[data-act="sync-stu-photos"]', holder);
  if (syncPhBtn) syncPhBtn.onclick = function () {
    var body = '<p class="muted" style="margin-top:0;font-size:13px">Select your local <b>assets/students/</b> folder (or any folder of student photos).<br>' +
      '• Format: <b>.jpeg / .jpg / .png</b> (recommended <b>300×300 px</b>)<br>' +
      '• Filename: <b>Roll or ID</b> (e.g. <code>202125.jpeg</code>)<br>' +
      '• Each matched photo is automatically resized to <b>~20 KB</b> and saved to the database.</p>' +
      '<input type="file" id="sp-folder-inp" webkitdirectory multiple accept="image/*">' +
      '<div id="sp-folder-log" class="muted" style="margin-top:10px;font-size:12.5px"></div>';
    var bg = modal('Sync Student Photos from Folder', body, function () {}, 'Close');
    q('#sp-folder-inp', bg).onchange = async function () {
      var files = Array.prototype.slice.call(this.files || []);
      var logEl = q('#sp-folder-log', bg);
      var byKey = {};
      L.students.forEach(function (s) {
        if (s.roll) byKey[String(s.roll).trim().toLowerCase()] = s;
        if (s.id) byKey[String(s.id).trim().toLowerCase()] = s;
      });
      var ok = 0, skip = 0;
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        if (!/^image\//i.test(f.type || '')) continue;
        var base = String(f.name || '').replace(/\.[^.]+$/, '').trim().toLowerCase();
        var stu = byKey[base];
        if (!stu) { skip++; continue; }
        if (logEl) logEl.textContent = 'Resizing & uploading ' + (ok + 1) + ' (' + f.name + ')...';
        var dataUrl = await shrinkImage(f, 260, 27000);
        await updateRow('students', stu.id, { photo: dataUrl });
        ok++;
      }
      if (logEl) logEl.innerHTML = '<b>Done!</b> Uploaded <b>' + ok + '</b> photo(s) (~20 KB each).' + (skip ? ' (' + skip + ' unmatched file(s) skipped.)' : '');
      showToast('Synced ' + ok + ' student photo(s).');
    };
  };
  q('[data-act="bulk-promote"]', holder).onclick = function () { openBulkPromoteModal(L); };
  q('[data-act="add-cls"]', holder).onclick = function () {
    openClassQuickAdd(L, function (row) { go('students', { cls: row.id }); });
  };
  q('[data-act="my-holds"]', holder).onclick = function () { openMyClassesDialog(L); };

  qa('[data-edit-stu]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var s = L.studentById[btn.dataset.editStu];
      if (s) openStudentForm(L, s);
    };
  });

  qa('[data-status-stu]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var s = L.studentById[btn.dataset.statusStu];
      if (s) openStudentStatusForm(L, s);
    };
  });
}

/* ---------- 2. Student profile ---------- */

/* Photo and notes live in two brand-new student columns. His live database may not
   have them yet, so every save to them is caught and explained in plain English
   (never a Postgres dump) right inside the card, next to the button he pressed.
   A successful photo save re-renders the screen, so the confirmation rides in
   STU_PROFILE_FLASH and is written into its card by the fresh render. */
var STU_PROFILE_FLASH = null;

function stuColumnMissingText(which, column) {
  return '<b>' + which + ' did not save.</b><br>' +
    'Your database has nowhere to keep it yet. It needs one line of SQL: open Supabase, go to SQL Editor, ' +
    'paste this and press Run, then save again —<br>' +
    '<code style="display:block;white-space:pre-wrap;padding:8px;background:#fff;border:1px solid var(--line);border-radius:6px;font-size:12px;margin-top:6px">' +
    'alter table public.students add column if not exists ' + esc(column || 'photo') + " text default '';</code>" +
    'Nothing else in the app changes, and whatever you typed stays on this page.';
}

function stuSaveFailedText(which, column, err) {
  var msg = String((err && err.message) || err || '');
  var low = msg.toLowerCase();
  if (low.indexOf(column) >= 0 &&
      (low.indexOf('does not exist') >= 0 || low.indexOf('column') >= 0 || low.indexOf('schema cache') >= 0)) {
    return stuColumnMissingText(which, column);
  }
  return '<b>' + which + ' did not save.</b><br>' + esc(msg || 'Something went wrong.') +
    '<br>Try once more. If it keeps failing, check the connection in Tools &amp; Admin → Settings.';
}

/* inline message area inside one card, so a problem shows where the work was */
function stuSay(holder, slot, kind, html) {
  var box = q('[data-slot="' + slot + '"]', holder);
  if (!box) return;
  box.innerHTML = html
    ? '<div class="stp-say ' + (kind === 'error' ? 'errorbox' : 'okbox') + '">' + html + '</div>'
    : '';
}

function stuApplyFlash(holder) {
  var f = STU_PROFILE_FLASH;
  STU_PROFILE_FLASH = null;
  if (!f) return;
  stuSay(holder, f.slot, f.kind, f.html);
}

/* base64 data URL -> roughly the real image size in KB */
function stuKbOf(dataUrl) {
  var s = String(dataUrl || '');
  var comma = s.indexOf(',');
  var body = comma >= 0 ? s.slice(comma + 1) : s;
  return (Math.round(body.length * 3 / 4 / 1024 * 10) / 10).toFixed(1);
}

function stuPhotoBlockHtml(stu) {
  var isDataUrl = /^data:image\//.test(String(stu.photo || ''));
  var view = isDataUrl
    ? '<img class="stp-photo-img" src="' + esc(stu.photo) + '" alt="Photo of ' + esc(stu.name) + '">'
    : '<div class="stp-photo-none"><span>No photo yet</span></div>';
  return '<div class="stp-photo">' + view +
    '<div class="stp-photo-side">' +
      '<button class="btn small" data-act="photo-pick">' + (isDataUrl ? 'Change photo' : 'Add photo') + '</button>' +
      '<p class="stp-hint">Pick any picture from the phone or laptop. It is shrunk down to a tiny file (about 20 KB) before saving, so it never bloats the database.</p>' +
    '</div>' +
    '<input type="file" accept="image/*" data-act="photo-file" class="stp-photo-file" style="display:none">' +
    '<div class="stp-slot" data-slot="photo"></div>' +
  '</div>';
}

function stuNotesCardHtml(stu) {
  var entries = stuParseNotes(stu.notes);
  var listHtml = '';
  if (!entries.length) {
    listHtml = '<p class="stp-hint">No observations yet. Write one below.</p>';
  } else {
    listHtml = entries.map(function (e, i) {
      return '<div class="obs-entry">' +
        '<div class="obs-date">' + esc(e.date || 'No date') + '</div>' +
        '<div class="obs-text">' + esc(e.text) + '</div>' +
        '<button class="btn small ghost obs-del" data-obs-del="' + i + '">Delete</button>' +
        '</div>';
    }).join('');
  }
  return card('My observations',
    '<div class="stp-obs">' +
      listHtml +
      '<div class="obs-add">' +
        '<div class="field"><label>Date</label>' +
        '<input type="date" id="obs-new-date" value="' + esc(ymd()) + '"></div>' +
        '<div class="field"><label>What did you notice?</label>' +
        '<textarea id="obs-new-text" rows="3" placeholder="Behaviour, progress, helping hand needed, family situation..."></textarea></div>' +
        '<button class="btn small" data-act="add-obs">Add observation</button>' +
      '</div>' +
      '<div class="stp-slot" data-slot="notes"></div>' +
      '<p class="stp-hint">These are your private observations — they appear on nothing else, not the report card, not any printout.</p>' +
    '</div>', 'stp-notes-card');
}

function stuParseNotes(raw) {
  var s = String(raw || '').trim();
  if (!s) return [];
  if (s.charAt(0) === '[') {
    try { return JSON.parse(s); } catch (e) { return []; }
  }
  return [{ date: '', text: s }];
}

function stuNotesToJson(entries) {
  return JSON.stringify(entries);
}

/* ---- profile: marks / cw-hw / attendance / ctr, plus a hand-built SVG chart ---- */

/* Marks entry saves the part rows (mcq / cq / practical) AND one authoritative
   'total' row per exam+subject. The total row wins when it carries full marks,
   otherwise the parts are summed — never both together, that would double it. */
function stuExamTotals(L, studentId, examId) {
  var rows = L.marks.filter(function (m) { return m.student_id === studentId && m.exam_id === examId; });
  if (!rows.length) return null;
  var per = {};
  rows.forEach(function (m) {
    var k = m.subject_id || '_';
    var p = per[k] || (per[k] = { partO: 0, partF: 0, tot: null });
    if (m.part === 'total') p.tot = { obtained: Number(m.obtained) || 0, full: Number(m.full) || 0 };
    else { p.partO += Number(m.obtained) || 0; p.partF += Number(m.full) || 0; }
  });
  var obtained = 0, full = 0, subjects = 0;
  Object.keys(per).forEach(function (k) {
    var d = per[k];
    var p = (d.tot && (d.tot.full > 0 || !d.partF)) ? d.tot : { obtained: d.partO, full: d.partF };
    obtained += p.obtained; full += p.full; subjects++;
  });
  return { obtained: obtained, full: full, subjects: subjects, pct: full > 0 ? obtained / full * 100 : null };
}

function stuExamShortName(exam) {
  var raw = String((exam || {}).name || '').trim() || String((exam || {}).exam_date || '').trim() || 'Exam';
  return raw.length > 14 ? raw.slice(0, 13).replace(/\s+$/, '') + '…' : raw;
}

function stuCwhwCounts(entries, mine) {
  var out = {
    cw: { done: 0, late: 0, pending: 0, total: 0 },
    hw: { done: 0, late: 0, pending: 0, total: 0 },
    unmarked: 0, marked: 0, obtained: 0, full: 0
  };
  entries.forEach(function (e) {
    var key = (e.type === 'hw') ? 'hw' : 'cw';
    out[key].total++;
    var st = null;
    for (var i = 0; i < mine.length; i++) { if (mine[i].entry_id === e.id) { st = mine[i]; break; } }
    if (!st) { out.unmarked++; return; }
    if (st.status === 'done') out[key].done++;
    else if (st.status === 'late') out[key].late++;
    else out[key].pending++;
    var full = Number(e.total_marks) || 0;
    if (st.marks != null && st.marks !== '' && full > 0) {
      out.marked++; out.obtained += Number(st.marks) || 0; out.full += full;
    }
  });
  return out;
}

function stuPctTone(pct) {
  if (pct === null || pct === undefined || isNaN(pct)) return 'gray';
  if (pct >= 80) return 'green';
  if (pct >= 60) return 'blue';
  if (pct >= 40) return 'amber';
  return 'red';
}

function stuScoreTone(n) {
  if (isNaN(n)) return 'gray';
  return n >= 4 ? 'green' : (n >= 3 ? 'blue' : (n >= 2 ? 'amber' : 'red'));
}

/* Inline SVG, built by hand: no chart library, no CDN, nothing to download.
   points = [{ label, date, pct }] oldest first. */
function stuChartSvg(points) {
  var W = 640, H = 260, padL = 38, padR = 16, padT = 20, padB = 56;
  var iw = W - padL - padR, ih = H - padT - padB, base = padT + ih;
  var n = points.length;
  function px(i) { return n < 2 ? padL + iw / 2 : padL + iw * i / (n - 1); }
  function py(pct) { var v = Math.max(0, Math.min(100, Number(pct) || 0)); return padT + ih * (1 - v / 100); }
  var s = '<svg class="stp-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img">' +
    '<title>Exam percentage over time</title>';
  [0, 25, 50, 75, 100].forEach(function (t) {
    var y = py(t).toFixed(1);
    s += '<line class="stp-grid" x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '"></line>';
    s += '<text class="stp-ylab" x="' + (padL - 7) + '" y="' + (py(t) + 3.5).toFixed(1) + '" text-anchor="end">' + t + '</text>';
  });
  s += '<line class="stp-axis" x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + base + '"></line>';
  s += '<line class="stp-axis" x1="' + padL + '" y1="' + base + '" x2="' + (W - padR) + '" y2="' + base + '"></line>';
  if (n > 1) {
    var line = '';
    for (var i = 0; i < n; i++) line += (i ? ' ' : '') + px(i).toFixed(1) + ',' + py(points[i].pct).toFixed(1);
    s += '<polyline class="stp-line" points="' + line + '"></polyline>';
  }
  for (var j = 0; j < n; j++) {
    var p = points[j], cx = px(j), cy = py(p.pct);
    var lx = Math.max(padL + 26, Math.min(W - padR - 26, cx));
    s += '<circle class="stp-dot" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4.5"></circle>';
    s += '<text class="stp-vlab" x="' + cx.toFixed(1) + '" y="' + (cy - 9).toFixed(1) + '" text-anchor="middle">' + Number(p.pct).toFixed(0) + '%</text>';
    s += '<text class="stp-xlab" x="' + lx.toFixed(1) + '" y="' + (base + 18) + '" text-anchor="middle">' + esc(p.label) + '</text>';
    if (p.date) s += '<text class="stp-xlab2" x="' + lx.toFixed(1) + '" y="' + (base + 33) + '" text-anchor="middle">' + esc(p.date) + '</text>';
  }
  s += '<text class="stp-cap" x="' + (padL + iw / 2) + '" y="' + (H - 4) + '" text-anchor="middle">overall exam percentage (higher is better)</text>';
  return s + '</svg>';
}

async function stuDoingCardHtml(L, stu, att, profSess, profClassId) {
  var useClsId = profClassId || stu.class_id;
  var clsLabel = clsName((L.classById || {})[useClsId]) || 'this class';
  // one chart point per exam this student actually has marks for, oldest first
  var examIds = {};
  L.marks.forEach(function (m) { if (m.student_id === stu.id) examIds[m.exam_id || '_'] = 1; });
  var points = [];
  Object.keys(examIds).forEach(function (examId) {
    var ex = L.examById[examId];
    if (!ex) return;
    if (typeof rowMatchesSession === 'function' && !rowMatchesSession({ session: ex.session, date: ex.exam_date }, profSess)) return;
    var t = stuExamTotals(L, stu.id, ex.id);
    if (!t || t.pct === null) return;
    points.push({
      exam: ex, label: stuExamShortName(ex), date: String(ex.exam_date || '').slice(0, 10),
      pct: t.pct, obtained: t.obtained, full: t.full, subjects: t.subjects
    });
  });
  points.sort(function (a, b) {
    return String((a.exam || {}).exam_date || '').localeCompare(String((b.exam || {}).exam_date || '')) ||
      String((a.exam || {}).name || '').localeCompare(String((b.exam || {}).name || ''));
  });

  var cwEntries = (await allCached('cwhw')).filter(function (e) {
    return e.class_id === useClsId &&
      (typeof rowMatchesSession !== 'function' || rowMatchesSession({ session: e.session, date: e.given_date }, profSess));
  });
  var cwMine = (await allCached('cwhw_status')).filter(function (x) { return x.student_id === stu.id; });
  var cw = stuCwhwCounts(cwEntries, cwMine);

  var ctrRows = (await allCached('ctr')).filter(function (r) {
    return r.class_id === useClsId &&
      (typeof rowMatchesSession !== 'function' || rowMatchesSession({ session: r.session, date: r.week_start }, profSess));
  }).sort(function (a, b) { return String(b.week_start || '').localeCompare(String(a.week_start || '')); });
  var ctrLatest = ctrRows[0] || null;

  var last = points.length ? points[points.length - 1] : null;
  var sum = 0;
  points.forEach(function (p) { sum += p.pct; });
  var avg = points.length ? sum / points.length : null;
  var cwTotal = cw.cw.total + cw.hw.total;
  var cwDone = cw.cw.done + cw.hw.done;

  var tiles = '<div class="stats stp-tiles">' +
    statTile(last ? last.pct.toFixed(1) + '%' : '—', last ? 'Latest · ' + last.label : 'No exam marks yet', last ? stuPctTone(last.pct) : 'gray') +
    statTile(avg === null ? '—' : avg.toFixed(1) + '%', 'Average over ' + points.length + ' exam' + (points.length === 1 ? '' : 's'), stuPctTone(avg)) +
    statTile(cwTotal ? cwDone + ' / ' + cwTotal : '—', 'CW + HW handed in', cwTotal ? (cwDone === cwTotal ? 'green' : 'blue') : 'gray') +
    statTile(att.total ? att.rate + '%' : '—', 'Attendance (' + att.total + ' days marked)', att.total ? (att.rate >= 90 ? 'green' : (att.rate >= 75 ? 'amber' : 'red')) : 'gray') +
    '</div>';

  var chart = points.length
    ? '<div class="stp-chart">' + stuChartSvg(points.slice(Math.max(0, points.length - 8))) +
        (points.length > 8 ? '<p class="stp-hint">Showing the last 8 of ' + points.length + ' exams with marks.</p>' : '') +
      '</div>'
    : '<div class="stp-chart">' + emptyState('No marks entered for this student yet.') + '</div>';

  var detail = points.length
    ? '<h3 class="stp-sub">Exam by exam</h3>' + tableHtml([
        { label: 'Exam', render: function (p) { return esc(p.exam.name || '—'); } },
        { label: 'Date', render: function (p) { return esc(p.date || '—'); } },
        { label: 'Subjects', align: 'right', render: function (p) { return esc(p.subjects); } },
        { label: 'Marks', align: 'right', render: function (p) { return esc(Math.round(p.obtained * 100) / 100) + ' / ' + esc(p.full); } },
        { label: 'Overall %', align: 'right', render: function (p) { return p.pct.toFixed(1); } }
      ], points.slice().reverse())
    : '';

  var cwLine = '<h3 class="stp-sub">Classwork and homework</h3>' +
    (cwTotal
      ? '<div class="chip-row stp-cwhw-row">' +
          chip('CW done: ' + cw.cw.done + ' of ' + cw.cw.total, cw.cw.done === cw.cw.total ? 'green' : 'gray') + ' ' +
          chip('HW done: ' + cw.hw.done + ' of ' + cw.hw.total, cw.hw.done === cw.hw.total ? 'green' : 'gray') + ' ' +
          chip('Late: ' + (cw.cw.late + cw.hw.late), 'amber') + ' ' +
          chip('Not done: ' + (cw.cw.pending + cw.hw.pending), 'red') + ' ' +
          chip('Not marked yet: ' + cw.unmarked, 'gray') +
          (cw.marked ? ' ' + chip('CW/HW marks: ' + (cw.obtained / cw.full * 100).toFixed(0) + '%', 'blue') : '') +
        '</div>'
      : '<p class="stp-hint">No CW or HW has been given to ' + esc(clsName(L.classById[stu.class_id]) || 'this class') + ' yet, so there is nothing to count.</p>');

  var ctrHtml = '<h3 class="stp-sub">Class Teacher Report</h3>';
  if (!ctrLatest) {
    ctrHtml += '<p class="stp-hint">No Class Teacher Report week has been scored for ' +
      esc(clsName(L.classById[stu.class_id]) || 'this class') + ' yet.</p>';
  } else {
    var crit = ctrLatest.criteria || {};
    var keys = Object.keys(crit).sort();
    if (!keys.length) {
      ctrHtml += '<p class="stp-hint">The Class Teacher Report week of ' + esc(ctrLatest.week_start || '—') +
        ' has no scores in it yet.</p>';
    } else {
      ctrHtml += '<div class="chip-row stp-ctr-row">' + keys.map(function (k) {
        return chip(k + ': ' + crit[k], stuScoreTone(Number(crit[k])));
      }).join(' ') + '</div>' +
        '<p class="stp-hint">The Class Teacher Report is scored for the whole class (week of ' +
        esc(ctrLatest.week_start || '—') + '), not student by student — read it as the class picture around ' +
        esc(stu.name) + '.</p>';
    }
  }

  return card('How this student is doing',
    '<p class="stp-hint stp-lede">Marks percentage, classwork and homework, attendance and the class teacher report — the whole student on one look. Every number here comes from what you already entered.</p>' +
    tiles + chart + detail + cwLine + ctrHtml, 'stp-doing');
}

async function renderStudentProfileScreen(holder, params) {
  params = params || {};
  var L = await lookups();
  var activeStudents = L.students.filter(function (s) { return s.status !== 'archived'; });
  var stu = params.stu ? L.studentById[params.stu] : null;

  if (!L.students.length) {
    STU_PROFILE_FLASH = null;
    holder.innerHTML = page('Student profile', 'One page with everything about a student') +
      emptyState('No students yet. Add them under Students → Roster first.');
    return;
  }

  var html = page('Student profile', stu ? 'Everything about ' + stu.name : 'Pick a student to see their full record',
    stu ? '<button class="btn ghost" data-act="print-profile">Print profile</button> ' +
    '<button class="btn ghost" data-act="promote-stu">Promote</button> ' +
    '<button class="btn ghost" data-act="status-stu">Status</button> ' +
    '<button class="btn" data-act="edit-stu">Edit profile</button>' : '');

  var filterCls = params.cls || (stu ? stu.class_id : '');
  var profSess = params.sess || (typeof getSession === 'function' ? getSession() : 'all');
  var sessOpts = (typeof getSessionList === 'function' ? getSessionList() : ['2026', '2027', '2028'])
    .map(function (y) { return { value: y, label: 'Session ' + y }; })
    .concat([{ value: 'all', label: 'All years' }]);
  html += filterBar(
    scopeToggleHtml() +
    clsSectionFilterHtml(scopeClasses(L.classes), filterCls, { withAll: true }) +
    '<label>Report year</label>' + selectHtml('flt-prof-sess', sessOpts, profSess) +
    '<input type="search" data-act="profile-search" placeholder="Search student name...">' +
    selectHtml('flt-stu',
      [{ value: '', label: '-- Choose a student --' }].concat(
        activeStudents
          .filter(function (s) { return inScopeClass(s.class_id) && clsFilterMatch(L.classes, filterCls, s.class_id); })
          .map(function (s) {
            return { value: s.id, label: s.name + ' · ' + (clsName(L.classById[s.class_id]) || 'no class') + ' · Roll ' + (s.roll || '-') };
          })), stu ? stu.id : ''));

  if (!stu) {
    STU_PROFILE_FLASH = null;
    holder.innerHTML = html + emptyState('Choose a student above (or open one from the Roster) to see their profile.');
    wireScopeToggle(holder);
    q('[name="flt-stu"]', holder).onchange = function () { if (this.value) go('profile', { stu: this.value, sess: profSess }); };
  var sessSel = q('[name="flt-prof-sess"]', holder);
  if (sessSel) sessSel.onchange = function () { go('profile', { cls: filterCls, stu: stu ? stu.id : '', sess: this.value }); };
    wireClsSectionFilter(holder, function (v) { go('profile', { cls: v }); });
    return;
  }

  // Resolve student's class for the selected Report Year (e.g. 2026 -> EIGHT, 2027 -> NINE)
  var profClassId = stu.class_id;
  if (profSess && profSess !== 'all' && String(stu.session || '').trim() !== profSess) {
    var ctForSess = (await chapterTestsForStudent(stu.id)).filter(function (r) {
      return typeof rowMatchesSession !== 'function' || rowMatchesSession(r.test, profSess);
    });
    if (ctForSess.length && ctForSess[0].test && ctForSess[0].test.class_id) {
      profClassId = ctForSess[0].test.class_id;
    } else {
      var allMarksSess = await allCached('marks');
      var myMark = allMarksSess.find(function (m) {
        if (m.student_id !== stu.id) return false;
        var ex = L.examById[m.exam_id];
        return ex && (typeof rowMatchesSession !== 'function' || rowMatchesSession({ session: ex.session, date: ex.exam_date }, profSess));
      });
      if (myMark && L.examById[myMark.exam_id]) profClassId = L.examById[myMark.exam_id].class_id;
    }
  }

  var cls = L.classById[profClassId] || {};
  var attAll = (await allCached('attendance')).filter(function (a) {
    return a.student_id === stu.id &&
      (typeof rowMatchesSession !== 'function' || rowMatchesSession({ session: a.session, date: a.date }, profSess));
  });
  var att = {
    total: attAll.length,
    present: attAll.filter(function (a) { return a.status === 'present'; }).length,
    late: attAll.filter(function (a) { return a.status === 'late'; }).length,
    absent: attAll.filter(function (a) { return a.status === 'absent'; }).length
  };
  att.rate = att.total ? Math.round(((att.present + att.late) / att.total) * 100) : 0;

  // header card: picture block on the left, plain facts on the right
  html += card(stu.name, '<div class="stp-head">' + stuPhotoBlockHtml(stu) +
    '<div class="stp-head-rows"><div class="list-row-wrap">' +
    '<div class="list-row"><span>Class</span><span>' + esc(clsName(cls) || '—') + '</span></div>' +
    '<div class="list-row"><span>Roll</span><span>' + esc(stu.roll || '—') + '</span></div>' +
    '<div class="list-row"><span>Session</span><span>' + esc((profSess && profSess !== 'all') ? profSess : (stu.session || '—')) + '</span></div>' +
    '<div class="list-row"><span>Gender</span><span>' + esc(stu.gender || '—') + '</span></div>' +
    '<div class="list-row"><span>Guardian phone</span><span>' + esc(stu.guardian_phone || '—') + '</span></div>' +
    '<div class="list-row"><span>Religion</span><span>' + esc(stu.religion || '—') + '</span></div>' +
    '<div class="list-row"><span>Birth date</span><span>' + esc(stu.birth_date || '—') + '</span></div>' +
    (stu.leave_date ? '<div class="list-row"><span>Leave date</span><span>' + esc(stu.leave_date) + '</span></div>' : '') +
    '<div class="list-row"><span>Status</span><span>' + stuStatusChip(stu.status) + '</span></div>' +
    '</div></div></div>');

  // how this student is doing: marks, CW/HW, attendance, class teacher report + SVG trend
  html += await stuDoingCardHtml(L, stu, att, profSess, profClassId);

  // my private observations
  html += stuNotesCardHtml(stu);

  // (a) attendance summary + recent rows
  var recentAtt = attAll.slice()
    .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, 10);
  html += card('Attendance',
    '<div class="chip-row" style="margin-bottom:10px">' +
      chip('Present: ' + att.present, 'green') + ' ' +
      chip('Absent: ' + att.absent, 'red') + ' ' +
      chip('Late: ' + att.late, 'amber') + ' ' +
      chip('Rate: ' + att.rate + '%', 'blue') + '</div>' +
    tableHtml([
      { label: 'Date', key: 'date' },
      { label: 'Day', render: function (a) { return esc(dayName(a.date)); } },
      { label: 'Status', render: function (a) {
          var tone = a.status === 'present' ? 'green' : (a.status === 'late' ? 'amber' : 'red');
          return chip(String(a.status || '-').replace(/^./, function (c) { return c.toUpperCase(); }), tone);
        } }
    ], recentAtt, { empty: 'No attendance saved for this student yet.' }));

  // (a2) conduct records
  var conductAll = (await allCached('conduct_records')).filter(function (c) { return c.student_id === stu.id; })
    .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  var conductHtml = '<div style="margin-bottom:10px"><button class="btn small" data-act="add-conduct">+ Log conduct record</button></div>';
  if (!conductAll.length) {
    conductHtml += emptyState('No conduct records yet for ' + esc(stu.name) + '.');
  } else {
    conductHtml += tableHtml([
      { label: 'Date', key: 'date' },
      { label: 'Type', render: function (c) {
          var tone = c.type === 'achievement' ? 'green' : (c.type === 'support' ? 'blue' : (c.type === 'step' ? 'amber' : 'red'));
          return chip(String(c.type || '-').replace(/^./, function (ch) { return ch.toUpperCase(); }), tone);
        } },
      { label: 'Title', key: 'title' },
      { label: 'Details', render: function (c) { return esc(c.detail || '—'); } },
      { label: '', render: function (c) {
          return '<button class="btn small ghost" data-del-conduct="' + esc(c.id) + '">Delete</button>';
        } }
    ], conductAll);
  }
  html += card('Conduct records', conductHtml);

  // (b) CW/HW record
  var cwhwAll = (await allCached('cwhw')).filter(function (e) {
    return e.class_id === stu.class_id &&
      (typeof rowMatchesSession !== 'function' || rowMatchesSession({ session: e.session, date: e.given_date }, profSess));
  }).sort(function (a, b) { return String(b.given_date).localeCompare(String(a.given_date)); });
  var cwStatus = await allCached('cwhw_status');
  var cwRows = cwhwAll.map(function (e) {
    var st = cwStatus.filter(function (x) { return x.entry_id === e.id && x.student_id === stu.id; })[0] || null;
    return { entry: e, st: st };
  });

  // Missed CW/HW % and CA/CT summary stats
  var cwMarked = cwRows.filter(function (r) { return r.st && r.st.status; });
  var cwDone = cwMarked.filter(function (r) { return r.st.status === 'done' || r.st.status === 'late'; }).length;
  var cwMissed = cwMarked.filter(function (r) { return r.st.status !== 'done' && r.st.status !== 'late'; }).length;
  var cwDonePct = cwMarked.length ? Math.round((cwDone / cwMarked.length) * 100) : null;
  var cwMissPct = cwMarked.length ? Math.round((cwMissed / cwMarked.length) * 100) : null;

  var ctLines = (await chapterTestsForStudent(stu.id)).filter(function (r) {
    return typeof rowMatchesSession !== 'function' || rowMatchesSession(r.test, profSess);
  });
  var ctRule = await gradeRule();
  var ctAppeared = ctLines.filter(function (r) { return !r.absent && r.pct !== null; });
  var ctAvgPct = ctAppeared.length
    ? Math.round(ctAppeared.reduce(function (s, r) { return s + r.pct; }, 0) / ctAppeared.length)
    : null;

  html += '<div class="stats" style="margin:12px 0">' +
    statTile(cwDonePct !== null ? cwDonePct + '%' : '—', 'CW/HW done', cwDonePct !== null && cwDonePct >= 75 ? 'green' : 'amber') +
    statTile(cwMissPct !== null ? cwMissPct + '%' : '—', 'CW/HW missed', cwMissPct !== null && cwMissPct > 25 ? 'red' : 'gray') +
    statTile(ctAvgPct !== null ? ctAvgPct + '%' : '—', 'CA / CT avg %', ctAvgPct !== null && ctAvgPct >= 50 ? 'green' : 'amber') +
    statTile(ctAppeared.length + ' / ' + ctLines.length, 'Chapter tests', 'blue') +
  '</div>';

  html += card('CW / HW record', tableHtml([
    { label: 'Type', render: function (r) { return chip((r.entry.type || 'cw').toUpperCase(), r.entry.type === 'hw' ? 'blue' : 'gray'); } },
    { label: 'Subject', render: function (r) { return esc((L.subjectById[r.entry.subject_id] || {}).name || '—'); } },
    { label: 'Title', render: function (r) { return esc(r.entry.title || '—'); } },
    { label: 'Given', key: 'entry', render: function (r) { return esc(r.entry.given_date || '—'); } },
    { label: 'Submit', render: function (r) { return esc(r.entry.submit_date || '—'); } },
    { label: 'Status', render: function (r) {
        if (!r.st) return chip('Not marked', 'gray');
        var tone = r.st.status === 'done' ? 'green' : (r.st.status === 'late' ? 'amber' : 'red');
        return chip(String(r.st.status || '-').replace(/^./, function (c) { return c.toUpperCase(); }), tone);
      } },
    { label: 'Marks', render: function (r) {
        return r.st && r.st.marks != null && r.st.marks !== '' ? esc(r.st.marks) + ' / ' + esc(r.entry.total_marks != null ? r.entry.total_marks : '-') : '—';
      } }
  ], cwRows, { empty: 'No CW/HW entries for this class yet.' }));

  // (b2) chapter tests (CA) — the same rows the Chapter test screen saves (ctLines loaded above)
  html += card('Chapter tests', ctLines.length
    ? tableHtml([
      { label: 'Date', render: function (r) { return esc(r.test.date || '—'); } },
      { label: 'Test', render: function (r) { return '<b>' + esc(ctLabel(r.test)) + '</b>'; } },
      { label: 'Class', render: function (r) { return esc(clsName(L.classById[r.test.class_id]) || '—'); } },
      { label: 'Subject', render: function (r) { return esc((L.subjectById[r.test.subject_id] || {}).name || '—'); } },
      { label: 'Score', align: 'right', render: function (r) {
          if (r.absent) return chip('Absent', 'red');
          return '<b>' + esc(Math.round(r.obtained * 100) / 100) + '</b> / ' + esc(r.full || '—');
        } },
      { label: '%', align: 'right', render: function (r) {
          if (r.absent || r.pct === null) return '<span class="muted">—</span>';
          var v = Math.round(r.pct);
          return chip(v + '%', stuPctTone(v));
        } },
      { label: 'Grade', render: function (r) {
          if (r.absent || r.pct === null) return '<span class="muted">—</span>';
          return esc(gradeFor(r.pct, ctRule, r.test.pass_pct).grade);
        } }
    ], ctLines)
    : emptyState('No chapter test marks for ' + esc(stu.name) + ' yet. They appear here as soon as you enter them under Academics → Chapter test.'));

  // (c) exam results — run examResults per exam of this session's class
  var classExams = L.exams.filter(function (e) {
    return e.class_id === profClassId &&
      (typeof rowMatchesSession !== 'function' || rowMatchesSession({ session: e.session, date: e.exam_date }, profSess));
  }).sort(function (a, b) { return String(b.exam_date || '').localeCompare(String(a.exam_date || '')); });
  var examsHtml = '';
  for (var i = 0; i < classExams.length; i++) {
    var ex = classExams[i];
    var res = await examResults(ex.id, stu.class_id);
    var my = res.rows.filter(function (r) { return r.student.id === stu.id; })[0];
    if (!my) continue;
    examsHtml += '<h3 style="margin:14px 0 6px">' + esc(ex.name || 'Exam') +
      (ex.exam_date ? ' <span class="muted">' + esc(ex.exam_date) + '</span>' : '') +
      ' ' + chip(my.pct.toFixed(1) + '% · ' + my.grade, my.failed ? 'red' : 'green') + '</h3>';
    examsHtml += tableHtml([
      { label: 'Subject', render: function (l) { return esc(l.subject); } },
      { label: 'Obtained', align: 'right', render: function (l) { return esc(l.obtained); } },
      { label: 'Full', align: 'right', render: function (l) { return esc(l.full); } },
      { label: '%', align: 'right', render: function (l) { return l.pct == null ? '—' : esc(l.pct.toFixed(1)); } },
      { label: 'Grade', render: function (l) { return esc(l.grade); } }
    ], my.lines, { empty: 'No marks entered for this exam.' });
  }
  html += card('Exam results', examsHtml || emptyState('No exam marks for this student yet.'));

  // (d) tuition / ledger lines where party === student name
  var led = (await allCached('ledger')).filter(function (l) { return l.party === stu.name; })
    .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
  html += card('Tuition / ledger', tableHtml([
    { label: 'Date', key: 'date' },
    { label: 'Kind', render: function (l) { return chip(l.kind === 'expense' ? 'Out' : 'In', l.kind === 'expense' ? 'red' : 'green'); } },
    { label: 'Details', render: function (l) { return esc(l.detail || l.title || l.note || '—'); } },
    { label: 'Amount', align: 'right', render: function (l) { return esc(l.amount); } }
  ], led, { empty: 'No ledger lines booked against ' + stu.name + '.' }));

  holder.innerHTML = html;
  wireScopeToggle(holder);
  stuApplyFlash(holder);
  q('[name="flt-stu"]', holder).onchange = function () { if (this.value) go('profile', { stu: this.value, sess: profSess }); };
  var sessSel = q('[name="flt-prof-sess"]', holder);
  if (sessSel) sessSel.onchange = function () { go('profile', { cls: filterCls, stu: stu ? stu.id : '', sess: this.value }); };
  wireClsSectionFilter(holder, function (v) { go('profile', { cls: v }); });
  var profSearch = q('[data-act="profile-search"]', holder);
  if (profSearch) profSearch.oninput = function () {
    var kw = this.value.trim().toLowerCase();
    var sel = q('[name="flt-stu"]', holder);
    if (!sel) return;
    var opts = sel.options;
    for (var i = 0; i < opts.length; i++) {
      if (i === 0) continue;
      opts[i].style.display = opts[i].textContent.toLowerCase().indexOf(kw) >= 0 ? '' : 'none';
    }
  };
  q('[data-act="edit-stu"]', holder).onclick = function () { openStudentForm(L, stu); };
  var promoteBtn = q('[data-act="promote-stu"]', holder);
  if (promoteBtn) promoteBtn.onclick = function () { openPromoteForm(L, stu); };
  var printBtn = q('[data-act="print-profile"]', holder);
  if (printBtn) printBtn.onclick = async function () {
    var school = null, logo = window.__schoolLogo || '';
    try { school = await getSchool(); } catch (e) { school = null; }
    try { if (!logo && typeof getLogo === 'function') logo = await getLogo(); } catch (e) {}
    if (!logo) logo = appBaseUrl() + 'assets/logo-mark.png';
    printStudentProfile(stu, holder, profSess, school, logo);
  };

  // picture: pick -> shrinkImage (260 px, about 20 KB) -> save -> re-render with the size
  var photoBtn = q('[data-act="photo-pick"]', holder);
  var photoFile = q('[data-act="photo-file"]', holder);
  if (photoBtn && photoFile) {
    photoBtn.onclick = function () { photoFile.click(); };
    photoFile.onchange = async function () {
      var file = this.files && this.files[0];
      photoFile.value = '';
      if (!file) return;
      photoBtn.disabled = true; photoBtn.textContent = 'Working...';
      stuSay(holder, 'photo', null, '');
      try {
        var dataUrl = await shrinkImage(file, 260, 27000);
        await updateRow('students', stu.id, { photo: dataUrl });
        STU_PROFILE_FLASH = {
          slot: 'photo', kind: 'ok',
          html: '<b>Photo saved.</b> The picture was shrunk down to ' + stuKbOf(dataUrl) +
            ' KB before storing it, so your database stays light.'
        };
        await render('profile', { stu: stu.id });
      } catch (e) {
        photoBtn.disabled = false;
        photoBtn.textContent = stu.photo ? 'Change photo' : 'Add photo';
        stuSay(holder, 'photo', 'error', stuSaveFailedText('The photo', 'photo', e));
      }
    };
  }

  // observations: add and delete entries
  var addObsBtn = q('[data-act="add-obs"]', holder);
  if (addObsBtn) addObsBtn.onclick = async function () {
    var dateEl = q('#obs-new-date', holder);
    var textEl = q('#obs-new-text', holder);
    var date = dateEl ? dateEl.value : ymd();
    var text = textEl ? textEl.value.trim() : '';
    if (!text) { stuSay(holder, 'notes', 'error', '<b>Please write something</b> before adding.'); return; }
    addObsBtn.disabled = true; addObsBtn.textContent = 'Saving...';
    stuSay(holder, 'notes', null, '');
    try {
      var entries = stuParseNotes(stu.notes);
      entries.unshift({ date: date, text: text });
      await updateRow('students', stu.id, { notes: stuNotesToJson(entries) });
      stu.notes = stuNotesToJson(entries);
      await render('profile', { stu: stu.id });
    } catch (e) {
      addObsBtn.disabled = false; addObsBtn.textContent = 'Add observation';
      stuSay(holder, 'notes', 'error', stuSaveFailedText('The observation', 'notes', e));
    }
  };

  qa('[data-obs-del]', holder).forEach(function (btn) {
    btn.onclick = async function () {
      var idx = Number(btn.dataset.obsDel);
      confirmBox('Delete this observation?', async function () {
        var entries = stuParseNotes(stu.notes);
        entries.splice(idx, 1);
        await updateRow('students', stu.id, { notes: stuNotesToJson(entries) });
        stu.notes = stuNotesToJson(entries);
        await render('profile', { stu: stu.id });
      });
    };
  });

  // conduct records: add and delete
  var addConductBtn = q('[data-act="add-conduct"]', holder);
  if (addConductBtn) addConductBtn.onclick = function () { openConductForm(L, stu); };

  qa('[data-del-conduct]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var id = btn.dataset.delConduct;
      confirmBox('Delete this conduct record?', async function () {
        await deleteRow('conduct_records', id);
        await render('profile', { stu: stu.id });
      });
    };
  });
}

/* ---------- 3. Attendance ---------- */

async function renderAttendanceScreen(holder, params) {
  params = params || {};
  var L = await lookups();
  if (!L.classes.length) {
    holder.innerHTML = page('Attendance', 'Tap a student to change status — everyone starts present') +
      emptyState('No classes yet. Add a class under Academics → Classes & sections first.');
    return;
  }
  var D = params.d || ymd();
  var C = params.cls || stuDefaultClsRowFilter(L.classes);
  var roster = await attendanceRoster(C);
  var hidden = (await rosterForClass(C)).length - roster.length;
  var saved = (await allCached('attendance')).filter(function (a) { return a.date === D && a.class_id === C; });
  var savedBy = {};
  saved.forEach(function (a) { savedBy[a.student_id] = a.status; });

  var statusMap = {};
  roster.forEach(function (s) { statusMap[s.id] = savedBy[s.id] || 'present'; });

  var html = page('Attendance', 'Everyone starts present — tap a row to change. Then save.',
    '<button class="btn ghost" data-act="all-present">All present</button> ' +
    '<button class="btn" data-act="save-att">Save attendance</button>');

  html += filterBar(
    scopeToggleHtml() +
    '<label>Date</label><input type="date" data-act="att-date" value="' + esc(D) + '">' +
    clsSectionFilterHtml(scopeClasses(L.classes), C, { single: true }) +
    '<span class="muted">' + esc(dayName(D)) + '</span>');

  html += '<div class="chip-row" id="att-chips" style="margin-bottom:12px"></div>';
  if (hidden > 0) {
    html += '<p class="muted" style="font-size:12.5px;margin:0 0 10px">' + hidden +
      ' student(s) of this section are marked inactive or left, so they are not in today\'s list. Their past records stay as they are.</p>';
  }

  var body = roster.map(function (s) {
    var st = statusMap[s.id];
    return '<tr class="att-row" data-sid="' + esc(s.id) + '"><td>' + esc(s.roll || '') + '</td><td>' + esc(s.name) + '</td>' +
      '<td><span class="att-pill att-' + esc(st) + '">' + esc(st.charAt(0).toUpperCase() + st.slice(1)) + '</span></td></tr>';
  }).join('');

  html += card(clsName(L.classById[C]) || 'Class', roster.length
    ? '<div class="tablewrap"><table class="table att-table"><tr><th>Roll</th><th>Name</th><th>Status</th></tr><tbody>' + body + '</tbody></table></div>'
    : emptyState('No active students in this class yet.'));

  holder.innerHTML = html;
  wireScopeToggle(holder);

  function refreshChips() {
    var counts = { present: 0, absent: 0, late: 0 };
    roster.forEach(function (s) { var st = statusMap[s.id]; if (counts[st] !== undefined) counts[st]++; });
    var box = q('#att-chips', holder);
    if (box) box.innerHTML = chip('Present: ' + counts.present, 'green') + ' ' +
      chip('Absent: ' + counts.absent, 'red') + ' ' +
      chip('Late: ' + counts.late, 'amber');
  }
  refreshChips();

  qa('.att-row', holder).forEach(function (row) {
    row.style.cursor = 'pointer';
    row.onclick = function () {
      var sid = row.dataset.sid;
      var cycle = ['present', 'absent', 'late'];
      var idx = cycle.indexOf(statusMap[sid] || 'present');
      statusMap[sid] = cycle[(idx + 1) % cycle.length];
      var pill = q('.att-pill', row);
      if (pill) {
        pill.className = 'att-pill att-' + statusMap[sid];
        pill.textContent = statusMap[sid].charAt(0).toUpperCase() + statusMap[sid].slice(1);
      }
      refreshChips();
    };
  });

  q('[data-act="att-date"]', holder).onchange = function () {
    go('attendance', { d: this.value || ymd(), cls: C });
  };
  wireClsSectionFilter(holder, function (v) { go('attendance', { d: D, cls: v }); });
  q('[data-act="all-present"]', holder).onclick = function () {
    roster.forEach(function (s) { statusMap[s.id] = 'present'; });
    qa('.att-row', holder).forEach(function (row) {
      var pill = q('.att-pill', row);
      if (pill) { pill.className = 'att-pill att-present'; pill.textContent = 'Present'; }
    });
    refreshChips();
  };

  q('[data-act="save-att"]', holder).onclick = async function () {
    var btn = this;
    var rows = [];
    roster.forEach(function (s) {
      var st = statusMap[s.id];
      if (st) rows.push({ id: newId(), date: D, student_id: s.id, class_id: C, status: st });
    });
    if (!rows.length) { alert('No students in this class.'); return; }
    btn.disabled = true; btn.textContent = 'Saving...';
    try {
      await deleteWhere('attendance', function (a) { return a.date === D && a.class_id === C; });
      await insertMany('attendance', rows);
      showToast('Attendance saved for ' + dayName(D) + ' — ' + rows.length + ' student(s).', 'success');
      await render('attendance', { d: D, cls: C });
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Save attendance';
      var old = q('.page .errorbox'); if (old) old.remove();
      holder.prepend(el('<div class="errorbox">' + esc(e && e.message || e) + '</div>'));
    }
  };
}

/* ---------- 4. CW / HW ---------- */

async function renderCwhwScreen(holder, params) {
  params = params || {};
  var L = await lookups();
  var filterCls = params.cls || stuDefaultClsRowFilter(L.classes);
  var allEntries = (await allCached('cwhw')).sort(function (a, b) {
    return String(b.given_date || '').localeCompare(String(a.given_date || ''));
  });
  var entries = allEntries.filter(function (e) {
    return inScopeClass(e.class_id) && (!filterCls || e.class_id === filterCls);
  });

  var entry = params.entry ? entries.filter(function (e) { return e.id === params.entry; })[0] : null;

  if (entry) { await renderCwhwEntryView(holder, L, entries, entry); return; }

  /* ---- list view ---- */
  var curMonth = params.month !== undefined ? params.month : ymd().slice(0, 7);
  var visibleEntries = entries.filter(function (e) {
    return !curMonth || String(e.given_date || '').slice(0, 7) === curMonth;
  });
  var clsLabel = filterCls && L.classById[filterCls] ? clsName(L.classById[filterCls]) : '';
  var html = page('CW / HW', clsLabel ? 'Classwork and homework for ' + clsLabel
    : (getScope() === 'mine' ? 'Classwork and homework for my classes' : 'Classwork and homework for every class'),
    '<button class="btn ghost" data-act="sync-lp-cwhw">Sync from Lesson Plan</button> ' +
    '<button class="btn" data-act="new-cwhw">+ New CW/HW</button>');

  html += filterBar(
    scopeToggleHtml() +
    clsSectionFilterHtml(scopeClasses(L.classes), filterCls, { single: true }) +
    '<label>Month</label><input type="month" id="cwhw-month" value="' + esc(curMonth) + '">' +
    (curMonth ? '<button type="button" class="btn small ghost" data-act="cwhw-all-m">All months</button>' : ''));

  html += card('Recent entries' + (curMonth ? ' (' + esc(curMonth) + ')' : ' (All months)'), tableHtml([
    { label: 'Type', render: function (e) { return chip((e.type || 'cw').toUpperCase(), e.type === 'hw' ? 'blue' : 'gray'); } },
    { label: 'Class', render: function (e) { return esc(clsName(L.classById[e.class_id]) || '—'); } },
    { label: 'Subject', render: function (e) { return esc((L.subjectById[e.subject_id] || {}).name || '—'); } },
    { label: 'Title', render: function (e) { return esc(e.title || '—'); } },
    { label: 'Given', render: function (e) { return esc(e.given_date || '—'); } },
    { label: 'Submit', render: function (e) { return esc(e.submit_date || '—'); } },
    { label: 'Marks', align: 'right', render: function (e) { return esc(e.total_marks != null ? e.total_marks : '—'); } },
    { label: 'Done', align: 'right', render: function (e) {
        var st = cwDoneStats(L, e);
        return chip(st.done + '/' + st.total, 'green');
      } },
    { label: '', render: function (e) {
        return '<button class="btn small ghost" data-open-cwhw="' + esc(e.id) + '">Open</button>' +
          '<button class="btn small ghost" data-del-cwhw="' + esc(e.id) + '">Delete</button>';
      } }
  ], visibleEntries, { empty: 'No CW/HW for ' + (curMonth || 'this selection') + '. Click “Sync from Lesson Plan” or “+ New CW/HW”.' }));

  holder.innerHTML = html;
  wireScopeToggle(holder);

  q('[data-act="new-cwhw"]', holder).onclick = function () { openCwhwForm(L); };
  var syncLpBtn = q('[data-act="sync-lp-cwhw"]', holder);
  if (syncLpBtn) syncLpBtn.onclick = async function () {
    var plans = (await allCached('lesson_plans')).filter(function (p) {
      return (!filterCls || p.class_id === filterCls) &&
        (!curMonth || String(p.date || '').slice(0, 7) === curMonth) &&
        (p.cw || p.hw);
    });
    if (!plans.length) {
      showToast('No Lesson Plan CW/HW found for ' + (clsLabel || 'this class') + (curMonth ? ' in ' + curMonth : '') + '.', 'warning');
      return;
    }
    var exist = {};
    entries.forEach(function (e) {
      exist[e.class_id + '|' + (e.subject_id || '') + '|' + (e.type || '') + '|' + (e.given_date || '') + '|' + String(e.title || '').trim().toLowerCase()] = true;
    });
    var added = 0;
    for (var i = 0; i < plans.length; i++) {
      var p = plans[i];
      var items = [];
      if (p.cw && p.cw.trim()) items.push({ type: 'cw', title: p.cw.trim() });
      if (p.hw && p.hw.trim()) items.push({ type: 'hw', title: p.hw.trim() });
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        var k = p.class_id + '|' + (p.subject_id || '') + '|' + it.type + '|' + (p.date || '') + '|' + it.title.toLowerCase();
        if (exist[k]) continue;
        exist[k] = true;
        await insertRow('cwhw', {
          class_id: p.class_id,
          subject_id: p.subject_id || null,
          type: it.type,
          title: it.title,
          given_date: p.date || ymd(),
          submit_date: p.date || ymd(),
          total_marks: 4
        });
        added++;
      }
    }
    showToast(added ? 'Synced ' + added + ' CW/HW entry(s) from Lesson Plans!' : 'All Lesson Plan CW/HW entries are already synced.');
    go('cwhw', { cls: filterCls, month: curMonth });
  };

  var mInp = q('#cwhw-month', holder);
  if (mInp) mInp.onchange = function () { go('cwhw', { cls: filterCls, month: this.value }); };
  var allMBtn = q('[data-act="cwhw-all-m"]', holder);
  if (allMBtn) allMBtn.onclick = function () { go('cwhw', { cls: filterCls, month: '' }); };

  wireClsSectionFilter(holder, function (v) { go('cwhw', { cls: v, month: curMonth }); });

  // main.js only maps data-exam/stu/cls shortcuts, so open with a bound handler
  qa('[data-open-cwhw]', holder).forEach(function (btn) {
    btn.onclick = function () { go('cwhw', { entry: btn.dataset.openCwhw }); };
  });

  qa('[data-del-cwhw]', holder).forEach(function (btn) {
    btn.onclick = function () {
      var e = entries.filter(function (x) { return x.id === btn.dataset.delCwhw; })[0];
      if (!e) return;
      confirmBox('Delete "' + (e.title || 'this entry') + '" and all its student statuses?', async function () {
        await deleteRow('cwhw', e.id);
        await deleteWhere('cwhw_status', function (x) { return x.entry_id === e.id; });
      });
    };
  });
}

function cwDoneStats(L, e) {
  var total = L.students.filter(function (s) { return s.status !== 'archived' && s.class_id === e.class_id; }).length;
  var done = 0;
  // sync-lite: counts from cache if present; the entry view refreshes properly anyway
  var cached = window.__cache && window.__cache['cwhw_status'];
  if (cached) done = cached.filter(function (x) { return x.entry_id === e.id && x.status === 'done'; }).length;
  return { done: done, total: total };
}

function openCwhwForm(L) {
  var body =
    '<div class="field">' + selectHtml('class_id', stuClassOptions(L.classes), '', 'Class') + '</div>' +
    '<div class="field"><select name="subject_id" data-label="Subject"><option value="">Select class first</option></select></div>' +
    '<div class="field">' + selectHtml('type', [{ value: 'cw', label: 'CW (classwork)' }, { value: 'hw', label: 'HW (homework)' }], 'cw', 'Type') + '</div>' +
    formHtml([
      { name: 'title', label: 'Title' },
      { name: 'given_date', label: 'Given date', type: 'date', default: ymd() },
      { name: 'submit_date', label: 'Submit date', type: 'date' },
      { name: 'total_marks', label: 'Total marks', type: 'number' }
    ]);
  modal('New CW/HW', body, async function (bg) {
    var v = readForm(bg, [
      { name: 'title', label: 'Title' },
      { name: 'given_date' }, { name: 'submit_date' },
      { name: 'total_marks', number: true }
    ]);
    if (!v.title) throw new Error('Please give it a title.');
    ['class_id', 'subject_id', 'type'].forEach(function (k) {
      var inp = q('[name="' + k + '"]', bg);
      if (inp) v[k] = inp.value;
    });
    if (!v.subject_id) throw new Error('Please select a subject.');
    await insertRow('cwhw', v);
  }, 'Create');
  var clsSel = q('[name="class_id"]');
  var subSel = q('[name="subject_id"]');
  if (clsSel && subSel) {
    clsSel.onchange = function () {
      var cid = clsSel.value;
      var opts = L.subjects.filter(function (s) { return !cid || s.class_id === cid; })
        .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
      var seen = {};
      var unique = opts.filter(function (s) { if (seen[s.name]) return false; seen[s.name] = true; return true; });
      subSel.innerHTML = '<option value="">Select subject</option>' +
        unique.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('');
    };
  }
}

/* entry detail: roster with per-student status + marks */
async function renderCwhwEntryView(holder, L, entries, entry) {
  var roster = await rosterForClass(entry.class_id);
  var saved = (await allCached('cwhw_status')).filter(function (x) { return x.entry_id === entry.id; });
  var savedBy = {};
  saved.forEach(function (x) { savedBy[x.student_id] = x; });

  var html = page((entry.type === 'hw' ? 'Homework' : 'Classwork') + ' · ' + (entry.title || ''),
    (clsName(L.classById[entry.class_id]) || '') + ' · ' + ((L.subjectById[entry.subject_id] || {}).name || '') +
    ' · Given ' + (entry.given_date || '-') + ' · Submit ' + (entry.submit_date || '-') +
    (entry.total_marks != null ? ' · Out of ' + entry.total_marks : ''),
    '<button class="btn ghost" data-go="cwhw">Back to list</button>' +
    '<button class="btn" data-act="save-entry">Save</button>');

  var body = roster.map(function (s) {
    var cur = savedBy[s.id] || {};
    var marks = cur.marks != null && cur.marks !== undefined ? cur.marks : '';
    var perf = cur.performance != null && cur.performance !== undefined ? cur.performance : 0;
    function opt(val) {
      return '<option value="' + val + '"' + ((cur.status || '') === val ? ' selected' : '') + '>' +
        (val === '' ? 'Not marked' : val.charAt(0).toUpperCase() + val.slice(1)) + '</option>';
    }
    function perfOpt(val, label) {
      return '<option value="' + val + '"' + (Number(perf) === val ? ' selected' : '') + '>' + label + '</option>';
    }
    return '<tr><td>' + esc(s.roll || '') + '</td><td>' + esc(s.name) + '</td>' +
      '<td><select name="cwst_' + esc(s.id) + '">' + opt('') + opt('done') + opt('pending') + opt('late') + '</select></td>' +
      '<td><input name="cwmk_' + esc(s.id) + '" type="number" step="any" style="width:90px" value="' + esc(marks) + '" placeholder="-"></td>' +
      '<td><select name="cwperf_' + esc(s.id) + '">' + perfOpt(0, '—') + perfOpt(1, '1 · Needs help') + perfOpt(2, '2 · Developing') + perfOpt(3, '3 · Good') + perfOpt(4, '4 · Excellent') + '</select></td></tr>';
  }).join('');

  var stats = { done: 0, pending: 0, late: 0 };
  roster.forEach(function (s) { var c = savedBy[s.id]; if (c && stats[c.status] !== undefined) stats[c.status]++; });
  html += '<div class="chip-row" style="margin-bottom:12px">' +
    chip('Done: ' + stats.done, 'green') + ' ' +
    chip('Pending: ' + stats.pending, 'red') + ' ' +
    chip('Late: ' + stats.late, 'amber') + ' ' +
    chip('Not marked: ' + (roster.length - stats.done - stats.pending - stats.late), 'gray') + '</div>';

  html += card('Roster', roster.length
    ? '<div class="tablewrap"><table class="table"><tr><th>Roll</th><th>Name</th><th>Status</th><th>Marks</th><th>Performance</th></tr><tbody>' + body + '</tbody></table></div>'
    : emptyState('No active students in this class.'));

  holder.innerHTML = html;

  q('[data-act="save-entry"]', holder).onclick = async function () {
    var btn = this;
    var rows = [];
    roster.forEach(function (s) {
      var sel = q('[name="cwst_' + s.id + '"]', holder);
      var mk = q('[name="cwmk_' + s.id + '"]', holder);
      var pf = q('[name="cwperf_' + s.id + '"]', holder);
      if (!sel || !sel.value) return;
      var marksRaw = mk ? mk.value.trim() : '';
      rows.push({ id: newId(), entry_id: entry.id, student_id: s.id,
        status: sel.value, marks: marksRaw === '' ? null : Number(marksRaw),
        performance: pf ? Number(pf.value) || 0 : 0 });
    });
    btn.disabled = true; btn.textContent = 'Saving...';
    try {
      await deleteWhere('cwhw_status', function (x) { return x.entry_id === entry.id; });
      await insertMany('cwhw_status', rows);
      await render('cwhw', { entry: entry.id });
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Save';
      holder.prepend(el('<div class="errorbox">' + esc(e && e.message || e) + '</div>'));
    }
  };
}

/* ============ PRINT STUDENT PROFILE ============ */
function printStudentProfile(stu, holder, profSess, school, logoUrl) {
  var base = appBaseUrl();
  var sessLbl = (!profSess || profSess === 'all') ? 'All years' : 'Session ' + profSess;
  var schName = (typeof schoolName === 'function' && school) ? schoolName(school) : 'AFSCM Ideal School';
  var logo = logoUrl || window.__schoolLogo || (base + 'assets/logo-mark.png');
  var w = window.open('', '_blank');
  var cards = qa('.card', holder);
  if (!cards.length) { alert('Nothing to print.'); return; }

  var html = '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<title>' + esc(stu.name) + ' - Student Profile (' + esc(sessLbl) + ')</title>' +
    '<link rel="stylesheet" href="' + base + 'style.css">' +
    '<link rel="stylesheet" href="' + base + 'css/studentprofile.css">' +
    '<style>' +
    '@page{size:A4;margin:10mm}' +
    '*{box-sizing:border-box}' +
    'body{background:#fff !important;padding:8px;margin:0;color:#111827;font-family:Inter,"Segoe UI",Arial,sans-serif;font-size:11px;line-height:1.35}' +
    '.pf-hdr{display:flex;align-items:center;gap:12px;border-bottom:3px double #0e6f4a;padding-bottom:6px;margin-bottom:10px}' +
    '.pf-logo{max-width:64px;max-height:54px;width:auto;height:auto;object-fit:contain;border-radius:4px;flex:0 0 auto}' +
    '.pf-hdr-txt{flex:1;min-width:0;text-align:center}' +
    '.pf-sch{font-size:17px;font-weight:800;color:#0e6f4a;text-transform:uppercase;letter-spacing:.02em;line-height:1.15}' +
    '.pf-hdr-txt h1{margin:2px 0 0;font-size:13.5px;color:#1f2937}' +
    '.pf-hdr-txt p{margin:2px 0 0;font-size:10.5px;color:#475569}' +
    /* Allow cards to flow naturally right after student info — NO blank gap on page 1 */
    '.card{border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px;margin-bottom:8px;box-shadow:none;background:#fff;break-inside:auto !important;page-break-inside:auto !important}' +
    '.card>h2,.card>h3{margin:0 0 6px;font-size:12.5px;color:#065f46;border-bottom:1px solid #d1fae5;padding-bottom:3px;break-after:avoid;page-break-after:avoid}' +
    '.stp-doing,.stp-notes-card{break-inside:auto !important;page-break-inside:auto !important}' +
    '.stp-head{display:flex;gap:14px;align-items:flex-start;flex-wrap:nowrap}' +
    '.stp-photo{display:flex;flex:0 0 auto;width:auto !important;height:auto !important;border:0 !important}' +
    '.stp-photo-img,.stp-photo-none{width:76px !important;height:76px !important;border-radius:8px !important;object-fit:cover;border:1.5px solid #cbd5e1}' +
    '.stp-head-rows{flex:1 1 auto;min-width:0}' +
    '.stp-photo-side,.stp-photo-file,.stp-notes-actions,.stp-slot,.btn,button,input[type=file]{display:none !important}' +
    '.list-row{display:flex;justify-content:space-between;gap:12px;padding:2.5px 0;border-bottom:1px solid #e5e7eb;font-size:11px}' +
    '.list-row span{min-width:0;overflow-wrap:anywhere}' +
    '.stats{display:grid !important;grid-template-columns:repeat(4,1fr) !important;gap:6px !important;margin:6px 0 !important}' +
    '.stat{padding:6px 7px !important;border:1px solid #cbd5e1 !important;border-radius:5px;text-align:center;background:#f8fafc;break-inside:avoid}' +
    '.stat b,.stat .n{display:block;font-size:14.5px !important;line-height:1.2;margin:0}' +
    '.stat span,.stat .l{font-size:9px !important;color:#475569;text-transform:uppercase}' +
    '.tablewrap{max-height:none !important;overflow:visible !important;border:0 !important;box-shadow:none !important}' +
    '.tablewrap table,.table{width:100%;border-collapse:collapse;font-size:10.5px;table-layout:auto}' +
    '.table tr{break-inside:avoid;page-break-inside:avoid}' +
    '.table th,.table td{position:static !important;padding:3px 5px !important;border:1px solid #cbd5e1 !important;text-align:left;vertical-align:top;overflow-wrap:anywhere}' +
    '.table th{background:#ecfdf5 !important;color:#064e3b;font-weight:700}' +
    '.table tbody tr:nth-child(even){background:#f8fafc}' +
    '.chip{display:inline-block;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:600;border:1px solid #cbd5e1}' +
    '.stp-notes-area{border:1px solid #cbd5e1;background:#f8fafc;width:100%;min-height:42px;font-size:10.5px;padding:5px;border-radius:4px}' +
    '.stp-chart-svg{max-width:100%;height:auto;max-height:200px}' +
    '.pf-sigs{display:flex;justify-content:space-between;margin-top:24px;padding:0 12px;font-size:10.5px;font-weight:600;color:#334155;break-inside:avoid}' +
    '.pf-sigs div{width:165px;text-align:center;border-top:1px solid #334155;padding-top:4px}' +
    '@media print{body{padding:0}.card{break-inside:auto !important;page-break-inside:auto !important}}' +
    '</style></head><body>';

  html += '<div class="pf-hdr">' +
    (logo ? '<img class="pf-logo" src="' + esc(logo) + '" alt="">' : '') +
    '<div class="pf-hdr-txt">' +
      '<div class="pf-sch">' + esc(schName) + '</div>' +
      '<h1>' + esc(stu.name) + ' — Student Profile</h1>' +
      '<p>' + esc(sessLbl) + (stu.roll ? ' · Roll ' + esc(stu.roll) : '') + ' · Printed ' + esc(ymd()) + '</p>' +
    '</div>' +
  '</div>';

  cards.forEach(function (card) {
    html += card.outerHTML;
  });

  html += '<div class="pf-sigs">' +
    '<div><span>Class Teacher</span></div>' +
    '<div><span>Guardian Signature</span></div>' +
    '<div><span>Principal / Headmaster</span></div>' +
  '</div>';
  html += '</body></html>';

  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(function () { try { w.print(); } catch (e) {} }, 400);
}

/* ============ CLASS SESSION RATING (daily performance after each period) ============ */
screen('classsession', { title: 'Class Session', render: renderClassSession });

function renderClassSession(holder, params) {
  params = params || {};
  var cls = params.cls || '';
  var D = params.d || ymd();
  var subj = params.subj || '';

  lookups().then(function (L) {
    var c = L.classById[cls];
    if (!c) {
      holder.innerHTML = page('Class Session', 'Rate how the class went today') +
        emptyState('Select a class from the dashboard or My Classes.');
      return;
    }

    var subjects = L.subjects.filter(function (s) { return s.class_id === cls; });
    var html = page('Class Session', 'Rate how ' + esc(clsName(c)) + ' went on ' + esc(D));

    html += '<div class="card" style="margin-bottom:16px"><form id="cs-form">' +
      '<div class="field"><label>Class</label><input type="text" value="' + esc(clsName(c)) + '" disabled></div>' +
      '<div class="field"><label>Date</label><input type="date" name="date" value="' + esc(D) + '" required></div>' +
      '<div class="field"><label>Subject</label>' +
      '<select name="subject_id" required>' +
      '<option value="">Select subject</option>' +
      subjects.map(function (s) {
        return '<option value="' + esc(s.id) + '"' + (subj === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>';
      }).join('') +
      '</select></div>' +
      '<div class="field"><label>Period (optional)</label><input type="number" name="period" min="1" max="10" placeholder="e.g. 3"></div>' +
      '<div class="field"><label>Lesson delivered</label><textarea name="lesson_delivered" rows="2" placeholder="What did you teach?"></textarea></div>' +
      '<div class="grid cols-2">' +
      '<div class="field"><label>Response level (1-4)</label>' +
      '<select name="response_level"><option value="0">—</option><option value="1">1 · Poor</option><option value="2">2 · Fair</option><option value="3">3 · Good</option><option value="4">4 · Excellent</option></select></div>' +
      '<div class="field"><label>CW level (1-4)</label>' +
      '<select name="cw_level"><option value="0">—</option><option value="1">1 · Poor</option><option value="2">2 · Fair</option><option value="3">3 · Good</option><option value="4">4 · Excellent</option></select></div>' +
      '<div class="field"><label>HW level (1-4)</label>' +
      '<select name="hw_level"><option value="0">—</option><option value="1">1 · Poor</option><option value="2">2 · Fair</option><option value="3">3 · Good</option><option value="4">4 · Excellent</option></select></div>' +
      '<div class="field"><label>Overall performance (1-4)</label>' +
      '<select name="performance_level"><option value="0">—</option><option value="1">1 · Poor</option><option value="2">2 · Fair</option><option value="3">3 · Good</option><option value="4">4 · Excellent</option></select></div>' +
      '</div>' +
      '<div class="field"><label>Observation (optional)</label><textarea name="observation" rows="2" placeholder="Any notes about the class?"></textarea></div>' +
      '<div class="chip-row"><button type="submit" class="btn gold">Save session rating</button>' +
      '<button type="button" class="btn ghost" data-go="dashboard">Cancel</button></div>' +
      '</form></div>';

    html += card('Past sessions', '<div id="cs-history">Loading...</div>');
    holder.innerHTML = html;

    q('#cs-form', holder).onsubmit = async function (e) {
      e.preventDefault();
      var f = e.target;
      var btn = q('[type="submit"]', f);
      btn.disabled = true; btn.textContent = 'Saving...';
      try {
        var me = await meTeacher();
        var data = {
          date: f.date.value,
          class_id: cls,
          subject_id: f.subject_id.value || null,
          teacher_id: me ? me.id : null,
          period: f.period.value ? Number(f.period.value) : 0,
          lesson_delivered: f.lesson_delivered.value.trim(),
          response_level: Number(f.response_level.value) || 0,
          cw_level: Number(f.cw_level.value) || 0,
          hw_level: Number(f.hw_level.value) || 0,
          performance_level: Number(f.performance_level.value) || 0,
          observation: f.observation.value.trim()
        };
        await insertRow('class_sessions', data);
        go('classsession', { cls: cls, d: data.date });
      } catch (err) {
        btn.disabled = false; btn.textContent = 'Save session rating';
        alert('Error: ' + (err.message || err));
      }
    };

    loadClassSessionHistory(cls, L);
  });
}

function loadClassSessionHistory(cls, L) {
  allCached('class_sessions').then(function (all) {
    var sessions = all.filter(function (s) { return s.class_id === cls; })
      .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); })
      .slice(0, 20);

    var box = q('#cs-history');
    if (!box) return;

    if (!sessions.length) {
      box.innerHTML = emptyState('No sessions rated yet for this class.');
      return;
    }

    var html = '<div class="tablewrap"><table class="table"><tr><th>Date</th><th>Subject</th><th>Response</th><th>CW</th><th>HW</th><th>Perf</th><th>Lesson</th></tr><tbody>';
    sessions.forEach(function (s) {
      var subj = L.subjectById[s.subject_id];
      html += '<tr><td>' + esc(s.date) + '</td>' +
        '<td>' + esc(subj ? subj.name : '—') + '</td>' +
        '<td>' + perfChip(s.response_level) + '</td>' +
        '<td>' + perfChip(s.cw_level) + '</td>' +
        '<td>' + perfChip(s.hw_level) + '</td>' +
        '<td>' + perfChip(s.performance_level) + '</td>' +
        '<td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(s.lesson_delivered || '') + '">' + esc(s.lesson_delivered || '—') + '</td></tr>';
    });
    html += '</tbody></table></div>';
    box.innerHTML = html;
  });
}

function perfChip(level) {
  if (!level || level === 0) return '<span class="muted">—</span>';
  var labels = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Excellent' };
  var tones = { 1: 'red', 2: 'amber', 3: 'green', 4: 'blue' };
  return chip(level + ' · ' + (labels[level] || ''), tones[level] || 'gray');
}

/* ============ DAILY CW/HW SUBMISSION ============ */
async function renderDailySubmissionScreen(holder, params) {
  params = params || {};
  var L = await lookups();
  var filterDate = params.date || ymd();
  var filterCls = params.cls || stuDefaultClsRowFilter(L.classes);
  var filterSubj = params.subj || '';
  var filterTest = params.test || '';

  var html = page('Record CW/HW & Class Performance', 'Daily entry with lesson, response, CW, HW, performance, chapter test, observation',
    '<button class="btn ghost" data-go="chaptertest">Chapter tests</button> ' +
    '<button class="btn ghost" data-go="cwhw">Back to CW/HW</button>');

  html += filterBar(
    scopeToggleHtml() +
    '<label>Date</label><input id="ds-date" type="date" value="' + esc(filterDate) + '">' +
    clsSectionFilterHtml(scopeClasses(L.classes), filterCls, { single: true }) +
    '<label>Subject</label><select id="ds-subj"><option value="">Select class first</option></select>' +
    '<label>Chapter test</label><select id="ds-test"><option value="">Select class first</option></select>'
  );

  if (!filterCls) {
    html += card('Instructions', '<p>Select a class, subject, and date to begin recording daily class performance.</p><p class="muted">For each student, record: Lesson topic, Response level (1-4), CW status, HW status, Performance (1-4), a chapter test score, and Observations. The chapter test score is saved with the test itself, so it is there on the test list, the marksheet and the student profile too.</p>');
    holder.innerHTML = html;
    wireScopeToggle(holder);
  } else {
    var roster = await rosterForClass(filterCls);
    var saved = (await allCached('daily_cwhw')).filter(function (r) {
      return r.date === filterDate && r.class_id === filterCls && String(r.subject_id || '') === String(filterSubj || '');
    });
    var savedBy = {};
    saved.forEach(function (r) { savedBy[r.student_id] = r; });

    /* the chapter tests of this section, newest first — the picked one supplies
       the full mark, so nobody types a total per student any more */
    var ctTests = [], ctMarks = [];
    try { ctTests = await chapterTestsAll(); } catch (e) { ctTests = []; }
    try { ctMarks = await chapterTestMarksAll(); } catch (e) { ctMarks = []; }
    var myTests = ctTests.filter(function (t) { return t.class_id === filterCls; })
      .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')) || String(ctLabel(b)).localeCompare(String(ctLabel(a))); });
    var pickedTest = null;
    myTests.forEach(function (t) { if (t.id === filterTest) pickedTest = t; });
    var ctFull = pickedTest ? (Number(pickedTest.full_mark) || 0) : 0;
    var ctSavedBy = {};
    if (pickedTest) {
      ctMarks.filter(function (m) { return m.test_id === pickedTest.id; })
        .forEach(function (m) { ctSavedBy[m.student_id] = m; });
    }

    var cls = L.classById[filterCls];
    var subj = L.subjectById[filterSubj];

    /* Shared Lesson / CW / HW for the whole class: load from saved rows first,
       then fall back to today's matching Lesson Plan entry */
    var lpMatches = [];
    try {
      lpMatches = (await allCached('lesson_plans')).filter(function (p) {
        return String(p.date || '').slice(0, 10) === filterDate && p.class_id === filterCls &&
          (!filterSubj || !p.subject_id || String(p.subject_id) === String(filterSubj));
      });
    } catch (e) { lpMatches = []; }
    var lp = lpMatches[0] || null;
    var firstSaved = saved.find(function (r) { return r.lesson || r.cw_status || r.hw_status; }) || {};
    var sharedLesson = firstSaved.lesson || (lp ? (lp.topic || '') : '');
    var sharedCw = firstSaved.cw_status || (lp ? (lp.cw || '') : '');
    var sharedHw = firstSaved.hw_status || (lp ? (lp.hw || '') : '');
    var hasShared = !!(sharedLesson || sharedCw || sharedHw);

    html += '<div class="card" style="background:#f9f9f9;border-left:4px solid var(--green)">';
    html += '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">';
    html += '<div><b style="font-size:16px">' + esc(cls ? clsName(cls) : '?') + ' · ' + esc(subj ? subj.name : '?') + '</b></div>';
    html += '<div class="muted" style="font-size:13px">' + esc(dayName(filterDate)) + ', ' + esc(filterDate) + ' · ' + roster.length + ' students</div>';
    html += '</div>';
    html += '<div class="muted" style="font-size:13px;margin-top:6px">' +
      (pickedTest
        ? 'Chapter test: <b>' + esc(ctLabel(pickedTest)) + '</b>' + (pickedTest.date ? ' · ' + esc(pickedTest.date) : '') + ' · full marks <b>' + esc(ctFull) + '</b>'
        : 'No chapter test picked — the Test column is switched off. Pick one above, or make one under Academics → Chapter test.') +
      '</div>';
    html += '</div>';

    /* Top-level shared Lesson / CW / HW card (auto-loaded from Lesson Plan, editable) */
    html += '<div class="card" id="ds-shared-card" style="border-left:4px solid var(--blue)">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">' +
        '<div><b>Today\'s Lesson / CW / HW</b> ' +
          '<span class="muted" style="font-size:12px">' +
            (lp ? 'Auto-loaded from Lesson Plan' : 'No lesson plan for this date') +
          '</span></div>' +
        '<div class="chip-row">' +
          (lp ? '<button class="btn small ghost" type="button" data-act="reload-lp">Reload from Lesson Plan</button>' : '') +
          '<button class="btn small ghost" type="button" data-act="toggle-shared-edit">' + (hasShared ? 'Edit CW/HW' : 'Add CW/HW') + '</button>' +
        '</div>' +
      '</div>' +
      '<div id="ds-shared-view" style="' + (hasShared ? '' : 'display:none') + ';font-size:13px;line-height:1.6">' +
        '<div><b>Lesson:</b> <span id="ds-v-lesson">' + esc(sharedLesson || '—') + '</span></div>' +
        '<div><b>CW:</b> <span id="ds-v-cw">' + esc(sharedCw || '—') + '</span></div>' +
        '<div><b>HW:</b> <span id="ds-v-hw">' + esc(sharedHw || '—') + '</span></div>' +
      '</div>' +
      '<div id="ds-shared-edit" style="display:none;margin-top:8px">' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">' +
          '<div class="field" style="margin:0"><label>Lesson / Topic</label><input id="ds-shared-lesson" type="text" value="' + esc(sharedLesson) + '" placeholder="Topic taught today"></div>' +
          '<div class="field" style="margin:0"><label>CW (Class Work)</label><input id="ds-shared-cw" type="text" value="' + esc(sharedCw) + '" placeholder="Class work task"></div>' +
          '<div class="field" style="margin:0"><label>HW (Home Work)</label><input id="ds-shared-hw" type="text" value="' + esc(sharedHw) + '" placeholder="Home work task"></div>' +
        '</div>' +
      '</div>' +
    '</div>';

    function levelOpts(current, levels) {
      var h = '<option value="">—</option>';
      levels.forEach(function (l) {
        h += '<option value="' + l + '"' + (String(current) === String(l) ? ' selected' : '') + '>' + l + '</option>';
      });
      return h;
    }

    var body = roster.map(function (s) {
      var cur = savedBy[s.id] || {};
      var cm = ctSavedBy[s.id];
      var score = cm && !cm.absent ? String(Math.round((Number(cm.obtained) || 0) * 100) / 100) : '';
      return '<tr data-sid="' + esc(s.id) + '">' +
        '<td><b>' + esc(s.name) + '</b><br><span class="muted" style="font-size:11px">' + esc(s.roll || '') + '</span></td>' +
        '<td><select name="response_' + esc(s.id) + '">' + levelOpts(cur.response_level, [0, 1, 2, 3, 4]) + '</select></td>' +
        '<td><select name="perf_' + esc(s.id) + '">' + levelOpts(cur.performance_level, [0, 1, 2, 3, 4]) + '</select></td>' +
        '<td><input name="ct_' + esc(s.id) + '" type="number" min="0" max="' + esc(ctFull || '') + '" step="0.25" value="' + esc(score) + '"' +
          ' placeholder="' + (cm && cm.absent ? 'absent' : '—') + '" style="width:70px"' + (pickedTest ? '' : ' disabled') + '>' +
          (cm && cm.absent ? '<br><span class="muted" style="font-size:11px">saved: absent</span>' : '') + '</td>' +
        '<td><input name="obs_' + esc(s.id) + '" type="text" value="' + esc(cur.observation || '') + '" placeholder="Notes" style="width:160px"></td>' +
        '</tr>';
    }).join('');

    var ctEntered = pickedTest ? Object.keys(ctSavedBy).length : 0;
    html += '<div style="display:flex;justify-content:space-between;align-items:center;margin:16px 0 10px;flex-wrap:wrap;gap:10px">';
    html += '<div class="muted" style="font-size:13px">Loaded ' + esc(filterDate) + ' — ' + saved.length + ' saved row(s), ' + saved.filter(function (r) { return r.cw_status || r.hw_status || r.performance_level; }).length + ' with values' +
      (pickedTest ? ' · chapter test ' + ctEntered + ' of ' + roster.length + ' entered' : '') + '</div>';
    html += '</div>';

    html += '<div id="ds-err"></div>';
    html += card('Students', roster.length
      ? '<div class="tablewrap"><table class="table" style="font-size:13px"><tr><th>Student</th><th>Response</th><th>Performance</th><th>Test / ' + esc(pickedTest ? ctFull : '—') + '</th><th>Observation</th></tr><tbody>' + body + '</tbody></table></div>' +
        '<div class="chip-row" style="margin-top:14px"><button class="btn" data-act="save-daily">Save all</button>' +
        '<button class="btn ghost" data-act="whatsapp-daily">WhatsApp to parents</button></div>'
      : emptyState('No active students in this class.'));

    holder.innerHTML = html;
    wireScopeToggle(holder);

    /* Wire top-level Lesson / CW / HW Edit & Reload buttons */
    function syncSharedPreview() {
      var l = (q('#ds-shared-lesson', holder) || {}).value || '';
      var c = (q('#ds-shared-cw', holder) || {}).value || '';
      var h = (q('#ds-shared-hw', holder) || {}).value || '';
      if (q('#ds-v-lesson', holder)) q('#ds-v-lesson', holder).textContent = l.trim() || '—';
      if (q('#ds-v-cw', holder)) q('#ds-v-cw', holder).textContent = c.trim() || '—';
      if (q('#ds-v-hw', holder)) q('#ds-v-hw', holder).textContent = h.trim() || '—';
    }
    var toggleEditBtn = q('[data-act="toggle-shared-edit"]', holder);
    if (toggleEditBtn) {
      toggleEditBtn.onclick = function () {
        var ed = q('#ds-shared-edit', holder);
        var vw = q('#ds-shared-view', holder);
        if (!ed) return;
        var opening = ed.style.display === 'none';
        ed.style.display = opening ? '' : 'none';
        if (vw) vw.style.display = opening ? 'none' : '';
        this.textContent = opening ? 'Done' : 'Edit CW/HW';
        if (!opening) syncSharedPreview();
      };
    }
    var reloadLpBtn = q('[data-act="reload-lp"]', holder);
    if (reloadLpBtn && lp) {
      reloadLpBtn.onclick = function () {
        if (q('#ds-shared-lesson', holder)) q('#ds-shared-lesson', holder).value = lp.topic || '';
        if (q('#ds-shared-cw', holder)) q('#ds-shared-cw', holder).value = lp.cw || '';
        if (q('#ds-shared-hw', holder)) q('#ds-shared-hw', holder).value = lp.hw || '';
        syncSharedPreview();
        showToast('Reloaded Lesson / CW / HW from Lesson Plan.');
      };
    }

    var subjSel = q('#ds-subj', holder);
    if (subjSel) {
      var subjOpts = L.subjects.filter(function (s) { return !filterCls || s.class_id === filterCls; })
        .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
      var seen = {};
      var unique = subjOpts.filter(function (s) { if (seen[s.name]) return false; seen[s.name] = true; return true; });
      subjSel.innerHTML = '<option value="">Select subject</option>' +
        unique.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === filterSubj ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('');
      subjSel.onchange = function () {
        go('dailysubmission', { date: filterDate, cls: filterCls, subj: this.value });
      };
    }

    var testSel = q('#ds-test', holder);
    if (testSel) {
      testSel.innerHTML = '<option value="">— No chapter test —</option>' +
        myTests.map(function (t) {
          var n = ctMarks.filter(function (m) { return m.test_id === t.id; }).length;
          var matchSubj = !filterSubj || t.subject_id === filterSubj;
          var label = ctLabel(t) + (t.date ? ' · ' + t.date : ' · no date') + ' · /' + (Number(t.full_mark) || 0) +
            ' · ' + n + ' in' + (matchSubj ? '' : ' · other subject');
          return '<option value="' + esc(t.id) + '"' + (t.id === filterTest ? ' selected' : '') + '>' + esc(label) + '</option>';
        }).join('') +
        '<option value="__new__">+ Make a new chapter test…</option>';
      testSel.onchange = function () {
        if (this.value === '__new__') { location.href = 'academics.html#chaptertest/cls/' + encodeURIComponent(filterCls); return; }
        go('dailysubmission', { date: filterDate, cls: filterCls, subj: filterSubj, test: this.value });
      };
      if (!myTests.length) testSel.value = '';
    }

    q('#ds-date', holder).onchange = function () {
      go('dailysubmission', { date: this.value, cls: filterCls, subj: filterSubj, test: filterTest });
    };
    wireClsSectionFilter(holder, function (v) {
      go('dailysubmission', { date: filterDate, cls: v, subj: '' });
    });

    var saveDailyBtn = q('[data-act="save-daily"]', holder);
    if (saveDailyBtn) saveDailyBtn.onclick = async function () {
      var btn = this;
      var errBox = q('#ds-err', holder);
      function sayErr(msg) { if (errBox) errBox.innerHTML = msg ? '<div class="errorbox">' + msg + '</div>' : ''; }

      var sharedL = q('#ds-shared-lesson', holder) ? q('#ds-shared-lesson', holder).value.trim() : '';
      var sharedC = q('#ds-shared-cw', holder) ? q('#ds-shared-cw', holder).value.trim() : '';
      var sharedH = q('#ds-shared-hw', holder) ? q('#ds-shared-hw', holder).value.trim() : '';
      var hasSharedInput = !!(sharedL || sharedC || sharedH);

      var daily = [], scores = [], tooBig = [], typedWithoutTest = 0, anyStudentField = false;
      var studentRows = roster.map(function (s) {
        var response = q('[name="response_' + s.id + '"]', holder);
        var perf = q('[name="perf_' + s.id + '"]', holder);
        var obs = q('[name="obs_' + s.id + '"]', holder);
        var score = q('[name="ct_' + s.id + '"]', holder);
        var raw = score ? score.value.trim() : '';

        if (raw !== '') {
          if (!pickedTest) { typedWithoutTest++; }
          else {
            var n = Number(raw);
            if (!isNaN(n) && ctFull > 0 && n > ctFull) { tooBig.push(s.name + ' (' + n + ')'); }
            else { scores.push({ student_id: s.id, obtained: n, absent: false }); }
          }
        }

        var row = {
          student_id: s.id,
          lesson: sharedL,
          response_level: response ? response.value : '',
          cw_status: sharedC,
          hw_status: sharedH,
          performance_level: perf ? perf.value : '',
          observation: obs ? obs.value.trim() : ''
        };
        if (row.response_level || row.performance_level || row.observation) anyStudentField = true;
        return row;
      });
      studentRows.forEach(function (row) {
        var hasPerStu = !!(row.response_level || row.performance_level || row.observation);
        if (hasPerStu || (hasSharedInput && (!anyStudentField || savedBy[row.student_id]))) {
          daily.push(row);
        }
      });

      if (typedWithoutTest) {
        sayErr('<b>Pick a chapter test first.</b> You typed ' + typedWithoutTest +
          ' test score(s) but no test is selected, so there is nowhere to save them. Choose one in the “Chapter test” box above — nothing else on this page was changed.');
        return;
      }
      if (tooBig.length) {
        sayErr('<b>More than the full mark of ' + esc(ctFull) + ':</b> ' + esc(tooBig.join(', ')) +
          '<br>Fix those scores, or raise the full mark on the test itself. Nothing was saved.');
        return;
      }
      if (!daily.length && !scores.length) {
        sayErr('');
        showToast('Nothing to save — every box on this page is empty.', 'warning');
        return;
      }
      sayErr('');
      btn.disabled = true; btn.textContent = 'Saving...';
      try {
        var d = await saveDailyCwhw(filterDate, filterCls, filterSubj, daily);
        var c = pickedTest && scores.length ? await saveChapterTestMarks(pickedTest.id, scores) : { added: 0, updated: 0, removed: 0 };
        var bits = [];
        if (d.saved) bits.push(d.saved + ' CW/HW row(s)');
        if (c.added + c.updated) bits.push((c.added + c.updated) + ' test score(s)');
        showToast(bits.length ? 'Saved ' + bits.join(' and ') + '.' : 'Nothing changed — it was already saved.');
        await render('dailysubmission', { date: filterDate, cls: filterCls, subj: filterSubj, test: filterTest });
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Save all';
        sayErr('<b>Save failed</b><br>' + esc(e && e.message || e) +
          '<br>Nothing was changed. What you typed is still on screen — copy it out if you need to.');
      }
    };

    var waDailyBtn = q('[data-act="whatsapp-daily"]', holder);
    if (waDailyBtn) waDailyBtn.onclick = function () {
      var missing = [];
      roster.forEach(function (s) {
        var hw = q('[name="hw_' + s.id + '"]', holder);
        if (hw && (hw.value === 'no' || hw.value === 'no hw')) {
          missing.push(s.name + (s.guardian_phone ? ' (' + s.guardian_phone + ')' : ''));
        }
      });
      if (!missing.length) { showToast('No students missing HW.', 'warning'); return; }
      var subj2 = L.subjectById[filterSubj];
      var msg = '*CW/HW Update - ' + esc(ymd()) + '*\n\n' +
        'Class: ' + esc(clsName(L.classById[filterCls])) + '\n' +
        'Subject: ' + esc(subj2 ? subj2.name : '') + '\n\n' +
        '*Students missing HW:*\n' + missing.join('\n');
      window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
    };
  }
}

/* ============ CW/HW REPORT (VIEW PAST LOGS) ============ */
async function renderCwhwReportScreen(holder, params) {
  params = params || {};
  var L = await lookups();
  var filterDate = params.date || ymd();
  var filterCls = params.cls || '';
  var filterSubj = params.subj || '';

  var html = page('CW/HW Report', getScope() === 'mine'
    ? 'Past daily CW/HW submissions in my classes'
    : 'View past daily CW/HW submissions',
    '<button class="btn ghost" data-go="dailysubmission">Back to Daily Entry</button> ' +
    '<button class="btn" onclick="window.print()">Print report</button>');

  html += filterBar(
    scopeToggleHtml() +
    '<label>Date</label><input id="rpt-date" type="date" value="' + esc(filterDate) + '">' +
    clsSectionFilterHtml(scopeClasses(L.classes), filterCls, { withAll: true }) +
    '<label>Subject</label><select id="rpt-subj"><option value="">All subjects</option></select>'
  );

  var allLogs = (await allCached('daily_cwhw')).filter(function (r) {
    return inScopeClass(r.class_id) &&
           (!filterDate || r.date === filterDate) &&
           clsFilterMatch(L.classes, filterCls, r.class_id) &&
           (!filterSubj || r.subject_id === filterSubj);
  }).sort(function (a, b) {
    return String(b.date).localeCompare(String(a.date)) || String(a.class_id).localeCompare(String(b.class_id));
  });

  /* the subject list can only be filled once the bar is in the DOM */
  function fillRptSubj() {
    var subjOpts = L.subjects.filter(function (s) { return inScopeClass(s.class_id) && clsFilterMatch(L.classes, filterCls, s.class_id); })
      .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    var subjSel = q('#rpt-subj', holder);
    if (subjSel) {
      subjSel.innerHTML = '<option value="">All subjects</option>' +
        subjOpts.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === filterSubj ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('');
    }
    wireScopeToggle(holder);
  }

  if (!allLogs.length) {
    html += card('Results', emptyState('No CW/HW submissions' + (getScope() === 'mine'
      ? ' in your classes' : '') + ' for ' + filterDate + '. Switch to “All classes” to see other teachers\' logs.'));
    holder.innerHTML = html;
    fillRptSubj();
  } else {
    function statusChip(val) {
      if (!val) return '<span class="muted">—</span>';
      if (val === 'yes') return '<span class="status-chip yes">Yes</span>';
      if (val === 'absent') return '<span class="status-chip absent">Absent</span>';
      return '<span class="status-chip no">' + esc(val) + '</span>';
    }

    var byClassDate = {};
    allLogs.forEach(function (r) {
      var key = r.date + '|' + r.class_id + '|' + r.subject_id;
      if (!byClassDate[key]) byClassDate[key] = [];
      byClassDate[key].push(r);
    });

    var groups = Object.keys(byClassDate).sort().reverse();

    var totalCwYes = 0, totalHwYes = 0, totalCwNo = 0, totalHwNo = 0;
    allLogs.forEach(function (r) {
      if (r.cw_status === 'yes') totalCwYes++;
      if (r.cw_status === 'no' || r.cw_status === 'no cw') totalCwNo++;
      if (r.hw_status === 'yes') totalHwYes++;
      if (r.hw_status === 'no' || r.hw_status === 'no hw') totalHwNo++;
    });

    html += '<div class="stats">' +
      statTile(allLogs.length, 'Total entries', 'blue') +
      statTile(groups.length, 'Class-dates', 'gray') +
      statTile(totalCwYes, 'CW done', 'green') +
      statTile(totalHwYes, 'HW done', 'green') +
      statTile(totalCwNo, 'CW missing', 'red') +
      statTile(totalHwNo, 'HW missing', 'amber') +
      '</div>';

    groups.forEach(function (key) {
      var parts = key.split('|');
      var date = parts[0], clsId = parts[1], subjId = parts[2];
      var logs = byClassDate[key];
      var cls = L.classById[clsId];
      var subj = L.subjectById[subjId];

      var cwYes = 0, hwYes = 0, cwNo = 0, hwNo = 0;
      logs.forEach(function (r) {
        if (r.cw_status === 'yes') cwYes++;
        if (r.cw_status === 'no' || r.cw_status === 'no cw') cwNo++;
        if (r.hw_status === 'yes') hwYes++;
        if (r.hw_status === 'no' || r.hw_status === 'no hw') hwNo++;
      });

      var dayLabel = dayName(date);
      html += '<div class="cwhw-report-group">' +
        '<div class="cwhw-report-header">' +
        '<h3>' + esc(dayLabel + ', ' + date) + ' — ' + esc(cls ? clsName(cls) : '?') + ' — ' + esc(subj ? subj.name : '?') + '</h3>' +
        '<div class="meta">' + logs.length + ' students · CW: ' + cwYes + ' done, ' + cwNo + ' missing · HW: ' + hwYes + ' done, ' + hwNo + ' missing</div>' +
        '</div>' +
        '<div class="tablewrap"><table class="cwhw-report-table">' +
        '<tr><th>Roll</th><th>Student</th><th>CW</th><th>HW</th><th>Problem</th><th>Solution</th></tr><tbody>';

      logs.forEach(function (r) {
        var stu = L.studentById[r.student_id];
        html += '<tr>' +
          '<td>' + esc(stu ? stu.roll || '' : '') + '</td>' +
          '<td><b>' + esc(stu ? stu.name : '?') + '</b></td>' +
          '<td>' + statusChip(r.cw_status) + '</td>' +
          '<td>' + statusChip(r.hw_status) + '</td>' +
          '<td>' + esc(r.problem || '—') + '</td>' +
          '<td>' + esc(r.solution || '—') + '</td></tr>';
      });

      html += '</tbody></table></div></div>';
    });

    holder.innerHTML = html;
    fillRptSubj();
  }

  q('#rpt-date', holder).onchange = function () {
    go('cwhwreport', { date: this.value, cls: filterCls, subj: filterSubj });
  };
  wireClsSectionFilter(holder, function (v) {
    go('cwhwreport', { date: filterDate, cls: v, subj: '' });
  });
  q('#rpt-subj', holder).onchange = function () {
    go('cwhwreport', { date: filterDate, cls: filterCls, subj: this.value });
  };
}

/* ============ STUDENT CW/HW REPORT (INDIVIDUAL HISTORY) ============ */
async function renderStudentCwhwReportScreen(holder, params) {
  params = params || {};
  var L = await lookups();
  var filterCls = params.cls || stuDefaultClsAllFilter(L.classes);
  var filterStu = params.stu || '';

  var html = page('Student CW/HW History', 'Individual student report with exam scores and missed homework',
    '<button class="btn ghost" data-go="cwhwreport">Back to Report</button> ' +
    (filterStu ? '<button class="btn" onclick="window.print()">Print</button>' : ''));

  html += filterBar(
    scopeToggleHtml() +
    clsSectionFilterHtml(scopeClasses(L.classes), filterCls) +
    '<label>Student</label><select id="stu-sel"><option value="">Select class first</option></select>'
  );

  if (!filterCls || !filterStu) {
    html += card('Instructions', '<p>Select a class and student to view their CW/HW history.</p>');
    holder.innerHTML = html;
    wireScopeToggle(holder);
  } else {
    var stu = L.studentById[filterStu];
    if (!stu) {
      html += card('Error', emptyState('Student not found.'));
      holder.innerHTML = html;
      return;
    }

    var allLogs = (await allCached('daily_cwhw')).filter(function (r) {
      return r.student_id === filterStu;
    }).sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date));
    });

    var hwMissed = allLogs.filter(function (r) {
      return r.hw_status === 'no' || r.hw_status === 'no hw';
    }).length;

    var cwMissed = allLogs.filter(function (r) {
      return r.cw_status === 'no' || r.cw_status === 'no cw';
    }).length;

    var cwTotal = allLogs.filter(function (r) { return r.cw_status === 'yes'; }).length;
    var hwTotal = allLogs.filter(function (r) { return r.hw_status === 'yes'; }).length;

    var allMarks = (await allCached('marks')).filter(function (m) {
      return m.student_id === filterStu;
    }).sort(function (a, b) {
      return String(b.exam_date || '').localeCompare(String(a.exam_date || ''));
    });

    var ctLines = await chapterTestsForStudent(filterStu);
    var ctRule = await gradeRule();
    var ctSum = 0, ctN = 0;
    ctLines.forEach(function (r) {
      if (r.absent || r.pct === null) return;
      ctSum += r.pct; ctN++;
    });
    var ctAvg = ctN ? Math.round(ctSum / ctN) : null;

    var latestMark = allMarks[0] || null;
    var examHtml = '<p class="muted">No exams recorded yet.</p>';
    if (latestMark) {
      var exam = L.examById[latestMark.exam_id];
      var subj = L.subjectById[latestMark.subject_id];
      var pct = latestMark.full_marks ? Math.round((latestMark.marks / latestMark.full_marks) * 100) : 0;
      var tone = pct >= 70 ? 'green' : (pct >= 50 ? 'amber' : 'red');
      examHtml = '<div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">' +
        '<div><div class="muted" style="font-size:12px">Latest Exam</div><div style="font-size:16px;font-weight:700">' + esc(exam ? exam.name : 'Exam') + '</div></div>' +
        '<div><div class="muted" style="font-size:12px">Subject</div><div>' + esc(subj ? subj.name : '?') + '</div></div>' +
        '<div><div class="muted" style="font-size:12px">Score</div><div style="font-size:16px;font-weight:700">' + latestMark.marks + '/' + latestMark.full_marks + '</div></div>' +
        '<div>' + chip(pct + '%', tone) + '</div></div>';
    }

    html += '<div class="stats">' +
      statTile(stu.name, 'Student', 'blue') +
      statTile(clsName(L.classById[stu.class_id]) || '?', 'Class', 'gray') +
      statTile(cwTotal, 'CW done', 'green') +
      statTile(hwTotal, 'HW done', 'green') +
      statTile(cwMissed, 'CW missed', 'red') +
      statTile(hwMissed, 'HW missed', 'red') +
      statTile(ctAvg === null ? '—' : ctAvg + '%', 'Chapter test average', ctAvg === null ? 'gray' : stuPctTone(ctAvg)) +
      '</div>';

    html += card('Latest Exam', examHtml);

    html += card('Chapter tests (' + ctLines.length + ')', ctLines.length
      ? tableHtml([
        { label: 'Date', render: function (r) { return esc(r.test.date || '—'); } },
        { label: 'Test', render: function (r) { return '<b>' + esc(ctLabel(r.test)) + '</b>'; } },
        { label: 'Subject', render: function (r) { return esc((L.subjectById[r.test.subject_id] || {}).name || '—'); } },
        { label: 'Score', align: 'right', render: function (r) {
            return r.absent ? chip('Absent', 'red') : '<b>' + esc(Math.round(r.obtained * 100) / 100) + '</b> / ' + esc(r.full || '—');
          } },
        { label: '%', align: 'right', render: function (r) {
            if (r.absent || r.pct === null) return '<span class="muted">—</span>';
            return chip(Math.round(r.pct) + '%', stuPctTone(Math.round(r.pct)));
          } },
        { label: 'Grade', render: function (r) {
            return (r.absent || r.pct === null) ? '<span class="muted">—</span>' : esc(gradeFor(r.pct, ctRule, r.test.pass_pct).grade);
          } }
      ], ctLines)
      : emptyState('No chapter test marks for this student yet.'));

    function statusChip(val) {
      if (!val) return '<span class="muted">—</span>';
      if (val === 'yes') return '<span class="status-chip yes">Yes</span>';
      if (val === 'absent') return '<span class="status-chip absent">Absent</span>';
      return '<span class="status-chip no">' + esc(val) + '</span>';
    }

    if (allLogs.length) {
      var historyHtml = '<div style="margin-top:8px">';
      allLogs.forEach(function (r) {
        var subj = L.subjectById[r.subject_id];
        var missed = (r.cw_status === 'no' || r.cw_status === 'no cw' || r.hw_status === 'no' || r.hw_status === 'no hw');
        historyHtml += '<div class="cwhw-history-item' + (missed ? ' missed' : '') + '">' +
          '<div class="cwhw-history-date">' + esc(dayName(r.date)) + ', ' + esc(r.date) + '</div>' +
          '<div class="cwhw-history-subject">' + esc(subj ? subj.name : '?') + '</div>' +
          '<div class="cwhw-history-details">' +
          '<span>CW: ' + statusChip(r.cw_status) + '</span>' +
          '<span>HW: ' + statusChip(r.hw_status) + '</span>' +
          (r.problem ? '<span style="color:var(--warn)">Problem: ' + esc(r.problem) + '</span>' : '') +
          (r.solution ? '<span style="color:var(--green)">Solution: ' + esc(r.solution) + '</span>' : '') +
          '</div></div>';
      });
      historyHtml += '</div>';

      html += card('CW/HW History (' + allLogs.length + ' entries)', historyHtml);
    } else {
      html += card('CW/HW History', emptyState('No submissions recorded yet.'));
    }

    holder.innerHTML = html;
    wireScopeToggle(holder);
  }

  var stuSel = q('#stu-sel', holder);
  if (stuSel) {
    var opts = L.students.filter(function (s) { return s.status !== 'archived' && inScopeClass(s.class_id) && clsFilterMatch(L.classes, filterCls, s.class_id); })
      .sort(function (a, b) { return String(a.roll || '').localeCompare(String(b.roll || '')) || String(a.name).localeCompare(String(b.name)); });
    stuSel.innerHTML = '<option value="">Select student</option>' +
      opts.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.roll || '') + ' · ' + esc(s.name) + '</option>'; }).join('');
    stuSel.onchange = function () {
      go('studentcwhwreport', { cls: filterCls, stu: this.value });
    };
    if (filterStu) stuSel.value = filterStu;
  }
  wireClsSectionFilter(holder, function (v) {
    go('studentcwhwreport', { cls: v, stu: '' });
  });
}

/* ---------- 5. CW/HW Report ---------- */

/* ============ WHATSAPP PARENT NOTIFICATION ============ */
async function renderWhatsAppParentScreen(holder, params) {
  params = params || {};
  var L = await lookups();
  var filterCls = params.cls || stuDefaultClsAllFilter(L.classes);
  var filterSubj = params.subj || '';

  var html = page('WhatsApp Parent', 'Send academic updates to parents via WhatsApp',
    '<button class="btn ghost" data-go="studentcwhwreport">Back to Student Report</button>');

  html += filterBar(
    scopeToggleHtml() +
    clsSectionFilterHtml(scopeClasses(L.classes), filterCls) +
    '<label>Subject</label><select id="wa-subj"><option value="">Select class first</option></select>'
  );

  if (!filterCls) {
    html += card('Instructions', '<p>Select a class and subject to send WhatsApp updates to parents.</p><p class="muted">The message will include the student\'s latest exam score and missed homework count.</p>');
    holder.innerHTML = html;
    wireScopeToggle(holder);
  } else {
    // a class filter may be one section or a whole class across its sections
    var clsIds = {};
    clsFilterIds(L.classes, filterCls).forEach(function (id) { clsIds[id] = 1; });
    var roster = L.students.filter(function (s) { return s.status !== 'archived' && inScopeClass(s.class_id) && clsIds[s.class_id]; })
      .sort(function (a, b) { return String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true }) || String(a.name).localeCompare(String(b.name)); });
    var allLogs = await allCached('daily_cwhw');
    var allMarks = await allCached('marks');
    var ct = await stuChapterTestMaps();

    var body = roster.map(function (s) {
      var stuLogs = allLogs.filter(function (r) { return r.student_id === s.id && (!filterSubj || r.subject_id === filterSubj); });
      var hwMissed = stuLogs.filter(function (r) { return r.hw_status === 'no' || r.hw_status === 'no hw'; }).length;

      var stuMarks = allMarks.filter(function (m) { return m.student_id === s.id && (!filterSubj || m.subject_id === filterSubj); })
        .sort(function (a, b) { return String(b.exam_date || '').localeCompare(String(a.exam_date || '')); });
      var latestMark = stuMarks[0] || null;
      var examText = 'No exams yet';
      if (latestMark) {
        var exam = L.examById[latestMark.exam_id];
        var subj = L.subjectById[latestMark.subject_id];
        var pct = latestMark.full_marks ? Math.round((latestMark.marks / latestMark.full_marks) * 100) : 0;
        examText = (exam ? exam.name : 'Exam') + ': ' + latestMark.marks + '/' + latestMark.full_marks + ' (' + pct + '%)';
      }

      var ctText = stuLatestChapterTest(ct, s.id, filterSubj);

      return '<tr data-sid="' + esc(s.id) + '">' +
        '<td>' + esc(s.roll || '') + '</td>' +
        '<td>' + esc(s.name) + '</td>' +
        '<td><input name="phone_' + esc(s.id) + '" type="text" value="' + esc(s.guardian_phone || '') + '" placeholder="01XXXXXXXXX" style="width:130px"></td>' +
        '<td class="muted" style="font-size:12px">' + esc(examText) + '</td>' +
        '<td class="muted" style="font-size:12px">' + esc(ctText.text) + '</td>' +
        '<td>' + (hwMissed > 0 ? chip(hwMissed + ' missed', 'red') : chip('0', 'green')) + '</td>' +
        '<td><button class="btn small ghost" data-wa="' + esc(s.id) + '">Send</button></td>' +
        '</tr>';
    }).join('');

    html += card('Students', roster.length
      ? '<div class="tablewrap"><table class="table"><tr><th>Roll</th><th>Name</th><th>Phone</th><th>Latest Exam</th><th>Latest Chapter Test</th><th>HW Missed</th><th></th></tr><tbody>' +
        body + '</tbody></table></div>' +
        '<div class="chip-row" style="margin-top:12px"><button class="btn" data-act="send-all">Send to all (with phones)</button></div>'
      : emptyState('No active students in this class.'));

    holder.innerHTML = html;
    wireScopeToggle(holder);

    var subjSel = q('#wa-subj', holder);
    if (subjSel) {
      var opts = L.subjects.filter(function (s) { return inScopeClass(s.class_id) && clsFilterMatch(L.classes, filterCls, s.class_id); })
        .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
      subjSel.innerHTML = '<option value="">All subjects</option>' +
        opts.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('');
      subjSel.onchange = function () {
        go('whatsappparent', { cls: filterCls, subj: this.value });
      };
    }
    wireClsSectionFilter(holder, function (v) {
      go('whatsappparent', { cls: v, subj: '' });
    });

    qa('[data-wa]', holder).forEach(function (btn) {
      btn.onclick = function () {
        var sid = btn.dataset.wa;
        var stu = L.studentById[sid];
        var phone = q('[name="phone_' + sid + '"]', holder).value.trim();
        if (!phone) { showToast('Please enter a phone number for ' + stu.name, 'warning'); return; }
        sendWhatsAppMessage(stu, phone, filterSubj, L, allLogs, allMarks, ct);
      };
    });

    q('[data-act="send-all"]', holder).onclick = function () {
      var count = 0;
      roster.forEach(function (s) {
        var phone = q('[name="phone_' + s.id + '"]', holder).value.trim();
        if (phone) {
          sendWhatsAppMessage(s, phone, filterSubj, L, allLogs, allMarks, ct);
          count++;
        }
      });
      if (count === 0) showToast('No students with phone numbers.', 'warning');
      else showToast('Opening ' + count + ' WhatsApp messages...');
    };
  }
}

/* chapter-test lookups, fetched once per screen so a 40-student list does not
   read the same two tables forty times */
async function stuChapterTestMaps() {
  var tests = [], marks = [];
  try { tests = await chapterTestsAll(); } catch (e) { tests = []; }
  try { marks = await chapterTestMarksAll(); } catch (e) { marks = []; }
  var byTest = {}, byStudent = {};
  tests.forEach(function (t) { byTest[t.id] = t; });
  marks.forEach(function (m) { (byStudent[m.student_id] = byStudent[m.student_id] || []).push(m); });
  return { byTest: byTest, byStudent: byStudent };
}

/* the newest chapter-test line for one student, newest date winning */
function stuLatestChapterTest(ct, studentId, subjectId) {
  var rows = ((ct && ct.byStudent && ct.byStudent[studentId]) || [])
    .map(function (m) { return { m: m, t: ct.byTest[m.test_id] }; })
    .filter(function (r) { return r.t && (!subjectId || r.t.subject_id === subjectId); })
    .sort(function (a, b) { return String(b.t.date || '').localeCompare(String(a.t.date || '')); });
  if (!rows.length) return { text: 'No chapter test yet', line: null };
  var r = rows[0], full = Number(r.t.full_mark) || 0;
  if (r.m.absent) return { text: ctLabel(r.t) + ': absent', line: ctLabel(r.t) + ' (' + (r.t.date || 'no date') + '): Absent' };
  var got = Math.round((Number(r.m.obtained) || 0) * 100) / 100;
  var pct = full ? Math.round(got / full * 100) : null;
  return {
    text: ctLabel(r.t) + ': ' + got + '/' + (full || '—') + (pct === null ? '' : ' (' + pct + '%)'),
    line: ctLabel(r.t) + ' (' + (r.t.date || 'no date') + '): ' + got + '/' + full + (pct === null ? '' : ' (' + pct + '%)')
  };
}

function sendWhatsAppMessage(stu, phone, subjId, L, allLogs, allMarks, ct) {
  var stuLogs = allLogs.filter(function (r) { return r.student_id === stu.id && (!subjId || r.subject_id === subjId); });
  var hwMissed = stuLogs.filter(function (r) { return r.hw_status === 'no' || r.hw_status === 'no hw'; }).length;

  var stuMarks = allMarks.filter(function (m) { return m.student_id === stu.id && (!subjId || m.subject_id === subjId); })
    .sort(function (a, b) { return String(b.exam_date || '').localeCompare(String(a.exam_date || '')); });
  var latestMark = stuMarks[0] || null;
  var examText = 'No exams recorded recently.';
  if (latestMark) {
    var exam = L.examById[latestMark.exam_id];
    var subj = L.subjectById[latestMark.subject_id];
    var pct = latestMark.full_marks ? Math.round((latestMark.marks / latestMark.full_marks) * 100) : 0;
    examText = (exam ? exam.name : 'Exam') + ' (' + (subj ? subj.name : '?') + '): ' + latestMark.marks + '/' + latestMark.full_marks + ' (' + pct + '%)';
  }
  var ctText = stuLatestChapterTest(ct, stu.id, subjId);

  var msg = '*Academic Update*\n\n' +
    'Dear Parent,\nHere is the latest update for *' + stu.name + '*:\n\n' +
    '📚 *Latest Exam Score:* ' + examText + '\n' +
    '📝 *Latest Chapter Test:* ' + (ctText.line || ctText.text) + '\n' +
    '⚠️ *Missed Homework:* ' + hwMissed + ' (Total)\n\n' +
    'Please review these updates with them. Let me know if you have any questions.\n\n' +
    '- Teacher';

  phone = phone.replace(/[^0-9]/g, '');
  if (phone.length === 11 && phone.startsWith('0')) phone = '88' + phone;
  window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(msg), '_blank');
}

/* Registered keys: students, profile, attendance, cwhw, classsession */
