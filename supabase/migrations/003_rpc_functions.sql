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
