# Smart School (Supabase edition)

A complete school app in plain HTML. No Google Apps Script, no build tools.

## Open it

Double-click `index.html`. It opens in your browser and works immediately
in **Local mode** — everything is saved inside this browser.

## Use it in order

The menu across the top drops down in groups:
**Today · Students · Academics · Exam Manager · MCQ & Leaderboard · Reports · Finance · Tools & Admin**.

1. **Tools & Admin → Settings** — type your school name, pick the grading rule.
2. **Academics → Classes & sections** — add each class ("Class 8 · Prime").
3. **Academics → Subjects** — add subjects with MCQ/CQ/Practical full marks.
4. **Academics → My Routine / Edit Routine** — build the weekly day × period grid.
   The **Dashboard** then shows today's classes and which one is happening now.
5. **Academics → Chapters** — add chapters and track **start / end date** + status.
6. **Students → Roster** — add students; open a **Student profile** for the all-in-one view.
7. **Academics → Lesson plans** — plan each day; it shows on **Today → Dashboard** and **My Classes**.
8. **Today → Daily tasks** — log what you did each day + to-dos.
9. **Students → Attendance** and **CW / HW** — mark daily attendance and classwork/homework.
10. **Exam Manager → Exam routine** — which subject is examined on which day, period and room.
11. **Exam Manager → Seat planner** — drag students onto the desks (or tap a student, then tap a desk).
12. **Exam Manager → Admit cards · Invigilator duty · Exam copies · All Room Reports**.
13. **Exam Manager → Marks entry** → **Results** — ranking, GPA, printable report cards.
    **Super search** finds a student, subject, room or duty row inside one exam.
    **Scrutiny roster** tracks answer-script re-check requests.
14. **Exam Manager → Question paper** and **MCQ & Leaderboard → Quizzes · Question bank**.
15. **MCQ & Leaderboard → Leaderboard** — filter by class/section/subject/tournament,
    **Copy public link** for the staff-room screen, **Export All / Export Top 10** as CSV.
    **Tools & Admin → Spin Wheel** picks a student at random.
16. **Reports → Student report · Class report · Chapter performance · Class Teacher Report**.
17. **Finance → Ledger · Budgets** — track income/expenses and budgets.

## Move data to the cloud (Supabase, free)

1. Create a free project at https://supabase.com
2. Open **SQL Editor**, paste the whole `supabase-schema.sql`, press **Run**.
3. Open **Project Settings → API**, copy the **Project URL** and the **anon public** key.
4. In the app: **Settings** → paste both → **Connect**.
5. If you already typed data in Local mode: **Settings → Send local data to Supabase**.

The green/orange chip at the top-right always tells you where your data lives:
**Cloud** = Supabase (visible from any device), **Local** = only this browser.

## Backup

**Settings → Download backup file** saves one JSON with everything.
**Restore from backup** puts it back (works in Local or Cloud mode).

## Deploy on Netlify (when you want a real web address)

Drag this whole folder onto https://app.netlify.com/drop — done.
Open the given URL from any device. (Do this only after connecting Supabase,
otherwise each browser keeps its own separate copy of the data.)
