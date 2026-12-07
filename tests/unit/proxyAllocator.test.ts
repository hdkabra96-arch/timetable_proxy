import { describe, expect, it } from 'vitest';
import {
  computeGlobalProxyPlan,
  DEFAULT_PROXY_PRIORITY_ORDER,
  type ProxyRule,
  type SchoolClass,
  type Section,
  type Subject,
  type Teacher,
  type TeacherAbsence,
  type TeacherCategory,
  type TimetableEntry,
} from '@schoolflow/shared';

function makeProxyFixtures() {
  const categories: TeacherCategory[] = [
    { id: 'cat-sub', school_id: 's1', name: 'Subject Teacher', code: 'subject_teacher', description: '', proxy_eligible: true, proxy_priority: 1, is_system_default: true, is_active: true },
    { id: 'cat-act', school_id: 's1', name: 'Activity Teacher', code: 'activity_teacher', description: '', proxy_eligible: true, proxy_priority: 4, is_system_default: true, is_active: true },
    { id: 'cat-pe', school_id: 's1', name: 'PE Teacher', code: 'pe_teacher', description: '', proxy_eligible: true, proxy_priority: 5, is_system_default: true, is_active: true },
  ];

  const classes: SchoolClass[] = [
    { id: 'c1', school_id: 's1', academic_year_id: 'ay1', name: 'Grade 8', code: 'G8', display_order: 1, level_group: 'Middle', is_active: true },
  ];
  const sections: Section[] = [
    { id: 'secA', school_id: 's1', academic_year_id: 'ay1', class_id: 'c1', name: 'A', student_count: 30, is_active: true },
    { id: 'secB', school_id: 's1', academic_year_id: 'ay1', class_id: 'c1', name: 'B', student_count: 30, is_active: true },
  ];
  const subjects: Subject[] = [
    { id: 'subM', school_id: 's1', academic_year_id: 'ay1', name: 'Math', code: 'MATH', subject_type: 'theory', requires_lab: false, preferred_room_type: 'classroom', default_period_preference: 'single', is_compulsory: true, difficulty_level: 3, preferred_time_slot: 'any', color_hex: '#2563EB', is_active: true },
    { id: 'subE', school_id: 's1', academic_year_id: 'ay1', name: 'English', code: 'ENG', subject_type: 'theory', requires_lab: false, preferred_room_type: 'classroom', default_period_preference: 'single', is_compulsory: true, difficulty_level: 2, preferred_time_slot: 'any', color_hex: '#0284C7', is_active: true },
  ];

  const teachers: Teacher[] = [
    { id: 't-absent', school_id: 's1', category_id: 'cat-sub', employee_id: 'T1', full_name: 'Absent Math', email: 'a@s.edu', phone: '', designation: 'Math', max_periods_per_day: 6, max_periods_per_week: 30, max_consecutive_periods: 3, max_proxy_per_day: 2, special_responsibilities: '', is_part_time: false, is_active: true, subject_ids: ['subM'] },
    { id: 't-math2', school_id: 's1', category_id: 'cat-sub', employee_id: 'T2', full_name: 'Free Math Teacher', email: 'm2@s.edu', phone: '', designation: 'Math', max_periods_per_day: 6, max_periods_per_week: 30, max_consecutive_periods: 3, max_proxy_per_day: 2, special_responsibilities: '', is_part_time: false, is_active: true, subject_ids: ['subM'] },
    { id: 't-pe', school_id: 's1', category_id: 'cat-pe', employee_id: 'T3', full_name: 'Coach PE', email: 'pe@s.edu', phone: '', designation: 'PE', max_periods_per_day: 6, max_periods_per_week: 30, max_consecutive_periods: 3, max_proxy_per_day: 2, special_responsibilities: '', is_part_time: false, is_active: true, subject_ids: [] },
    { id: 't-act', school_id: 's1', category_id: 'cat-act', employee_id: 'T4', full_name: 'Activity Mentor', email: 'act@s.edu', phone: '', designation: 'Activity', max_periods_per_day: 6, max_periods_per_week: 30, max_consecutive_periods: 3, max_proxy_per_day: 2, special_responsibilities: '', is_part_time: false, is_active: true, subject_ids: [] },
  ];

  const proxyRule: ProxyRule = {
    id: 'pr1',
    school_id: 's1',
    academic_year_id: 'ay1',
    max_proxy_per_day: 2,
    max_consecutive_proxy: 2,
    max_total_periods_per_day: 7,
    prefer_same_subject: true,
    prefer_same_class: true,
    allow_manual_override: true,
    require_principal_approval: true,
    priority_order: DEFAULT_PROXY_PRIORITY_ORDER,
    category_priorities: [],
  };

  return { categories, classes, sections, subjects, teachers, proxyRule };
}

describe('computeGlobalProxyPlan', () => {
  it('prefers same-subject qualified teachers over activity and PE fallback teachers', () => {
    const f = makeProxyFixtures();
    const absences: TeacherAbsence[] = [
      { id: 'ab1', school_id: 's1', academic_year_id: 'ay1', teacher_id: 't-absent', absence_date: '2026-12-07', absence_type: 'full_day', affected_periods: [], reason: 'Leave', status: 'active', created_at: '' },
    ];
    const entries: TimetableEntry[] = [
      { id: 'e1', school_id: 's1', academic_year_id: 'ay1', version_id: 'v1', class_id: 'c1', section_id: 'secA', day_of_week: 1, period_number: 1, subject_id: 'subM', teacher_id: 't-absent', is_double_period: false, is_locked: false },
    ];

    const plan = computeGlobalProxyPlan({
      schoolId: 's1',
      academicYearId: 'ay1',
      targetDate: '2026-12-07',
      dayOfWeek: 1,
      absences,
      timetableEntries: entries,
      ...f,
      availability: [],
    });

    expect(plan).toHaveLength(1);
    expect(plan[0].recommended_teacher_id).toBe('t-math2');
    expect(plan[0].recommendation_priority).toBe(1);
    expect(plan[0].candidates.map((c) => c.candidate_teacher_id)).toEqual(['t-math2', 't-act', 't-pe']);
  });

  it('prevents double-booking when multiple teachers are absent during the same period', () => {
    const f = makeProxyFixtures();
    f.teachers.push({
      id: 't-absent2',
      school_id: 's1',
      category_id: 'cat-sub',
      employee_id: 'T5',
      full_name: 'Absent English',
      email: 'ae@s.edu',
      phone: '',
      designation: 'English',
      max_periods_per_day: 6,
      max_periods_per_week: 30,
      max_consecutive_periods: 3,
      max_proxy_per_day: 2,
      special_responsibilities: '',
      is_part_time: false,
      is_active: true,
      subject_ids: ['subE'],
    });

    const absences: TeacherAbsence[] = [
      { id: 'ab1', school_id: 's1', academic_year_id: 'ay1', teacher_id: 't-absent', absence_date: '2026-12-07', absence_type: 'full_day', affected_periods: [], reason: '', status: 'active', created_at: '' },
      { id: 'ab2', school_id: 's1', academic_year_id: 'ay1', teacher_id: 't-absent2', absence_date: '2026-12-07', absence_type: 'full_day', affected_periods: [], reason: '', status: 'active', created_at: '' },
    ];

    const entries: TimetableEntry[] = [
      { id: 'e1', school_id: 's1', academic_year_id: 'ay1', version_id: 'v1', class_id: 'c1', section_id: 'secA', day_of_week: 1, period_number: 1, subject_id: 'subM', teacher_id: 't-absent', is_double_period: false, is_locked: false },
      { id: 'e2', school_id: 's1', academic_year_id: 'ay1', version_id: 'v1', class_id: 'c1', section_id: 'secB', day_of_week: 1, period_number: 1, subject_id: 'subE', teacher_id: 't-absent2', is_double_period: false, is_locked: false },
    ];

    const plan = computeGlobalProxyPlan({
      schoolId: 's1',
      academicYearId: 'ay1',
      targetDate: '2026-12-07',
      dayOfWeek: 1,
      absences,
      timetableEntries: entries,
      ...f,
      availability: [],
    });

    expect(plan).toHaveLength(2);
    const assignedIds = plan.map((p) => p.recommended_teacher_id);
    expect(new Set(assignedIds).size).toBe(2); // two distinct teachers assigned for Period 1!
    expect(assignedIds).not.toContain('t-absent');
    expect(assignedIds).not.toContain('t-absent2');
  });

  it('flags MANUAL ALLOCATION REQUIRED when no eligible teacher is available', () => {
    const f = makeProxyFixtures();
    // Only 1 teacher exists and that teacher is absent
    f.teachers = [f.teachers[0]];
    const absences: TeacherAbsence[] = [
      { id: 'ab1', school_id: 's1', academic_year_id: 'ay1', teacher_id: 't-absent', absence_date: '2026-12-07', absence_type: 'full_day', affected_periods: [], reason: '', status: 'active', created_at: '' },
    ];
    const entries: TimetableEntry[] = [
      { id: 'e1', school_id: 's1', academic_year_id: 'ay1', version_id: 'v1', class_id: 'c1', section_id: 'secA', day_of_week: 1, period_number: 1, subject_id: 'subM', teacher_id: 't-absent', is_double_period: false, is_locked: false },
    ];

    const plan = computeGlobalProxyPlan({
      schoolId: 's1',
      academicYearId: 'ay1',
      targetDate: '2026-12-07',
      dayOfWeek: 1,
      absences,
      timetableEntries: entries,
      ...f,
      availability: [],
    });

    expect(plan[0].status).toBe('manual_required');
    expect(plan[0].recommended_teacher_id).toBeNull();
    expect(plan[0].recommendation_reason).toContain('MANUAL ALLOCATION REQUIRED');
  });

  it('applies Principal-defined custom proxy rules (exclude & boost_score)', () => {
    const f = makeProxyFixtures();
    f.proxyRule.custom_rules = [
      {
        id: 'cr-exclude-pe',
        name: 'Exclude PE Teacher',
        description: '',
        enabled: true,
        condition_type: 'category_code',
        condition_value: 'pe_teacher',
        action: 'exclude',
        score_delta: 0,
      },
      {
        id: 'cr-boost-act',
        name: 'Boost Activity Mentor',
        description: '',
        enabled: true,
        condition_type: 'category_code',
        condition_value: 'activity_teacher',
        action: 'boost_score',
        score_delta: 4000,
      },
    ];

    const absences: TeacherAbsence[] = [
      { id: 'ab1', school_id: 's1', academic_year_id: 'ay1', teacher_id: 't-absent', absence_date: '2026-12-07', absence_type: 'full_day', affected_periods: [], reason: 'Leave', status: 'active', created_at: '' },
    ];
    const entries: TimetableEntry[] = [
      { id: 'e1', school_id: 's1', academic_year_id: 'ay1', version_id: 'v1', class_id: 'c1', section_id: 'secA', day_of_week: 1, period_number: 1, subject_id: 'subM', teacher_id: 't-absent', is_double_period: false, is_locked: false },
    ];

    const plan = computeGlobalProxyPlan({
      schoolId: 's1',
      academicYearId: 'ay1',
      targetDate: '2026-12-07',
      dayOfWeek: 1,
      absences,
      timetableEntries: entries,
      ...f,
      availability: [],
    });

    const ids = plan[0].candidates.map((c) => c.candidate_teacher_id);
    expect(ids).not.toContain('t-pe');
    expect(plan[0].recommended_teacher_id).toBe('t-act');
  });
});
