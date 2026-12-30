/* Smart School — Admin module: Teachers, School activities, Materials, Settings.
   Registers four screens (teachers, activities, materials, settings). Follows the
   overview.js pattern: screen(key,{title,render}); render is async; helpers come from
   ui.js (page/card/chip/tableHtml/emptyState/filterBar/modal/confirmBox/formHtml/
   readForm/selectHtml/esc/el/q/qa) and data.js (allCached/insertRow/updateRow/
   deleteRow/lookups/getSchool/saveSchool/ymd plus the settings extras:
   cfgGetLocal/cfgSetLocal/CFG_KEY/KEY_KEY/initClient/mode/exportAllLocal/
   importBackup/pushLocalToCloud/cacheClear/APP_BUILD).

   NOTE: all private helper names here are prefixed with `adm` so they can never
   collide with identically-named globals from the other screen modules. */

screen('teachers',   { title: 'Teachers',          render: renderTeachers });
screen('teacherprofile', { title: 'My Profile', render: renderTeacherProfile });
screen('activities', { title: 'School activities', render: renderActivities });
screen('materials',  { title: 'Materials',         render: renderMaterials });
screen('settings',   { title: 'Settings',          render: renderSettings });

/* ============================== shared bits ============================== */

/* find a row by id in an array */
function admById(arr, id) {
  for (var i = 0; i < arr.length; i++) { if (arr[i].id === id) return arr[i]; }
  return null;
}

/* empty-string foreign-key values -> null (so cloud inserts don't break the FK) */
function admNormalize(obj) {
  Object.keys(obj).forEach(function (k) {
    if (/_id$/.test(k) && (obj[k] === '' || obj[k] === undefined)) obj[k] = null;
  });
  return obj;
}

/* edit / delete action buttons for a table row */
function admActCell(id) {
  return '<div class="chip-row">' +
    '<button class="btn small ghost" data-edit data-id="' + esc(id) + '">Edit</button>' +
    '<button class="btn small ghost" data-del data-id="' + esc(id) + '">Delete</button>' +
    '</div>';
}

/* wire the [data-edit]/[data-del] buttons that live inside a freshly-rendered holder.
   Direct binding (not ui.on) because #screen persists across re-renders and on() would
   stack listeners and fire twice. */
function admBindActions(holder, rows, onEdit, onDelete) {
  qa('[data-edit]', holder).forEach(function (b) {
    b.onclick = function () { var r = admById(rows, b.dataset.id); if (r) onEdit(r); };
  });
  qa('[data-del]', holder).forEach(function (b) {
    b.onclick = function () { var r = admById(rows, b.dataset.id); if (r) onDelete(r); };
  });
}

/* status chip tone */
function admStatusChip(status) {
  var s = status || 'Active';
  return chip(s, s === 'Inactive' ? 'gray' : 'green');
}

/* materials kind chip tone */
var ADM_KIND_TONE = { link: 'blue', pdf: 'red', video: 'amber', doc: 'gray' };
function admKindChip(kind) {
  var k = kind || 'link';
  return chip(k, ADM_KIND_TONE[k] || 'gray');
}

/* only allow http(s) links so a stored javascript: URL can never become an XSS vector */
function admSafeHref(url) {
  url = String(url || '').trim();
  return /^https?:\/\//i.test(url) ? url : '';
}

/* class select options (with an "unassigned" first option) */
function admClassOptions(classes) {
  return [{ value: '', label: '— No class / whole school —' }].concat(
    classes.map(function (c) { return { value: c.id, label: clsName(c) }; }));
}
/* subject select options */
function admSubjectOptions(subjects) {
  return [{ value: '', label: '— No subject —' }].concat(
    subjects.map(function (s) { return { value: s.id, label: s.name }; }));
}

/* ============================== Teachers ============================== */

async function renderTeachers(holder) {
  var rows = (await allCached('teachers')).slice().sort(function (a, b) {
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

  var html = page('Teachers', rows.length + (rows.length === 1 ? ' teacher' : ' teachers'),
    '<button class="btn" id="adm-t-add">+ Add teacher</button>');

  var cols = [
    { label: 'Name', key: 'name' },
    { label: 'Subject', key: 'subject' },
    { label: 'Phone', key: 'phone' },
    { label: 'Email', key: 'email' },
    { label: 'Designation', key: 'designation' },
    { label: 'Status', render: function (r) { return admStatusChip(r.status); } },
    { label: '', render: function (r) { return admActCell(r.id); } }
  ];
  html += tableHtml(cols, rows, { empty: 'No teachers yet. Add your first teacher above.' });

  holder.innerHTML = html;
  var calBtn = q('[data-act="acadcal"]', holder);
  if (calBtn) calBtn.onclick = function () {
    if (typeof window.acadCalOpenModal === 'function') window.acadCalOpenModal();
  };

  q('#adm-t-add', holder).onclick = function () { admTeacherModal(null); };
  admBindActions(holder, rows,
    function (r) { admTeacherModal(r); },
    function (r) {
      confirmBox('Delete teacher "' + (r.name || '') + '"? This cannot be undone.', async function () {
        await deleteRow('teachers', r.id);
      });
    });
}

function admTeacherModal(row) {
  row = row || {};
  var textFields = [
    { name: 'name', label: 'Full name' },
    { name: 'subject', label: 'Subject' },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'designation', label: 'Designation' }
  ];
  var body = formHtml(textFields, row) +
    '<div class="field"><label>Status</label>' +
    selectHtml('status', ['Active', 'Inactive'], row.status || 'Active') + '</div>';
  var readFields = textFields.concat([{ name: 'status' }]);

  modal(row.id ? 'Edit teacher' : 'Add teacher', body, async function (bg) {
    var data = admNormalize(readForm(bg, readFields));
    if (!data.name) throw new Error('Please enter the teacher’s name.');
    if (row.id) await updateRow('teachers', row.id, data);
    else await insertRow('teachers', data);
  }, row.id ? 'Save changes' : 'Add teacher');
}

/* ============================== Activities ============================== */

async function renderActivities(holder) {
  var L = await lookups();
  var rows = (await allCached('activities')).slice().sort(function (a, b) {
    return String(b.date || '').localeCompare(String(a.date || ''));
  });

  var html = page('School activities', rows.length + ' activit' + (rows.length === 1 ? 'y' : 'ies'),
    '<button class="btn" id="adm-a-add">+ Add activity</button>');

  var cols = [
    { label: 'Date', render: function (r) { return esc(r.date || '—'); } },
    { label: 'Title', key: 'title' },
    { label: 'Class', render: function (r) { return esc(clsName(L.classById[r.class_id]) || 'Whole school'); } },
    { label: 'Detail', render: function (r) { return esc(r.detail || ''); } },
    { label: '', render: function (r) { return admActCell(r.id); } }
  ];
  html += tableHtml(cols, rows, {
    empty: L.classes.length
      ? 'No activities yet. Add one above.'
      : 'No activities yet. Tip: add classes under Academics → Classes & sections first, then link events to a class.'
  });

  // conduct records section
  var conductAll = (await allCached('conduct_records')).slice().sort(function (a, b) {
    return String(b.date || '').localeCompare(String(a.date || ''));
  });
  var conductCols = [
    { label: 'Date', render: function (r) { return esc(r.date || '—'); } },
    { label: 'Student', render: function (r) { return esc((L.studentById[r.student_id] || {}).name || '—'); } },
    { label: 'Type', render: function (r) {
        var tone = r.type === 'achievement' ? 'green' : (r.type === 'support' ? 'blue' : (r.type === 'step' ? 'amber' : 'red'));
        return chip(String(r.type || '-').replace(/^./, function (c) { return c.toUpperCase(); }), tone);
      } },
    { label: 'Title', key: 'title' },
    { label: 'Details', render: function (r) { return esc(r.detail || '—'); } },
    { label: '', render: function (r) { return admActCell(r.id); } }
  ];
  html += card('Conduct records', tableHtml(conductCols, conductAll, {
    empty: 'No conduct records yet. Log them from a student\'s profile.'
  }));

  holder.innerHTML = html;
  var calBtn = q('[data-act="acadcal"]', holder);
  if (calBtn) calBtn.onclick = function () {
    if (typeof window.acadCalOpenModal === 'function') window.acadCalOpenModal();
  };

  q('#adm-a-add', holder).onclick = function () { admActivityModal(null, L.classes); };
  admBindActions(holder, rows,
    function (r) { admActivityModal(r, L.classes); },
    function (r) {
      confirmBox('Delete activity "' + (r.title || '') + '"?', async function () {
        await deleteRow('activities', r.id);
      });
    });

  // bind conduct record actions
  admBindActions(holder, conductAll,
    function (r) { admConductModal(r, L); },
    function (r) {
      confirmBox('Delete this conduct record?', async function () {
        await deleteRow('conduct_records', r.id);
      });
    });
}

function admActivityModal(row, classes) {
  row = row || {};
  var textFields = [
    { name: 'date', label: 'Date', type: 'date', default: ymd() },
    { name: 'title', label: 'Title' },
    { name: 'detail', label: 'Detail', type: 'textarea' }
  ];
  var body = formHtml(textFields, row) +
    '<div class="field"><label>Class</label>' +
    selectHtml('class_id', admClassOptions(classes), row.class_id || '') + '</div>';
  var readFields = textFields.concat([{ name: 'class_id' }]);

  modal(row.id ? 'Edit activity' : 'Add activity', body, async function (bg) {
    var data = admNormalize(readForm(bg, readFields));
    if (!data.title) throw new Error('Please enter the activity title.');
    if (row.id) await updateRow('activities', row.id, data);
    else await insertRow('activities', data);
  }, row.id ? 'Save changes' : 'Add activity');
}

function admConductModal(row, L) {
  row = row || {};
  var activeStudents = L.students.filter(function (s) { return s.status !== 'archived'; });
  var body = '<div class="field"><label>Student</label>' +
    selectHtml('student_id', activeStudents.map(function (s) {
      return { value: s.id, label: s.name + ' · ' + (clsName(L.classById[s.class_id]) || 'no class') };
    }), row.student_id || '') + '</div>' +
    '<div class="field"><label>Date</label>' +
    '<input type="date" name="date" value="' + esc(row.date || ymd()) + '"></div>' +
    '<div class="field">' + selectHtml('type', [
      { value: 'issue', label: 'Issue (behaviour concern)' },
      { value: 'step', label: 'Step taken (action)' },
      { value: 'support', label: 'Extra support given' },
      { value: 'achievement', label: 'Achievement (positive)' }
    ], row.type || 'issue', 'Type') + '</div>' +
    '<div class="field"><label>Title</label>' +
    '<input type="text" name="title" value="' + esc(row.title || '') + '" placeholder="Brief description..."></div>' +
    '<div class="field"><label>Details</label>' +
    '<textarea name="detail" rows="4" placeholder="What happened...">' + esc(row.detail || '') + '</textarea></div>';

  modal(row.id ? 'Edit conduct record' : 'Add conduct record', body, async function (bg) {
    var studentId = q('[name="student_id"]', bg).value;
    var date = q('[name="date"]', bg).value;
    var type = q('[name="type"]', bg).value;
    var title = q('[name="title"]', bg).value.trim();
    var detail = q('[name="detail"]', bg).value.trim();
    if (!studentId) throw new Error('Please select a student.');
    if (!title) throw new Error('Please enter a title.');
    var data = { student_id: studentId, date: date, type: type, title: title, detail: detail };
    if (row.id) await updateRow('conduct_records', row.id, data);
    else await insertRow('conduct_records', data);
  }, row.id ? 'Save changes' : 'Add record');
}

/* ============================== Materials ============================== */

/* remember class/subject filters across re-renders (e.g. after add/edit/delete) */
var admMatState = { class: '', subject: '' };

async function renderMaterials(holder, params) {
  if (params && params.cls != null) admMatState.class = params.cls;
  if (params && params.subject != null) admMatState.subject = params.subject;

  var L = await lookups();
  var all = await allCached('materials');
  var rows = all.filter(function (m) {
    return (!admMatState.class || m.class_id === admMatState.class) &&
           (!admMatState.subject || m.subject_id === admMatState.subject);
  }).sort(function (a, b) { return String(a.title || '').localeCompare(String(b.title || '')); });

  var html = page('Materials', all.length + (all.length === 1 ? ' material' : ' materials') +
    (rows.length !== all.length ? ' · ' + rows.length + ' shown' : ''),
    '<button class="btn" id="adm-m-add">+ Add material</button>');

  var bar =
    selectHtml('f_class', admClassOptions(L.classes), admMatState.class) +
    selectHtml('f_subject', admSubjectOptions(L.subjects), admMatState.subject);
  html += filterBar(bar);

  var cols = [
    { label: 'Title', render: function (r) { return esc(r.title || '—'); } },
    { label: 'Kind', render: function (r) { return admKindChip(r.kind); } },
    { label: 'Class', render: function (r) { return esc(clsName(L.classById[r.class_id]) || '—'); } },
    { label: 'Subject', render: function (r) { return esc((L.subjectById[r.subject_id] || {}).name || '—'); } },
    { label: 'Link', render: function (r) {
        var href = admSafeHref(r.url);
        if (!href) return esc(r.url || '—');
        return '<a href="' + esc(href) + '" target="_blank" rel="noopener">Open ↗</a>';
      } },
    { label: '', render: function (r) { return admActCell(r.id); } }
  ];
  html += tableHtml(cols, rows, {
    empty: all.length ? 'No materials match these filters. Clear the filters above.'
                      : 'No materials yet. Add a link, PDF, video or doc above.'
  });

  holder.innerHTML = html;
  var calBtn = q('[data-act="acadcal"]', holder);
  if (calBtn) calBtn.onclick = function () {
    if (typeof window.acadCalOpenModal === 'function') window.acadCalOpenModal();
  };

  /* filter selects re-render on change */
  q('[name="f_class"]', holder).onchange = function () { admMatState.class = this.value; render('materials'); };
  q('[name="f_subject"]', holder).onchange = function () { admMatState.subject = this.value; render('materials'); };

  q('#adm-m-add', holder).onclick = function () { admMaterialModal(null, L.classes, L.subjects); };
  admBindActions(holder, rows,
    function (r) { admMaterialModal(r, L.classes, L.subjects); },
    function (r) {
      confirmBox('Delete material "' + (r.title || '') + '"?', async function () {
        await deleteRow('materials', r.id);
      });
    });
}

function admMaterialModal(row, classes, subjects) {
  row = row || {};
  var textFields = [
    { name: 'title', label: 'Title' },
    { name: 'url', label: 'Link (URL)', type: 'url' }
  ];
  var body = formHtml(textFields, row) +
    '<div class="field"><label>Class</label>' +
      selectHtml('class_id', admClassOptions(classes), row.class_id || '') + '</div>' +
    '<div class="field"><label>Subject</label>' +
      selectHtml('subject_id', admSubjectOptions(subjects), row.subject_id || '') + '</div>' +
    '<div class="field"><label>Kind</label>' +
      selectHtml('kind', ['link', 'pdf', 'video', 'doc'], row.kind || 'link') + '</div>';
  var readFields = textFields.concat([{ name: 'class_id' }, { name: 'subject_id' }, { name: 'kind' }]);

  modal(row.id ? 'Edit material' : 'Add material', body, async function (bg) {
    var data = admNormalize(readForm(bg, readFields));
    if (!data.title) throw new Error('Please enter a title.');
    if (row.id) await updateRow('materials', row.id, data);
    else await insertRow('materials', data);
  }, row.id ? 'Save changes' : 'Add material');
}

/* ============================== Settings ============================== */

/* one-shot message shown at the top of Settings after an async action */
var admFlash = null;
function admSetFlash(tone, text) { admFlash = { tone: tone, text: text }; render('settings'); }

async function renderSettings(holder) {
  var school = await getSchool() || { name: 'My School', grade_rule: GRADE_RULE_DEFAULT };
  var curUrl = cfgGetLocal(CFG_KEY);
  var curKey = cfgGetLocal(KEY_KEY);
  var cloud = mode() === 'cloud';
  var hasLib = !!window.supabase;
  var teachers = (await allCached('teachers')).slice().sort(function (a, b) {
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
  var me = await meTeacher();
  var meId = me ? me.id : await settingGet(ME_KEY);

  var html = page('Settings', 'Who I am · school profile · cloud connection · backups');

  if (admFlash) {
    var boxCls = admFlash.tone === 'error' ? 'errorbox' : 'okbox';
    html += '<div class="' + boxCls + '">' + admFlash.text + '</div>';
    admFlash = null;
  }

  /* (0) Who am I — drives every "my" screen */
  var meNote;
  if (me) {
    var myCount = (await myClassIds()).length;
    meNote = '<p class="sub" style="margin:8px 0 0">Currently: ' + chip(me.name, 'green') +
      (me.subject ? ' · ' + esc(me.subject) : '') + ' — ' + myCount + (myCount === 1 ? ' class' : ' classes') +
      ' where you have periods.</p>';
  } else if (!teachers.length) {
    meNote = '<p class="sub" style="margin:8px 0 0">No teachers are saved yet. Add yourself under Tools &amp; Admin → Teachers, then come back and pick yourself here.</p>';
  } else {
    meNote = '<div class="errorbox" style="margin-top:8px">The app does not know which teacher you are, so My Routine and My Classes are showing nothing. Pick your name below and save it.</div>';
  }
  html += card('Who am I?',
    '<div class="field"><label>This app is mine — choose me</label>' +
    selectHtml('me_teacher', teachers.map(function (t) {
      return { value: t.id, label: t.name + (t.subject ? ' · ' + t.subject : '') };
    }), meId) + '</div>' +
    meNote +
    '<div style="margin-top:10px"><button class="btn" id="adm-me-save">Save me</button></div>' +
    '<p class="sub" style="margin-top:8px">This sets which routine, classes, marks, and reports count as <b>mine</b>. The whole school is still available under Academics → School Routine.</p>');

  html += card('Which classes I see',
    scopeToggleHtml() +
    '<p class="sub" style="margin:10px 0 0">Teacher screens (Lesson plans, Chapters, Roster, Attendance, CW/HW) open on <b>my classes only</b>, so ' +
    'other teachers\u2019 rows stay out of the way. Switch to <b>All classes</b> when you need the whole school \u2014 exam seating, duty, and the ' +
    'school routine always show every class.</p>');

  /* (a) School */
  /* a rule this build does not know (the retired PASS40) falls back to the default */
  var savedRule = GRADE_RULES[school.grade_rule] ? school.grade_rule : GRADE_RULE_DEFAULT;
  html += card('School',
    formHtml([{ name: 'name', label: 'School name' }], school) +
    '<div class="field"><label>Grade rule</label>' +
      selectHtml('grade_rule', gradeRuleKeys().map(function (k) {
        return { value: k, label: GRADE_RULES[k].label };
      }), savedRule) +
      '<p class="sub" id="adm-grade-scale" style="margin:6px 0 0">' + esc(gradeScaleText(null, savedRule)) + '</p>' +
      '<p class="sub" style="margin:6px 0 0">Anything below the pass line is <b>F</b> — there is no grade under it. ' +
      'A chapter test grades against its own “Pass at %”, so a test that passes at 40% gives F to every mark under 40%. ' +
      'What the printed marksheet shows in Remarks is switched under Academics → Chapter test → Marksheet options.</p></div>' +
    '<div style="margin-top:10px"><button class="btn" id="adm-school-save">Save school</button></div>');

  /* (a2) School logo — shown in the header, footer, and report printouts */
  var logo = '';
  try { logo = await getLogo(); } catch (e) { logo = ''; }
  html += card('School logo',
    '<div class="logorow"><img class="logopreview" src="' + esc(logo || 'assets/logo-mark.png') + '" alt="School logo">' +
    '<div class="logo-side">' +
      (logo ? '<p class="sub" style="margin:0 0 8px">Your uploaded logo is in use — it shows in the top bar and on printed reports.</p>'
            : '<p class="sub" style="margin:0 0 8px">The built-in logo is in use. Upload a picture to replace it everywhere.</p>') +
      '<div class="chip-row">' +
        '<label class="btn ghost" style="cursor:pointer">Upload logo<input type="file" id="adm-logo-file" accept="image/*" style="display:none"></label>' +
        (logo ? '<button class="btn ghost" id="adm-logo-clear">Use built-in logo</button>' : '') +
      '</div>' +
      '<p class="sub" style="margin:8px 0 0">The picture is resized and compressed automatically (about 50 KB), so it does not use up your storage.</p>' +
    '</div></div>');

  /* (a3) Period times — school-wide standard schedule (edit as a table) */
  await pullPeriodTimesFromCloud();
  var periodTimes = getPeriodTimes();
  html += card('Period times', ptCardHtml(periodTimes));

  /* (b) Connection */
  var modeBox = chip(cloud ? 'Connected to my cloud database' : 'Saved in this browser only', cloud ? 'green' : 'amber');
  var libNote = hasLib ? '' :
    '<div class="errorbox" style="margin-top:10px">The database library did not load, so connecting is not possible on this page. Check your internet connection, then reload.</div>';
  html += card('Connection & backup',
    '<div style="margin-bottom:10px">Current mode: ' + modeBox + '</div>' +
    formHtml([
      { name: 'supa_url', label: 'Database URL', type: 'text', default: curUrl },
      { name: 'supa_key', label: 'Access key', type: 'text', default: curKey }
    ]) +
    libNote +
    '<div class="chip-row" style="margin-top:10px">' +
      '<button class="btn" id="adm-connect">Connect</button>' +
      '<button class="btn ghost" id="adm-local">Stay local only</button>' +
    '</div>' +
    '<p class="sub" style="margin-top:8px">Connect saves the URL and key to this browser and opens the connection. Use "Stay local only" to keep data in this browser.</p>');

  /* (c) Data */
  html += card('Data',
    '<div class="chip-row">' +
      '<button class="btn" id="adm-download">Download backup</button>' +
      '<label class="btn ghost" style="cursor:pointer">Restore backup<input type="file" id="adm-import" accept="application/json,.json" style="display:none"></label>' +
      '<button class="btn ghost" id="adm-push">Send my data to the cloud</button>' +
    '</div>' +
    '<p class="sub" style="margin-top:8px">Download writes one JSON file with every local table. Restore loads such a file. "Send my data to the cloud" copies what is in this browser up to your database (run it once, after you first Connect).</p>');

  /* (c2) Demo data — quick sample rows so screens can be tried or shown */
  var demoClasses = mineFirst(await allCached('classes'));
  html += card('Demo data',
    '<p class="sub" style="margin:0 0 10px">Adds sample rows for one class so you can try every screen — or demo the app to others. Everything demo-created is named clearly and can be deleted like normal rows.</p>' +
    '<div class="field"><label>Demo class</label>' +
    selectHtml('demo_cls', demoClasses.map(function (c) { return { value: c.id, label: clsName(c) }; })) + '</div>' +
    '<div class="chip-row">' +
      '<button class="btn ghost" id="adm-demo-students">+ 12 demo students</button>' +
      '<button class="btn ghost" id="adm-demo-exam">+ demo exam</button>' +
      '<button class="btn ghost" id="adm-demo-plans">+ demo lesson days</button>' +
    '</div>');

  /* (d) About + setup checklist */
  html += card('About & setup',
    '<p style="margin-bottom:8px">Build: ' + chip(APP_BUILD, 'gray') + '</p>' +
    '<ol class="sub" style="margin:0 0 0 18px; line-height:1.7">' +
      '<li>Create a free project at <b>supabase.com</b>.</li>' +
      '<li>Open the <b>SQL Editor</b> and paste the whole <b>supabase-schema.sql</b>, then press Run.</li>' +
      '<li>Go to <b>Project Settings → API</b> and copy the <b>Project URL</b> and the <b>anon public</b> key.</li>' +
      '<li>Paste both above and press <b>Connect</b>. The sidebar chip should turn green (Cloud).</li>' +
      '<li>If you already typed data in this browser, press <b>Send my data to the cloud</b>.</li>' +
    '</ol>');

  holder.innerHTML = html;
  var calBtn = q('[data-act="acadcal"]', holder);
  if (calBtn) calBtn.onclick = function () {
    if (typeof window.acadCalOpenModal === 'function') window.acadCalOpenModal();
  };

  /* --- bindings --- */
  wireScopeToggle(holder);
  var meSave = q('#adm-me-save', holder);
  if (meSave) meSave.onclick = async function () {
    var sel = q('[name="me_teacher"]', holder);
    var id = sel ? sel.value : '';
    if (!id) return admSetFlash('error', 'Choose your name in the dropdown first.');
    try {
      setBusy(true);
      await settingSet(ME_KEY, id);
      cacheClear();
      var picked = (await allCached('teachers')).filter(function (t) { return t.id === id; })[0];
      admSetFlash('ok', 'Saved. This app now treats <b>' + esc(picked ? picked.name : 'that teacher') + '</b> as me.');
    } catch (e) {
      admSetFlash('error', 'Saving "me" failed: ' + esc(e && e.message || e));
    } finally {
      setBusy(false);
    }
  };

  var schoolFields = [{ name: 'name' }, { name: 'grade_rule' }];
  var ruleSel = q('[name="grade_rule"]', holder);
  if (ruleSel) ruleSel.onchange = function () {
    var line = q('#adm-grade-scale', holder);
    if (line) line.textContent = gradeScaleText(null, ruleSel.value);
  };
  q('#adm-school-save', holder).onclick = async function () {
    var data = readForm(holder, schoolFields);
    if (!data.name) return admSetFlash('error', 'School name cannot be empty.');
    try {
      setBusy(true);
      await saveSchool({
        name: data.name,
        grade_rule: GRADE_RULES[data.grade_rule] ? data.grade_rule : GRADE_RULE_DEFAULT
      });
      cacheClear();
      admSetFlash('ok', 'School saved.');
    } catch (e) {
      admSetFlash('error', 'Saving school failed: ' + esc(e && e.message || e));
    } finally {
      setBusy(false);
    }
  };

  var logoFile = q('#adm-logo-file', holder);
  if (logoFile) logoFile.onchange = async function () {
    var file = this.files && this.files[0];
    if (!file) return;
    try {
      setBusy(true);
      var dataUrl = await shrinkImage(file, 480, 60000);
      await setLogo(dataUrl);
      cacheClear();
      admSetFlash('ok', 'Logo saved. It now shows in the top bar and on printed reports.');
    } catch (e) {
      admSetFlash('error', 'Logo was not saved: ' + esc(e && e.message || e));
    } finally {
      setBusy(false);
    }
  };

  var logoClear = q('#adm-logo-clear', holder);
  if (logoClear) logoClear.onclick = async function () {
    try {
      setBusy(true);
      await setLogo('');
      cacheClear();
      admSetFlash('ok', 'Back to the built-in logo.');
    } catch (e) {
      admSetFlash('error', 'Could not remove the logo: ' + esc(e && e.message || e));
    } finally {
      setBusy(false);
    }
  };

  /* Period times handlers */
  wirePeriodTimes(holder);

  q('#adm-connect', holder).onclick = async function () {
    var url = (q('[name="supa_url"]', holder).value || '').trim();
    var key = (q('[name="supa_key"]', holder).value || '').trim();
    if (!url || !key) return admSetFlash('error', 'Enter both the Project URL and the anon key.');
    try {
      setBusy(true);
      cfgSetLocal(CFG_KEY, url);
      cfgSetLocal(KEY_KEY, key);
      cacheClear();
      await initClient();
      var m = mode();
      if (typeof paintShell === 'function') paintShell();
      if (m === 'cloud') {
        admSetFlash('ok', 'Connected — the app now uses <b>your cloud database</b>. Reload the page to make every screen use the new connection.');
      } else {
        admSetFlash('error', 'Could not reach the database with those details, so the app stayed in <b>this browser</b>. Check the URL, the access key, that the schema was applied, and that the project allows connections. Details: client library ' + (hasLib ? 'loaded' : 'MISSING') + '.');
      }
    } catch (e) {
      admSetFlash('error', 'Connect failed: ' + esc(e && e.message || e));
    } finally {
      setBusy(false);
    }
  };

  q('#adm-local', holder).onclick = function () {
    cfgSetLocal(CFG_KEY, '');
    cfgSetLocal(KEY_KEY, '');
    window.__sb = null;
    cacheClear();
    if (typeof paintShell === 'function') paintShell();
    admSetFlash('ok', 'Unlinked — the app now stores everything in <b>this browser only</b>. Reload the page to be safe.');
  };

  q('#adm-download', holder).onclick = function () {
    try {
      var text = exportAllLocal();
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'smart-school-backup-' + ymd() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      admSetFlash('ok', 'Backup file generated — check your downloads. Note: this exports the data stored in <b>this browser</b>.');
    } catch (e) {
      admSetFlash('error', 'Backup failed: ' + esc(e && e.message || e));
    }
  };

  q('#adm-import', holder).onchange = function () {
    var file = this.files && this.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = async function () {
      try {
        setBusy(true);
        await importBackup(String(reader.result));
        cacheClear();
        admSetFlash('ok', 'Backup restored ("' + esc(file.name) + '"). Reload the page to see the data everywhere.');
      } catch (e) {
        admSetFlash('error', 'Restore failed: ' + esc(e && e.message || e));
      } finally {
        setBusy(false);
      }
    };
    reader.onerror = function () { admSetFlash('error', 'Could not read that file.'); };
    reader.readAsText(file);
    this.value = '';
  };

  q('#adm-push', holder).onclick = async function () {
    if (mode() !== 'cloud') return admSetFlash('error', 'Press Connect above first, then send your local data.');
    try {
      setBusy(true);
      var report = await pushLocalToCloud();
      cacheClear();
      var parts = Object.keys(report).map(function (t) { return esc(t) + ' ' + report[t]; });
      admSetFlash('ok', 'Sent your data to the cloud: ' + (parts.length ? parts.join(', ') : 'nothing to transfer') + '.');
    } catch (e) {
      admSetFlash('error', 'Transfer failed: ' + esc(e && e.message || e));
    } finally {
      setBusy(false);
    }
  };

  /* --- demo data buttons --- */
  function demoClassId() { var s = q('[name="demo_cls"]', holder); return s ? s.value : ''; }

  q('#adm-demo-students', holder).onclick = async function () {
    var cid = demoClassId(); if (!cid) return admSetFlash('error', 'Pick the demo class first.');
    var names = ['Arif Hasan', 'Bithi Akter', 'Foysal Ahmed', 'Jannat Ara', 'Mahin Islam', 'Nusrat Jahan',
      'Rakib Hossain', 'Sadia Rahman', 'Tanvir Alam', 'Umme Salma', 'Zahid Hasan', 'Labiba Noor'];
    var existing = await allCached('students');
    var maxRoll = existing.filter(function (s) { return s.class_id === cid; })
      .reduce(function (m, s) { return Math.max(m, Number(s.roll) || 0); }, 0);
    var rows = names.map(function (n, i) {
      return { id: newId(), name: n, class_id: cid, roll: String(maxRoll + i + 1), status: 'active', guardian_phone: '01700-0000' + (i + 1) };
    });
    await insertMany('students', rows);
    admSetFlash('ok', 'Added 12 demo students. Remove any of them from the Roster like a normal student.');
  };

  q('#adm-demo-exam', holder).onclick = async function () {
    var cid = demoClassId(); if (!cid) return admSetFlash('error', 'Pick the demo class first.');
    var d = new Date(); d.setDate(d.getDate() + 7);
    var exam = await insertRow('exams', { name: 'Demo Exam 2026', class_id: cid, exam_date: ymd(d), term: 'demo', status: 'upcoming', note: 'Demo row — safe to delete' });
    var subs = (await allCached('subjects')).filter(function (s) { return s.class_id === cid; }).slice(0, 5);
    var esRows = subs.map(function (s) {
      return { id: newId(), exam_id: exam.id, subject_id: s.id, full_marks: Number(s.cq_full) || 75, mcq_full: Number(s.mcq_full) || 20 };
    });
    if (esRows.length) await insertMany('exam_subjects', esRows);
    admSetFlash('ok', 'Added “Demo Exam 2026” on ' + ymd(d) + ' with ' + esRows.length + ' subject(s).');
  };

  q('#adm-demo-plans', holder).onclick = async function () {
    var cid = demoClassId(); if (!cid) return admSetFlash('error', 'Pick the demo class first.');
    var chs = (await allCached('chapters')).filter(function (c) { return c.class_id === cid && c.status !== 'done'; });
    var ch = chs[0] || null;
    var subs = (await allCached('subjects')).filter(function (s) { return s.class_id === cid; });
    var subj = ch ? ch.subject_id : (subs[0] ? subs[0].id : null);
    var start = ymd();
    var days = [
      { topic: 'Introduction & basic concepts', outcomes: 'Students will define the key terms', cw: 'Class examples 1-3', hw: 'Exercise A Q1-5' },
      { topic: 'Worked examples and practice', outcomes: 'Students will solve standard problems', cw: 'Exercise B Q1-4', hw: 'Exercise B Q5-8' },
      { topic: 'Revision & mini test', outcomes: 'Students will answer a 10-mark test', cw: 'Mini test', hw: 'Review chapter' }
    ];
    var rows = days.map(function (d, i) {
      return {
        id: newId(), date: lpDateFromStart(start, i + 1), class_id: cid,
        subject_id: subj, chapter_id: ch ? ch.id : null,
        day_no: i + 1, period: 0, done: false, notes: '',
        topic: d.topic + ' (demo)', outcomes: d.outcomes, success_criteria: 'Check board work + answers',
        starter: '5-minute recap questions', main_flow: 'Explanation, examples on board', group_work: 'Pair practice',
        wrapup: 'Oral summary', materials: 'Textbook, board', differentiation: 'Extra help for weak students',
        cw: d.cw, hw: d.hw
      };
    });
    await insertMany('lesson_plans', rows);
    admSetFlash('ok', 'Added 3 demo lesson days starting ' + start + (ch ? ' for chapter “' + ch.title + '”.' : '.'));
  };
}

/* ============ PERIOD TIMES HELPERS ============ */
var PERIOD_TIMES_KEY = 'period_times_v1';

/* The whole day fits on one line: "8:30-9:15, break 10:45-11:10, 1:05-1:45".
   Times before 8:00 roll to PM (school runs till past noon), break words
   (break/tiffin/lunch/prayer/...) mark a slot as non-class. */
function ptTime(s) {
  var m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(s).trim());
  if (!m) return null;
  var h = Number(m[1]), mi = Number(m[2] || 0);
  if (h > 23 || mi > 59) return null;
  if (h < 8) h += 12;
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
}

var PT_BREAK_WORDS = ['break', 'tiffin', 'lunch', 'prayer', 'assembly', 'sports', 'game', 'spare', 'rest'];

function parsePeriodsText(text) {
  var slots = String(text || '').split(/[\n,;]+/);
  var times = [], periodNo = 0;
  slots.forEach(function (slot) {
    slot = slot.trim();
    if (!slot) return;
    var m = /^([A-Za-z][A-Za-z .-]*?)?\s*(\d{1,2}(?::\d{2})?)\s*(?:-|–|to)\s*(\d{1,2}(?::\d{2})?)\s*$/i.exec(slot);
    if (!m) throw new Error('I could not read “' + slot + '”. Use a form like 8:30-9:15 (optionally with a word like break before it).');
    var label = (m[1] || '').trim();
    var start = ptTime(m[2]), end = ptTime(m[3]);
    if (!start || !end) throw new Error('Bad time in “' + slot + '”.');
    var lower = label.toLowerCase();
    var isBreak = PT_BREAK_WORDS.some(function (w) { return lower.indexOf(w) >= 0; });
    if (isBreak) { times.push({ period: 0, start: start, end: end, label: lower.charAt(0).toUpperCase() + lower.slice(1) }); }
    else { periodNo++; times.push({ period: periodNo, start: start, end: end, label: 'Period ' + periodNo }); }
  });
  return times;
}

function periodsToText(times) {
  return (times || []).map(function (t) {
    return (t.period ? '' : (t.label || 'break').toLowerCase() + ' ') + t.start + '-' + t.end;
  }).join(', ');
}

/* ---------- the period-times TABLE (Start / End / Duration do the maths) ----------
   The stored shape stays exactly what it always was, so the dashboard, the routine
   and "Apply to routine times" keep working:
     JSON array of { period: Number (0 = break/gap), start: 'HH:MM' 24h, end: 'HH:MM', label: String }
   in localStorage under period_times_v1 and in cloud settings.period_times.        */

var PT_DEFAULT_LINE = '8:30-9:15, 9:15-10:00, 10:00-10:45, break 10:45-11:10, 11:10-11:55, 11:55-12:40, prayer 12:40-1:05, 1:05-1:45';

/* '08:30' -> 510 minutes, or null when the box is empty or not a time */
function ptToMin(t) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(t == null ? '' : t).trim());
  if (!m) return null;
  var h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

/* 510 -> '08:30'; wraps at midnight so a late slot still shows a real time */
function ptFromMin(min) {
  var v = Math.round(Number(min));
  if (!isFinite(v)) return '';
  v = ((v % 1440) + 1440) % 1440;
  return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0');
}

/* minutes from start to end ('' when either is missing); handles a slot
   running past midnight, which is the only way end can be before start */
function ptDurationMin(start, end) {
  var a = ptToMin(start), b = ptToMin(end);
  if (a === null || b === null) return '';
  var d = b - a;
  if (d < 0) d += 1440;
  return d;
}

/* read a time box using the app's own rule — a time before 08:00 means the
   afternoon (his day runs 8:30 am to 1:45 pm), so 01:05 is stored as 13:05 —
   and write the fixed value back into the box so he can see it change */
function ptBoxMin(inp) {
  if (!inp) return null;
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(inp.value || '').trim());
  if (!m) return null;
  var h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  if (h < 8) { h += 12; inp.value = ptFromMin(h * 60 + mi); }
  return h * 60 + mi;
}

function ptRowName(tr) {
  return (tr.dataset.gap === '1') ? (tr.dataset.label || 'Break') : ('Period ' + (tr.dataset.no || '?'));
}

/* table markup: one row per slot; break/gap rows get class gap + gapname and
   take no period number (same rule parsePeriodsText uses) */
function ptTableHtml(rows) {
  var body = '', no = 0;
  (rows || []).forEach(function (r) {
    var isGap = !r.period;
    if (!isGap) no++;
    var label = isGap ? (r.label && !/^period/i.test(r.label) ? r.label : 'Break') : ('Period ' + no);
    body += '<tr' + (isGap ? ' class="gap"' : '') + ' data-gap="' + (isGap ? 1 : 0) +
      '" data-label="' + esc(label) + '" data-no="' + (isGap ? '' : no) + '">' +
      '<td' + (isGap ? ' class="gapname"' : '') + '>' + esc(label) + '</td>' +
      '<td><input type="time" data-k="start" value="' + esc(r.start || '') + '"></td>' +
      '<td><input type="time" data-k="end" value="' + esc(r.end || '') + '"></td>' +
      '<td><input type="number" class="dur" data-k="dur" min="1" max="600" step="1" value="' + esc(ptDurationMin(r.start, r.end)) + '"></td>' +
      '<td><button class="btn small ghost" data-drop>Remove</button></td>' +
      '</tr>';
  });
  return '<div class="tablewrap"><table class="table ptime-table">' +
    '<tr><th>Period</th><th>Start</th><th>End</th><th>Duration (min)</th><th></th></tr>' +
    '<tbody>' + (body || '<tr><td colspan="5" class="sub">No rows yet — add one below or paste your day in one line.</td></tr>') + '</tbody></table></div>';
}

/* read the table back into the stored shape (period numbers counted in row order) */
function ptCollectRows(box) {
  var rows = [], no = 0;
  if (!box) return rows;
  qa('tbody tr', box).forEach(function (tr) {
    var startI = q('[data-k="start"]', tr), endI = q('[data-k="end"]', tr), durI = q('[data-k="dur"]', tr);
    if (!startI || !endI) return;
    var s = ptBoxMin(startI), e = ptBoxMin(endI), d = Number((durI || {}).value);
    if (e === null && s !== null && d > 0) endI.value = ptFromMin(s + d);
    var start = startI.value || '', end = endI.value || '';
    if (tr.dataset.gap === '1') rows.push({ period: 0, start: start, end: end, label: tr.dataset.label || 'Break' });
    else { no++; rows.push({ period: no, start: start, end: end, label: 'Period ' + no }); }
  });
  return rows;
}

/* plain-English checks before anything is written; returns the rows or throws */
function ptCheckedRows(rows) {
  if (!rows.length) throw new Error('The table has no rows. Press "+ Add period" or paste your day in one line.');
  var hasClass = false;
  for (var i = 0; i < rows.length; i++) {
    var t = rows[i], name = t.period ? 'Period ' + t.period : (t.label || 'Break');
    var s = ptToMin(t.start), e = ptToMin(t.end);
    if (s === null) throw new Error(name + ': please pick a start time in its Start box.');
    if (e === null) throw new Error(name + ': please pick an end time (or type the minutes in Duration).');
    if (s === e) throw new Error(name + ': start and end are the same time, so that slot lasts 0 minutes.');
    var len = ptDurationMin(t.start, t.end);
    if (len > 600) throw new Error(name + ': that slot is ' + len + ' minutes long, which cannot be right — check its End time (afternoon times are stored as 12:00 to 23:59).');
    if (t.period) hasClass = true;
  }
  if (!hasClass) throw new Error('Every row is marked as a break. At least one real class period is needed.');
  return rows;
}

/* keep the one-line paste box in step with the table (complete rows only) */
function ptLineFromRows(rows) {
  return periodsToText((rows || []).filter(function (t) {
    return ptToMin(t.start) !== null && ptToMin(t.end) !== null;
  }));
}

function ptSyncLine(holder) {
  var ta = q('#adm-periods-text', holder);
  if (ta) ta.value = ptLineFromRows(ptCollectRows(q('#adm-ptime-box', holder)));
}

/* inline message boxes inside the card — they do NOT re-render, so unsaved
   table edits are never lost (admSetFlash would wipe them) */
function ptSay(holder, tone, msg) {
  var err = q('#adm-ptime-error', holder), ok = q('#adm-ptime-ok', holder);
  if (err) { err.style.display = (msg && tone === 'error') ? '' : 'none'; err.innerHTML = msg && tone === 'error' ? esc(msg) : ''; }
  if (ok) { ok.style.display = (msg && tone === 'ok') ? '' : 'none'; ok.innerHTML = msg && tone === 'ok' ? msg : ''; }
}

function ptCardHtml(rows) {
  return '<p class="sub" style="margin:0 0 8px">Your school day as a table. The boxes do the maths for you: type the minutes and the end time moves, change a start time and the end follows so the length stays the same.</p>' +
    '<div id="adm-ptime-box">' + ptTableHtml(rows) + '</div>' +
    '<p class="ptime-hint">Changing <b>Duration (min)</b> moves the <b>End</b> time. Changing <b>Start</b> keeps the same length and moves the <b>End</b>. <b>Chain times</b> makes every slot start the moment the one before it ends.</p>' +
    '<div class="errorbox" id="adm-ptime-error" style="display:none;margin:10px 0 0"></div>' +
    '<div class="okbox" id="adm-ptime-ok" style="display:none;margin:10px 0 0"></div>' +
    '<div class="chip-row" style="margin-top:10px">' +
      '<button class="btn" id="adm-periods-save">Save</button>' +
      '<button class="btn ghost" id="adm-periods-chain">Chain times</button>' +
      '<button class="btn ghost" id="adm-periods-apply">Apply to routine times</button>' +
      '<button class="btn ghost" id="adm-periods-add-period">+ Add period</button>' +
      '<button class="btn ghost" id="adm-periods-add-break">+ Add break</button>' +
    '</div>' +
    '<details style="margin-top:12px"><summary class="sub" style="cursor:pointer">Or paste all times in one line</summary>' +
      '<p class="sub" style="margin:8px 0 6px">Pasting here does not save. Press <b>Fill the table from this line</b> after pasting, check the table, then press <b>Save</b>. Example:</p>' +
      '<p class="sub" style="margin:0 0 6px"><code>8:30-9:15, 9:15-10:00, break 10:45-11:10, prayer 12:40-1:05</code></p>' +
      '<textarea id="adm-periods-text" rows="3" style="width:100%;font-size:15px">' + esc(ptLineFromRows(rows)) + '</textarea>' +
      '<div class="chip-row" style="margin-top:8px">' +
        '<button class="btn ghost" id="adm-periods-fill">Fill the table from this line</button>' +
        '<button class="btn ghost" id="adm-periods-default">Use my school day</button>' +
      '</div>' +
    '</details>' +
    '<p class="sub" style="margin-top:8px">A time typed before 8 (like <b>1:05</b>) is taken as an afternoon time, so it means <b>1:05 pm</b> — the school day runs past noon. In the paste line a word before a time (break, prayer, tiffin) marks that slot as a break, and a break never uses up a period number; in the table those are the shaded rows. Saving keeps a copy in the cloud, so the same times show on every device. “Apply to routine times” also updates every saved class slot to match, which is what changes the times on the home screen.</p>';
}

/* rebuild the table from rows and re-hook the boxes */
function ptPaint(holder, rows) {
  var box = q('#adm-ptime-box', holder);
  if (!box) return;
  box.innerHTML = ptTableHtml(rows);
  ptWireRows(holder);
  ptSyncLine(holder);
}

/* the real slot rows (skips the "no rows yet" message row) */
function ptDataRowList(box) {
  if (!box) return [];
  return qa('tbody tr', box).filter(function (tr) { return !!q('[data-k="start"]', tr); });
}

function ptWireRows(holder) {
  var box = q('#adm-ptime-box', holder);
  if (!box) return;
  ptDataRowList(box).forEach(function (tr) {
    qa('input', tr).forEach(function (inp) {
      inp.onchange = function () {
        var msg = ptRowMath(tr, inp.dataset.k, holder);
        ptSay(holder, msg ? 'error' : 'ok', msg);
      };
    });
    var del = q('[data-drop]', tr);
    if (del) del.onclick = function () {
      var rows = ptCollectRows(box);
      rows.splice(ptDataRowList(box).indexOf(tr), 1);
      ptPaint(holder, rows);
      ptSay(holder, 'ok', 'Row removed from the table. Press Save to keep it removed.');
    };
  });
}

/* one box changed -> fix its partners; returns an error message or '' */
function ptRowMath(tr, kind, holder) {
  var startI = q('[data-k="start"]', tr), endI = q('[data-k="end"]', tr), durI = q('[data-k="dur"]', tr);
  var s = ptBoxMin(startI), e = ptBoxMin(endI), d = Number(durI.value);
  var goodDur = (d > 0 && d < 1440);
  var name = ptRowName(tr);
  if (kind === 'dur') {
    if (s === null) return name + ': pick a Start time first, then the duration can set the End time.';
    if (!goodDur) return name + ': duration must be a number of minutes bigger than 0 (a period is usually 45).';
    endI.value = ptFromMin(s + d);
  } else if (kind === 'start') {
    if (s === null) return name + ': pick a Start time.';
    if (goodDur) endI.value = ptFromMin(s + d);
    else if (e !== null) durI.value = ptDurationMin(startI.value, endI.value);
  } else {
    if (s === null) return name + ': pick a Start time first — the duration comes from Start and End.';
    if (e === null) return name + ': pick an End time, or type the minutes in Duration instead.';
    if (s === e) return name + ': Start and End are the same time, so that slot lasts 0 minutes.';
    durI.value = ptDurationMin(startI.value, endI.value);
  }
  ptSyncLine(holder);
  var nd = Number(durI.value);
  if (nd > 600) return name + ': that is ' + nd + ' minutes, which cannot be right — check the End time (afternoon times are stored as 12:00 to 23:59 here).';
  return '';
}

function wirePeriodTimes(holder) {
  ptWireRows(holder);

  /* Chain times: each row starts when the previous one ends, then every End
     is rebuilt from its own duration. The first row keeps its start time. */
  q('#adm-periods-chain', holder).onclick = function () {
    var box = q('#adm-ptime-box', holder);
    var trs = ptDataRowList(box);
    if (!trs.length) return ptSay(holder, 'error', 'The table has no rows to chain.');
    var prevEnd = '';
    for (var i = 0; i < trs.length; i++) {
      var tr = trs[i], name = ptRowName(tr);
      var startI = q('[data-k="start"]', tr), endI = q('[data-k="end"]', tr), durI = q('[data-k="dur"]', tr);
      var d = Number(durI.value);
      if (!(d > 0 && d < 1440)) return ptSay(holder, 'error', name + ': type the duration in minutes first — chaining needs it to work out the End time.');
      if (i > 0) {
        if (ptToMin(prevEnd) === null) return ptSay(holder, 'error', 'The row before ' + name + ' has no End time, so ' + name + ' cannot know when to start.');
        startI.value = prevEnd;
      }
      var s = ptBoxMin(startI);
      if (s === null) return ptSay(holder, 'error', 'Type the first row\u2019s Start time — chaining needs a beginning time.');
      endI.value = ptFromMin(s + d);
      prevEnd = endI.value;
    }
    ptSyncLine(holder);
    ptSay(holder, 'ok', 'Times chained — each period now starts when the one before it ends. Press Save to keep them.');
  };

  q('#adm-periods-add-period', holder).onclick = function () { ptAddRow(holder, false); };
  q('#adm-periods-add-break', holder).onclick = function () { ptAddRow(holder, true); };

  /* paste line -> table */
  q('#adm-periods-fill', holder).onclick = function () {
    var times;
    try { times = parsePeriodsText(q('#adm-periods-text', holder).value); }
    catch (e) { return ptSay(holder, 'error', e.message); }
    if (!times.length) return ptSay(holder, 'error', 'I could not find any times like 8:30-9:15 in that line.');
    ptPaint(holder, times);
    ptSay(holder, 'ok', 'Loaded ' + times.length + ' row(s) into the table from that line. Check them, then press Save.');
  };

  q('#adm-periods-default', holder).onclick = function () {
    q('#adm-periods-text', holder).value = PT_DEFAULT_LINE;
    var times;
    try { times = parsePeriodsText(PT_DEFAULT_LINE); }
    catch (e) { return ptSay(holder, 'error', 'The sample day did not load: ' + e.message); }
    ptPaint(holder, times);
    ptSay(holder, 'ok', 'Your school day is in the table. Fix any time if needed, then press Save.');
  };

  /* Save: this browser + the cloud copy (the cloud copy wins when a device loads) */
  q('#adm-periods-save', holder).onclick = async function () {
    var times;
    try { times = ptCheckedRows(ptCollectRows(q('#adm-ptime-box', holder))); }
    catch (e) { return ptSay(holder, 'error', e.message); }
    var prev = localStorage.getItem(PERIOD_TIMES_KEY);
    var json = JSON.stringify(times);
    var btn = q('#adm-periods-save', holder);
    var cloud = mode() === 'cloud';
    var stored = false;
    try {
      if (btn) { btn.disabled = true; btn.textContent = cloud ? 'Saving to the cloud…' : 'Saving…'; }
      setBusy(true);
      localStorage.setItem(PERIOD_TIMES_KEY, json);
      stored = true;
      if (cloud) await settingSet('period_times', json);
    } catch (e) {
      if (stored && prev !== null) { try { localStorage.setItem(PERIOD_TIMES_KEY, prev); } catch (e2) {} }
      return ptSay(holder, 'error', 'Saving failed: ' + (e && e.message || e) +
        (cloud ? ' The times were not sent to the cloud' + (stored ? ', and this browser\u2019s copy is back to what it was before' : '') + '. Check your internet connection and press Save again.' : ' Check that this browser allows storing data, then press Save again.'));
    } finally {
      setBusy(false);
      if (btn) { btn.disabled = false; btn.textContent = 'Save'; }
    }
    var pc = times.filter(function (t) { return t.period; }).length;
    var bc = times.length - pc;
    var msg = 'Saved ' + pc + (pc === 1 ? ' period' : ' periods') +
      (bc ? ' + ' + bc + (bc === 1 ? ' break' : ' breaks') : '') +
      (cloud ? ' — kept in the cloud, so every device shows these times.' : ' in this browser. Press Connect to keep a cloud copy too.');
    if (prev && prev !== json) {
      ptSay(holder, 'ok', msg + ' <button class="btn small ghost" id="adm-periods-undo" style="margin-left:6px">Undo</button>');
      var u = q('#adm-periods-undo', holder);
      if (u) u.onclick = async function () {
        try {
          u.disabled = true;
          setBusy(true);
          localStorage.setItem(PERIOD_TIMES_KEY, prev);
          if (cloud) await settingSet('period_times', prev);
          ptPaint(holder, getPeriodTimes());
          ptSay(holder, 'ok', 'Undone — the times from before this Save are back in the table.');
        } catch (e) {
          ptPaint(holder, getPeriodTimes());
          ptSay(holder, 'error', 'Undo did not finish: ' + (e && e.message || e) +
            (cloud ? ' The table now shows what this browser has; the cloud copy may still hold the times you just saved. Check them, then press Save.' : ' The table now shows what this browser has — check it and press Save.'));
        } finally {
          setBusy(false);
          if (u) u.disabled = false;
        }
      };
    } else {
      ptSay(holder, 'ok', msg);
    }
  };

  /* Apply to routine times — unchanged: pushes these times onto every saved
     class slot, which is what actually moves the dashboard times. */
  q('#adm-periods-apply', holder).onclick = async function () {
    var times;
    try { times = ptCheckedRows(ptCollectRows(q('#adm-ptime-box', holder))); }
    catch (e) { return ptSay(holder, 'error', e.message); }
    var map = {};
    times.forEach(function (t) { if (t.period) map[t.period] = t; });
    if (!Object.keys(map).length) return ptSay(holder, 'error', 'I need numbered periods to apply — every row is a break right now.');
    if (mode() !== 'cloud') return ptSay(holder, 'error', 'Apply works on the cloud routine — press Connect first.');
    var btn = q('#adm-periods-apply', holder);
    try {
      if (btn) { btn.disabled = true; btn.textContent = 'Applying…'; }
      setBusy(true);
      var n = 0;
      for (var p = 1; p <= 12; p++) {
        var t = map[p]; if (!t) continue;
        var found = await window.__sb.from('routine').select('id,start_time,end_time').eq('period', p);
        if (found.error) throw new Error(found.error.message);
        var ids = (found.data || []).filter(function (x) { return x.start_time !== t.start || x.end_time !== t.end; })
          .map(function (x) { return x.id; });
        if (!ids.length) continue;
        var up = await window.__sb.from('routine').update({ start_time: t.start, end_time: t.end }).in('id', ids);
        if (up.error) throw new Error(up.error.message);
        n += ids.length;
      }
      cacheClear(); snapClear('routine');
      ptSay(holder, 'ok', n ? 'Updated ' + n + ' routine slot(s) to the new times.' : 'Routine times already match — nothing to change.');
    } catch (e) {
      ptSay(holder, 'error', 'Could not apply: ' + (e.message || e));
    } finally {
      setBusy(false);
      if (btn) { btn.disabled = false; btn.textContent = 'Apply to routine times'; }
    }
  };
}

/* append a blank row after the last one, starting when the last slot ends */
function ptAddRow(holder, isGap) {
  var rows = ptCollectRows(q('#adm-ptime-box', holder));
  var last = rows[rows.length - 1];
  var start = last && ptToMin(last.end) !== null ? last.end : '';
  var mins = isGap ? 20 : 45;
  var end = ptToMin(start) === null ? '' : ptFromMin(ptToMin(start) + mins);
  rows.push({ period: isGap ? 0 : 1, start: start, end: end, label: isGap ? 'Break' : '' });
  ptPaint(holder, rows);
  var trs = ptDataRowList(q('#adm-ptime-box', holder));
  var fresh = trs[trs.length - 1];
  var focusI = fresh && q('[data-k="' + (start ? 'dur' : 'start') + '"]', fresh);
  if (focusI) focusI.focus();
  ptSay(holder, 'ok', (isGap ? 'Break' : 'Period') + ' row added' +
    (start ? ', starting at ' + start + ' when the last slot ends' : ' — type its times') + '. Press Save to keep it.');
}

function getPeriodTimes() {
  try {
    var raw = localStorage.getItem(PERIOD_TIMES_KEY);
    if (raw) {
      var v = JSON.parse(raw);
      if (Array.isArray(v) && v.length) return v;
      if (v && !Array.isArray(v)) {
        /* very old format: {"1":{start,end},...} — convert so it still shows */
        var out = [];
        Object.keys(v).forEach(function (k) {
          if (v[k] && v[k].start) out.push({ period: Number(k) || 0, start: v[k].start, end: v[k].end || '', label: 'Period ' + k });
        });
        if (out.length) return out.sort(function (a, b) { return a.period - b.period; });
      }
    }
  } catch (e) {}
  /* AFS&CM standard day */
  return [
    { period: 1, start: '08:30', end: '09:15', label: 'Period 1' },
    { period: 2, start: '09:15', end: '10:00', label: 'Period 2' },
    { period: 3, start: '10:00', end: '10:45', label: 'Period 3' },
    { period: 0, start: '10:45', end: '11:10', label: 'Break' },
    { period: 4, start: '11:10', end: '11:55', label: 'Period 4' },
    { period: 5, start: '11:55', end: '12:40', label: 'Period 5' },
    { period: 0, start: '12:40', end: '13:05', label: 'Prayer' },
    { period: 6, start: '13:05', end: '13:45', label: 'Period 6' }
  ];
}

/* keep the cloud copy and this browser in step (cloud wins when newer) */
async function pullPeriodTimesFromCloud() {
  if (mode() !== 'cloud') return;
  try {
    var cloud = await settingGet('period_times');
    if (!cloud) return;
    var local = localStorage.getItem(PERIOD_TIMES_KEY);
    if (local !== cloud) localStorage.setItem(PERIOD_TIMES_KEY, cloud);
  } catch (e) { /* cloud not reachable: the local copy still works */ }
}

/* ============================== Teacher Profile ============================== */

async function renderTeacherProfile(holder, params) {
  params = params || {};
  var L = await lookups();
  var me = await meTeacher();
  var today = ymd();

  if (!me) {
    var html = page('My Profile', 'Teacher profile and ID card info');
    html += emptyState('No teacher selected. Go to Tools & Admin → Settings → Who am I? to pick yourself.');
    holder.innerHTML = html;
  var calBtn = q('[data-act="acadcal"]', holder);
  if (calBtn) calBtn.onclick = function () {
    if (typeof window.acadCalOpenModal === 'function') window.acadCalOpenModal();
  };
    return;
  }

  var teacherId = me.id;
  var myClasses = L.classes.filter(function (c) { return c.teacher_id === teacherId; });
  var myRoutine = (await allCached('routine')).filter(function (r) { return r.teacher_id === teacherId; });
  var mySubjects = L.subjects.filter(function (s) { return s.teacher_id === teacherId; });
  var myStudentIds = [];
  L.students.forEach(function (s) {
    if (s.status !== 'archived') {
      var isMyClass = myClasses.some(function (c) { return c.id === s.class_id; }) ||
        myRoutine.some(function (r) { return r.class_id === s.class_id; });
      if (isMyClass && myStudentIds.indexOf(s.id) < 0) myStudentIds.push(s.id);
    }
  });

  var periodsPerWeek = myRoutine.length;
  var uniqueDays = {};
  myRoutine.forEach(function (r) { uniqueDays[r.day] = 1; });
  var daysPerWeek = Object.keys(uniqueDays).length;

  var myExams = L.exams.filter(function (e) { return !e.class_id || myClasses.some(function (c) { return c.id === e.class_id; }); });
  var upcomingExams = myExams.filter(function (e) { return e.exam_date && daysBetween(today, e.exam_date) >= 0 && daysBetween(today, e.exam_date) <= 30; });

  var allActivities = await allCached('activities');
  var myActivities = allActivities.filter(function (a) {
    return a.teacher_id === teacherId || (a.class_id && myClasses.some(function (c) { return c.id === a.class_id; }));
  }).sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); }).slice(0, 10);

  var initials = String(me.name || '?').split(' ').map(function (w) { return w.charAt(0); }).join('').toUpperCase().substring(0, 2);
  var photoHtml = me.photo
    ? '<img class="tp-photo" src="' + esc(me.photo) + '" alt="Photo">'
    : '<div class="tp-photo-placeholder">' + esc(initials) + '</div>';

  var html = page('My Profile', 'Teacher information for ID card and records',
    '<button class="btn ghost" onclick="window.print()">Print profile</button>');

  html += '<div class="card"><div class="tp-hero">';
  html += photoHtml;
  html += '<div class="tp-info">';
  html += '<h2 class="tp-name" style="border:0;padding:0;margin:0 0 2px">' + esc(me.name) + '</h2>';
  html += '<p class="tp-designation">' + esc(me.designation || 'Teacher') + '</p>';
  html += '<div class="chip-row" style="margin-bottom:12px">';
  if (me.subject) html += chip(me.subject, 'green');
  html += chip(myClasses.length + ' classes', 'blue');
  html += chip(myStudentIds.length + ' students', 'gold');
  html += chip(periodsPerWeek + ' periods/week', 'gray');
  html += '</div>';
  html += '<div class="tp-meta">';
  if (me.email) html += '<div class="tp-meta-row"><b>Email</b><span>' + esc(me.email) + '</span></div>';
  if (me.phone) html += '<div class="tp-meta-row"><b>Phone</b><span>' + esc(me.phone) + '</span></div>';
  html += '<div class="tp-meta-row"><b>Status</b><span>' + esc(me.status || 'Active') + '</span></div>';
  html += '<div class="tp-meta-row"><b>Teacher ID</b><span>' + esc(teacherId.substring(0, 8)) + '</span></div>';
  html += '</div></div></div></div>';

  html += '<div class="dash-stats" style="margin:16px 0">' +
    statTile(myClasses.length, 'Classes', 'green') +
    statTile(myStudentIds.length, 'Students', 'blue') +
    statTile(daysPerWeek, 'Days/week', 'gold') +
    statTile(periodsPerWeek, 'Periods/week', 'gray') +
    statTile(upcomingExams.length, 'Exams (30d)', upcomingExams.length ? 'amber' : 'gray') +
    statTile(mySubjects.length, 'Subjects', 'green') +
    '</div>';

  /* his handwritten signature, printed above "Subject Teacher" on marksheets */
  var sig = await teacherSignature(teacherId);
  var sigCm = await sigSizeCm();
  var sigSizeOpts = CT_SIG_SIZES.map(function (s) {
    return '<option value="' + s.cm + '"' + (s.cm === sigCm ? ' selected' : '') + '>' +
      s.label + ' — ' + s.cm + ' cm wide</option>';
  }).join('');
  html += '<div class="card"><div class="tp-section"><h3>My signature</h3>' +
    '<p class="muted" style="font-size:13px;margin:0 0 10px">A picture of your signature on a plain background. It is printed above ' +
    '“Subject Teacher” on every chapter-test marksheet while “Add my digital signature” is on ' +
    '(Academics → Chapter test → Marksheet options).</p>' +
    '<div style="margin:0 0 12px">' +
    (sig ? '<img id="tp-sig-prev" src="' + esc(sig) + '" alt="My signature" style="display:block;width:' + sigCm +
      'cm;max-height:' + (ctSigHeightCm(sigCm) * 3) + 'cm;object-fit:contain;background:#fff;border:1px solid #ddd;border-radius:6px;padding:6px">'
         : '<span class="muted">No signature uploaded yet.</span>') +
    '</div>' +
    '<div class="field"><label>Upload signature (png or jpg)</label>' +
    '<input type="file" id="tp-sig-file" accept="image/png,image/jpeg,image/webp"></div>' +
    (sig ? '<div class="field"><label>Printed size on the marksheet</label>' +
      '<select id="tp-sig-size">' + sigSizeOpts + '</select>' +
      '<div class="muted" style="font-size:12px;margin-top:4px">Saves at once. The same size is offered in Marksheet options before you print.</div></div>' : '') +
    '<div class="chip-row"><button class="btn ghost" id="tp-sig-clear"' + (sig ? '' : ' disabled') + '>Remove signature</button></div>' +
    '</div></div>';

  if (myClasses.length) {
    html += '<div class="card"><div class="tp-section"><h3>Classes I teach</h3>';
    myClasses.forEach(function (c) {
      var count = L.students.filter(function (s) { return s.class_id === c.id && s.status !== 'archived'; }).length;
      var classRoutine = myRoutine.filter(function (r) { return r.class_id === c.id; });
      var subjNames = [];
      classRoutine.forEach(function (r) {
        var sub = L.subjectById[r.subject_id];
        if (sub && subjNames.indexOf(sub.name) < 0) subjNames.push(sub.name);
      });
      html += '<div class="tp-class-card"><h4>' + esc(clsName(c)) + '</h4>' +
        '<div class="tp-class-meta">' + count + ' students' +
        (subjNames.length ? ' · ' + esc(subjNames.join(', ')) : '') +
        ' · ' + classRoutine.length + ' periods/week</div></div>';
    });
    html += '</div></div>';
  }

  if (upcomingExams.length) {
    html += '<div class="card"><div class="tp-section"><h3>Upcoming exams</h3>';
    upcomingExams.sort(function (a, b) { return String(a.exam_date).localeCompare(String(b.exam_date)); });
    upcomingExams.forEach(function (e) {
      var d = daysBetween(today, e.exam_date);
      html += '<div class="tp-activity-item"><b>' + esc(e.name) + '</b>' +
        '<span>' + esc(e.exam_date) + ' · in ' + d + 'd ' + chip(e.class_id ? clsName(L.classById[e.class_id]) || 'School' : 'School', 'gray') + '</span></div>';
    });
    html += '</div></div>';
  }

  if (myActivities.length) {
    html += '<div class="card"><div class="tp-section"><h3>Recent activities</h3>';
    myActivities.forEach(function (a) {
      html += '<div class="tp-activity-item"><b>' + esc(a.title || a.name || 'Activity') + '</b>' +
        '<span>' + esc(a.date || '') + ' ' + chip(a.type || 'school', 'blue') + '</span></div>';
    });
    html += '</div></div>';
  }

  if (!myClasses.length && !upcomingExams.length && !myActivities.length) {
    html += '<div class="card">' + emptyState('No classes, exams, or activities linked to you yet.') + '</div>';
  }

  holder.innerHTML = html;
  var calBtn = q('[data-act="acadcal"]', holder);
  if (calBtn) calBtn.onclick = function () {
    if (typeof window.acadCalOpenModal === 'function') window.acadCalOpenModal();
  };

  var sigFile = q('#tp-sig-file', holder);
  if (sigFile) sigFile.onchange = async function () {
    var f = sigFile.files && sigFile.files[0];
    if (!f) return;
    try {
      var data = await shrinkImage(f, 700, 60000);
      await saveTeacherSignature(teacherId, data);
      showToast('Signature saved — it prints on your marksheets now.');
      await render('teacherprofile', params);
    } catch (e) {
      showToast(e && e.message || String(e), 'error');
      sigFile.value = '';
    }
  };
  var sigClear = q('#tp-sig-clear', holder);
  if (sigClear) sigClear.onclick = function () {
    confirmBox('Remove your signature? Marksheets will leave the space above “Subject Teacher” blank for signing by hand.',
      async function () {
        await saveTeacherSignature(teacherId, '');
        showToast('Signature removed.');
        await render('teacherprofile', params);
      });
  };
  var sigSize = q('#tp-sig-size', holder);
  if (sigSize) sigSize.onchange = async function () {
    var cm = parseFloat(sigSize.value) || CT_SIG_SIZE_DEFAULT;
    var prev = q('#tp-sig-prev', holder);
    if (prev) { prev.style.width = cm + 'cm'; prev.style.maxHeight = ctSigHeightCm(cm) * 3 + 'cm'; }
    try {
      await saveSigSizeCm(cm);
      showToast('Signature prints ' + ctSigLabel(cm).toLowerCase() + ' (' + cm + ' cm wide) from now on.');
    } catch (e) {
      showToast('Could not save the size: ' + (e && e.message || e), 'error');
    }
  };
}
