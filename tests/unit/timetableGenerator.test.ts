import { describe, expect, it } from 'vitest';
import {
  generateSchoolTimetable,
  type Break,
  type Classroom,
  type Period,
  type SchoolClass,
  type Section,
  type Subject,
  type SubjectRequirement,
  type Teacher,
  type TeacherAvailability,
  type WorkingDay,
} from '@schoolflow/shared';

function makeBaseFixtures() {
  const workingDays: WorkingDay[] = [1, 2, 3, 4, 5].map((d) => ({
    id: `wd-${d}`,
    school_id: 's1',
    academic_year_id: 'ay1',
    day_of_week: d,
    day_name: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d],
    is_working: true,
    schedule_type: 'regular',
  }));

  const periods: Period[] = [
    { id: 'p1', school_id: 's1', academic_year_id: 'ay1', period_number: 1, name: 'P1', start_time: '08:30', end_time: '09:15', duration_minutes: 45, session_type: 'teaching', is_active: true },
    { id: 'p2', school_id: 's1', academic_year_id: 'ay1', period_number: 2, name: 'P2', start_time: '09:15', end_time: '10:00', duration_minutes: 45, session_type: 'teaching', is_active: true },
    { id: 'p3', school_id: 's1', academic_year_id: 'ay1', period_number: 3, name: 'P3', start_time: '10:15', end_time: '11:00', duration_minutes: 45, session_type: 'teaching', is_active: true },
    { id: 'p4', school_id: 's1', academic_year_id: 'ay1', period_number: 4, name: 'P4', start_time: '11:00', end_time: '11:45', duration_minutes: 45, session_type: 'teaching', is_active: true },
  ];

  const breaks: Break[] = [
    { id: 'b1', school_id: 's1', academic_year_id: 'ay1', name: 'Recess', break_type: 'short_break', start_time: '10:00', end_time: '10:15', after_period_number: 2, applicable_days: [1, 2, 3, 4, 5], applicable_class_ids: [], is_active: true },
  ];

  const classes: SchoolClass[] = [
    { id: 'c1', school_id: 's1', academic_year_id: 'ay1', name: 'Grade 8', code: 'G8', display_order: 1, level_group: 'Middle', is_active: true },
  ];

  const sections: Section[] = [
    { id: 'secA', school_id: 's1', academic_year_id: 'ay1', class_id: 'c1', name: 'A', student_count: 30, is_active: true },
    { id: 'secB', school_id: 's1', academic_year_id: 'ay1', class_id: 'c1', name: 'B', student_count: 30, is_active: true },
  ];

  const classrooms: Classroom[] = [
    { id: 'r1', school_id: 's1', name: 'R101', code: 'R101', room_type: 'classroom', capacity: 40, floor: '1', building: 'Main', is_active: true },
    { id: 'r2', school_id: 's1', name: 'R102', code: 'R102', room_type: 'classroom', capacity: 40, floor: '1', building: 'Main', is_active: true },
  ];

  const subjects: Subject[] = [
    { id: 'subM', school_id: 's1', academic_year_id: 'ay1', name: 'Math', code: 'MATH', subject_type: 'theory', requires_lab: false, preferred_room_type: 'classroom', default_period_preference: 'single', is_compulsory: true, difficulty_level: 3, preferred_time_slot: 'morning', color_hex: '#2563EB', is_active: true },
    { id: 'subE', school_id: 's1', academic_year_id: 'ay1', name: 'English', code: 'ENG', subject_type: 'theory', requires_lab: false, preferred_room_type: 'classroom', default_period_preference: 'single', is_compulsory: true, difficulty_level: 2, preferred_time_slot: 'any', color_hex: '#0284C7', is_active: true },
    { id: 'subS', school_id: 's1', academic_year_id: 'ay1', name: 'Science', code: 'SCI', subject_type: 'both', requires_lab: false, preferred_room_type: 'classroom', default_period_preference: 'double', is_compulsory: true, difficulty_level: 3, preferred_time_slot: 'any', color_hex: '#16A34A', is_active: true },
  ];

  const requirements: SubjectRequirement[] = [
    { id: 'req1', school_id: 's1', academic_year_id: 'ay1', class_id: 'c1', section_id: null, subject_id: 'subM', periods_per_week: 7, requires_double_period: false, double_periods_per_week: 0, requires_lab: false, is_compulsory: true },
    { id: 'req2', school_id: 's1', academic_year_id: 'ay1', class_id: 'c1', section_id: null, subject_id: 'subE', periods_per_week: 7, requires_double_period: false, double_periods_per_week: 0, requires_lab: false, is_compulsory: true },
    { id: 'req3', school_id: 's1', academic_year_id: 'ay1', class_id: 'c1', section_id: null, subject_id: 'subS', periods_per_week: 6, requires_double_period: true, double_periods_per_week: 1, requires_lab: false, is_compulsory: true },
  ];

  const teachers: Teacher[] = [
    { id: 't1', school_id: 's1', employee_id: 'T1', full_name: 'Alice Math', email: 't1@s.edu', phone: '', designation: 'Teacher', max_periods_per_day: 6, max_periods_per_week: 20, max_consecutive_periods: 3, max_proxy_per_day: 2, special_responsibilities: '', is_part_time: false, is_active: true, subject_ids: ['subM'] },
    { id: 't2', school_id: 's1', employee_id: 'T2', full_name: 'Bob Eng', email: 't2@s.edu', phone: '', designation: 'Teacher', max_periods_per_day: 6, max_periods_per_week: 20, max_consecutive_periods: 3, max_proxy_per_day: 2, special_responsibilities: '', is_part_time: false, is_active: true, subject_ids: ['subE'] },
    { id: 't3', school_id: 's1', employee_id: 'T3', full_name: 'Cara Sci', email: 't3@s.edu', phone: '', designation: 'Teacher', max_periods_per_day: 6, max_periods_per_week: 20, max_consecutive_periods: 3, max_proxy_per_day: 2, special_responsibilities: '', is_part_time: false, is_active: true, subject_ids: ['subS'] },
  ];

  return { workingDays, periods, breaks, classes, sections, classrooms, subjects, requirements, teachers };
}

describe('generateSchoolTimetable', () => {
  it('generates a complete clash-free timetable satisfying all hard constraints', () => {
    const f = makeBaseFixtures();
    const res = generateSchoolTimetable({
      schoolId: 's1',
      academicYearId: 'ay1',
      versionId: 'v1',
      ...f,
      availability: [],
    });

    expect(res.summary.status).toBe('success');
    expect(res.summary.hard_constraint_violations).toBe(0);
    expect(res.summary.total_allocated_periods).toBe(40); // 20 per section x 2 sections
    expect(res.summary.unallocated_periods).toBe(0);
  });

  it('strictly respects teacher unavailable periods', () => {
    const f = makeBaseFixtures();
    const availability: TeacherAvailability[] = [
      { id: 'av1', school_id: 's1', academic_year_id: 'ay1', teacher_id: 't1', day_of_week: 1, period_number: 1, availability_status: 'unavailable' },
      { id: 'av2', school_id: 's1', academic_year_id: 'ay1', teacher_id: 't1', day_of_week: 1, period_number: 2, availability_status: 'unavailable' },
    ];

    const res = generateSchoolTimetable({
      schoolId: 's1',
      academicYearId: 'ay1',
      versionId: 'v1',
      ...f,
      availability,
    });

    const bad = res.entries.filter((e) => e.teacher_id === 't1' && e.day_of_week === 1 && (e.period_number === 1 || e.period_number === 2));
    expect(bad).toHaveLength(0);
    expect(res.summary.hard_constraint_violations).toBe(0);
  });

  it('reports diagnostic errors when no qualified teacher exists for a required subject', () => {
    const f = makeBaseFixtures();
    f.teachers = f.teachers.filter((t) => t.id !== 't3'); // remove Science teacher

    const res = generateSchoolTimetable({
      schoolId: 's1',
      academicYearId: 'ay1',
      versionId: 'v1',
      ...f,
      availability: [],
    });

    expect(res.summary.conflicts.some((c) => c.code === 'NO_QUALIFIED_TEACHER')).toBe(true);
    expect(res.summary.status).not.toBe('success');
  });
});
