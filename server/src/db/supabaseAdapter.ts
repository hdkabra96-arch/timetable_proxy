import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AcademicYear,
  AuditLog,
  GenerationSummary,
  Notification,
  ProxyAssignment,
  ProxyCandidateSummary,
  RoleCode,
  School,
  SchoolSubscription,
  SubscriptionPayment,
  SubscriptionPlan,
  Teacher,
  TimetableEntry,
  TimetableVersion,
  User,
} from '@schoolflow/shared';
import type { DatabaseAdapter, FilterMap, UserWithPassword } from './adapter.js';

export class SupabaseAdapter implements DatabaseAdapter {
  readonly providerName = 'supabase' as const;
  private client: SupabaseClient;

  constructor(supabaseUrl: string, serviceRoleKey: string) {
    this.client = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async init(): Promise<void> {
    const { error } = await this.client.from('roles').select('id').limit(1);
    if (error) {
      throw new Error(`Supabase connection check failed: ${error.message}. Ensure migrations are applied.`);
    }
  }

  async close(): Promise<void> {
    // Supabase HTTP client is stateless
  }

  async getRoleIdByCode(code: RoleCode): Promise<string> {
    const { data, error } = await this.client.from('roles').select('id').eq('code', code).single();
    if (error || !data) throw new Error(`Role ${code} not found`);
    return data.id;
  }

  async getUserByEmail(email: string, schoolCode?: string): Promise<UserWithPassword | null> {
    if (schoolCode) {
      const school = await this.getSchoolByCode(schoolCode);
      if (!school) return null;
      const { data } = await this.client
        .from('users')
        .select('*')
        .eq('school_id', school.id)
        .ilike('email', email)
        .maybeSingle();
      return (data as UserWithPassword) ?? null;
    }
    const { data } = await this.client.from('users').select('*').ilike('email', email).limit(1).maybeSingle();
    return (data as UserWithPassword) ?? null;
  }

  async getUserById(id: string): Promise<User | null> {
    const { data } = await this.client
      .from('users')
      .select('id, school_id, role_id, role_code, email, full_name, teacher_id, is_active, last_login_at, created_at, updated_at')
      .eq('id', id)
      .maybeSingle();
    return (data as User) ?? null;
  }

  async getUserByAuthId(authUserId: string): Promise<User | null> {
    const { data } = await this.client
      .from('users')
      .select('id, school_id, role_id, role_code, email, full_name, teacher_id, is_active, last_login_at, created_at, updated_at')
      .eq('auth_user_id', authUserId)
      .maybeSingle();
    return (data as User) ?? null;
  }

  async listUsersBySchool(schoolId: string): Promise<User[]> {
    const { data, error } = await this.client
      .from('users')
      .select('id, school_id, role_id, role_code, email, full_name, teacher_id, is_active, last_login_at, created_at, updated_at')
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as User[]) ?? [];
  }

  async createUser(data: Omit<UserWithPassword, 'id' | 'created_at' | 'updated_at'>): Promise<User> {
    const { data: created, error } = await this.client
      .from('users')
      .insert({ ...data, email: data.email.toLowerCase() })
      .select('id, school_id, role_id, role_code, email, full_name, teacher_id, is_active, last_login_at, created_at, updated_at')
      .single();
    if (error) throw new Error(error.message);
    return created as User;
  }

  async updateUser(schoolId: string, userId: string, patch: Partial<UserWithPassword>): Promise<User | null> {
    const { data, error } = await this.client
      .from('users')
      .update(patch)
      .eq('school_id', schoolId)
      .eq('id', userId)
      .select('id, school_id, role_id, role_code, email, full_name, teacher_id, is_active, failed_login_attempts, locked_until, last_login_at, created_at, updated_at')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as User) ?? null;
  }

  async updateUserLoginSecurity(
    userId: string,
    patch: { failed_login_attempts: number; locked_until: string | null; last_login_at?: string | null },
  ): Promise<void> {
    const { error } = await this.client.from('users').update(patch).eq('id', userId);
    if (error) throw new Error(error.message);
  }

  async linkAuthUserId(userId: string, authUserId: string): Promise<void> {
    const { error } = await this.client.from('users').update({ auth_user_id: authUserId }).eq('id', userId);
    if (error) throw new Error(error.message);
  }

  async getSchoolById(schoolId: string): Promise<School | null> {
    const { data } = await this.client.from('schools').select('*').eq('id', schoolId).maybeSingle();
    return (data as School) ?? null;
  }

  async getSchoolByCode(code: string): Promise<School | null> {
    const { data } = await this.client.from('schools').select('*').ilike('code', code).maybeSingle();
    return (data as School) ?? null;
  }

  async listSchools(): Promise<School[]> {
    const { data, error } = await this.client.from('schools').select('*').order('name');
    if (error) throw new Error(error.message);
    return (data as School[]) ?? [];
  }

  async createSchool(data: Omit<School, 'id' | 'created_at' | 'updated_at'>): Promise<School> {
    const { data: created, error } = await this.client.from('schools').insert(data).select('*').single();
    if (error) throw new Error(error.message);
    return created as School;
  }

  async updateSchool(schoolId: string, patch: Partial<School>): Promise<School | null> {
    const { data, error } = await this.client.from('schools').update(patch).eq('id', schoolId).select('*').maybeSingle();
    if (error) throw new Error(error.message);
    return (data as School) ?? null;
  }

  async list<T>(table: string, schoolId: string, filters: FilterMap = {}, orderBy?: string): Promise<T[]> {
    let q = this.client.from(table).select('*').eq('school_id', schoolId);
    for (const [k, v] of Object.entries(filters)) {
      if (v === undefined) continue;
      if (v === null) q = q.is(k, null);
      else q = q.eq(k, v);
    }
    if (orderBy) {
      const first = orderBy.split(',')[0].trim();
      const [col, dir] = first.split(/\s+/);
      q = q.order(col, { ascending: (dir ?? 'ASC').toUpperCase() !== 'DESC' });
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data as T[]) ?? [];
  }

  async getOne<T>(table: string, schoolId: string, id: string): Promise<T | null> {
    const { data } = await this.client.from(table).select('*').eq('school_id', schoolId).eq('id', id).maybeSingle();
    return (data as T) ?? null;
  }

  async insert<T>(table: string, row: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.client.from(table).insert(row).select('*').single();
    if (error) throw new Error(error.message);
    return data as T;
  }

  async insertMany<T>(table: string, rows: Record<string, unknown>[]): Promise<T[]> {
    if (rows.length === 0) return [];
    const { data, error } = await this.client.from(table).insert(rows).select('*');
    if (error) throw new Error(error.message);
    return (data as T[]) ?? [];
  }

  async update<T>(table: string, schoolId: string, id: string, patch: Record<string, unknown>): Promise<T | null> {
    const { data, error } = await this.client
      .from(table)
      .update(patch)
      .eq('school_id', schoolId)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as T) ?? null;
  }

  async upsert<T>(table: string, row: Record<string, unknown>, conflictColumns: string[]): Promise<T> {
    const { data, error } = await this.client
      .from(table)
      .upsert(row, { onConflict: conflictColumns.join(',') })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as T;
  }

  async remove(table: string, schoolId: string, id: string): Promise<boolean> {
    const { error, count } = await this.client
      .from(table)
      .delete({ count: 'exact' })
      .eq('school_id', schoolId)
      .eq('id', id);
    if (error) throw new Error(error.message);
    return (count ?? 0) > 0;
  }

  async removeWhere(table: string, schoolId: string, filters: FilterMap): Promise<number> {
    let q = this.client.from(table).delete({ count: 'exact' }).eq('school_id', schoolId);
    for (const [k, v] of Object.entries(filters)) {
      if (v === undefined) continue;
      if (v === null) q = q.is(k, null);
      else q = q.eq(k, v);
    }
    const { error, count } = await q;
    if (error) throw new Error(error.message);
    return count ?? 0;
  }

  async listTeachersEnriched(schoolId: string, academicYearId?: string): Promise<Teacher[]> {
    const teachers = await this.list<Teacher>('teachers', schoolId, {}, 'full_name ASC');
    const tsRows = await this.list<{ teacher_id: string; subject_id: string }>('teacher_subjects', schoolId);
    const tcRows = await this.list<NonNullable<Teacher['class_assignments']>[number]>(
      'teacher_classes',
      schoolId,
      academicYearId ? { academic_year_id: academicYearId } : {},
    );
    const subMap = new Map<string, string[]>();
    for (const r of tsRows) {
      if (!subMap.has(r.teacher_id)) subMap.set(r.teacher_id, []);
      subMap.get(r.teacher_id)!.push(r.subject_id);
    }
    const clsMap = new Map<string, Teacher['class_assignments']>();
    for (const r of tcRows) {
      if (!clsMap.has(r.teacher_id)) clsMap.set(r.teacher_id, []);
      clsMap.get(r.teacher_id)!.push(r);
    }
    return teachers.map((t) => ({
      ...t,
      subject_ids: subMap.get(t.id) ?? [],
      class_assignments: clsMap.get(t.id) ?? [],
    }));
  }

  async setTeacherRelations(
    schoolId: string,
    academicYearId: string,
    teacherId: string,
    subjectIds: string[],
    classAssignments: Array<{ class_id: string; section_id?: string | null; subject_id?: string | null; is_class_teacher: boolean }>,
  ): Promise<void> {
    await this.removeWhere('teacher_subjects', schoolId, { teacher_id: teacherId });
    if (subjectIds.length > 0) {
      await this.insertMany(
        'teacher_subjects',
        Array.from(new Set(subjectIds)).map((sid) => ({
          school_id: schoolId,
          teacher_id: teacherId,
          subject_id: sid,
          proficiency_level: 'primary',
        })),
      );
    }
    await this.removeWhere('teacher_classes', schoolId, { academic_year_id: academicYearId, teacher_id: teacherId });
    if (classAssignments.length > 0) {
      await this.insertMany(
        'teacher_classes',
        classAssignments.map((ca) => ({
          school_id: schoolId,
          academic_year_id: academicYearId,
          teacher_id: teacherId,
          class_id: ca.class_id,
          section_id: ca.section_id ?? null,
          subject_id: ca.subject_id ?? null,
          is_class_teacher: ca.is_class_teacher,
        })),
      );
    }
  }

  async activateAcademicYear(schoolId: string, yearId: string): Promise<AcademicYear | null> {
    await this.client.from('academic_years').update({ is_active: false }).eq('school_id', schoolId);
    const { data, error } = await this.client
      .from('academic_years')
      .update({ is_active: true, is_archived: false })
      .eq('school_id', schoolId)
      .eq('id', yearId)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as AcademicYear) ?? null;
  }

  async copyAcademicYearData(schoolId: string, fromYearId: string, toYearId: string): Promise<void> {
    const wds = await this.list<Record<string, unknown>>('working_days', schoolId, { academic_year_id: fromYearId });
    if (wds.length > 0) {
      await this.insertMany(
        'working_days',
        wds.map(({ id: _id, created_at: _c, updated_at: _u, ...rest }) => ({ ...rest, academic_year_id: toYearId })),
      );
    }
    const periods = await this.list<Record<string, unknown>>('periods', schoolId, { academic_year_id: fromYearId });
    if (periods.length > 0) {
      await this.insertMany(
        'periods',
        periods.map(({ id: _id, created_at: _c, updated_at: _u, ...rest }) => ({ ...rest, academic_year_id: toYearId })),
      );
    }
    const classes = await this.list<{ id: string } & Record<string, unknown>>('classes', schoolId, { academic_year_id: fromYearId });
    const classMap = new Map<string, string>();
    for (const c of classes) {
      const { id: oldId, created_at: _c, updated_at: _u, ...rest } = c;
      const inserted = await this.insert<{ id: string }>('classes', { ...rest, academic_year_id: toYearId });
      classMap.set(oldId, inserted.id);
    }
    const sections = await this.list<{ id: string; class_id: string } & Record<string, unknown>>('sections', schoolId, {
      academic_year_id: fromYearId,
    });
    const secMap = new Map<string, string>();
    for (const s of sections) {
      const mappedClass = classMap.get(s.class_id);
      if (!mappedClass) continue;
      const { id: oldId, created_at: _c, updated_at: _u, ...rest } = s;
      const inserted = await this.insert<{ id: string }>('sections', {
        ...rest,
        class_id: mappedClass,
        academic_year_id: toYearId,
      });
      secMap.set(oldId, inserted.id);
    }
    const subjects = await this.list<{ id: string } & Record<string, unknown>>('subjects', schoolId, {
      academic_year_id: fromYearId,
    });
    const subMap = new Map<string, string>();
    for (const sub of subjects) {
      const { id: oldId, created_at: _c, updated_at: _u, ...rest } = sub;
      const inserted = await this.insert<{ id: string }>('subjects', { ...rest, academic_year_id: toYearId });
      subMap.set(oldId, inserted.id);
    }
    const reqs = await this.list<{ class_id: string; section_id?: string | null; subject_id: string } & Record<string, unknown>>(
      'subject_requirements',
      schoolId,
      { academic_year_id: fromYearId },
    );
    const newReqs = reqs
      .filter((r) => classMap.has(r.class_id) && subMap.has(r.subject_id))
      .map(({ id: _id, created_at: _c, updated_at: _u, ...r }) => ({
        ...r,
        academic_year_id: toYearId,
        class_id: classMap.get(r.class_id)!,
        section_id: r.section_id ? secMap.get(r.section_id) ?? null : null,
        subject_id: subMap.get(r.subject_id)!,
      }));
    if (newReqs.length > 0) await this.insertMany('subject_requirements', newReqs);
  }

  async saveTimetableVersionWithEntries(params: {
    schoolId: string;
    academicYearId: string;
    name: string;
    createdBy: string;
    summary: GenerationSummary;
    entries: Omit<TimetableEntry, 'id'>[];
  }): Promise<{ version: TimetableVersion; entries: TimetableEntry[] }> {
    const existing = await this.list<TimetableVersion>(
      'timetable_versions',
      params.schoolId,
      { academic_year_id: params.academicYearId },
      'version_number DESC',
    );
    const nextVersionNumber = (existing[0]?.version_number ?? 0) + 1;
    const version = await this.insert<TimetableVersion>('timetable_versions', {
      school_id: params.schoolId,
      academic_year_id: params.academicYearId,
      version_number: nextVersionNumber,
      name: params.name,
      status: 'draft',
      generation_summary: params.summary,
      created_by: params.createdBy,
    });
    const entries = await this.insertMany<TimetableEntry>(
      'timetable_entries',
      params.entries.map((e) => ({ ...e, version_id: version.id })),
    );
    return { version, entries };
  }

  async publishTimetableVersion(
    schoolId: string,
    academicYearId: string,
    versionId: string,
    approvedBy: string,
  ): Promise<TimetableVersion | null> {
    await this.client
      .from('timetable_versions')
      .update({ status: 'approved' })
      .eq('school_id', schoolId)
      .eq('academic_year_id', academicYearId)
      .eq('status', 'published')
      .neq('id', versionId);

    const { data, error } = await this.client
      .from('timetable_versions')
      .update({ status: 'published', approved_by: approvedBy, published_at: new Date().toISOString() })
      .eq('school_id', schoolId)
      .eq('id', versionId)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as TimetableVersion) ?? null;
  }

  async getPublishedOrLatestVersion(schoolId: string, academicYearId: string): Promise<TimetableVersion | null> {
    const { data: pub } = await this.client
      .from('timetable_versions')
      .select('*')
      .eq('school_id', schoolId)
      .eq('academic_year_id', academicYearId)
      .eq('status', 'published')
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (pub) return pub as TimetableVersion;
    const { data: latest } = await this.client
      .from('timetable_versions')
      .select('*')
      .eq('school_id', schoolId)
      .eq('academic_year_id', academicYearId)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();
    return (latest as TimetableVersion) ?? null;
  }

  async createOrUpdateProxyPlan(params: {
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
  }): Promise<ProxyAssignment[]> {
    const results: ProxyAssignment[] = [];
    for (const item of params.planItems) {
      const { data: existing } = await this.client
        .from('proxy_assignments')
        .select('*')
        .eq('school_id', params.schoolId)
        .eq('timetable_entry_id', item.timetable_entry_id)
        .eq('proxy_date', item.proxy_date)
        .maybeSingle();

      let assignment: ProxyAssignment;
      if (existing && existing.status === 'assigned') {
        assignment = existing as ProxyAssignment;
      } else {
        assignment = await this.upsert<ProxyAssignment>(
          'proxy_assignments',
          {
            school_id: params.schoolId,
            academic_year_id: params.academicYearId,
            absence_id: item.absence_id,
            timetable_entry_id: item.timetable_entry_id,
            proxy_date: item.proxy_date,
            day_of_week: item.day_of_week,
            period_number: item.period_number,
            class_id: item.class_id,
            section_id: item.section_id,
            subject_id: item.subject_id,
            original_teacher_id: item.original_teacher_id,
            proxy_teacher_id: item.recommended_teacher_id,
            status: item.status,
            recommendation_priority: item.recommendation_priority,
            recommendation_reason: item.recommendation_reason,
            is_manual_override: false,
          },
          ['school_id', 'timetable_entry_id', 'proxy_date'],
        );
      }

      await this.removeWhere('proxy_candidates', params.schoolId, { proxy_assignment_id: assignment.id });
      if (item.candidates.length > 0) {
        await this.insertMany(
          'proxy_candidates',
          item.candidates.map((c) => ({
            school_id: params.schoolId,
            proxy_assignment_id: assignment.id,
            candidate_teacher_id: c.candidate_teacher_id,
            rank_order: c.rank_order,
            priority_tier: c.priority_tier,
            score: c.score,
            reason: c.reason,
            existing_teaching_periods: c.existing_teaching_periods,
            existing_proxy_duties: c.existing_proxy_duties,
            is_qualified_for_subject: c.is_qualified_for_subject,
          })),
        );
      }
      assignment.candidates = item.candidates;
      results.push(assignment);
    }
    return results;
  }

  async assignProxyAtomic(params: {
    schoolId: string;
    assignmentId: string;
    proxyTeacherId: string;
    approvedBy: string;
    isManualOverride: boolean;
    notes?: string;
  }): Promise<ProxyAssignment> {
    const { error } = await this.client.rpc('assign_proxy_atomic', {
      p_school_id: params.schoolId,
      p_assignment_id: params.assignmentId,
      p_proxy_teacher_id: params.proxyTeacherId,
      p_approved_by: params.approvedBy,
      p_is_manual_override: params.isManualOverride,
      p_notes: params.notes ?? '',
    });
    if (error) throw new Error(error.message);
    const updated = await this.getOne<ProxyAssignment>('proxy_assignments', params.schoolId, params.assignmentId);
    if (!updated) throw new Error('Updated proxy assignment not found');
    return updated;
  }

  async listProxyAssignmentsWithCandidates(schoolId: string, filters: FilterMap): Promise<ProxyAssignment[]> {
    const assignments = await this.list<ProxyAssignment>('proxy_assignments', schoolId, filters, 'proxy_date DESC');
    if (assignments.length === 0) return [];
    const teachers = await this.list<Teacher>('teachers', schoolId);
    const categories = await this.list<{ id: string; name: string }>('teacher_categories', schoolId);
    const teacherMap = new Map(teachers.map((t) => [t.id, t]));
    const catMap = new Map(categories.map((c) => [c.id, c.name]));

    const allCands = await this.list<Record<string, unknown>>('proxy_candidates', schoolId, {}, 'rank_order ASC');
    const candByAssign = new Map<string, ProxyCandidateSummary[]>();
    for (const c of allCands) {
      const aid = c.proxy_assignment_id as string;
      const t = teacherMap.get(c.candidate_teacher_id as string);
      if (!candByAssign.has(aid)) candByAssign.set(aid, []);
      candByAssign.get(aid)!.push({
        candidate_teacher_id: c.candidate_teacher_id as string,
        teacher_name: t?.full_name ?? 'Teacher',
        employee_id: t?.employee_id ?? '',
        category_name: t?.category_id ? catMap.get(t.category_id) ?? 'Teacher' : 'Teacher',
        rank_order: Number(c.rank_order),
        priority_tier: Number(c.priority_tier),
        score: Number(c.score),
        reason: String(c.reason),
        existing_teaching_periods: Number(c.existing_teaching_periods),
        existing_proxy_duties: Number(c.existing_proxy_duties),
        is_qualified_for_subject: Boolean(c.is_qualified_for_subject),
        teaches_same_class: false,
        availability_status: 'available',
      });
    }

    return assignments.map((pa) => ({
      ...pa,
      candidates: candByAssign.get(pa.id) ?? [],
    }));
  }

  async createNotification(data: Omit<Notification, 'id' | 'created_at' | 'is_read' | 'read_at'>): Promise<Notification> {
    return this.insert<Notification>('notifications', { ...data, is_read: false });
  }

  async createAuditLog(data: Omit<AuditLog, 'id' | 'created_at'>): Promise<AuditLog> {
    return this.insert<AuditLog>('audit_logs', data);
  }

  async listSubscriptionPlans(): Promise<SubscriptionPlan[]> {
    const { data, error } = await this.client.from('subscription_plans').select('*').order('duration_days');
    if (error) throw new Error(error.message);
    return (data as SubscriptionPlan[]) ?? [];
  }

  async upsertSubscriptionPlan(
    plan: Partial<SubscriptionPlan> & { code: string; name: string; billing_cycle: 'trial' | 'monthly' | 'annual'; duration_days: number; price_amount: number },
  ): Promise<SubscriptionPlan> {
    return this.upsert<SubscriptionPlan>('subscription_plans', plan as Record<string, unknown>, ['code']);
  }

  async deleteSubscriptionPlan(id: string): Promise<boolean> {
    const { error, count } = await this.client.from('subscription_plans').delete({ count: 'exact' }).eq('id', id);
    if (error) throw new Error(error.message);
    return (count ?? 0) > 0;
  }

  async getSchoolSubscription(schoolId: string): Promise<SchoolSubscription | null> {
    const { data } = await this.client.from('school_subscriptions').select('*').eq('school_id', schoolId).maybeSingle();
    return (data as SchoolSubscription) ?? null;
  }

  async listAllSchoolSubscriptions(): Promise<SchoolSubscription[]> {
    const { data, error } = await this.client.from('school_subscriptions').select('*').order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as SchoolSubscription[]) ?? [];
  }

  async upsertSchoolSubscription(sub: Partial<SchoolSubscription> & { school_id: string }): Promise<SchoolSubscription> {
    return this.upsert<SchoolSubscription>('school_subscriptions', sub as Record<string, unknown>, ['school_id']);
  }

  async recordSubscriptionPayment(payment: Omit<SubscriptionPayment, 'id' | 'created_at'>): Promise<SubscriptionPayment> {
    return this.insert<SubscriptionPayment>('subscription_payments', payment as Record<string, unknown>);
  }

  async listSubscriptionPayments(schoolId?: string): Promise<SubscriptionPayment[]> {
    let q = this.client.from('subscription_payments').select('*').order('paid_at', { ascending: false });
    if (schoolId) q = q.eq('school_id', schoolId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data as SubscriptionPayment[]) ?? [];
  }

  async listAllAuditLogsGlobal(filters: { schoolId?: string; limit?: number } = {}): Promise<Array<AuditLog & { school_name?: string; user_name?: string; user_role?: string }>> {
    let q = this.client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(filters.limit ?? 300);
    if (filters.schoolId) q = q.eq('school_id', filters.schoolId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const [schools, users] = await Promise.all([this.listSchools(), this.listAllUsersGlobal()]);
    const schoolMap = new Map(schools.map((s) => [s.id, s.name]));
    const userMap = new Map(users.map((u) => [u.id, u]));
    return ((data as AuditLog[]) ?? []).map((a) => {
      const actor = a.user_id ? userMap.get(a.user_id) : undefined;
      return {
        ...a,
        school_name: schoolMap.get(a.school_id),
        user_name: actor?.full_name,
        user_role: actor?.role_code,
      };
    });
  }

  async listAllUsersGlobal(): Promise<Array<User & { school_name?: string }>> {
    const { data, error } = await this.client
      .from('users')
      .select('id, school_id, role_id, role_code, email, full_name, teacher_id, is_active, failed_login_attempts, locked_until, last_login_at, created_at, updated_at')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    const schools = await this.listSchools();
    const schoolMap = new Map(schools.map((s) => [s.id, s.name]));
    return ((data as User[]) ?? []).map((u) => ({
      ...u,
      school_name: u.school_id ? schoolMap.get(u.school_id) : 'Platform',
    }));
  }
}
