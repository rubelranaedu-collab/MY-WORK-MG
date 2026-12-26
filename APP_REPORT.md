# Smart School Web App — Complete Feature Report
**Build:** school-2.26.0 | **Platform:** Supabase + HTML/JS | **User:** Rubel Rana (Teacher)

---

## 1. TODAY (index.html)

The home page. Opens every morning to show what's happening right now.

### 1.1 Dashboard
- **Greeting banner** — "Good morning/afternoon/evening" with date, time, and period count
- **Off-day banner** — Shows automatically on Friday/Saturday or school holidays
- **Now card** — The single most important thing: what class is happening right now, how much time is left, quick buttons for attendance and lesson plan. If between periods, shows what's next and when.
- **Stats row** — 6 live tiles: My Classes, My Students, Periods Today, Open Tasks (red if overdue), Exams This Week, Plans This Week
- **My day timeline** — Every period listed chronologically. Each row shows: time, class name, subject, period number, status chip (Now/Next/Done/Missed), and action buttons:
  - Attendance — open attendance for that class
  - CW/HW — open daily submission table
  - Rate class — rate how the period went (1-4 scale)
  - **Missed** — mark the whole class as missed (no class taken), with reason dropdown
  - Move class — change the period in the routine
  - Lesson plan box — shows today's topic/CW/HW if planned, or "+ Add plan" button
- **Notice board + Upcoming work** — Side-by-side cards showing latest notices and open tasks + exams in next 21 days
- **Quick links** — 8 buttons: Attendance, Marks entry, Lesson plans, CW/HW, My students, Results, Free teachers, Manual
- **My profile button** — Jump to teacher profile page

### 1.2 My Classes
- Grid of class cards for every class the teacher teaches
- Each card shows: class name, student count, chapter progress bar, current chapter, today's periods, today's lesson plan topic
- Quick action buttons per card: Attendance, CW/HW, Rate class, Class note, Lesson plan, Chapters, Students
- Toggle to show all school classes (not just mine)

### 1.3 Daily Tasks
- To-do list with three types: Task, Note, Weekly
- Date picker to view any day
- Tabs: All / Tasks / Notes / Weekly
- Checkbox to mark done, edit, delete
- Weekly panel shows the whole week's to-dos at a glance
- Overdue items shown in red

### 1.4 Notice Board
- Post notices with title, date, and detail
- Pin-to-top feature (sets date to today)
- Archive old notices (collapsible section)
- Live notices shown on dashboard automatically

---

## 2. SCHOOL & TASKS (students.html)

Everything about students and daily class operations.

### 2.1 Roster
- Full student list for the school
- Filter by class, search by name
- Add new student (name, roll, gender, class, section, parent phone, photo)
- Edit student details
- Archive student (moves to Students_Archive, not deleted)
- Promote student (C/D promotion only)
- Student count per class shown

### 2.2 Student Profile
- Comprehensive single-student view
- Photo (or initials placeholder), name, class, section, roll, gender, parent phone
- **Observations tab** — Dated notes about the student (add/edit/delete)
- **Attendance tab** — Attendance history with present/absent/late counts and SVG chart
- **CW/HW tab** — Individual CW/HW history with exam scores and missed homework count
- **Exam Results tab** — All exam marks with percentage, grade, GPA
- **Conduct tab** — Behavior records: issues, steps taken, support provided
- **Tuition/Ledger tab** — Payment history for that student
- Print-friendly layout

### 2.3 Attendance
- One-tap attendance per student (tap row to cycle: Present → Absent → Late)
- Date picker, class selector
- "All present" button to reset everyone to present
- Summary chips: Present count, Absent count, Late count
- Save button writes all records at once
- Filter by class and date

### 2.4 Daily CW/HW (Daily Submission)
- **The main daily entry table** — one row per student
- Columns: Student, Lesson topic (text), Response level (1-4 dropdown), **CW task (text input)**, **HW task (text input)**, Performance (1-4 dropdown), Test score/total, Observation (text)
- Date picker, class selector, subject selector
- Header shows class name, subject, date, student count
- Save all button writes all rows at once
- WhatsApp to parents button

### 2.5 CW/HW Report
- View past daily CW/HW submissions
- Filter by class, subject, date range
- Grouped by class and date
- Summary statistics: total entries, CW done rate, HW done rate
- Print button

### 2.6 Student CW/HW
- Individual student CW/HW history report
- Filter by class and student
- Shows: exam scores, missed homework count, CW/HW timeline
- Color-coded: green for done, red for missed

### 2.7 WhatsApp Parent
- Send academic updates to parents via WhatsApp
- Select class and subject
- For each student: shows latest exam score and missed HW count
- Generates WhatsApp message link with pre-filled text
- One-click send per student

### 2.8 CW/HW Assignments
- Create and manage CW/HW assignment entries
- List view: type (CW/HW chip), class, subject, title, given date, submit date, marks, done count
- Filter by class (teacher's classes only)
- "+ New CW/HW" button opens form: class, subject, type, title, given date, submit date, total marks
- Open entry to see per-student status (done/pending/late)
- Delete entry and all its student statuses

### 2.9 Rate Class (Class Session)
- Rate how a class period went
- Fields: class, date, subject, period, lesson delivered (textarea), response level (1-4), CW level (1-4), HW level (1-4), overall performance (1-4), observation
- Save session rating
- Past sessions history table below the form

---

## 3. ACADEMICS (academics.html)

Master data and curriculum management.

### 3.1 Classes & Sections
- CRUD for classes
- Fields: name (EIGHT, NINE, TEN), section (Discoverer, Prime, etc.), class teacher, display order
- Student count shown per class
- Active/Inactive status

### 3.2 Subjects
- CRUD for subjects per class
- Fields: name, short code, teacher, MCQ full marks, CQ full marks, Practical full marks
- Filter by class

### 3.3 Chapters
- Track chapter progress per class and subject
- Fields: title, subject, status (planned/ongoing/done), start date, end date, order
- Progress bar showing done/total chapters
- Filter by class and subject

### 3.4 Chapter Hub
- All chapter data in one view
- Class and subject filters
- Chapter list with status, dates, progress
- Summary: total chapters, completed, in progress, planned
- Print-friendly

### 3.5 Chapter Performance
- Analyze student performance per chapter
- Shows average marks percentage and success rate per chapter
- Curriculum completion progress bar
- Per-chapter table with status, start/end dates
- Subject-level exam coverage detail
- Printable

### 3.6 Lesson Plans
- Daily lesson planning per period
- Fields: date, class, subject, period, topic, CW, HW, notes, done checkbox
- Calendar view or list view
- Print range feature (select date range, print all plans)
- Filter by class, subject, date range

### 3.7 My Routine
- The teacher's own weekly timetable
- Shows all periods assigned to this teacher
- Day-by-day view with period times
- Class, subject, room for each slot

### 3.8 School Routine
- The full school weekly timetable
- All classes, all teachers
- Grid view: days x periods
- Filter by class or teacher

### 3.9 Edit Routine
- Add/edit/delete routine slots
- Fields: day, period, class, section, subject, teacher, room
- Period times configurable in Settings
- Drag or form-based editing

---

## 4. EXAM MANAGER (exams.html)

Full exam lifecycle management.

### 4.1 Exam Manager
- Create/edit/delete exams
- Fields: name, date, term, class (or whole school), status (upcoming/ongoing/done)
- Define subjects per exam with MCQ/CQ/Practical full marks
- Quick links to: marks entry, results, seat plan, admit cards, duty, question paper

### 4.2 Exam Routine
- Exam timetable grid (date x period)
- Add/edit exam papers
- Auto-suggest routine: one paper per subject on consecutive working days, Fridays skipped
- Printable routine sheet and student notice

### 4.3 Seat Planner
- Visual desk grid (rows A-Z, columns 1-N)
- Drag-and-drop or tap-to-place students
- Auto-arrange by roll number
- Room management: add rooms, copy layouts between rooms
- Grid size configuration
- Save/reset
- Printable: desk tags, seat map, room list
- Only works for major exam types (CT-1, CT-2, Half Yearly, Annual, Model Test)

### 4.4 Admit Cards
- One admit card per student
- Shows: name, class, roll, seat number, room, exam date, subjects
- Filter by exam and class
- Printable grid (multiple cards per page)

### 4.5 Invigilator Duty
- Assign teachers to rooms for exam periods
- CRUD for duty rows: date, period, room, teacher, note
- Quick teacher reassign from table dropdown
- Printable duty chart

### 4.6 Free Teachers
- Shows which teachers have no class at a given day + period
- Headline: free count vs busy count with teacher chips
- Whole-day free teacher list
- Availability grid: teacher x period
- "My free periods" card for the current teacher
- Copy free names button
- Link to invigilator duty

### 4.7 Exam Copies
- Calculate answer scripts needed per subject
- Based on: seated students, absent count, spare percentage
- Room envelope totals
- Printable envelope slips and copies order sheet

### 4.8 Question Paper
- Compose printable question paper from question bank
- Filter questions by class/subject/chapter/type
- Tick questions to include
- Paper title and instructions
- Preview and print with marks allocation

### 4.9 Marks Entry
- Grid-based marks entry per student per exam subject
- Columns: MCQ, CQ, Practical (with sub-parts), Total, Percentage, Grade
- Live calculation as you type
- Keyboard navigation (Tab/Enter to move between cells)
- Student filter
- Batch helpers: Fill zero, Mark absent
- Save all button

### 4.10 Results
- Ranked results table for an exam
- Columns: rank, name, roll, each subject (marks, %, grade), total %, GPA, overall grade, pass/fail
- Filter by class, section, pass/fail
- Sortable columns
- Printable

### 4.11 Room Reports
- Chief examiner view
- One card per room: seated students, invigilator assignment, copies expected
- Filter by exam, date, period
- Missing invigilator alerts
- Printable all-room report with exam summary

### 4.12 Super Search
- One search box finds everything about one exam
- Results: students (with seat/room/marks), subjects (with marks entry status), rooms, duty rows, individual marks rows
- Printable results

### 4.13 Scrutiny Roster
- After-results re-check register
- CRUD for scrutiny requests: date, exam, student, subject, status (pending/done/filed), note
- Filter by exam, class, status, month
- Printable roster with signature lines

---

## 5. MCQ & LEADERBOARD (exams.html)

### 5.1 Quizzes
- Quick MCQ quiz management
- Two tabs:
  - **Quizzes** — List with CRUD, per-student scores editor (correct/wrong/score fields), batch fill helpers ("Score = correct" and "Score = correct - 1/4 x wrong")
  - **Leaderboard** — Ranked by total score across quizzes with gold/silver/bronze chips

### 5.2 Leaderboard
- Official ranking board
- Two data sources: quiz scores OR exam MCQ part
- Filters: class, section, subject, tournament, phase (month), top N
- Live ticker cycling recent updates
- Gold/silver/bronze ranking chips
- Public link generation
- CSV export
- Printable board
- Auto-refresh in public mode

### 5.3 Question Bank
- External link to mathzenqb.netlify.app
- CRUD for MCQ/SQ/CQ questions
- Filters: class, subject, chapter, type, difficulty
- Fields: question body, options A-D, answer, explanation
- Feeds Question Paper and Quiz screens

---

## 6. REPORTS (exams.html)

### 6.1 Student Report
- Printable report card for one student across all exams
- Subject x exam marks grid
- Per-exam percentage, GPA, grade, pass/fail status
- Attendance and CW/HW chips
- School logo and header

### 6.2 Class Report
- Exam ranking table for a whole class
- Class average, pass/fail counts
- 1-4 scale performance chart (Academic/Attendance/CW-HW as SVG bars)
- Printable

### 6.3 Full Class Report
- Comprehensive class summary
- Sections: class overview, attendance, CW/HW completion, class session ratings, CTR weekly scores, individual student summaries
- Printable as PDF

### 6.4 Chapter Performance
- (Also in Academics menu)
- Chapter completion vs assessed subjects
- Curriculum completion progress bar
- Per-chapter table with status, start/end dates
- Subject-level exam coverage detail
- Printable

### 6.5 Class Teacher Report (CTR)
- Week-by-week criteria scoring on 1-4 scale
- Criteria: Attendance, Punctuality, Discipline, Academic, Homework, Behaviour
- Editable: add/edit/delete weeks
- Average footer row
- Printable

---

## 7. FINANCE (finance.html)

### 7.1 Ledger
- Monthly cash book
- Income/expense entries: date, kind (income/expense), category, party, amount, method (cash/bank), note
- Filter by month and kind
- Stat tiles: total income, total expense, balance
- Add/edit/delete entries

### 7.2 Budgets
- Per-month category budgets vs actual spend from ledger
- Shows: planned amount, actual spend, variance
- Progress bars showing spend vs budget
- Filter by month
- Add/edit/delete budget categories

---

## 8. TOOLS & ADMIN (tools.html)

### 8.1 Manual
- Searchable guide built from the menu registry
- Each entry shows: screen name, title, description, buttons/features, keywords
- Clicking an entry opens that screen
- Powers the header search box

### 8.2 Spin Wheel
- Random student picker with animated canvas wheel
- Class/section/mode filters (all students or absent today)
- Drag-and-drop visual wheel with colored slices
- Spin animation with easing
- Remove picked students from wheel
- Recent picks list
- Reset wheel

### 8.3 My Profile (Teacher Profile)
- Teacher's own profile page
- Photo (or initials placeholder), name, designation, subject
- Contact: email, phone, status, teacher ID
- Stats row: Classes, Students, Days/week, Periods/week, Exams (30d), Subjects
- Classes I teach: card per class with student count, subjects, periods/week
- Upcoming exams list
- Recent activities
- Print profile button (for ID card generation)

### 8.4 Teachers
- CRUD for teacher records
- Fields: name, subject, phone, email, designation, status (Active/Inactive)
- Sort by name

### 8.5 School Activities
- CRUD for school events/activities
- Fields: date, title, detail, class link, type
- Filter by date range and class
- Shows conduct records too

### 8.6 Materials
- CRUD for teaching resources
- Fields: title, class, subject, type (link/PDF/video/doc), URL/file, notes
- Filter by class and subject

### 8.7 Settings
- **Who am I?** — Teacher picker dropdown (sets which teacher "I" am)
- **School profile** — School name, grade rule (A+/A/B/C/D/F thresholds)
- **School logo** — Upload/change logo image
- **Period times** — Configure start/end times for each period (1-10)
- **Supabase connection** — URL and key fields, Connect button
- **Mode** — Local only / Cloud / Auto
- **Backup** — Download all data as JSON, restore from JSON
- **Push to cloud** — Send local data to Supabase
- **Setup checklist** — Shows what's configured and what's missing

---

## DATA TABLES (Supabase)

The app uses these 30 tables:
schools, teachers, classes, subjects, students, chapters, routine, lesson_plans, exams, exam_subjects, marks, quizzes, quiz_scores, questions, seat_plans, duty_roster, attendance, cwhw, cwhw_status, daily_cwhw, tasks, activities, ctr, ledger, budgets, materials, settings, exam_schedules, scrutiny, conduct_records, class_sessions, holidays

---

## KEY FEATURES SUMMARY

| Feature | What it does |
|---------|-------------|
| Multi-file architecture | 7 separate HTML files, cross-file navigation via hash routing |
| Teacher-centric | Every screen filters to "my" data by default |
| 1-4 scale | Response, CW, HW, Performance all use 1-4 rating |
| Offline-first | LocalStorage fallback when Supabase unavailable |
| Print-ready | Most reports and cards have print-optimized CSS |
| WhatsApp integration | Parent notifications with exam scores and HW status |
| Missed class tracking | One-click mark class as missed with reason |
| Off-day detection | Auto-detects Friday/Saturday and holidays |
| Global search | Header search box finds any student, class, or menu item |
| Build stamp | school-2.26.0 shown in footer for version tracking |
