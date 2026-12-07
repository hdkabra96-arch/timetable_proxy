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
