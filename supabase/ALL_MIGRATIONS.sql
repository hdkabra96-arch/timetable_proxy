-- ============================================================
-- SchoolFlow PostgreSQL Schema (Supabase Ready)
-- Multi-tenant, fully dynamic school timetable & proxy schema
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Schools
CREATE TABLE IF NOT EXISTS schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  country TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  website TEXT DEFAULT '',
  principal_name TEXT DEFAULT '',
  logo_url TEXT DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Roles (System & School-level RBAC)
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code IN ('principal', 'timetable_admin', 'teacher')),
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO roles (code, name, description, permissions) VALUES
  ('principal', 'Principal / Super Admin', 'Full administrative control over school configuration, timetables, proxies, users, and reports', '["*"]'::jsonb),
  ('timetable_admin', 'Timetable Administrator', 'Manage timetable configuration, generation, editing, and proxy allocation', '["config:read","config:write","timetable:read","timetable:write","proxy:read","proxy:write","reports:read"]'::jsonb),
  ('teacher', 'Teacher', 'View personal timetable, daily schedule, proxy duties, and notifications', '["portal:read","notifications:read"]'::jsonb)
ON CONFLICT (code) DO NOTHING;

-- 3. Users (Linked to auth.users in Supabase or local auth)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id),
  role_code TEXT NOT NULL CHECK (role_code IN ('principal', 'timetable_admin', 'teacher')),
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  password_hash TEXT DEFAULT '',
  auth_user_id UUID UNIQUE,
  teacher_id UUID,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, email)
);
CREATE INDEX IF NOT EXISTS idx_users_school ON users(school_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- 4. Academic Years
CREATE TABLE IF NOT EXISTS academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  copied_from_year_id UUID REFERENCES academic_years(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date > start_date),
  UNIQUE (school_id, name)
);
CREATE INDEX IF NOT EXISTS idx_academic_years_school ON academic_years(school_id);

-- 5. School Configurations (Key-value / structured dynamic settings per school & year)
CREATE TABLE IF NOT EXISTS school_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID REFERENCES academic_years(id) ON DELETE CASCADE,
  config_key TEXT NOT NULL,
  config_value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, config_key)
);

-- 6. Working Days
CREATE TABLE IF NOT EXISTS working_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6), -- 0=Sun, 1=Mon ... 6=Sat
  day_name TEXT NOT NULL,
  is_working BOOLEAN NOT NULL DEFAULT TRUE,
  schedule_type TEXT NOT NULL DEFAULT 'regular' CHECK (schedule_type IN ('regular', 'half_day', 'special', 'holiday')),
  custom_start_time TIME,
  custom_end_time TIME,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, day_of_week)
);
CREATE INDEX IF NOT EXISTS idx_working_days_school_year ON working_days(school_id, academic_year_id);

-- 7. School Timings (Schedules per day type / exceptional holidays & dates)
CREATE TABLE IF NOT EXISTS school_timings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  day_of_week SMALLINT CHECK (day_of_week BETWEEN 0 AND 6),
  specific_date DATE,
  is_holiday BOOLEAN NOT NULL DEFAULT FALSE,
  is_exceptional_working_day BOOLEAN NOT NULL DEFAULT FALSE,
  start_time TIME,
  end_time TIME,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_school_timings_school_year ON school_timings(school_id, academic_year_id);

-- 8. Classes (Dynamic grades: Nursery, Class 1, IB Year 1, etc.)
CREATE TABLE IF NOT EXISTS classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 1,
  level_group TEXT DEFAULT 'General',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, name)
);
CREATE INDEX IF NOT EXISTS idx_classes_school_year ON classes(school_id, academic_year_id);

-- 9. Classrooms & Labs
CREATE TABLE IF NOT EXISTS classrooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  room_type TEXT NOT NULL DEFAULT 'classroom' CHECK (room_type IN ('classroom', 'laboratory', 'computer_lab', 'activity_room', 'auditorium', 'ground', 'library', 'other')),
  capacity INTEGER NOT NULL DEFAULT 40,
  floor TEXT DEFAULT '',
  building TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, code)
);
CREATE INDEX IF NOT EXISTS idx_classrooms_school ON classrooms(school_id);

-- 10. Sections
CREATE TABLE IF NOT EXISTS sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  default_classroom_id UUID REFERENCES classrooms(id) ON DELETE SET NULL,
  class_teacher_id UUID,
  student_count INTEGER DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, class_id, name)
);
CREATE INDEX IF NOT EXISTS idx_sections_school_class ON sections(school_id, class_id);

-- 11. Subjects
CREATE TABLE IF NOT EXISTS subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  subject_type TEXT NOT NULL DEFAULT 'theory' CHECK (subject_type IN ('theory', 'practical', 'both', 'activity', 'sports')),
  requires_lab BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_room_type TEXT DEFAULT 'classroom',
  default_period_preference TEXT NOT NULL DEFAULT 'single' CHECK (default_period_preference IN ('single', 'double', 'either')),
  is_compulsory BOOLEAN NOT NULL DEFAULT TRUE,
  difficulty_level SMALLINT NOT NULL DEFAULT 2 CHECK (difficulty_level BETWEEN 1 AND 3), -- 1=light, 2=medium, 3=heavy
  preferred_time_slot TEXT DEFAULT 'any' CHECK (preferred_time_slot IN ('any', 'morning', 'midday', 'afternoon')),
  color_hex TEXT DEFAULT '#2563EB',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, code)
);
CREATE INDEX IF NOT EXISTS idx_subjects_school_year ON subjects(school_id, academic_year_id);

-- 12. Subject Requirements (Weekly period matrix per class & section)
CREATE TABLE IF NOT EXISTS subject_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES sections(id) ON DELETE CASCADE, -- NULL means class-wide default, non-null overrides for section
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  periods_per_week INTEGER NOT NULL CHECK (periods_per_week >= 0 AND periods_per_week <= 60),
  requires_double_period BOOLEAN NOT NULL DEFAULT FALSE,
  double_periods_per_week INTEGER NOT NULL DEFAULT 0,
  requires_lab BOOLEAN NOT NULL DEFAULT FALSE,
  is_compulsory BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, class_id, section_id, subject_id)
);
CREATE INDEX IF NOT EXISTS idx_subject_reqs_school_year ON subject_requirements(school_id, academic_year_id);

-- 13. Teacher Categories (Dynamic, configurable proxy eligibility & priority)
CREATE TABLE IF NOT EXISTS teacher_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  description TEXT DEFAULT '',
  proxy_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  proxy_priority INTEGER NOT NULL DEFAULT 10,
  is_system_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, code)
);
CREATE INDEX IF NOT EXISTS idx_teacher_categories_school ON teacher_categories(school_id);

-- 14. Teachers
CREATE TABLE IF NOT EXISTS teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  category_id UUID REFERENCES teacher_categories(id) ON DELETE SET NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  employee_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT DEFAULT '',
  designation TEXT DEFAULT 'Teacher',
  max_periods_per_day INTEGER NOT NULL DEFAULT 6,
  max_periods_per_week INTEGER NOT NULL DEFAULT 30,
  max_consecutive_periods INTEGER NOT NULL DEFAULT 3,
  max_proxy_per_day INTEGER NOT NULL DEFAULT 2,
  special_responsibilities TEXT DEFAULT '',
  is_part_time BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, employee_id),
  UNIQUE (school_id, email)
);
CREATE INDEX IF NOT EXISTS idx_teachers_school ON teachers(school_id);

-- 15. Teacher-Subject Eligibility
CREATE TABLE IF NOT EXISTS teacher_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  proficiency_level TEXT DEFAULT 'primary' CHECK (proficiency_level IN ('primary', 'secondary')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, teacher_id, subject_id)
);

-- 16. Teacher-Class/Section Assignments
CREATE TABLE IF NOT EXISTS teacher_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES sections(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE,
  is_class_teacher BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, teacher_id, class_id, section_id, subject_id)
);

-- 17. Periods (Dynamic periods per school & year, optionally per day)
CREATE TABLE IF NOT EXISTS periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  day_of_week SMALLINT CHECK (day_of_week BETWEEN 0 AND 6), -- NULL applies to all working days unless overridden
  period_number INTEGER NOT NULL CHECK (period_number >= 1),
  name TEXT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
  session_type TEXT NOT NULL DEFAULT 'teaching' CHECK (session_type IN ('teaching', 'assembly', 'special')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS idx_periods_school_year ON periods(school_id, academic_year_id);

-- 18. Breaks (Never allocated as teaching periods)
CREATE TABLE IF NOT EXISTS breaks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  break_type TEXT NOT NULL DEFAULT 'short_break' CHECK (break_type IN ('assembly', 'short_break', 'recess', 'lunch', 'evening_break', 'custom')),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  after_period_number INTEGER DEFAULT 0,
  applicable_days JSONB NOT NULL DEFAULT '[1,2,3,4,5,6]'::jsonb,
  applicable_class_ids JSONB NOT NULL DEFAULT '[]'::jsonb, -- empty = all classes
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS idx_breaks_school_year ON breaks(school_id, academic_year_id);

-- 19. Teacher Availability Calendar
CREATE TABLE IF NOT EXISTS teacher_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  period_number INTEGER NOT NULL CHECK (period_number >= 1),
  availability_status TEXT NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available', 'unavailable', 'preferred', 'free_only', 'restricted')),
  effective_from DATE,
  effective_to DATE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, teacher_id, day_of_week, period_number)
);
CREATE INDEX IF NOT EXISTS idx_teacher_avail_school ON teacher_availability(school_id, teacher_id);

-- 20. Timetable Versions
CREATE TABLE IF NOT EXISTS timetable_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'published', 'archived')),
  generation_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, version_number)
);
CREATE INDEX IF NOT EXISTS idx_timetable_versions_school_year ON timetable_versions(school_id, academic_year_id);

-- 21. Timetable Entries
CREATE TABLE IF NOT EXISTS timetable_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  version_id UUID NOT NULL REFERENCES timetable_versions(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  period_number INTEGER NOT NULL CHECK (period_number >= 1),
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  classroom_id UUID REFERENCES classrooms(id) ON DELETE SET NULL,
  is_double_period BOOLEAN NOT NULL DEFAULT FALSE,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (version_id, section_id, day_of_week, period_number)
);
CREATE INDEX IF NOT EXISTS idx_tt_entries_version ON timetable_entries(version_id);
CREATE INDEX IF NOT EXISTS idx_tt_entries_teacher ON timetable_entries(version_id, teacher_id, day_of_week, period_number);

-- 22. Timetable Locks
CREATE TABLE IF NOT EXISTS timetable_locks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  version_id UUID NOT NULL REFERENCES timetable_versions(id) ON DELETE CASCADE,
  entry_id UUID NOT NULL REFERENCES timetable_entries(id) ON DELETE CASCADE,
  locked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (version_id, entry_id)
);

-- 23. Proxy Rules (Configurable per school)
CREATE TABLE IF NOT EXISTS proxy_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID REFERENCES academic_years(id) ON DELETE CASCADE,
  max_proxy_per_day INTEGER NOT NULL DEFAULT 2,
  max_consecutive_proxy INTEGER NOT NULL DEFAULT 2,
  max_total_periods_per_day INTEGER NOT NULL DEFAULT 7,
  prefer_same_subject BOOLEAN NOT NULL DEFAULT TRUE,
  prefer_same_class BOOLEAN NOT NULL DEFAULT TRUE,
  allow_manual_override BOOLEAN NOT NULL DEFAULT TRUE,
  require_principal_approval BOOLEAN NOT NULL DEFAULT TRUE,
  priority_order JSONB NOT NULL DEFAULT '[
    {"key":"same_subject_qualified","label":"Same-Subject Qualified Teacher","enabled":true,"weight":100},
    {"key":"same_class_teacher","label":"Teacher Teaching Same Class (Other Subject)","enabled":true,"weight":80},
    {"key":"other_qualified_subject","label":"Other Qualified Subject Teacher","enabled":true,"weight":65},
    {"key":"activity_teacher","label":"Available Activity Teacher","enabled":true,"weight":45},
    {"key":"pe_sports_teacher","label":"Available PE / Sports Teacher","enabled":true,"weight":35},
    {"key":"other_eligible_category","label":"Other Eligible Teacher Categories","enabled":true,"weight":20}
  ]'::jsonb,
  category_priorities JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id)
);

-- 24. Teacher Absences
CREATE TABLE IF NOT EXISTS teacher_absences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  absence_date DATE NOT NULL,
  absence_type TEXT NOT NULL DEFAULT 'full_day' CHECK (absence_type IN ('full_day', 'partial_day', 'emergency')),
  affected_periods JSONB NOT NULL DEFAULT '[]'::jsonb, -- empty for full_day, array of period_numbers for partial
  reason TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, teacher_id, absence_date, status)
);
CREATE INDEX IF NOT EXISTS idx_absences_school_date ON teacher_absences(school_id, absence_date);

-- 25. Proxy Assignments (Kept strictly separate from original timetable_entries)
CREATE TABLE IF NOT EXISTS proxy_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  absence_id UUID NOT NULL REFERENCES teacher_absences(id) ON DELETE CASCADE,
  timetable_entry_id UUID NOT NULL REFERENCES timetable_entries(id) ON DELETE CASCADE,
  proxy_date DATE NOT NULL,
  day_of_week SMALLINT NOT NULL,
  period_number INTEGER NOT NULL,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section_id UUID NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  original_teacher_id UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  proxy_teacher_id UUID REFERENCES teachers(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'assigned', 'manual_required', 'cancelled')),
  recommendation_priority INTEGER,
  recommendation_reason TEXT DEFAULT '',
  is_manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, timetable_entry_id, proxy_date)
);
CREATE INDEX IF NOT EXISTS idx_proxy_assignments_school_date ON proxy_assignments(school_id, proxy_date);
CREATE INDEX IF NOT EXISTS idx_proxy_assignments_teacher ON proxy_assignments(school_id, proxy_teacher_id, proxy_date);

-- 26. Proxy Candidates (Audit/explainability snapshot of recommendations per affected period)
CREATE TABLE IF NOT EXISTS proxy_candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  proxy_assignment_id UUID NOT NULL REFERENCES proxy_assignments(id) ON DELETE CASCADE,
  candidate_teacher_id UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  rank_order INTEGER NOT NULL,
  priority_tier INTEGER NOT NULL,
  score NUMERIC(8,2) NOT NULL,
  reason TEXT NOT NULL,
  existing_teaching_periods INTEGER NOT NULL DEFAULT 0,
  existing_proxy_duties INTEGER NOT NULL DEFAULT 0,
  is_qualified_for_subject BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 27. Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  notification_type TEXT NOT NULL DEFAULT 'info' CHECK (notification_type IN ('info', 'proxy_assigned', 'proxy_cancelled', 'timetable_published', 'absence_alert', 'warning')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

-- 28. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_school ON audit_logs(school_id, created_at DESC);
-- ============================================================
-- SchoolFlow Multi-Tenant Row Level Security (RLS) Policies
-- Ensures strict school-level data isolation across all tenants
-- ============================================================

-- Helper function to resolve current authenticated user's school_id & role
CREATE OR REPLACE FUNCTION public.current_user_school_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT school_id FROM public.users WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT role_code FROM public.users WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

-- Enable RLS on every school-scoped table
ALTER TABLE schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE working_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_timings ENABLE ROW LEVEL SECURITY;
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE subject_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE breaks ENABLE ROW LEVEL SECURITY;
ALTER TABLE timetable_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE timetable_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE timetable_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE proxy_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_absences ENABLE ROW LEVEL SECURITY;
ALTER TABLE proxy_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE proxy_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Schools: users can read their own school; principals can update their own school
CREATE POLICY schools_select_own ON schools FOR SELECT
  USING (id = public.current_user_school_id());
CREATE POLICY schools_update_principal ON schools FOR UPDATE
  USING (id = public.current_user_school_id() AND public.current_user_role() = 'principal');

-- Users: school isolation
CREATE POLICY users_select_school ON users FOR SELECT
  USING (school_id = public.current_user_school_id());
CREATE POLICY users_manage_principal ON users FOR ALL
  USING (school_id = public.current_user_school_id() AND public.current_user_role() = 'principal');

-- Macro-style explicit policies per tenant table
DO $$
DECLARE
  tbl TEXT;
  admin_tables TEXT[] := ARRAY[
    'academic_years', 'school_configurations', 'working_days', 'school_timings',
    'classes', 'classrooms', 'sections', 'subjects', 'subject_requirements',
    'teacher_categories', 'teachers', 'teacher_subjects', 'teacher_classes',
    'teacher_availability', 'periods', 'breaks', 'timetable_versions',
    'timetable_entries', 'timetable_locks', 'proxy_rules', 'teacher_absences',
    'proxy_assignments', 'proxy_candidates'
  ];
BEGIN
  FOREACH tbl IN ARRAY admin_tables LOOP
    EXECUTE format('
      CREATE POLICY %I_select_school ON %I FOR SELECT
      USING (school_id = public.current_user_school_id());
    ', tbl, tbl);

    EXECUTE format('
      CREATE POLICY %I_write_admins ON %I FOR ALL
      USING (
        school_id = public.current_user_school_id()
        AND public.current_user_role() IN (''principal'', ''timetable_admin'')
      )
      WITH CHECK (
        school_id = public.current_user_school_id()
        AND public.current_user_role() IN (''principal'', ''timetable_admin'')
      );
    ', tbl, tbl);
  END LOOP;
END $$;

-- Notifications: users read/update their own notifications within their school
CREATE POLICY notifications_select_own ON notifications FOR SELECT
  USING (
    school_id = public.current_user_school_id()
    AND (user_id IN (SELECT id FROM users WHERE auth_user_id = auth.uid()) OR public.current_user_role() = 'principal')
  );
CREATE POLICY notifications_update_own ON notifications FOR UPDATE
  USING (
    school_id = public.current_user_school_id()
    AND user_id IN (SELECT id FROM users WHERE auth_user_id = auth.uid())
  );

-- Audit logs: readable by school admins
CREATE POLICY audit_logs_select_admins ON audit_logs FOR SELECT
  USING (
    school_id = public.current_user_school_id()
    AND public.current_user_role() IN ('principal', 'timetable_admin')
  );
-- ============================================================
-- SchoolFlow Transactional RPC Functions for Supabase
-- Ensures atomic concurrency-safe proxy assignment & timetable saves
-- ============================================================

CREATE OR REPLACE FUNCTION public.assign_proxy_atomic(
  p_school_id UUID,
  p_assignment_id UUID,
  p_proxy_teacher_id UUID,
  p_approved_by UUID,
  p_is_manual_override BOOLEAN DEFAULT FALSE,
  p_notes TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_assignment proxy_assignments%ROWTYPE;
  v_conflict_count INTEGER;
  v_absent_count INTEGER;
  v_teaching_count INTEGER;
BEGIN
  -- Lock the target proxy assignment row
  SELECT * INTO v_assignment
  FROM proxy_assignments
  WHERE id = p_assignment_id AND school_id = p_school_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proxy assignment not found for school';
  END IF;

  -- Check teacher is not absent on that date for this period
  SELECT COUNT(*) INTO v_absent_count
  FROM teacher_absences
  WHERE school_id = p_school_id
    AND teacher_id = p_proxy_teacher_id
    AND absence_date = v_assignment.proxy_date
    AND status = 'active'
    AND (
      absence_type = 'full_day'
      OR affected_periods @> to_jsonb(v_assignment.period_number)
    );

  IF v_absent_count > 0 THEN
    RAISE EXCEPTION 'Selected teacher is marked absent during this period';
  END IF;

  -- Check teacher is not already teaching in published/active timetable
  SELECT COUNT(*) INTO v_teaching_count
  FROM timetable_entries te
  JOIN timetable_versions tv ON tv.id = te.version_id
  WHERE te.school_id = p_school_id
    AND te.academic_year_id = v_assignment.academic_year_id
    AND tv.status = 'published'
    AND te.teacher_id = p_proxy_teacher_id
    AND te.day_of_week = v_assignment.day_of_week
    AND te.period_number = v_assignment.period_number;

  IF v_teaching_count > 0 THEN
    RAISE EXCEPTION 'Selected teacher already has a regular class during this period';
  END IF;

  -- Check teacher is not already assigned another proxy in same date & period
  SELECT COUNT(*) INTO v_conflict_count
  FROM proxy_assignments
  WHERE school_id = p_school_id
    AND proxy_date = v_assignment.proxy_date
    AND period_number = v_assignment.period_number
    AND proxy_teacher_id = p_proxy_teacher_id
    AND status = 'assigned'
    AND id <> p_assignment_id;

  IF v_conflict_count > 0 THEN
    RAISE EXCEPTION 'Selected teacher already has another proxy assignment in this period';
  END IF;

  UPDATE proxy_assignments
  SET proxy_teacher_id = p_proxy_teacher_id,
      status = 'assigned',
      is_manual_override = p_is_manual_override,
      approved_by = p_approved_by,
      approved_at = NOW(),
      notes = COALESCE(NULLIF(p_notes, ''), notes),
      updated_at = NOW()
  WHERE id = p_assignment_id AND school_id = p_school_id;

  RETURN jsonb_build_object('success', true, 'assignment_id', p_assignment_id);
END;
$$;
-- ============================================================
-- SchoolFlow Migration 004:
-- 1. Super Admin role & nullable school_id for platform owner
-- 2. Subscription Plans, School Subscriptions (7-day trial, monthly, annual), Payments
-- 3. Custom Principal Proxy Rules JSONB column
-- ============================================================

-- Allow super_admin role
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_code_check;
ALTER TABLE roles ADD CONSTRAINT roles_code_check CHECK (code IN ('super_admin', 'principal', 'timetable_admin', 'teacher'));

INSERT INTO roles (code, name, description, permissions) VALUES
  ('super_admin', 'Platform Super Admin', 'Full cross-school platform control, subscriptions, trials, and global activity monitoring', '["platform:*"]'::jsonb)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE users ALTER COLUMN school_id DROP NOT NULL;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_code_check;
ALTER TABLE users ADD CONSTRAINT users_role_code_check CHECK (role_code IN ('super_admin', 'principal', 'timetable_admin', 'teacher'));

-- Subscription Plans (managed exclusively by Super Admin)
CREATE TABLE IF NOT EXISTS subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('trial', 'monthly', 'annual')),
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  price_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  max_teachers INTEGER NOT NULL DEFAULT 200,
  max_classes INTEGER NOT NULL DEFAULT 100,
  description TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- School Subscriptions (7-day trial by default, then monthly / annual managed by Super Admin)
CREATE TABLE IF NOT EXISTS school_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  plan_id UUID REFERENCES subscription_plans(id) ON DELETE SET NULL,
  plan_code TEXT NOT NULL DEFAULT 'trial_7d',
  plan_name TEXT NOT NULL DEFAULT '7-Day Free Trial',
  billing_cycle TEXT NOT NULL DEFAULT 'trial' CHECK (billing_cycle IN ('trial', 'monthly', 'annual')),
  status TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'expired', 'suspended')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  trial_ends_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT DEFAULT '',
  managed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Subscription Payment Ledger
CREATE TABLE IF NOT EXISTS subscription_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES school_subscriptions(id) ON DELETE CASCADE,
  plan_id UUID REFERENCES subscription_plans(id) ON DELETE SET NULL,
  amount NUMERIC(10,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
  reference_no TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending', 'refunded')),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT DEFAULT '',
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Custom Principal Proxy Rules
ALTER TABLE proxy_rules ADD COLUMN IF NOT EXISTS custom_rules JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Unique email for platform-level users (where school_id IS NULL)
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_platform_email ON users (LOWER(email)) WHERE school_id IS NULL;

-- Enable RLS on platform billing tables (only backend service/secret key accesses them; schools cannot query via anon key)
ALTER TABLE subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
-- ============================================================
-- SchoolFlow Migration 005: Login Attempt Lockout & Security Hardening
-- ============================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
-- ============================================================================
-- 006: Ensure schema, table, sequence, and function privileges for Supabase roles
-- Resolves SQLSTATE 42501 ("permission denied for table roles") when tables are
-- created manually or via SQL Editor without explicit role GRANTs.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO postgres, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO postgres, service_role;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO postgres, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO postgres, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES TO postgres, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON FUNCTIONS TO postgres, service_role;

-- Allow authenticated PostgREST sessions on RLS-governed tables
-- (RLS policies in 002 & 004 still isolate tenant rows and block billing tables)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO authenticated;

-- Allow read-only lookup of system roles for authenticated sessions (safe if RLS was enabled on roles)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'roles' AND c.relrowsecurity = true
  ) THEN
    DROP POLICY IF EXISTS roles_select_authenticated ON public.roles;
    CREATE POLICY roles_select_authenticated ON public.roles
      FOR SELECT TO authenticated
      USING (true);
  END IF;
END $$;
