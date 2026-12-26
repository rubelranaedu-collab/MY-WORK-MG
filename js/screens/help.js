/* js/screens/help.js — Smart School — the teacher's Manual + the header
   global search index.

   Two exports for the integrator:
   - screen('manual', ...)  searchable, always-fresh guide built at runtime
     from NAV_GROUPS + SCREENS (js/registry.js), so adding or moving a screen
     updates the manual by itself — no screen list is ever hardcoded here.
   - async globalSearch(term) -> [{label, sub, route, params}] used by the
     top-bar search box; searches manual entries first, then real data.

   Pattern follows js/screens/overview.js: ES5 style, holder.innerHTML then
   bind only to nodes inside holder (never #screen or document).
   Own top-level names are prefixed with `hp` so they never collide with the
   other screen modules. Styles live in css/help.css under .help-wrap. */

screen('manual', { title: 'Manual', render: renderManual });

/* One entry per screen key. `what` is the plain-English purpose, `does` lists
   the REAL buttons / filters / tabs pulled from each file in js/screens/,
   `keywords` are words a teacher might type to find that option. */
var MANUAL_INFO = {
  dashboard: {
    what: 'See today at a glance: your periods, exams and open tasks',
    does: ['My classes today with Now / Next tags',
      'Stat tiles: my classes, my periods today, students, exams',
      'Upcoming exams list', 'Open tasks list',
      '“+ Task” and “Enter marks” shortcuts', '“Open school routine” link'],
    keywords: ['today', 'home', 'start', 'now', 'period', 'overview', 'dashboard', 'next class']
  },
  myclasses: {
    what: 'Your own classes with chapter progress and today’s plan',
    does: ['Class tiles with student counts',
      'Chapter progress bars and “Now:” chapter chip',
      'Your periods today per class',
      'Lesson plan / Chapters / Students shortcut buttons',
      '“Show all school classes” link'],
    keywords: ['my class', 'mine', 'progress', 'chapter', 'today', 'which class', 'students count']
  },
  tasks: {
    what: 'Daily to-do list and work log of what you did',
    does: ['+ Add (Task / Note / Weekly)', 'Date picker',
      'Tabs: All / Tasks / Notes / Weekly', 'Tick done checkbox',
      'Edit / Delete', 'Weekly to-do panel for the whole week'],
    keywords: ['todo', 'to-do', 'task', 'note', 'weekly', 'checklist', 'work log', 'reminder', 'what i did']
  },
  students: {
    what: 'Find, add and edit students on the roster',
    does: ['+ Add student (name, roll, class, gender, guardian phone, religion, birth date, photo)',
      '+ Add class — create a class or section that is missing, right here',
      'My classes — tick the sections you take; untick one you no longer hold',
      'Search name box', 'Class filter dropdown', 'Show filter (Active / Inactive / Left / Removed)',
      'Profile / Edit / Status buttons', 'Per-class student count chips'],
    keywords: ['student entry', 'add student', 'new student', 'admission', 'roster', 'roll', 'name', 'guardian phone', 'list of students', 'edit student', 'archive', 'inactive', 'left school', 'status', 'photo', 'add class', 'section missing', 'not my class']
  },
  profile: {
    what: 'Everything about one student on one page',
    does: ['Student chooser dropdown', 'Edit profile button', 'Status button (Active / Inactive / Left / Removed)',
      'Attendance summary (present / absent / late / rate)',
      'CW/HW record with marks', 'Exam results per exam with grades',
      'Tuition / ledger lines against the student'],
    keywords: ['student profile', 'student summary', 'record', 'result', 'marks', 'attendance', 'tuition', 'guardian', 'single student', 'percentage']
  },
  attendance: {
    what: 'Mark who came to class each day',
    does: ['Date picker', 'Class filter (your classes first)',
      'Present / Absent / Late radio per student',
      'Save attendance button', 'Absent / late count chips'],
    keywords: ['absent', 'present', 'late', 'missing', 'mark attendance', 'who came', 'register', 'leave']
  },
  cwhw: {
    what: 'Give classwork and homework and mark who did it',
    does: ['+ New CW/HW (class, subject, CW/HW type, title, dates, total marks)',
      'Open / Delete entry', 'Per-student status: done / pending / late',
      'Marks box per student', 'Save', 'Back to list'],
    keywords: ['homework', 'classwork', 'cw', 'hw', 'assignment', 'submission', 'copy', 'marked', 'pending']
  },
  classes: {
    what: 'Create classes and sections, assign class teachers',
    does: ['+ Add class (name, section, class teacher, display order)',
      'Student count per class', 'Edit / Delete', 'Class stat tiles'],
    keywords: ['add class', 'section', 'class teacher', 'play group', 'manage classes', 'new section', 'school setup']
  },
  subjects: {
    what: 'Subjects per class with full marks and teacher',
    does: ['+ Add subject (name, short code, class, teacher, MCQ / CQ / Practical full marks)',
      'Class filter', 'Edit / Delete'],
    keywords: ['subject', 'add subject', 'paper', 'full marks', 'mcq full', 'cq full', 'practical', 'short code', 'syllabus subject']
  },
  chapters: {
    what: 'Track syllabus chapters: planned, ongoing, done',
    does: ['+ Add chapter (class, subject, title, order, start / end date)',
      'Class + Subject filters', 'Progress bar and done / ongoing / planned chips',
      'Mark Ongoing / Done one-click button', 'Edit / Delete'],
    keywords: ['chapter', 'syllabus', 'progress', 'completion', 'ongoing', 'done', 'topic list', 'start date']
  },
  chaptertest: {
    what: 'Chapter tests (CA): make the test, enter the marks once, print the marksheet',
    does: ['+ New chapter test (name, date, class and section, subject, chapter, full marks, pass %)',
      'Full marks typed once for the whole test, and remembered for that subject next time',
      'One score box per student under “Marks / N” — no total to retype',
      'Tick Absent for a student who missed it; an empty box means “not marked yet”',
      'Scores above the full mark are refused with the names listed in red',
      'Every test of a class in one list: date, full marks, how many entered, average %, pass %, highest',
      'Open a saved test any time to change or add scores — a save never wipes what is already stored',
      'Print marksheet: school crest and name, class / section / subject / chapter, exam date, full marks, pass mark, SL / ID / Name / Obtained Mark / Percentage / Remarks and a summary line — all in 12pt or bigger',
      'Export PNG: the same sheet as a high-quality 300 dpi picture, ready for a parents’ group',
      'A failed or absent student keeps a black name — only his mark, percentage and remark print in red',
      'Marksheet options: grade letter in Remarks or only “Pass” / “Fail”, print the Remarks column or leave it out, add your digital signature or leave a blank line, and pick how wide the signature prints',
      'Your uploaded signature prints above “Subject Teacher” at the bottom left — upload it and resize it under Tools & Admin → My Profile',
      'The school name always stays on one line beside the crest — the letters shrink to fit instead of wrapping or covering the logo',
      'Students who left the school or are inactive are not counted and not printed; a student with no mark entered simply stays off the sheet',
      'Grading: anything below the test’s pass % is F — no grade sits under the pass line',
      'The same scores feed the Daily CW/HW screen, the student profile, Chapter Performance and the WhatsApp message'],
    keywords: ['chapter test', 'ca', 'class test', 'ct', 'test marks', 'test entry', 'full mark', 'marksheet', 'test record', 'unit test', 'assessment', 'remark', 'remarks column', 'grade in remark', 'grading', 'pass mark', 'png', 'export png', 'signature', 'digital sign', 'signature size', 'resize signature', 'school name overlap', 'logo overlap']
  },
  teacherprofile: {
    what: 'Your teacher profile: classes, periods, exams — and your signature',
    does: ['Classes I teach, students, periods per week, upcoming exams, recent activities',
      'Upload or remove your signature picture — it prints above “Subject Teacher” on chapter-test marksheets',
      'Pick the printed signature size (Small 2.5 cm to Extra large 6 cm) with a live preview — the same size is offered in Marksheet options',
      'Print profile button'],
    keywords: ['my profile', 'teacher profile', 'signature', 'sign', 'digital signature', 'id card', 'my classes count', 'signature size', 'resize signature']
  },
  lessonplans: {
    what: 'Plan each day’s lesson per period',
    does: ['+ Add lesson plan (date, class, subject, chapter, period, topic, notes)',
      'Date + Class filters', 'Today’s plan from the routine shown above',
      'Done checkbox', 'Edit / Delete'],
    keywords: ['lesson plan', 'daily plan', 'class plan', 'objective', 'topic', 'what to teach', 'period plan']
  },
  routine: {
    what: 'Your own weekly timetable — the periods you take',
    does: ['Today’s run sheet with Now / Next', 'My week grid (days × periods)',
      '“Where I teach” table with Routine / Chapters / Students buttons',
      'Print button', 'School routine and Edit routine buttons',
      '“I am” picker when the app does not know you yet'],
    keywords: ['my routine', 'my timetable', 'today class', 'my period', 'schedule', 'when is my class', 'personal routine', 'print routine']
  },
  schoolroutine: {
    what: 'Weekly grid for any class in the school',
    does: ['Class picker (your classes marked “· mine” and on top)',
      'Weekly grid with subject / teacher / time cells',
      'Summary chips for subjects that have no period yet',
      'Print', 'My Routine and Edit routine buttons', 'Tap a cell to jump into editing'],
    keywords: ['school routine', 'timetable', 'grid', 'other class', 'class routine', 'which teacher', 'period grid', 'print routine']
  },
  routineedit: {
    what: 'Fill and change the routine grid cell by cell',
    does: ['Tap a grid cell, then the edit panel (day, period 1–12, subject, teacher, start / end time)',
      'Save cell / Clear cell', 'Bulk tools: Copy a day',
      'Auto-fill times from a first start time', 'Clear class routine (reset)',
      'Quick add list with Edit / Delete per period'],
    keywords: ['edit routine', 'change timetable', 'set period', 'add period', 'copy day', 'auto fill time', 'bulk', 'remove period', 'period time']
  },
  exams: {
    what: 'Create exams and define their subjects and full marks',
    does: ['+ New exam (name, date, term, note, class, status)',
      'Subjects editor: MCQ / CQ / Practical full marks + pass mark per subject',
      'One-click jumps: Marks / Results / Seat plan / Admit cards / Duty / Question paper',
      'Edit / Delete', 'Upcoming / Done stat tiles'],
    keywords: ['new exam', 'exam manager', 'create exam', 'test', 'term exam', 'annual', 'pass mark', 'exam date', 'full marks']
  },
  examroutine: {
    what: 'Which paper sits on which day and period of an exam',
    does: ['Exam + Class filters', '+ Add a day',
      'Auto-suggest one paper per subject on working days (Fridays skipped)',
      'Tabs: Timetable grid / List', 'Tap a cell to add or edit a paper',
      'Print routine sheet', 'Student notice printout'],
    keywords: ['exam routine', 'exam schedule', 'which day', 'exam date table', 'suggestion', 'notice', 'time table', 'student notice']
  },
  seatplan: {
    what: 'Seat students on exam desks, room by room',
    does: ['+ New room', 'Drag a student onto a desk, or tap student then desk',
      'Auto-arrange by roll', 'Search by name or roll',
      'Save seating / Reset to saved', 'Rows × Columns grid setup and Update grid',
      'Add desks to fit / Copy layout to another room',
      'Print: Desk tags / Seat map / Room list'],
    keywords: ['seat', 'seating', 'seat plan', 'desk', 'room', 'arrange students', 'exam seat', 'seat number', 'tags', 'seat map']
  },
  admitcard: {
    what: 'Print one admit card per student with seat number',
    does: ['Exam + Class filters', 'Card grid with name, class, roll, seat, date',
      'Print admit cards'],
    keywords: ['admit card', 'hall ticket', 'entry card', 'print card', 'seat number', 'student card']
  },
  duty: {
    what: 'Assign invigilators to rooms for every exam period',
    does: ['+ Add duty (date, period, room, teacher, note)', 'Exam filter',
      'Quick teacher dropdown right in the table', 'Edit / Delete',
      'Print duty chart'],
    keywords: ['invigilator', 'duty', 'duty roster', 'watch', 'supervisor', 'room teacher', 'exam duty', 'duty chart']
  },
  examcopies: {
    what: 'Count answer scripts to order and pack per room',
    does: ['Exam + Class filters', 'Spare % box',
      'Gave-up / absent box per subject', 'Copies needed table',
      'Room envelope totals', 'Print: Envelope slips', 'Print: Copies order sheet'],
    keywords: ['copies', 'answer script', 'envelope', 'order', 'how many copies', 'spare', 'pack', 'question paper count']
  },
  questionpaper: {
    what: 'Compose a printable question paper from the bank',
    does: ['Class / Subject / Chapter / Type filters',
      'Tick the questions to include', 'Select all / Clear',
      'Paper title + instructions boxes', 'Preview & Print'],
    keywords: ['question paper', 'print paper', 'exam paper', 'mcq paper', 'set question', 'question test', 'marks total']
  },
  marks: {
    what: 'Enter obtained marks per student, per exam subject',
    does: ['Exam + Subject filters', 'MCQ / CQ / Practical boxes per student',
      'Live Total, % and Grade while typing', 'Over-full mark warning highlight',
      'Save marks (replaces all for that exam + subject)'],
    keywords: ['marks entry', 'enter marks', 'score', 'obtained', 'percentage', 'mcq marks', 'cq marks', 'grade', 'result entry']
  },
  results: {
    what: 'Ranked results table for an exam',
    does: ['Exam + Class filters', 'Rank by overall percentage',
      'Subject columns with obtained / full and grade chips',
      'GPA and Fail chips', 'Top performer stat tile',
      'Print results', 'Report card buttons per student', 'Marks entry jump'],
    keywords: ['result', 'results', 'percentage', 'gpa', 'grade', 'rank', 'position', 'top', 'fail', 'print result', 'final marks']
  },
  roomreports: {
    what: 'Chief-examiner page for every exam room',
    does: ['Exam + Date + Period filters', 'One card per room with seated students',
      'Assign-invigilator dropdown per room', 'Missing invigilator counter',
      'Copies expected per room', 'Print all rooms with exam summary'],
    keywords: ['room report', 'invigilator', 'room', 'center', 'chief', 'missing', 'seating report', 'duty check']
  },
  supersearch: {
    what: 'One box that finds everything inside one exam',
    does: ['Exam picker', 'Search student name, roll, subject, room or teacher',
      'Result chips: students / subjects / rooms / duty / marks',
      'Search / Clear / Print results'],
    keywords: ['search', 'find', 'super search', 'where is', 'which seat', 'which room', 'look up', 'roll search']
  },
  scrutiny: {
    what: 'Register of after-results re-check requests',
    does: ['+ Add request (date, exam, class, student, subject, status, note)',
      'Exam / Class / Status / Month filters', 'Pending / Done / Filed chips',
      'Edit / Delete', 'Print roster with signature lines'],
    keywords: ['scrutiny', 'recheck', 're-check', 'again check', 'review', 'appeal', 'answer sheet check', 'filed']
  },
  quiz: {
    what: 'Quick MCQ quizzes and per-student quiz scores',
    does: ['+ New quiz (title, date, total MCQ, class, subject)',
      'Scores editor: correct / wrong / score per student',
      'Score = correct and Score = correct − ¼ × wrong fillers',
      'Tabs: Quizzes / Leaderboard', 'Edit / Delete'],
    keywords: ['quiz', 'mcq test', 'short test', 'class test', 'score', 'correct', 'wrong', 'negative marking']
  },
  leaderboard: {
    what: 'Official MCQ ranking board, printable and shareable',
    does: ['Tabs: Quiz scores / Exam MCQ part',
      'Class / Section / Subject / Tournament / Phase (month) / Top 10-25-50 filters',
      'Gold / Silver / Bronze chips and live ticker',
      'Copy public link', 'Export All / Export Top 10 CSV', 'Print board'],
    keywords: ['leaderboard', 'ranking', 'stand', 'gold', 'tournament', 'public link', 'csv', 'top 10', 'position', 'mcq rank']
  },
  questionbank: {
    what: 'Store MCQ / SQ / CQ questions that feed papers and quizzes',
    does: ['+ Add question (class, subject, chapter, type, difficulty, body, options A–D, answer, explanation)',
      'Class / Subject / Chapter / Type filters', 'Text or answer search box',
      'Edit / Delete'],
    keywords: ['question bank', 'add question', 'mcq question', 'question', 'gk', 'board question', 'past question', 'options']
  },
  studentreport: {
    what: 'Printable report card for one student across all exams',
    does: ['Student picker', 'Subject × exam marks grid', 'Per-exam % / GPA / grade / status',
      'Attendance and CW/HW chips', 'Print report card'],
    keywords: ['report card', 'student report', 'gpa', 'percentage', 'print report', 'guardian copy', 'term result']
  },
  classreport: {
    what: 'Exam ranking table for a whole class',
    does: ['Class + Exam pickers', 'Ranked list with % / GPA / grade',
      'Pass / fail stat tiles', 'Print ranking'],
    keywords: ['class report', 'ranking', 'position', 'class result', 'average', 'pass', 'fail', 'print ranking']
  },
  chapterperf: {
    what: 'How each chapter went in its chapter tests',
    does: ['Class + Subject pickers', 'Chapter status table (planned / ongoing / done)',
      'Tests, marks entered, average %, pass %, highest and lowest — read from the chapter tests you saved',
      'A chapter with no test shows a dash instead of a fake 0%',
      'Open button jumps straight to that class and subject on the Chapter test screen'],
    keywords: ['chapter performance', 'coverage', 'how chapters did', 'subject average', 'performance', 'test average', 'pass rate']
  },
  ctr: {
    what: 'Class Teacher Report: week-by-week criteria scoring',
    does: ['Class picker', '+ Add week', 'Six criteria scored 1–4: Attendance, Punctuality, Discipline, Academic, Homework, Behaviour',
      'Average footer row', 'Edit / Delete week', 'Print'],
    keywords: ['ctr', 'class teacher report', 'weekly', 'criteria', '1 to 4', 'punctuality', 'discipline', 'behaviour', 'conduct']
  },
  ledger: {
    what: 'Monthly cash book: income, expense, balance',
    does: ['+ Add entry (date, income/expense, category, party, amount, method, note)',
      'Month + Kind filters', 'Income / Expense / Balance stat tiles',
      'Edit / Delete'],
    keywords: ['money', 'cash', 'income', 'expense', 'balance', 'ledger', 'payment', 'fee', 'tuition money', 'spend', 'bKash', 'account']
  },
  budget: {
    what: 'Plan each month’s spend per category and watch variance',
    does: ['+ Add budget (month, category, planned amount)', 'Month filter',
      'Planned vs actual with +/- variance chips', 'Used progress bars',
      'Edit / Delete'],
    keywords: ['budget', 'plan', 'limit', 'monthly spend', 'variance', 'remaining', 'money plan']
  },
  spinwheel: {
    what: 'Randomly pick a student with a spinning wheel',
    does: ['Class + Section pickers', 'Mode: All students / Absent students today',
      'Spin and Again buttons', 'Remove from wheel', 'Reset wheel',
      'Picks list with Clear'],
    keywords: ['spin wheel', 'wheel', 'random', 'pick student', 'select at random', 'lottery', 'ask whom', 'winner']
  },
  teachers: {
    what: 'The staff list: teachers, phones, designations',
    does: ['+ Add teacher (name, subject, phone, email, designation)',
      'Active / Inactive status', 'Edit / Delete'],
    keywords: ['teacher list', 'staff', 'add teacher', 'faculty', 'instructor', 'phone', 'who teaches']
  },
  activities: {
    what: 'Log school events and programmes',
    does: ['+ Add activity (date, title, detail, class)', 'Edit / Delete',
      'Newest first list'],
    keywords: ['activity', 'event', 'programme', 'sports day', 'annual', 'school event', 'certificate']
  },
  materials: {
    what: 'Link, PDF, video and doc resources per class and subject',
    does: ['+ Add material (title, URL, class, subject, kind)',
      'Class + Subject filters', 'Open ↗ link', 'Edit / Delete'],
    keywords: ['material', 'link', 'pdf', 'video', 'resource', 'file', 'syllabus guide', 'notes link']
  },
  settings: {
    what: 'Who you are, school profile, cloud connection, backups',
    does: ['“Who am I?” teacher picker + Save me (drives every My screen)',
      'School name + grade rule — “A+ A A- B C, below 40% is F” is the default; a 33% scale and the national scale are also offered',
      'Connect / Stay local only', 'Download backup / Restore backup',
      'Send my data to the cloud', 'Build and setup checklist'],
    keywords: ['settings', 'profile', 'me', 'who am i', 'cloud', 'supabase', 'backup', 'restore', 'school name', 'grade rule', 'password', 'connect']
  },
  notices: {
    what: 'Post and pin notices that appear on the home page',
    does: ['Post a notice', 'Edit or delete a notice', 'Pin important ones',
      'Shown on the Dashboard'],
    keywords: ['notice', 'announcement', 'post', 'pinned', 'news', 'home page notice', 'school notice']
  },
  freeteachers: {
    what: 'See which teachers have no class in a given slot',
    does: ['Pick a day', 'Pick a period', 'List of free teachers',
      'Useful for assigning invigilator duty'],
    keywords: ['free teacher', 'available', 'no class', 'empty period', 'gap', 'who is free', 'invigilator pool', 'duty assign']
  },
  manual: {
    what: 'This searchable guide: find any option and jump straight to it',
    does: ['Search box (works on names, buttons and words like “print”)',
      'Every menu grouped like the top bar', 'Click a row to open that screen',
      'Shows the app build so it matches the site'],
    keywords: ['manual', 'help', 'guide', 'how do i', 'where is', 'search option', 'tutorial', 'find feature']
  }
};

/* ---------- manual screen ---------- */

/* Shared capital class label, with a safe fallback while clsName() is new. */
function hpClsLabel(c) { return (typeof clsName === 'function') ? clsName(c) : String((c && c.name) || '') + (c && c.section ? ' (' + c.section + ')' : ''); }

function hpInfo(key) { return MANUAL_INFO[key] || null; }

/* one lower-case haystack per row: title + nav label + group + what + does + keywords */
function hpHay(key, navLabel, groupLabel) {
  var title = (typeof SCREENS !== 'undefined' && SCREENS[key]) ? String(SCREENS[key].title || '') : '';
  var info = hpInfo(key);
  var parts = [navLabel, title, groupLabel];
  if (info) {
    parts.push(info.what);
    parts.push((info.does || []).join(' '));
    parts.push((info.keywords || []).join(' '));
  }
  return parts.join(' | ').toLowerCase();
}

function titleDiffers(key, navLabel) {
  return !!(typeof SCREENS !== 'undefined' && SCREENS[key] && SCREENS[key].title &&
    String(SCREENS[key].title).toLowerCase() !== String(navLabel).toLowerCase());
}

function hpRowHtml(key, navLabel, groupLabel) {
  var info = hpInfo(key);
  var hay = hpHay(key, navLabel, groupLabel);
  var h = '<div class="hp-rowwrap" data-hay="' + esc(hay) + '">';
  h += '<button class="hp-row" data-hp-go="' + esc(key) + '">';
  h += '<span class="hp-line1"><span class="hp-name">' + esc(navLabel) + '</span>' +
    (titleDiffers(key, navLabel) ? '<span class="hp-alt">' + esc(SCREENS[key].title) + '</span>' : '') +
    '<span class="hp-tab">' + chip(groupLabel, 'blue') + '</span></span>';
  h += '<span class="hp-what">' + esc(info ? info.what : 'No guide entry written for this screen yet — open it to see what it holds.') + '</span>';
  if (info && info.does && info.does.length) {
    h += '<span class="hp-does">' + info.does.map(function (d) { return chip(d, 'gray'); }).join('') + '</span>';
  }
  h += '<span class="hp-go">Open this screen →</span>';
  h += '</button></div>';
  return h;
}

async function renderManual(holder, params) {
  params = params || {};
  var pre = '';
  if (params.q) {
    pre = String(params.q);
    try { pre = decodeURIComponent(pre); } catch (e) { /* raw term is fine */ }
  }

  var html = '<div class="help-wrap">';
  html += page('Manual', 'Every menu, button and option in this app — type to search, click to jump there');
  html += filterBar(
    '<input type="search" id="hp-search" autocomplete="off" placeholder="Search an option: print, absent, seat, invigilator, percentage…" value="' + esc(pre) + '">' +
    '<button class="btn ghost" id="hp-clear">Clear</button>');
  html += '<div id="hp-results">';

  /* built live from NAV_GROUPS + SCREENS: never stale, never hardcoded */
  var any = false;
  NAV_GROUPS.forEach(function (g) {
    var items = g.items.filter(function (it) { return typeof SCREENS !== 'undefined' && SCREENS[it[0]]; });
    if (!items.length) return;
    any = true;
    html += '<section class="hp-group"><h2 class="hp-gtitle">' + esc(g.label) +
      '<span class="hp-gcount">' + items.length + '</span></h2>';
    items.forEach(function (it) { html += hpRowHtml(it[0], it[1], g.label); });
    html += '</section>';
  });
  if (!any) html += emptyState('No screens are registered yet.');
  html += '</div>';

  html += '<div id="hp-none" style="display:none">' + emptyState('Nothing matches that.') + '</div>';
  html += '<p class="hp-build">Manual matches app build ' + esc(window.APP_BUILD) + '.</p>';
  html += '</div>';
  holder.innerHTML = html;

  qa('[data-hp-go]', holder).forEach(function (btn) {
    btn.onclick = function () { go(btn.dataset.hpGo, {}); };
  });
  var box = q('#hp-search', holder);
  if (box) box.oninput = function () { hpApplyFilter(holder, box.value); };
  var clr = q('#hp-clear', holder);
  if (clr) clr.onclick = function () { box.value = ''; box.focus(); hpApplyFilter(holder, ''); };

  if (pre) hpApplyFilter(holder, pre);
}

function hpApplyFilter(holder, term) {
  var t = String(term || '').trim().toLowerCase();
  var shown = 0;
  qa('.hp-group', holder).forEach(function (grp) {
    var vis = 0;
    qa('.hp-rowwrap', grp).forEach(function (rw) {
      var ok = !t || String(rw.dataset.hay || '').indexOf(t) >= 0;
      rw.style.display = ok ? '' : 'none';
      if (ok) { vis++; shown++; }
    });
    grp.style.display = vis ? '' : 'none';
  });
  var none = q('#hp-none', holder);
  if (none) none.style.display = (t && shown === 0) ? '' : 'none';
}

/* ---------- header global search ---------- */

/* Contract: async globalSearch(term) -> array of at most 25
   { label, sub, route, params } objects. Never throws. */
async function globalSearch(term) {
  try {
    var t = String(term === null || term === undefined ? '' : term).trim().toLowerCase();
    if (t.length < 2) return [];
    var MAX = 25;
    var out = [];
    function push(label, sub, route, params) {
      if (out.length < MAX) out.push({ label: label, sub: sub, route: route, params: params || {} });
    }

    /* (a) manual entries — screens by title / keyword */
    var screenHits = 0;
    NAV_GROUPS.forEach(function (g) {
      g.items.forEach(function (it) {
        var key = it[0];
        if (screenHits >= 6 || out.length >= MAX) return;
        if (!hpInfo(key) && !(typeof SCREENS !== 'undefined' && SCREENS[key])) return;
        if (hpHay(key, it[1], g.label).indexOf(t) < 0) return;
        screenHits++;
        var info = hpInfo(key);
        push('Screen · ' + it[1], g.label + (info ? ' — ' + info.what : ''), key, {});
      });
    });

    var L = await lookups();
    var mineSet = {};
    (await myClassIds()).forEach(function (id) { mineSet[id] = 1; });

    /* (b) classes he teaches first */
    var clsHits = 0;
    mineFirst(L.classes).forEach(function (c) {
      if (clsHits >= 4 || out.length >= MAX) return;
      var name = hpClsLabel(c);
      if (name.toLowerCase().indexOf(t) < 0) return;
      clsHits++;
      if (mineSet[c.id]) push('Class · ' + name, 'You teach this — My Routine', 'routine', {});
      else push('Class · ' + name, 'School Routine', 'schoolroutine', { cls: c.id });
    });

    /* (c) students by name or roll */
    var stuHits = 0;
    L.students.forEach(function (s) {
      if (stuHits >= 8 || out.length >= MAX) return;
      if (s.status === 'archived') return;
      var name = String(s.name || '').toLowerCase();
      var roll = String(s.roll || '').toLowerCase();
      if (name.indexOf(t) < 0 && roll.indexOf(t) < 0) return;
      stuHits++;
      var cls = L.classById[s.class_id] || {};
      push('Student · ' + (s.name || '?'), hpClsLabel(cls) + (s.roll ? ' · Roll ' + s.roll : ''), 'profile', { stu: s.id });
    });

    /* (d) subjects */
    var subHits = 0;
    L.subjects.forEach(function (s) {
      if (subHits >= 3 || out.length >= MAX) return;
      if (String(s.name || '').toLowerCase().indexOf(t) < 0 && String(s.short_code || '').toLowerCase().indexOf(t) < 0) return;
      subHits++;
      var cls = s.class_id ? (L.classById[s.class_id] || {}) : null;
      push('Subject · ' + (s.name || '?'), cls && cls.name ? hpClsLabel(cls) : 'General', 'subjects', {});
    });

    /* (e) teachers */
    var teaHits = 0;
    L.teachers.forEach(function (x) {
      if (teaHits >= 3 || out.length >= MAX) return;
      if (String(x.name || '').toLowerCase().indexOf(t) < 0) return;
      teaHits++;
      push('Teacher · ' + (x.name || '?'), x.designation ? x.designation : (x.subject || 'Staff'), 'teachers', {});
    });

    /* (f) exams */
    var exHits = 0;
    L.exams.forEach(function (e) {
      if (exHits >= 3 || out.length >= MAX) return;
      if (String(e.name || '').toLowerCase().indexOf(t) < 0) return;
      exHits++;
      var cls = L.classById[e.class_id] || {};
      push('Exam · ' + (e.name || '?'), (cls.name ? hpClsLabel(cls) + ' · ' : '') + (e.exam_date || ''), 'results', { exam: e.id });
    });

    return out.slice(0, MAX);
  } catch (err) {
    return [];
  }
}

/* Registered screen keys in this file: manual. Exports: globalSearch(term). */
