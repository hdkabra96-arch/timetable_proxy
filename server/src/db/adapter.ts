import type {
  AcademicYear,
  AuditLog,
  Break,
  Classroom,
  GenerationSummary,
  Notification,
  Period,
  ProxyAssignment,
  ProxyCandidateSummary,
  ProxyRule,
  RoleCode,
  School,
  SchoolClass,
  SchoolSubscription,
  SchoolTiming,
  Section,
  Subject,
  SubjectRequirement,
  SubscriptionPayment,
  SubscriptionPlan,
  Teacher,
  TeacherAbsence,
  TeacherAvailability,
  TeacherCategory,
  TimetableEntry,
  TimetableVersion,
  User,
  WorkingDay,
} from '@schoolflow/shared';

export type FilterMap = Record<string, string | number | boolean | null | undefined>;

export interface UserWithPassword extends User {
  password_hash: string;
  auth_user_id?: string | null;
  failed_login_attempts?: number;
  locked_until?: string | null;
}

export interface DatabaseAdapter {
  readonly providerName: 'supabase' | 'local';
  init(): Promise<void>;
  close(): Promise<void>;

  // Auth & Users
  getUserByEmail(email: string, schoolCode?: string): Promise<UserWithPassword | null>;
  getUserById(id: string): Promise<User | null>;
  getUserByAuthId(authUserId: string): Promise<User | null>;
  listUsersBySchool(schoolId: string): Promise<User[]>;
  createUser(data: Omit<UserWithPassword, 'id' | 'created_at' | 'updated_at'>): Promise<User>;
  updateUser(schoolId: string, userId: string, patch: Partial<UserWithPassword>): Promise<User | null>;
  updateUserLoginSecurity(userId: string, patch: { failed_login_attempts: number; locked_until: string | null; last_login_at?: string | null }): Promise<void>;
  linkAuthUserId(userId: string, authUserId: string): Promise<void>;

  // Schools
  getSchoolById(schoolId: string): Promise<School | null>;
  getSchoolByCode(code: string): Promise<School | null>;
  listSchools(): Promise<School[]>;
  createSchool(data: Omit<School, 'id' | 'created_at' | 'updated_at'>): Promise<School>;
  updateSchool(schoolId: string, patch: Partial<School>): Promise<School | null>;

  // Generic school-scoped CRUD for configuration & entity tables
  list<T>(table: string, schoolId: string, filters?: FilterMap, orderBy?: string): Promise<T[]>;
  getOne<T>(table: string, schoolId: string, id: string): Promise<T | null>;
  insert<T>(table: string, row: Record<string, unknown>): Promise<T>;
  insertMany<T>(table: string, rows: Record<string, unknown>[]): Promise<T[]>;
  update<T>(table: string, schoolId: string, id: string, patch: Record<string, unknown>): Promise<T | null>;
  upsert<T>(table: string, row: Record<string, unknown>, conflictColumns: string[]): Promise<T>;
  remove(table: string, schoolId: string, id: string): Promise<boolean>;
  removeWhere(table: string, schoolId: string, filters: FilterMap): Promise<number>;

  // Enriched teacher helpers (with subjects & class assignments)
  listTeachersEnriched(schoolId: string, academicYearId?: string): Promise<Teacher[]>;
  setTeacherRelations(
    schoolId: string,
    academicYearId: string,
    teacherId: string,
    subjectIds: string[],
    classAssignments: Array<{ class_id: string; section_id?: string | null; subject_id?: string | null; is_class_teacher: boolean }>,
  ): Promise<void>;

  // Academic Year operations
  activateAcademicYear(schoolId: string, yearId: string): Promise<AcademicYear | null>;
  copyAcademicYearData(schoolId: string, fromYearId: string, toYearId: string): Promise<void>;

  // Timetable operations
  saveTimetableVersionWithEntries(params: {
    schoolId: string;
    academicYearId: string;
    name: string;
    createdBy: string;
    summary: GenerationSummary;
    entries: Omit<TimetableEntry, 'id'>[];
  }): Promise<{ version: TimetableVersion; entries: TimetableEntry[] }>;
  publishTimetableVersion(schoolId: string, academicYearId: string, versionId: string, approvedBy: string): Promise<TimetableVersion | null>;
  getPublishedOrLatestVersion(schoolId: string, academicYearId: string): Promise<TimetableVersion | null>;

  // Transactional Proxy operations
  createOrUpdateProxyPlan(params: {
    schoolId: string;
    academicYearId: string;
    planItems: Array<{
      absence_id: string;
      timetable_entry_id: string;
      proxy_date: string;
      day_of_week: number;
      period_number: number;
      class_id: string;
      section_id: string;
      subject_id: string;
      original_teacher_id: string;
      recommended_teacher_id: string | null;
      status: 'pending' | 'manual_required';
      recommendation_priority: number | null;
      recommendation_reason: string;
      candidates: ProxyCandidateSummary[];
    }>;
  }): Promise<ProxyAssignment[]>;
  assignProxyAtomic(params: {
    schoolId: string;
    assignmentId: string;
    proxyTeacherId: string;
    approvedBy: string;
    isManualOverride: boolean;
    notes?: string;
  }): Promise<ProxyAssignment>;
  listProxyAssignmentsWithCandidates(schoolId: string, filters: FilterMap): Promise<ProxyAssignment[]>;

  // Notifications & Audit
  createNotification(data: Omit<Notification, 'id' | 'created_at' | 'is_read' | 'read_at'>): Promise<Notification>;
  createAuditLog(data: Omit<AuditLog, 'id' | 'created_at'>): Promise<AuditLog>;
  getRoleIdByCode(code: RoleCode): Promise<string>;

  // Platform Super Admin & Subscriptions
  listSubscriptionPlans(): Promise<SubscriptionPlan[]>;
  upsertSubscriptionPlan(plan: Partial<SubscriptionPlan> & { code: string; name: string; billing_cycle: 'trial' | 'monthly' | 'annual'; duration_days: number; price_amount: number }): Promise<SubscriptionPlan>;
  deleteSubscriptionPlan(id: string): Promise<boolean>;
  getSchoolSubscription(schoolId: string): Promise<SchoolSubscription | null>;
  listAllSchoolSubscriptions(): Promise<SchoolSubscription[]>;
  upsertSchoolSubscription(sub: Partial<SchoolSubscription> & { school_id: string }): Promise<SchoolSubscription>;
  recordSubscriptionPayment(payment: Omit<SubscriptionPayment, 'id' | 'created_at'>): Promise<SubscriptionPayment>;
  listSubscriptionPayments(schoolId?: string): Promise<SubscriptionPayment[]>;
  listAllAuditLogsGlobal(filters?: { schoolId?: string; limit?: number }): Promise<Array<AuditLog & { school_name?: string; user_name?: string; user_role?: string }>>;
  listAllUsersGlobal(): Promise<Array<User & { school_name?: string }>>;
}
