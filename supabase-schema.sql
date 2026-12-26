-- Smart School — relational schema (Supabase / Postgres)
-- Apply by pasting into Supabase SQL Editor and Run.
-- Single-teacher trust model: anon key has full access via permissive RLS.
-- Add Supabase Auth before sharing the URL publicly.
--
-- The app works WITHOUT Supabase too (localStorage mode); this schema mirrors
-- the same table/column names so switching to cloud is a drop-in.

create extension if not exists "pgcrypto";

-- ============ CORE ============
create table if not exists schools (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  name text default 'My School',
  grade_rule text default 'STRICT40',
  session text default '',
  phone text default '',
  address text default '',
  logo_url text default ''
);

create table if not exists teachers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  name text not null,
  subject text default '',
  phone text default '',
  email text default '',
  designation text default '',
  status text default 'Active'
);

create table if not exists classes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  name text not null,          -- e.g. "Class 8"
  section text default '',     -- e.g. "Discoverer"
  teacher_id uuid references teachers(id) on delete set null,
  order_no int default 0
);

create table if not exists subjects (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  name text not null,
  short_code text default '',
  class_id uuid references classes(id) on delete set null,
  teacher_id uuid references teachers(id) on delete set null,
  mcq_full numeric default 0,
  cq_full numeric default 0,
  practical_full numeric default 0
);

create table if not exists students (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  name text not null,
  class_id uuid references classes(id) on delete set null,
  roll text default '',
  gender text default '',
  guardian_phone text default '',
  religion text default '',
  birth_date text default '',
  session text default '',          -- academic session/year, e.g. "2025-2026"
  photo text default '',            -- small data URL (about 20 KB), added in Settings
  notes text default '',            -- my important observations about this student
  leave_date text default '',       -- date the student left (if applicable)
  status text default 'active'      -- active | inactive | archived
);

-- ============ ACADEMICS ============
create table if not exists chapters (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  class_id uuid references classes(id) on delete cascade,
  subject_id uuid references subjects(id) on delete cascade,
  title text not null,
  order_no int default 0,
  start_date text default '',     -- chapter tracking: start
  end_date text default '',       -- chapter tracking: end
  status text default 'planned'   -- planned | ongoing | done
);

create table if not exists routine (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  class_id uuid references classes(id) on delete cascade,
  day text not null,              -- Monday..Saturday
  period int not null,
  subject_id uuid references subjects(id) on delete set null,
  teacher_id uuid references teachers(id) on delete set null,
  start_time text default '',
  end_time text default ''
);

create table if not exists lesson_plans (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  date text not null,             -- yyyy-mm-dd
  class_id uuid references classes(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  chapter_id uuid references chapters(id) on delete set null,
  period int default 0,
  topic text default '',
  cw text default '',             -- classwork for this lesson
  hw text default '',             -- homework for this lesson
  done boolean default false,
  notes text default ''
);

create table if not exists class_notes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  date text not null,
  class_id uuid references classes(id) on delete cascade,
  teacher_id uuid references teachers(id) on delete set null,
  note text default ''
);
create index if not exists idx_class_notes_date on class_notes(date);

-- ============ ASSESSMENT ============
create table if not exists exams (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  name text not null,             -- Mid Term, Annual...
  class_id uuid references classes(id) on delete cascade,
  exam_date text default '',
  term text default '',
  status text default 'upcoming', -- upcoming | ongoing | done
  note text default ''
);

create table if not exists exam_subjects (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  exam_id uuid references exams(id) on delete cascade,
  subject_id uuid references subjects(id) on delete cascade,
  mcq_full numeric default 0,
  cq_full numeric default 0,
  practical_full numeric default 0,
  pass_mark numeric default 0
);

create table if not exists marks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  exam_id uuid references exams(id) on delete cascade,
  student_id uuid references students(id) on delete cascade,
  subject_id uuid references subjects(id) on delete cascade,
  part text default 'total',      -- mcq | cq | practical | total
  obtained numeric default 0,
  "full" numeric default 0
);
create index if not exists idx_marks_exam on marks(exam_id);
create index if not exists idx_marks_student on marks(student_id);

create table if not exists quizzes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  title text not null,
  class_id uuid references classes(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  date text default '',
  total_mcq int default 0
);

create table if not exists quiz_scores (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  quiz_id uuid references quizzes(id) on delete cascade,
  student_id uuid references students(id) on delete cascade,
  correct int default 0,
  wrong int default 0,
  score numeric default 0
);

create table if not exists questions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  class_id uuid references classes(id) on delete set null,
  subject_id uuid references subjects(id) on delete set null,
  chapter_id uuid references chapters(id) on delete set null,
  type text default 'mcq',        -- mcq | cq | sq
  difficulty text default '',
  body text default '',
  options jsonb default '[]'::jsonb,
  answer text default '',
  explain text default ''
);

-- exam logistics
create table if not exists seat_plans (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  exam_id uuid references exams(id) on delete cascade,
  class_id uuid references classes(id) on delete cascade,
  room text default '',
  layout jsonb default '[]'::jsonb
);

create table if not exists duty_roster (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  exam_id uuid references exams(id) on delete cascade,
  date text default '',
  period int default 0,
  room text default '',
  teacher_id uuid references teachers(id) on delete set null,
  note text default ''
);

-- which subject is examined on which day/period in which room
create table if not exists exam_schedules (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  exam_id uuid references exams(id) on delete cascade,
  date text default '',              -- yyyy-mm-dd
  period int default 0,
  subject_id uuid references subjects(id) on delete set null,
  room text default '',
  start_time text default '',
  end_time text default '',
  note text default ''
);
create index if not exists idx_exam_sched on exam_schedules(exam_id);

-- re-checking of answer scripts after results
create table if not exists scrutiny (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  exam_id uuid references exams(id) on delete cascade,
  student_id uuid references students(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  date text default '',
  status text default 'pending',     -- pending | done | filed
  note text default ''
);

-- ============ DAILY ============
create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  date text not null,
  student_id uuid references students(id) on delete cascade,
  class_id uuid references classes(id) on delete set null,
  status text default 'present'   -- present | absent | late
);
create index if not exists idx_att_date on attendance(date);

create table if not exists cwhw (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  class_id uuid references classes(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  type text default 'cw',         -- cw | hw
  given_date text default '',
  submit_date text default '',
  title text default '',
  total_marks numeric default 0
);

create table if not exists cwhw_status (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  entry_id uuid references cwhw(id) on delete cascade,
  student_id uuid references students(id) on delete cascade,
  status text default 'pending',  -- done | pending | late
  marks numeric default 0,
  performance int default 0       -- 1=needs help, 2=developing, 3=good, 4=excellent
);

create table if not exists daily_cwhw (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  date text not null,               -- yyyy-mm-dd
  class_id uuid references classes(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  student_id uuid references students(id) on delete cascade,
  lesson text default '',           -- topic covered
  response_level text default '',   -- 1-4 scale
  cw_status text default '',        -- yes | no | absent
  hw_status text default '',        -- yes | no | absent
  performance_level text default '',-- 1-4 scale
  test_score text default '',       -- test score
  test_total text default '',       -- test total marks
  observation text default ''       -- teacher notes
);
create index if not exists idx_daily_cwhw_date_class on daily_cwhw(date, class_id);

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  date text default '',
  title text not null,
  kind text default 'task',       -- task | note | weekly
  done boolean default false,
  detail text default ''
);

create table if not exists activities (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  date text default '',
  title text not null,
  class_id uuid references classes(id) on delete set null,
  detail text default ''
);

-- ============ CONDUCT ============
create table if not exists conduct_records (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  student_id uuid references students(id) on delete cascade,
  date text default '',
  type text default 'issue',        -- issue | step | support | achievement
  title text not null,
  detail text default ''
);
create index if not exists idx_conduct_student on conduct_records(student_id);

-- ============ CLASS SESSION (daily rating after each period) ============
create table if not exists class_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  date text not null,                -- yyyy-mm-dd
  class_id uuid references classes(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  teacher_id uuid references teachers(id) on delete set null,
  period int default 0,
  lesson_delivered text default '',
  response_level int default 0,      -- 1=poor, 2=fair, 3=good, 4=excellent
  cw_level int default 0,            -- 1=poor, 2=fair, 3=good, 4=excellent
  hw_level int default 0,            -- 1=poor, 2=fair, 3=good, 4=excellent
  performance_level int default 0,   -- 1=poor, 2=fair, 3=good, 4=excellent
  observation text default ''
);
create index if not exists idx_class_session_date on class_sessions(date);
create index if not exists idx_class_session_class on class_sessions(class_id);

-- ============ REPORTS ============
create table if not exists ctr (   -- class teacher report, week-by-week
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  class_id uuid references classes(id) on delete cascade,
  week_start text default '',
  criteria jsonb default '{}'::jsonb   -- {attendance:4, discipline:3, ...}
);

-- ============ FINANCE ============
create table if not exists ledger (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  date text default '',
  kind text default 'income',     -- income | expense
  category text default '',
  party text default '',          -- student / teacher / vendor
  amount numeric default 0,
  method text default '',
  note text default ''
);

create table if not exists budgets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  month text default '',          -- yyyy-mm
  category text default '',
  planned numeric default 0
);

-- ============ SETTINGS / MATERIALS ============
create table if not exists materials (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  class_id uuid references classes(id) on delete set null,
  subject_id uuid references subjects(id) on delete set null,
  title text default '',
  url text default '',
  kind text default 'link'
);

create table if not exists settings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  key text unique,
  value text default ''
);

-- ============ ROW LEVEL SECURITY (permissive, single-teacher) ============
do $$
declare t text;
begin
  for t in select unnest(array[
    'schools','teachers','classes','subjects','students','chapters','routine','lesson_plans',
    'exams','exam_subjects','marks','quizzes','quiz_scores','questions','seat_plans','duty_roster',
    'attendance','cwhw','cwhw_status','daily_cwhw','tasks','activities','ctr','ledger','budgets','materials','settings',
    'exam_schedules','scrutiny','conduct_records','class_sessions'
  ]) loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "app full access" on %I', t);
    execute format('create policy "app full access" on %I for all to anon using (true) with check (true)', t);
  end loop;
end $$;

-- ============ UPGRADE BLOCK (run these lines on an existing database) ============
-- Adds the student photo, observation, session, and leave_date columns to a database that was created earlier.
-- Safe to run more than once.
alter table if exists public.students add column if not exists photo text default '';
alter table if exists public.students add column if not exists notes text default '';
alter table if exists public.students add column if not exists session text default '';
alter table if exists public.students add column if not exists leave_date text default '';

-- conduct_records table (safe to run more than once)
create table if not exists public.conduct_records (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  student_id uuid references public.students(id) on delete cascade,
  date text default '',
  type text default 'issue',
  title text not null,
  detail text default ''
);
create index if not exists idx_conduct_student on public.conduct_records(student_id);

-- cwhw_status performance column (safe to run more than once)
alter table if exists public.cwhw_status add column if not exists performance int default 0;

-- class_sessions table (safe to run more than once)
create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  date text not null,
  class_id uuid references public.classes(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  teacher_id uuid references public.teachers(id) on delete set null,
  period int default 0,
  lesson_delivered text default '',
  response_level int default 0,
  cw_level int default 0,
  hw_level int default 0,
  performance_level int default 0,
  observation text default ''
);
create index if not exists idx_class_session_date on public.class_sessions(date);
create index if not exists idx_class_session_class on public.class_sessions(class_id);

-- lesson_plans CW/HW columns (safe to run more than once)
alter table if exists public.lesson_plans add column if not exists cw text default '';
alter table if exists public.lesson_plans add column if not exists hw text default '';

-- daily_cwhw comprehensive entry columns (safe to run more than once)
alter table if exists public.daily_cwhw add column if not exists lesson text default '';
alter table if exists public.daily_cwhw add column if not exists response_level text default '';
alter table if exists public.daily_cwhw add column if not exists performance_level text default '';
alter table if exists public.daily_cwhw add column if not exists test_score text default '';
alter table if exists public.daily_cwhw add column if not exists test_total text default '';
alter table if exists public.daily_cwhw add column if not exists observation text default '';

-- lesson_plans DLP fields, matching the old app's Add Lesson Day form (safe to run more than once)
alter table if exists public.lesson_plans add column if not exists day_no int default 0;
alter table if exists public.lesson_plans add column if not exists outcomes text default '';
alter table if exists public.lesson_plans add column if not exists success_criteria text default '';
alter table if exists public.lesson_plans add column if not exists starter text default '';
alter table if exists public.lesson_plans add column if not exists main_flow text default '';
alter table if exists public.lesson_plans add column if not exists group_work text default '';
alter table if exists public.lesson_plans add column if not exists wrapup text default '';
alter table if exists public.lesson_plans add column if not exists materials text default '';
alter table if exists public.lesson_plans add column if not exists differentiation text default '';

-- holidays table: school off-days shown on the home page (safe to run more than once)
create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  date text not null,
  name text default 'School holiday'
);
create index if not exists idx_holiday_date on public.holidays(date);
alter table public.holidays enable row level security;
drop policy if exists "app full access" on public.holidays;
create policy "app full access" on public.holidays for all to anon using (true) with check (true);

-- chapter tests (CA): one row per test, one row per student's score.
-- Kept apart from `marks` on purpose, so exam results and report cards never
-- pick up a class test. The full mark lives on the test, typed once.
-- Safe to run more than once.
create table if not exists public.chapter_tests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  class_id uuid references public.classes(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete cascade,
  chapter_id uuid references public.chapters(id) on delete set null,
  teacher_id uuid references public.teachers(id) on delete set null,
  title text not null default '',
  date text default '',              -- yyyy-mm-dd
  full_mark numeric default 0,
  pass_pct numeric default 40,
  note text default ''
);
create index if not exists idx_chapter_tests_class on public.chapter_tests(class_id, subject_id);
alter table public.chapter_tests enable row level security;
drop policy if exists "app full access" on public.chapter_tests;
create policy "app full access" on public.chapter_tests for all to anon using (true) with check (true);

create table if not exists public.chapter_test_marks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  test_id uuid references public.chapter_tests(id) on delete cascade,
  student_id uuid references public.students(id) on delete cascade,
  obtained numeric default 0,
  absent boolean default false
);
create unique index if not exists idx_ctm_test_student on public.chapter_test_marks(test_id, student_id);
alter table public.chapter_test_marks enable row level security;
drop policy if exists "app full access" on public.chapter_test_marks;
create policy "app full access" on public.chapter_test_marks for all to anon using (true) with check (true);

-- ============ MULTI-YEAR SESSION ISOLATION (safe to run more than once) ============
-- Allows switching 2026 / 2027 / 2028 without erasing previous years' records.
alter table if exists public.students      add column if not exists session text default '';
alter table if exists public.chapters      add column if not exists session text default '';
alter table if exists public.chapter_tests add column if not exists session text default '';
alter table if exists public.exams         add column if not exists session text default '';
alter table if exists public.lesson_plans  add column if not exists session text default '';
alter table if exists public.daily_cwhw    add column if not exists session text default '';
alter table if exists public.ctr           add column if not exists session text default '';
create index if not exists idx_students_session      on public.students(session);
create index if not exists idx_chapters_session      on public.chapters(session);
create index if not exists idx_chapter_tests_session on public.chapter_tests(session);
create index if not exists idx_exams_session         on public.exams(session);
create index if not exists idx_lesson_plans_session  on public.lesson_plans(session);
create index if not exists idx_daily_cwhw_session    on public.daily_cwhw(session);
create index if not exists idx_ctr_session           on public.ctr(session);
