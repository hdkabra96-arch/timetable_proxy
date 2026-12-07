// ============================================================
// SchoolFlow Shared Domain Types
// ============================================================

export type RoleCode = 'super_admin' | 'principal' | 'timetable_admin' | 'teacher';

export interface School {
  id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  state: string;
  country: string;
  phone: string;
  email: string;
  website: string;
  principal_name: string;
  logo_url: string;
  timezone: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  school_id: string | null;
  role_id: string;
  role_code: RoleCode;
  email: string;
  full_name: string;
  teacher_id?: string | null;
  is_active: boolean;
  failed_login_attempts?: number;
  locked_until?: string | null;
  last_login_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  billing_cycle: 'trial' | 'monthly' | 'annual';
  duration_days: number;
  price_amount: number;
  currency: string;
  max_teachers: number;
  max_classes: number;
  description: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SchoolSubscription {
  id: string;
  school_id: string;
  plan_id?: string | null;
  plan_code: string;
  plan_name: string;
  billing_cycle: 'trial' | 'monthly' | 'annual';
  status: 'trial' | 'active' | 'expired' | 'suspended';
  started_at: string;
  trial_ends_at: string;
  current_period_start: string;
  current_period_end: string;
  auto_renew: boolean;
  notes: string;
  managed_by_user_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPayment {
  id: string;
  school_id: string;
  subscription_id: string;
  plan_id?: string | null;
  amount: number;
  currency: string;
  payment_method: string;
  reference_no: string;
  status: 'paid' | 'pending' | 'refunded';
  paid_at: string;
  notes: string;
  recorded_by?: string | null;
  created_at: string;
}

export interface AcademicYear {
  id: string;
  school_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  is_archived: boolean;
  copied_from_year_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkingDay {
  id: string;
  school_id: string;
  academic_year_id: string;
  day_of_week: number; // 0=Sun..6=Sat
  day_name: string;
  is_working: boolean;
  schedule_type: 'regular' | 'half_day' | 'special' | 'holiday';
  custom_start_time?: string | null;
  custom_end_time?: string | null;
  notes?: string;
}

export interface SchoolTiming {
  id: string;
  school_id: string;
  academic_year_id: string;
  name: string;
  day_of_week?: number | null;
  specific_date?: string | null;
  is_holiday: boolean;
  is_exceptional_working_day: boolean;
  start_time?: string | null;
  end_time?: string | null;
  description?: string;
}

export interface SchoolClass {
  id: string;
  school_id: string;
  academic_year_id: string;
  name: string;
  code: string;
  display_order: number;
  level_group: string;
  is_active: boolean;
}

export interface Section {
  id: string;
  school_id: string;
  academic_year_id: string;
  class_id: string;
  name: string;
  default_classroom_id?: string | null;
  class_teacher_id?: string | null;
  student_count: number;
  is_active: boolean;
}

export interface Classroom {
  id: string;
  school_id: string;
  name: string;
  code: string;
  room_type: 'classroom' | 'laboratory' | 'computer_lab' | 'activity_room' | 'auditorium' | 'ground' | 'library' | 'other';
  capacity: number;
  floor: string;
  building: string;
  is_active: boolean;
}

export interface Subject {
  id: string;
  school_id: string;
  academic_year_id: string;
  name: string;
  code: string;
  subject_type: 'theory' | 'practical' | 'both' | 'activity' | 'sports';
  requires_lab: boolean;
  preferred_room_type: string;
  default_period_preference: 'single' | 'double' | 'either';
  is_compulsory: boolean;
  difficulty_level: 1 | 2 | 3;
  preferred_time_slot: 'any' | 'morning' | 'midday' | 'afternoon';
  color_hex: string;
  is_active: boolean;
}

export interface SubjectRequirement {
  id: string;
  school_id: string;
  academic_year_id: string;
  class_id: string;
  section_id?: string | null;
  subject_id: string;
  periods_per_week: number;
  requires_double_period: boolean;
  double_periods_per_week: number;
  requires_lab: boolean;
  is_compulsory: boolean;
}

export interface TeacherCategory {
  id: string;
  school_id: string;
  name: string;
  code: string;
  description: string;
  proxy_eligible: boolean;
  proxy_priority: number;
  is_system_default: boolean;
  is_active: boolean;
}

export interface Teacher {
  id: string;
  school_id: string;
  category_id?: string | null;
  user_id?: string | null;
  employee_id: string;
  full_name: string;
  email: string;
  phone: string;
  designation: string;
  max_periods_per_day: number;
  max_periods_per_week: number;
  max_consecutive_periods: number;
  max_proxy_per_day: number;
  special_responsibilities: string;
  is_part_time: boolean;
  is_active: boolean;
  subject_ids?: string[];
  class_assignments?: TeacherClassAssignment[];
}

export interface TeacherClassAssignment {
  id?: string;
  teacher_id: string;
  class_id: string;
  section_id?: string | null;
  subject_id?: string | null;
  is_class_teacher: boolean;
}

export interface TeacherAvailability {
  id: string;
  school_id: string;
  academic_year_id: string;
  teacher_id: string;
  day_of_week: number;
  period_number: number;
  availability_status: 'available' | 'unavailable' | 'preferred' | 'free_only' | 'restricted';
  effective_from?: string | null;
  effective_to?: string | null;
  notes?: string;
}

export interface Period {
  id: string;
  school_id: string;
  academic_year_id: string;
  day_of_week?: number | null;
  period_number: number;
  name: string;
  start_time: string; // HH:mm
  end_time: string;   // HH:mm
  duration_minutes: number;
  session_type: 'teaching' | 'assembly' | 'special';
  is_active: boolean;
}

export interface Break {
  id: string;
  school_id: string;
  academic_year_id: string;
  name: string;
  break_type: 'assembly' | 'short_break' | 'recess' | 'lunch' | 'evening_break' | 'custom';
  start_time: string;
  end_time: string;
  after_period_number: number;
  applicable_days: number[];
  applicable_class_ids: string[];
  is_active: boolean;
}

export interface TimetableVersion {
  id: string;
  school_id: string;
  academic_year_id: string;
  version_number: number;
  name: string;
  status: 'draft' | 'approved' | 'published' | 'archived';
  generation_summary: GenerationSummary;
  created_by?: string | null;
  approved_by?: string | null;
  published_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TimetableEntry {
  id: string;
  school_id: string;
  academic_year_id: string;
  version_id: string;
  class_id: string;
  section_id: string;
  day_of_week: number;
  period_number: number;
  subject_id: string;
  teacher_id: string;
  classroom_id?: string | null;
  is_double_period: boolean;
  is_locked: boolean;
  notes?: string;
}

export interface ProxyPriorityStep {
  key:
    | 'same_subject_qualified'
    | 'same_class_teacher'
    | 'other_qualified_subject'
    | 'activity_teacher'
    | 'pe_sports_teacher'
    | 'other_eligible_category';
  label: string;
  enabled: boolean;
  weight: number;
}

export interface CustomProxyRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  condition_type:
    | 'subject_match'
    | 'same_class'
    | 'category_code'
    | 'designation_contains'
    | 'period_number'
    | 'class_level_group'
    | 'max_daily_load_lte'
    | 'teacher_id';
  condition_value: string;
  action: 'boost_score' | 'penalize_score' | 'exclude' | 'require_same_subject';
  score_delta: number;
}

export interface ProxyRule {
  id: string;
  school_id: string;
  academic_year_id?: string | null;
  max_proxy_per_day: number;
  max_consecutive_proxy: number;
  max_total_periods_per_day: number;
  prefer_same_subject: boolean;
  prefer_same_class: boolean;
  allow_manual_override: boolean;
  require_principal_approval: boolean;
  priority_order: ProxyPriorityStep[];
  category_priorities: Array<{ category_id: string; priority: number; enabled: boolean }>;
  custom_rules?: CustomProxyRule[];
}

export interface TeacherAbsence {
  id: string;
  school_id: string;
  academic_year_id: string;
  teacher_id: string;
  absence_date: string; // YYYY-MM-DD
  absence_type: 'full_day' | 'partial_day' | 'emergency';
  affected_periods: number[];
  reason: string;
  status: 'active' | 'cancelled';
  recorded_by?: string | null;
  created_at: string;
}

export interface ProxyCandidateSummary {
  candidate_teacher_id: string;
  teacher_name: string;
  employee_id: string;
  category_name: string;
  rank_order: number;
  priority_tier: number;
  score: number;
  reason: string;
  existing_teaching_periods: number;
  existing_proxy_duties: number;
  is_qualified_for_subject: boolean;
  teaches_same_class: boolean;
  availability_status: string;
}

export interface ProxyAssignment {
  id: string;
  school_id: string;
  academic_year_id: string;
  absence_id: string;
  timetable_entry_id: string;
  proxy_date: string;
  day_of_week: number;
  period_number: number;
  class_id: string;
  section_id: string;
  subject_id: string;
  original_teacher_id: string;
  proxy_teacher_id?: string | null;
  status: 'pending' | 'assigned' | 'manual_required' | 'cancelled';
  recommendation_priority?: number | null;
  recommendation_reason: string;
  is_manual_override: boolean;
  approved_by?: string | null;
  approved_at?: string | null;
  notes?: string;
  candidates?: ProxyCandidateSummary[];
}

export interface Notification {
  id: string;
  school_id: string;
  user_id: string;
  title: string;
  message: string;
  notification_type: 'info' | 'proxy_assigned' | 'proxy_cancelled' | 'timetable_published' | 'absence_alert' | 'warning';
  metadata: Record<string, unknown>;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  school_id: string;
  user_id?: string | null;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  summary: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface GenerationConflict {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  class_id?: string;
  section_id?: string;
  subject_id?: string;
  teacher_id?: string;
  day_of_week?: number;
  period_number?: number;
  suggestion?: string;
}

export interface GenerationSummary {
  status: 'success' | 'partial' | 'failed';
  total_required_periods: number;
  total_allocated_periods: number;
  unallocated_periods: number;
  hard_constraint_violations: number;
  soft_score: number;
  conflicts: GenerationConflict[];
  warnings: string[];
  suggested_corrections: string[];
  teacher_workload: Array<{
    teacher_id: string;
    teacher_name: string;
    assigned_periods: number;
    max_periods_per_week: number;
    utilization_pct: number;
  }>;
  class_workload: Array<{
    class_id: string;
    section_id: string;
    label: string;
    required_periods: number;
    allocated_periods: number;
    available_slots: number;
  }>;
  duration_ms: number;
}
