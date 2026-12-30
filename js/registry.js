/* Smart School — screen registry. Each file in js/screens/ calls screen() to
   register itself, so modules stay independent and never touch a shared file. */

var SCREENS = {};

/* key: route id. def: { title, render(holder, params), group } */
function screen(key, def) { SCREENS[key] = def; }

/* HTML file mapping for top-level navigation */
var HTML_FILES = {
  'dashboard': 'index.html',
  'myclasses': 'index.html',
  'tasks': 'index.html',
  'notices': 'index.html',
  'classhub': 'index.html',
  'students': 'students.html',
  'profile': 'students.html',
  'attendance': 'students.html',
  'dailysubmission': 'students.html',
  'cwhwreport': 'students.html',
  'studentcwhwreport': 'students.html',
  'whatsappparent': 'students.html',
  'cwhw': 'students.html',
  'classsession': 'students.html',
  'classes': 'academics.html',
  'subjects': 'academics.html',
  'chapters': 'academics.html',
  'syllabus': 'academics.html',
  'calendar': 'academics.html',
  'chaptertest': 'academics.html',
  'chapterhub': 'academics.html',
  'chapterperf': 'academics.html',
  'lessonplans': 'academics.html',
  'mymaterials': 'academics.html',
  'planedit': 'academics.html',
  'routine': 'routine.html',
  'schoolroutine': 'routine.html',
  'routineedit': 'routine.html',
  'exams': 'exams.html',
  'examroutine': 'exams.html',
  'seatplan': 'exams.html',
  'examrooms': 'exams.html',
  'admitcard': 'exams.html',
  'duty': 'exams.html',
  'freeteachers': 'routine.html',
  'examcopies': 'exams.html',
  'questionpaper': 'exams.html',
  'marks': 'exams.html',
  'results': 'exams.html',
  'roomreports': 'exams.html',
  'supersearch': 'exams.html',
  'scrutiny': 'exams.html',
  'quiz': 'exams.html',
  'leaderboard': 'exams.html',
  'studentreport': 'exams.html',
  'classreport': 'exams.html',
  'fullclassreport': 'exams.html',
  'ctr': 'exams.html',
  'ledger': 'finance.html',
  'budget': 'finance.html',
  'manual': 'tools.html',
  'spinwheel': 'tools.html',
  'teachers': 'tools.html',
  'teacherprofile': 'tools.html',
  'activities': 'tools.html',
  'materials': 'tools.html',
  'settings': 'tools.html'
};

/* Grouped navigation. Each item's key must match a registered screen.
   A group with no registered screens is hidden automatically. */
var NAV_GROUPS = [
  { label: 'Today', items: [
    ['dashboard', 'Dashboard'], ['myclasses', 'My Classes'], ['tasks', 'Daily tasks'], ['notices', 'Notice board'] ] },
  { label: 'School & Tasks', items: [
    ['students', 'Roster'], ['profile', 'Student profile'], ['attendance', 'Attendance'], ['dailysubmission', 'Daily CW/HW'], ['cwhwreport', 'CW/HW Report'], ['studentcwhwreport', 'Student CW/HW'], ['whatsappparent', 'WhatsApp Parent'], ['cwhw', 'CW / HW assignments'], ['classsession', 'Rate class'] ] },
  { label: 'Lesson Plan', items: [
    ['lessonplans', 'Lesson plans'], ['syllabus', 'Syllabus'], ['chapters', 'Chapters'], ['calendar', 'Academic Calendar'], ['mymaterials', 'My materials'] ] },
  { label: 'Academics', items: [
    ['classes', 'Classes & sections'], ['subjects', 'Subjects'], ['chapters', 'Chapters'], ['syllabus', 'Syllabus'],
    ['chaptertest', 'Chapter test'],
    ['chapterhub', 'Chapter Hub'], ['chapterperf', 'Chapter Performance'],
    ['lessonplans', 'Lesson plans'], ['mymaterials', 'My materials'], ['routine', 'My Routine'], ['schoolroutine', 'School Routine'],
    ['routineedit', 'Edit Routine'] ] },
  { label: 'Exam Manager', items: [
    ['exams', 'Exam manager'], ['examroutine', 'Exam routine'], ['seatplan', 'Seat planner'], ['examrooms', 'Exam rooms'],
    ['admitcard', 'Admit cards'], ['duty', 'Invigilator duty'], ['freeteachers', 'Free Teachers'], ['examcopies', 'Exam copies'],
    ['questionpaper', 'Question paper'], ['marks', 'Marks entry'], ['results', 'Results'],
    ['roomreports', 'Room reports'], ['supersearch', 'Super search'], ['scrutiny', 'Scrutiny roster'] ] },
  { label: 'MCQ & Leaderboard', items: [
    ['quiz', 'Quizzes'], ['leaderboard', 'Leaderboard'], ['questionbank', 'Question bank', 'https://mathzenqb.netlify.app'] ] },
  { label: 'Reports', items: [
    ['studentreport', 'Student report'], ['classreport', 'Class report'], ['fullclassreport', 'Full Class Report'], ['chapterperf', 'Chapter performance'],
    ['ctr', 'Class Teacher Report'] ] },
  { label: 'Finance', items: [ ['ledger', 'Ledger'], ['budget', 'Budgets'] ] },
  { label: 'Tools & Admin', items: [
    ['manual', 'Manual'], ['spinwheel', 'Spin Wheel'], ['teacherprofile', 'My Profile'], ['teachers', 'Teachers'], ['activities', 'School activities'],
    ['materials', 'Materials'], ['settings', 'Settings'] ] }
];
