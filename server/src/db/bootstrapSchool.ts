import { DEFAULT_PROXY_PRIORITY_ORDER } from '@schoolflow/shared';
import type { AcademicYear, School, TeacherCategory } from '@schoolflow/shared';
import type { DatabaseAdapter } from './adapter.js';

export const DEFAULT_TEACHER_CATEGORIES = [
  { name: 'Subject Teacher', code: 'subject_teacher', description: 'Core academic subject teacher', proxy_eligible: true, proxy_priority: 1, is_system_default: true },
  { name: 'Class Teacher', code: 'class_teacher', description: 'Homeroom / class mentor teacher', proxy_eligible: true, proxy_priority: 2, is_system_default: true },
  { name: 'Laboratory Teacher', code: 'lab_teacher', description: 'Science / Computer lab specialist', proxy_eligible: true, proxy_priority: 3, is_system_default: true },
  { name: 'Activity Teacher', code: 'activity_teacher', description: 'Co-curricular & activity coordinator', proxy_eligible: true, proxy_priority: 4, is_system_default: true },
  { name: 'PE Teacher', code: 'pe_teacher', description: 'Physical education instructor', proxy_eligible: true, proxy_priority: 5, is_system_default: true },
  { name: 'Sports Teacher', code: 'sports_teacher', description: 'Athletics & sports coach', proxy_eligible: true, proxy_priority: 6, is_system_default: true },
  { name: 'Art Teacher', code: 'art_teacher', description: 'Visual arts instructor', proxy_eligible: true, proxy_priority: 7, is_system_default: true },
  { name: 'Music Teacher', code: 'music_teacher', description: 'Music instructor', proxy_eligible: true, proxy_priority: 8, is_system_default: true },
  { name: 'Dance Teacher', code: 'dance_teacher', description: 'Dance instructor', proxy_eligible: true, proxy_priority: 9, is_system_default: true },
  { name: 'Yoga Teacher', code: 'yoga_teacher', description: 'Yoga & wellness instructor', proxy_eligible: true, proxy_priority: 10, is_system_default: true },
  { name: 'Librarian', code: 'librarian', description: 'School library & reading coordinator', proxy_eligible: true, proxy_priority: 11, is_system_default: true },
];

export async function bootstrapNewSchoolDefaults(
  db: DatabaseAdapter,
  school: School,
  yearData: { name: string; start_date: string; end_date: string },
): Promise<{ academicYear: AcademicYear; categories: TeacherCategory[] }> {
  const academicYear = await db.insert<AcademicYear>('academic_years', {
    school_id: school.id,
    name: yearData.name,
    start_date: yearData.start_date,
    end_date: yearData.end_date,
    is_active: true,
    is_archived: false,
  });

  const categories = await db.insertMany<TeacherCategory>(
    'teacher_categories',
    DEFAULT_TEACHER_CATEGORIES.map((c) => ({
      ...c,
      school_id: school.id,
      is_active: true,
    })),
  );

  // Create default working days (Mon-Fri working, Sat/Sun configurable)
  const dayDefs = [
    { day_of_week: 1, day_name: 'Monday', is_working: true, schedule_type: 'regular' },
    { day_of_week: 2, day_name: 'Tuesday', is_working: true, schedule_type: 'regular' },
    { day_of_week: 3, day_name: 'Wednesday', is_working: true, schedule_type: 'regular' },
    { day_of_week: 4, day_name: 'Thursday', is_working: true, schedule_type: 'regular' },
    { day_of_week: 5, day_name: 'Friday', is_working: true, schedule_type: 'regular' },
    { day_of_week: 6, day_name: 'Saturday', is_working: false, schedule_type: 'half_day' },
    { day_of_week: 0, day_name: 'Sunday', is_working: false, schedule_type: 'holiday' },
  ];
  await db.insertMany(
    'working_days',
    dayDefs.map((d) => ({
      ...d,
      school_id: school.id,
      academic_year_id: academicYear.id,
      notes: '',
    })),
  );

  // Create default proxy rules
  await db.insert('proxy_rules', {
    school_id: school.id,
    academic_year_id: academicYear.id,
    max_proxy_per_day: 2,
    max_consecutive_proxy: 2,
    max_total_periods_per_day: 7,
    prefer_same_subject: true,
    prefer_same_class: true,
    allow_manual_override: true,
    require_principal_approval: true,
    priority_order: DEFAULT_PROXY_PRIORITY_ORDER,
    category_priorities: categories.map((cat) => ({
      category_id: cat.id,
      priority: cat.proxy_priority,
      enabled: cat.proxy_eligible,
    })),
    custom_rules: [],
  });

  // Automatically provision strict 7-day free trial (managed silently by Super Admin)
  const existingSub = await db.getSchoolSubscription(school.id);
  if (!existingSub) {
    const now = new Date();
    const trialEnd = new Date(now.getTime() + 7 * 86400_000);
    const plans = await db.listSubscriptionPlans();
    const trialPlan = plans.find((p) => p.billing_cycle === 'trial');
    await db.upsertSchoolSubscription({
      school_id: school.id,
      plan_id: trialPlan?.id ?? null,
      plan_code: trialPlan?.code ?? 'trial_7d',
      plan_name: trialPlan?.name ?? '7-Day Free Trial',
      billing_cycle: 'trial',
      status: 'trial',
      started_at: now.toISOString(),
      trial_ends_at: trialEnd.toISOString(),
      current_period_start: now.toISOString(),
      current_period_end: trialEnd.toISOString(),
      auto_renew: false,
      notes: 'Auto-provisioned 7-day free trial on registration',
    });
  }

  return { academicYear, categories };
}
