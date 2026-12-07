import { z } from 'zod';

export const roleCodeSchema = z.enum(['super_admin', 'principal', 'timetable_admin', 'teacher']);

export const subscriptionPlanSchema = z.object({
  code: z.string().min(2).max(40).regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().min(2).max(100),
  billing_cycle: z.enum(['trial', 'monthly', 'annual']),
  duration_days: z.number().int().min(1).max(3650),
  price_amount: z.number().min(0).max(10_000_000),
  currency: z.string().min(2).max(10).default('INR'),
  max_teachers: z.number().int().min(1).max(10000).default(200),
  max_classes: z.number().int().min(1).max(5000).default(100),
  description: z.string().max(400).optional().default(''),
  is_active: z.boolean().optional().default(true),
});

export const assignSchoolSubscriptionSchema = z.object({
  plan_id: z.string().uuid().optional().nullable(),
  billing_cycle: z.enum(['trial', 'monthly', 'annual']),
  status: z.enum(['trial', 'active', 'expired', 'suspended']),
  duration_days: z.number().int().min(1).max(3650).optional(),
  notes: z.string().max(500).optional().default(''),
  record_payment: z
    .object({
      amount: z.number().min(0),
      currency: z.string().default('INR'),
      payment_method: z.string().default('bank_transfer'),
      reference_no: z.string().default(''),
      notes: z.string().default(''),
    })
    .optional(),
});

export const customProxyRuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).max(120),
  description: z.string().max(300).optional().default(''),
  enabled: z.boolean().default(true),
  condition_type: z.enum([
    'subject_match',
    'same_class',
    'category_code',
    'designation_contains',
    'period_number',
    'class_level_group',
    'max_daily_load_lte',
    'teacher_id',
  ]),
  condition_value: z.string().max(120).default(''),
  action: z.enum(['boost_score', 'penalize_score', 'exclude', 'require_same_subject']),
  score_delta: z.number().int().min(-5000).max(5000).default(100),
});

export const registerSchoolSchema = z.object({
  school_name: z.string().min(2).max(150),
  school_code: z.string().min(2).max(32).regex(/^[a-zA-Z0-9_-]+$/, 'Code must be alphanumeric with _ or -'),
  city: z.string().max(80).optional().default(''),
  state: z.string().max(80).optional().default(''),
  country: z.string().max(80).optional().default(''),
  phone: z.string().max(40).optional().default(''),
  timezone: z.string().max(64).optional().default('Asia/Kolkata'),
  principal_name: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(6).max(128),
  academic_year_name: z.string().min(3).max(50).optional().default('Current Academic Session'),
  academic_year_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  academic_year_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  school_code: z.string().optional(),
});

export const schoolUpdateSchema = z.object({
  name: z.string().min(2).max(150),
  address: z.string().max(300).optional().default(''),
  city: z.string().max(80).optional().default(''),
  state: z.string().max(80).optional().default(''),
  country: z.string().max(80).optional().default(''),
  phone: z.string().max(40).optional().default(''),
  email: z.string().email().or(z.literal('')).optional().default(''),
  website: z.string().max(200).optional().default(''),
  principal_name: z.string().max(120).optional().default(''),
  timezone: z.string().max(64).optional().default('Asia/Kolkata'),
});

export const academicYearSchema = z.object({
  name: z.string().min(2).max(80),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  is_active: z.boolean().optional().default(false),
  copy_from_year_id: z.string().uuid().optional().nullable(),
});

export const workingDaySchema = z.object({
  day_of_week: z.number().int().min(0).max(6),
  day_name: z.string().min(2).max(30),
  is_working: z.boolean(),
  schedule_type: z.enum(['regular', 'half_day', 'special', 'holiday']).default('regular'),
  custom_start_time: z.string().nullable().optional(),
  custom_end_time: z.string().nullable().optional(),
  notes: z.string().max(300).optional().default(''),
});

export const schoolTimingSchema = z.object({
  name: z.string().min(2).max(100),
  day_of_week: z.number().int().min(0).max(6).nullable().optional(),
  specific_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  is_holiday: z.boolean().default(false),
  is_exceptional_working_day: z.boolean().default(false),
  start_time: z.string().nullable().optional(),
  end_time: z.string().nullable().optional(),
  description: z.string().max(300).optional().default(''),
});

export const classSchema = z.object({
  name: z.string().min(1).max(80),
  code: z.string().min(1).max(30),
  display_order: z.number().int().min(0).default(1),
  level_group: z.string().max(50).optional().default('General'),
  is_active: z.boolean().optional().default(true),
});

export const sectionSchema = z.object({
  class_id: z.string().uuid(),
  name: z.string().min(1).max(40),
  default_classroom_id: z.string().uuid().nullable().optional(),
  class_teacher_id: z.string().uuid().nullable().optional(),
  student_count: z.number().int().min(0).max(500).optional().default(30),
  is_active: z.boolean().optional().default(true),
});

export const classroomSchema = z.object({
  name: z.string().min(1).max(80),
  code: z.string().min(1).max(30),
  room_type: z.enum(['classroom', 'laboratory', 'computer_lab', 'activity_room', 'auditorium', 'ground', 'library', 'other']).default('classroom'),
  capacity: z.number().int().min(1).max(2000).default(40),
  floor: z.string().max(30).optional().default(''),
  building: z.string().max(60).optional().default(''),
  is_active: z.boolean().optional().default(true),
});

export const subjectSchema = z.object({
  name: z.string().min(1).max(100),
  code: z.string().min(1).max(30),
  subject_type: z.enum(['theory', 'practical', 'both', 'activity', 'sports']).default('theory'),
  requires_lab: z.boolean().default(false),
  preferred_room_type: z.string().max(40).optional().default('classroom'),
  default_period_preference: z.enum(['single', 'double', 'either']).default('single'),
  is_compulsory: z.boolean().default(true),
  difficulty_level: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
  preferred_time_slot: z.enum(['any', 'morning', 'midday', 'afternoon']).default('any'),
  color_hex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#2563EB'),
  is_active: z.boolean().optional().default(true),
});

export const subjectRequirementItemSchema = z.object({
  class_id: z.string().uuid(),
  section_id: z.string().uuid().nullable().optional(),
  subject_id: z.string().uuid(),
  periods_per_week: z.number().int().min(0).max(60),
  requires_double_period: z.boolean().default(false),
  double_periods_per_week: z.number().int().min(0).max(20).default(0),
  requires_lab: z.boolean().default(false),
  is_compulsory: z.boolean().default(true),
});

export const teacherCategorySchema = z.object({
  name: z.string().min(2).max(80),
  code: z.string().min(2).max(40),
  description: z.string().max(300).optional().default(''),
  proxy_eligible: z.boolean().default(true),
  proxy_priority: z.number().int().min(1).max(100).default(10),
  is_active: z.boolean().optional().default(true),
});

export const teacherSchema = z.object({
  category_id: z.string().uuid().nullable().optional(),
  employee_id: z.string().min(1).max(40),
  full_name: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().max(40).optional().default(''),
  designation: z.string().max(80).optional().default('Teacher'),
  max_periods_per_day: z.number().int().min(1).max(16).default(6),
  max_periods_per_week: z.number().int().min(1).max(80).default(30),
  max_consecutive_periods: z.number().int().min(1).max(12).default(3),
  max_proxy_per_day: z.number().int().min(0).max(10).default(2),
  special_responsibilities: z.string().max(300).optional().default(''),
  is_part_time: z.boolean().default(false),
  is_active: z.boolean().optional().default(true),
  subject_ids: z.array(z.string().uuid()).optional().default([]),
  class_assignments: z.array(z.object({
    class_id: z.string().uuid(),
    section_id: z.string().uuid().nullable().optional(),
    subject_id: z.string().uuid().nullable().optional(),
    is_class_teacher: z.boolean().default(false),
  })).optional().default([]),
  create_login: z.boolean().optional().default(false),
  login_password: z.string().min(6).optional(),
});

export const periodSchema = z.object({
  day_of_week: z.number().int().min(0).max(6).nullable().optional(),
  period_number: z.number().int().min(1).max(20),
  name: z.string().min(1).max(60),
  start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  duration_minutes: z.number().int().min(5).max(300).optional(),
  session_type: z.enum(['teaching', 'assembly', 'special']).default('teaching'),
  is_active: z.boolean().optional().default(true),
});

export const breakSchema = z.object({
  name: z.string().min(1).max(80),
  break_type: z.enum(['assembly', 'short_break', 'recess', 'lunch', 'evening_break', 'custom']).default('short_break'),
  start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  after_period_number: z.number().int().min(0).max(20).default(0),
  applicable_days: z.array(z.number().int().min(0).max(6)).default([1, 2, 3, 4, 5, 6]),
  applicable_class_ids: z.array(z.string().uuid()).default([]),
  is_active: z.boolean().optional().default(true),
});

export const availabilityBatchSchema = z.object({
  teacher_id: z.string().uuid(),
  entries: z.array(z.object({
    day_of_week: z.number().int().min(0).max(6),
    period_number: z.number().int().min(1).max(20),
    availability_status: z.enum(['available', 'unavailable', 'preferred', 'free_only', 'restricted']),
    notes: z.string().max(200).optional().default(''),
  })),
});

export const proxyRuleSchema = z.object({
  max_proxy_per_day: z.number().int().min(0).max(12),
  max_consecutive_proxy: z.number().int().min(1).max(8),
  max_total_periods_per_day: z.number().int().min(1).max(16),
  prefer_same_subject: z.boolean(),
  prefer_same_class: z.boolean(),
  allow_manual_override: z.boolean(),
  require_principal_approval: z.boolean(),
  priority_order: z.array(z.object({
    key: z.enum([
      'same_subject_qualified',
      'same_class_teacher',
      'other_qualified_subject',
      'activity_teacher',
      'pe_sports_teacher',
      'other_eligible_category',
    ]),
    label: z.string().min(2),
    enabled: z.boolean(),
    weight: z.number().int().min(0).max(1000),
  })),
  category_priorities: z.array(z.object({
    category_id: z.string().uuid(),
    priority: z.number().int().min(1).max(100),
    enabled: z.boolean(),
  })).optional().default([]),
  custom_rules: z.array(customProxyRuleSchema).optional().default([]),
});

export const teacherAbsenceCreateSchema = z.object({
  teacher_id: z.string().uuid(),
  absence_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  absence_type: z.enum(['full_day', 'partial_day', 'emergency']).default('full_day'),
  affected_periods: z.array(z.number().int().min(1)).optional().default([]),
  reason: z.string().max(300).optional().default(''),
});

export const assignProxySchema = z.object({
  proxy_teacher_id: z.string().uuid(),
  is_manual_override: z.boolean().optional().default(false),
  notes: z.string().max(300).optional().default(''),
});

export const manualEntryUpsertSchema = z.object({
  section_id: z.string().uuid(),
  day_of_week: z.number().int().min(0).max(6),
  period_number: z.number().int().min(1).max(20),
  subject_id: z.string().uuid(),
  teacher_id: z.string().uuid(),
  classroom_id: z.string().uuid().nullable().optional(),
  is_double_period: z.boolean().optional().default(false),
  is_locked: z.boolean().optional().default(false),
  force_save: z.boolean().optional().default(false),
});
