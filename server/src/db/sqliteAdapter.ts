import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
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

const JSON_COLUMNS = new Set([
  'permissions',
  'config_value',
  'applicable_days',
  'applicable_class_ids',
  'generation_summary',
  'priority_order',
  'category_priorities',
  'custom_rules',
  'affected_periods',
  'metadata',
  'payload',
]);

const BOOL_COLUMNS = new Set([
  'is_active',
  'is_archived',
  'is_working',
  'is_holiday',
  'is_exceptional_working_day',
  'requires_lab',
  'is_compulsory',
  'requires_double_period',
  'proxy_eligible',
  'is_system_default',
  'is_part_time',
  'is_class_teacher',
  'is_double_period',
  'is_locked',
  'prefer_same_subject',
  'prefer_same_class',
  'allow_manual_override',
  'require_principal_approval',
  'is_manual_override',
  'is_read',
  'auto_renew',
]);

function uuid(): string {
  return crypto.randomUUID();
}

function nowIso(): string {
  return new Date().toISOString();
}

function serializeValue(col: string, val: unknown): string | number | null {
  if (val === undefined || val === null) return null;
  if (JSON_COLUMNS.has(col)) return typeof val === 'string' ? val : JSON.stringify(val);
  if (BOOL_COLUMNS.has(col) || typeof val === 'boolean') return val ? 1 : 0;
  return val as string | number;
}

function hydrateRow<T>(row: Record<string, unknown> | undefined): T | null {
  if (!row) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined) {
      out[k] = v;
    } else if (JSON_COLUMNS.has(k) && typeof v === 'string') {
      try {
        out[k] = JSON.parse(v);
      } catch {
        out[k] = v;
      }
    } else if (BOOL_COLUMNS.has(k)) {
      out[k] = Boolean(v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

export class SqliteAdapter implements DatabaseAdapter {
  readonly providerName = 'local' as const;
  private db!: DatabaseSync;
  private dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  async init(): Promise<void> {
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.createSchema();
  }

  async close(): Promise<void> {
    this.db?.close();
  }

  private runTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  private createSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schools (
        id TEXT PRIMARY KEY,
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
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS roles (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        permissions TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        school_id TEXT REFERENCES schools(id) ON DELETE CASCADE,
        role_id TEXT NOT NULL REFERENCES roles(id),
        role_code TEXT NOT NULL,
        email TEXT NOT NULL,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL DEFAULT '',
        auth_user_id TEXT,
        teacher_id TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        failed_login_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        last_login_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, email)
      );

      CREATE TABLE IF NOT EXISTS academic_years (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0,
        copied_from_year_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, name)
      );

      CREATE TABLE IF NOT EXISTS school_configurations (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT REFERENCES academic_years(id) ON DELETE CASCADE,
        config_key TEXT NOT NULL,
        config_value TEXT NOT NULL DEFAULT '{}',
        updated_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, academic_year_id, config_key)
      );

      CREATE TABLE IF NOT EXISTS working_days (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        day_of_week INTEGER NOT NULL,
        day_name TEXT NOT NULL,
        is_working INTEGER NOT NULL DEFAULT 1,
        schedule_type TEXT NOT NULL DEFAULT 'regular',
        custom_start_time TEXT,
        custom_end_time TEXT,
        notes TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, academic_year_id, day_of_week)
      );

      CREATE TABLE IF NOT EXISTS school_timings (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        day_of_week INTEGER,
        specific_date TEXT,
        is_holiday INTEGER NOT NULL DEFAULT 0,
        is_exceptional_working_day INTEGER NOT NULL DEFAULT 0,
        start_time TEXT,
        end_time TEXT,
        description TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS classes (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        display_order INTEGER NOT NULL DEFAULT 1,
        level_group TEXT DEFAULT 'General',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, academic_year_id, name)
      );

      CREATE TABLE IF NOT EXISTS classrooms (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        room_type TEXT NOT NULL DEFAULT 'classroom',
        capacity INTEGER NOT NULL DEFAULT 40,
        floor TEXT DEFAULT '',
        building TEXT DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, code)
      );

      CREATE TABLE IF NOT EXISTS sections (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        default_classroom_id TEXT REFERENCES classrooms(id) ON DELETE SET NULL,
        class_teacher_id TEXT,
        student_count INTEGER DEFAULT 30,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, academic_year_id, class_id, name)
      );

      CREATE TABLE IF NOT EXISTS subjects (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        subject_type TEXT NOT NULL DEFAULT 'theory',
        requires_lab INTEGER NOT NULL DEFAULT 0,
        preferred_room_type TEXT DEFAULT 'classroom',
        default_period_preference TEXT NOT NULL DEFAULT 'single',
        is_compulsory INTEGER NOT NULL DEFAULT 1,
        difficulty_level INTEGER NOT NULL DEFAULT 2,
        preferred_time_slot TEXT DEFAULT 'any',
        color_hex TEXT DEFAULT '#2563EB',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, academic_year_id, code)
      );

      CREATE TABLE IF NOT EXISTS subject_requirements (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        section_id TEXT REFERENCES sections(id) ON DELETE CASCADE,
        subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        periods_per_week INTEGER NOT NULL,
        requires_double_period INTEGER NOT NULL DEFAULT 0,
        double_periods_per_week INTEGER NOT NULL DEFAULT 0,
        requires_lab INTEGER NOT NULL DEFAULT 0,
        is_compulsory INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, academic_year_id, class_id, section_id, subject_id)
      );

      CREATE TABLE IF NOT EXISTS teacher_categories (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        description TEXT DEFAULT '',
        proxy_eligible INTEGER NOT NULL DEFAULT 1,
        proxy_priority INTEGER NOT NULL DEFAULT 10,
        is_system_default INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, code)
      );

      CREATE TABLE IF NOT EXISTS teachers (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        category_id TEXT REFERENCES teacher_categories(id) ON DELETE SET NULL,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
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
        is_part_time INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, employee_id),
        UNIQUE (school_id, email)
      );

      CREATE TABLE IF NOT EXISTS teacher_subjects (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        proficiency_level TEXT DEFAULT 'primary',
        created_at TEXT NOT NULL,
        UNIQUE (school_id, teacher_id, subject_id)
      );

      CREATE TABLE IF NOT EXISTS teacher_classes (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        section_id TEXT REFERENCES sections(id) ON DELETE CASCADE,
        subject_id TEXT REFERENCES subjects(id) ON DELETE CASCADE,
        is_class_teacher INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS periods (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        day_of_week INTEGER,
        period_number INTEGER NOT NULL,
        name TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        session_type TEXT NOT NULL DEFAULT 'teaching',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS breaks (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        break_type TEXT NOT NULL DEFAULT 'short_break',
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        after_period_number INTEGER DEFAULT 0,
        applicable_days TEXT NOT NULL DEFAULT '[1,2,3,4,5,6]',
        applicable_class_ids TEXT NOT NULL DEFAULT '[]',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS teacher_availability (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        day_of_week INTEGER NOT NULL,
        period_number INTEGER NOT NULL,
        availability_status TEXT NOT NULL DEFAULT 'available',
        effective_from TEXT,
        effective_to TEXT,
        notes TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, academic_year_id, teacher_id, day_of_week, period_number)
      );

      CREATE TABLE IF NOT EXISTS timetable_versions (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        generation_summary TEXT NOT NULL DEFAULT '{}',
        created_by TEXT,
        approved_by TEXT,
        published_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, academic_year_id, version_number)
      );

      CREATE TABLE IF NOT EXISTS timetable_entries (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        version_id TEXT NOT NULL REFERENCES timetable_versions(id) ON DELETE CASCADE,
        class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        section_id TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
        day_of_week INTEGER NOT NULL,
        period_number INTEGER NOT NULL,
        subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        classroom_id TEXT REFERENCES classrooms(id) ON DELETE SET NULL,
        is_double_period INTEGER NOT NULL DEFAULT 0,
        is_locked INTEGER NOT NULL DEFAULT 0,
        notes TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (version_id, section_id, day_of_week, period_number)
      );

      CREATE TABLE IF NOT EXISTS timetable_locks (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        version_id TEXT NOT NULL REFERENCES timetable_versions(id) ON DELETE CASCADE,
        entry_id TEXT NOT NULL REFERENCES timetable_entries(id) ON DELETE CASCADE,
        locked_by TEXT,
        reason TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        UNIQUE (version_id, entry_id)
      );

      CREATE TABLE IF NOT EXISTS proxy_rules (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT REFERENCES academic_years(id) ON DELETE CASCADE,
        max_proxy_per_day INTEGER NOT NULL DEFAULT 2,
        max_consecutive_proxy INTEGER NOT NULL DEFAULT 2,
        max_total_periods_per_day INTEGER NOT NULL DEFAULT 7,
        prefer_same_subject INTEGER NOT NULL DEFAULT 1,
        prefer_same_class INTEGER NOT NULL DEFAULT 1,
        allow_manual_override INTEGER NOT NULL DEFAULT 1,
        require_principal_approval INTEGER NOT NULL DEFAULT 1,
        priority_order TEXT NOT NULL,
        category_priorities TEXT NOT NULL DEFAULT '[]',
        custom_rules TEXT NOT NULL DEFAULT '[]',
        updated_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, academic_year_id)
      );

      CREATE TABLE IF NOT EXISTS teacher_absences (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        absence_date TEXT NOT NULL,
        absence_type TEXT NOT NULL DEFAULT 'full_day',
        affected_periods TEXT NOT NULL DEFAULT '[]',
        reason TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        recorded_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS proxy_assignments (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        absence_id TEXT NOT NULL REFERENCES teacher_absences(id) ON DELETE CASCADE,
        timetable_entry_id TEXT NOT NULL REFERENCES timetable_entries(id) ON DELETE CASCADE,
        proxy_date TEXT NOT NULL,
        day_of_week INTEGER NOT NULL,
        period_number INTEGER NOT NULL,
        class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        section_id TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
        subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        original_teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        proxy_teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        recommendation_priority INTEGER,
        recommendation_reason TEXT DEFAULT '',
        is_manual_override INTEGER NOT NULL DEFAULT 0,
        approved_by TEXT,
        approved_at TEXT,
        notes TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (school_id, timetable_entry_id, proxy_date)
      );

      CREATE TABLE IF NOT EXISTS proxy_candidates (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        proxy_assignment_id TEXT NOT NULL REFERENCES proxy_assignments(id) ON DELETE CASCADE,
        candidate_teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        rank_order INTEGER NOT NULL,
        priority_tier INTEGER NOT NULL,
        score REAL NOT NULL,
        reason TEXT NOT NULL,
        existing_teaching_periods INTEGER NOT NULL DEFAULT 0,
        existing_proxy_duties INTEGER NOT NULL DEFAULT 0,
        is_qualified_for_subject INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        notification_type TEXT NOT NULL DEFAULT 'info',
        metadata TEXT NOT NULL DEFAULT '{}',
        is_read INTEGER NOT NULL DEFAULT 0,
        read_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        user_id TEXT,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        summary TEXT NOT NULL,
        payload TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS subscription_plans (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        billing_cycle TEXT NOT NULL,
        duration_days INTEGER NOT NULL,
        price_amount REAL NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'INR',
        max_teachers INTEGER NOT NULL DEFAULT 200,
        max_classes INTEGER NOT NULL DEFAULT 100,
        description TEXT DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS school_subscriptions (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
        plan_id TEXT REFERENCES subscription_plans(id) ON DELETE SET NULL,
        plan_code TEXT NOT NULL DEFAULT 'trial_7d',
        plan_name TEXT NOT NULL DEFAULT '7-Day Free Trial',
        billing_cycle TEXT NOT NULL DEFAULT 'trial',
        status TEXT NOT NULL DEFAULT 'trial',
        started_at TEXT NOT NULL,
        trial_ends_at TEXT NOT NULL,
        current_period_start TEXT NOT NULL,
        current_period_end TEXT NOT NULL,
        auto_renew INTEGER NOT NULL DEFAULT 0,
        notes TEXT DEFAULT '',
        managed_by_user_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS subscription_payments (
        id TEXT PRIMARY KEY,
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        subscription_id TEXT NOT NULL REFERENCES school_subscriptions(id) ON DELETE CASCADE,
        plan_id TEXT REFERENCES subscription_plans(id) ON DELETE SET NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'INR',
        payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
        reference_no TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'paid',
        paid_at TEXT NOT NULL,
        notes TEXT DEFAULT '',
        recorded_by TEXT,
        created_at TEXT NOT NULL
      );
    `);

    // Safe column upgrades for existing local DBs
    const prCols = this.db.prepare('PRAGMA table_info(proxy_rules)').all() as Array<{ name: string }>;
    if (!prCols.some((c) => c.name === 'custom_rules')) {
      this.db.exec("ALTER TABLE proxy_rules ADD COLUMN custom_rules TEXT NOT NULL DEFAULT '[]';");
    }

    const userCols = this.db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string; notnull: number }>;
    if (!userCols.some((c) => c.name === 'failed_login_attempts')) {
      this.db.exec('ALTER TABLE users ADD COLUMN failed_login_attempts INTEGER NOT NULL DEFAULT 0;');
    }
    if (!userCols.some((c) => c.name === 'locked_until')) {
      this.db.exec('ALTER TABLE users ADD COLUMN locked_until TEXT;');
    }
    const schoolIdCol = userCols.find((c) => c.name === 'school_id');
    if (schoolIdCol && schoolIdCol.notnull === 1) {
      this.db.exec('PRAGMA foreign_keys = OFF;');
      this.db.exec(`
        CREATE TABLE users_new (
          id TEXT PRIMARY KEY,
          school_id TEXT REFERENCES schools(id) ON DELETE CASCADE,
          role_id TEXT NOT NULL REFERENCES roles(id),
          role_code TEXT NOT NULL,
          email TEXT NOT NULL,
          full_name TEXT NOT NULL,
          password_hash TEXT NOT NULL DEFAULT '',
          auth_user_id TEXT,
          teacher_id TEXT,
          is_active INTEGER NOT NULL DEFAULT 1,
          last_login_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE (school_id, email)
        );
        INSERT INTO users_new SELECT * FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);
      this.db.exec('PRAGMA foreign_keys = ON;');
    }

    // Seed system roles
    const now = nowIso();
    const roles: Array<[RoleCode, string, string, string[]]> = [
      ['super_admin', 'Platform Super Admin', 'Full cross-school platform control', ['platform:*']],
      ['principal', 'Principal / School Admin', 'Full school control', ['*']],
      ['timetable_admin', 'Timetable Administrator', 'Manage timetables & proxies', ['config:*', 'timetable:*', 'proxy:*', 'reports:read']],
      ['teacher', 'Teacher', 'Personal timetable and proxy duties', ['portal:read']],
    ];
    const insertRole = this.db.prepare(
      'INSERT OR IGNORE INTO roles (id, code, name, description, permissions, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (const [code, name, desc, perms] of roles) {
      insertRole.run(uuid(), code, name, desc, JSON.stringify(perms), now);
    }
  }

  async getRoleIdByCode(code: RoleCode): Promise<string> {
    const row = this.db.prepare('SELECT id FROM roles WHERE code = ?').get(code) as { id: string } | undefined;
    if (!row) throw new Error(`Role ${code} not found`);
    return row.id;
  }

  async getUserByEmail(email: string, schoolCode?: string): Promise<UserWithPassword | null> {
    if (schoolCode) {
      const row = this.db
        .prepare(
          `SELECT u.* FROM users u
           JOIN schools s ON s.id = u.school_id
           WHERE LOWER(u.email) = LOWER(?) AND LOWER(s.code) = LOWER(?) LIMIT 1`,
        )
        .get(email, schoolCode) as Record<string, unknown> | undefined;
      return hydrateRow<UserWithPassword>(row);
    }
    const row = this.db
      .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1')
      .get(email) as Record<string, unknown> | undefined;
    return hydrateRow<UserWithPassword>(row);
  }

  async getUserById(id: string): Promise<User | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    const hydrated = hydrateRow<UserWithPassword>(row);
    if (!hydrated) return null;
    const { password_hash: _, ...safe } = hydrated;
    return safe;
  }

  async getUserByAuthId(authUserId: string): Promise<User | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE auth_user_id = ?').get(authUserId) as Record<string, unknown> | undefined;
    const hydrated = hydrateRow<UserWithPassword>(row);
    if (!hydrated) return null;
    const { password_hash: _, ...safe } = hydrated;
    return safe;
  }

  async listUsersBySchool(schoolId: string): Promise<User[]> {
    const rows = this.db
      .prepare('SELECT * FROM users WHERE school_id = ? ORDER BY created_at DESC')
      .all(schoolId) as Record<string, unknown>[];
    return rows.map((r) => {
      const h = hydrateRow<UserWithPassword>(r)!;
      const { password_hash: _, ...safe } = h;
      return safe;
    });
  }

  async createUser(data: Omit<UserWithPassword, 'id' | 'created_at' | 'updated_at'>): Promise<User> {
    const id = uuid();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO users (id, school_id, role_id, role_code, email, full_name, password_hash, auth_user_id, teacher_id, is_active, last_login_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        data.school_id,
        data.role_id,
        data.role_code,
        data.email.toLowerCase(),
        data.full_name,
        data.password_hash,
        data.auth_user_id ?? null,
        data.teacher_id ?? null,
        data.is_active ? 1 : 0,
        data.last_login_at ?? null,
        now,
        now,
      );
    return (await this.getUserById(id))!;
  }

  async updateUser(schoolId: string, userId: string, patch: Partial<UserWithPassword>): Promise<User | null> {
    const updated = await this.update<UserWithPassword>('users', schoolId, userId, patch as Record<string, unknown>);
    if (!updated) return null;
    const { password_hash: _, ...safe } = updated;
    return safe;
  }

  async updateUserLoginSecurity(
    userId: string,
    patch: { failed_login_attempts: number; locked_until: string | null; last_login_at?: string | null },
  ): Promise<void> {
    if (patch.last_login_at !== undefined) {
      this.db
        .prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ?, last_login_at = ?, updated_at = ? WHERE id = ?')
        .run(patch.failed_login_attempts, patch.locked_until, patch.last_login_at, nowIso(), userId);
    } else {
      this.db
        .prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?')
        .run(patch.failed_login_attempts, patch.locked_until, nowIso(), userId);
    }
  }

  async linkAuthUserId(userId: string, authUserId: string): Promise<void> {
    this.db.prepare('UPDATE users SET auth_user_id = ?, updated_at = ? WHERE id = ?').run(authUserId, nowIso(), userId);
  }

  async getSchoolById(schoolId: string): Promise<School | null> {
    const row = this.db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId) as Record<string, unknown> | undefined;
    return hydrateRow<School>(row);
  }

  async getSchoolByCode(code: string): Promise<School | null> {
    const row = this.db
      .prepare('SELECT * FROM schools WHERE LOWER(code) = LOWER(?)')
      .get(code) as Record<string, unknown> | undefined;
    return hydrateRow<School>(row);
  }

  async listSchools(): Promise<School[]> {
    const rows = this.db.prepare('SELECT * FROM schools ORDER BY name ASC').all() as Record<string, unknown>[];
    return rows.map((r) => hydrateRow<School>(r)!);
  }

  async createSchool(data: Omit<School, 'id' | 'created_at' | 'updated_at'>): Promise<School> {
    const id = uuid();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO schools (id, name, code, address, city, state, country, phone, email, website, principal_name, logo_url, timezone, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        data.name,
        data.code,
        data.address,
        data.city,
        data.state,
        data.country,
        data.phone,
        data.email,
        data.website,
        data.principal_name,
        data.logo_url,
        data.timezone,
        data.is_active ? 1 : 0,
        now,
        now,
      );
    return (await this.getSchoolById(id))!;
  }

  async updateSchool(schoolId: string, patch: Partial<School>): Promise<School | null> {
    const allowed = Object.entries(patch).filter(([k]) => !['id', 'created_at'].includes(k));
    if (allowed.length === 0) return this.getSchoolById(schoolId);
    const sets = allowed.map(([k]) => `${k} = ?`).join(', ');
    const vals = allowed.map(([k, v]) => serializeValue(k, v));
    this.db.prepare(`UPDATE schools SET ${sets}, updated_at = ? WHERE id = ?`).run(...vals, nowIso(), schoolId);
    return this.getSchoolById(schoolId);
  }

  async list<T>(table: string, schoolId: string, filters: FilterMap = {}, orderBy?: string): Promise<T[]> {
    const clauses = ['school_id = ?'];
    const params: Array<string | number | null> = [schoolId];
    for (const [k, v] of Object.entries(filters)) {
      if (v === undefined) continue;
      if (v === null) {
        clauses.push(`${k} IS NULL`);
      } else {
        clauses.push(`${k} = ?`);
        params.push(serializeValue(k, v));
      }
    }
    const orderSql = orderBy ? ` ORDER BY ${orderBy}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM ${table} WHERE ${clauses.join(' AND ')}${orderSql}`)
      .all(...params) as Record<string, unknown>[];
    return rows.map((r) => hydrateRow<T>(r)!);
  }

  async getOne<T>(table: string, schoolId: string, id: string): Promise<T | null> {
    const row = this.db
      .prepare(`SELECT * FROM ${table} WHERE school_id = ? AND id = ?`)
      .get(schoolId, id) as Record<string, unknown> | undefined;
    return hydrateRow<T>(row);
  }

  async insert<T>(table: string, row: Record<string, unknown>): Promise<T> {
    const id = (row.id as string) || uuid();
    const now = nowIso();
    const full: Record<string, unknown> = { ...row, id };
    if (!('created_at' in full)) full.created_at = now;
    if (!('updated_at' in full) && this.tableHasUpdatedAt(table)) full.updated_at = now;

    const cols = Object.keys(full);
    const placeholders = cols.map(() => '?').join(', ');
    const vals = cols.map((c) => serializeValue(c, full[c]));
    this.db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`).run(...vals);
    const created = this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Record<string, unknown>;
    return hydrateRow<T>(created)!;
  }

  async insertMany<T>(table: string, rows: Record<string, unknown>[]): Promise<T[]> {
    if (rows.length === 0) return [];
    return this.runTransaction(() => {
      const out: T[] = [];
      const now = nowIso();
      const hasUpdatedAt = this.tableHasUpdatedAt(table);
      for (const row of rows) {
        const id = (row.id as string) || uuid();
        const full: Record<string, unknown> = { ...row, id };
        if (!('created_at' in full)) full.created_at = now;
        if (!('updated_at' in full) && hasUpdatedAt) full.updated_at = now;
        const cols = Object.keys(full);
        const placeholders = cols.map(() => '?').join(', ');
        const vals = cols.map((c) => serializeValue(c, full[c]));
        this.db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`).run(...vals);
        const created = this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Record<string, unknown>;
        out.push(hydrateRow<T>(created)!);
      }
      return out;
    });
  }

  async update<T>(table: string, schoolId: string, id: string, patch: Record<string, unknown>): Promise<T | null> {
    const entries = Object.entries(patch).filter(([k]) => !['id', 'school_id', 'created_at'].includes(k));
    if (entries.length === 0) return this.getOne<T>(table, schoolId, id);
    const sets = entries.map(([k]) => `${k} = ?`);
    const vals = entries.map(([k, v]) => serializeValue(k, v));
    if (this.tableHasUpdatedAt(table)) {
      sets.push('updated_at = ?');
      vals.push(nowIso());
    }
    this.db.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE school_id = ? AND id = ?`).run(...vals, schoolId, id);
    return this.getOne<T>(table, schoolId, id);
  }

  async upsert<T>(table: string, row: Record<string, unknown>, conflictColumns: string[]): Promise<T> {
    const id = (row.id as string) || uuid();
    const now = nowIso();
    const full: Record<string, unknown> = { ...row, id };
    if (!('created_at' in full)) full.created_at = now;
    if (!('updated_at' in full) && this.tableHasUpdatedAt(table)) full.updated_at = now;

    const cols = Object.keys(full);
    const placeholders = cols.map(() => '?').join(', ');
    const vals = cols.map((c) => serializeValue(c, full[c]));
    const updateCols = cols
      .filter((c) => !conflictColumns.includes(c) && c !== 'id' && c !== 'created_at')
      .map((c) => `${c} = excluded.${c}`);

    const sql =
      updateCols.length > 0
        ? `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT (${conflictColumns.join(', ')}) DO UPDATE SET ${updateCols.join(', ')}`
        : `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT (${conflictColumns.join(', ')}) DO NOTHING`;

    this.db.prepare(sql).run(...vals);

    const where = conflictColumns.map((c) => `${c} = ?`).join(' AND ');
    const whereVals = conflictColumns.map((c) => serializeValue(c, full[c]));
    const fetched = this.db.prepare(`SELECT * FROM ${table} WHERE ${where}`).get(...whereVals) as Record<string, unknown>;
    return hydrateRow<T>(fetched)!;
  }

  async remove(table: string, schoolId: string, id: string): Promise<boolean> {
    const info = this.db.prepare(`DELETE FROM ${table} WHERE school_id = ? AND id = ?`).run(schoolId, id);
    return Number(info.changes) > 0;
  }

  async removeWhere(table: string, schoolId: string, filters: FilterMap): Promise<number> {
    const clauses = ['school_id = ?'];
    const params: Array<string | number | null> = [schoolId];
    for (const [k, v] of Object.entries(filters)) {
      if (v === undefined) continue;
      if (v === null) clauses.push(`${k} IS NULL`);
      else {
        clauses.push(`${k} = ?`);
        params.push(serializeValue(k, v));
      }
    }
    const info = this.db.prepare(`DELETE FROM ${table} WHERE ${clauses.join(' AND ')}`).run(...params);
    return Number(info.changes);
  }

  async listTeachersEnriched(schoolId: string, academicYearId?: string): Promise<Teacher[]> {
    const teachers = await this.list<Teacher>('teachers', schoolId, {}, 'full_name ASC');
    const tsRows = this.db
      .prepare('SELECT teacher_id, subject_id FROM teacher_subjects WHERE school_id = ?')
      .all(schoolId) as Array<{ teacher_id: string; subject_id: string }>;
    const tcSql = academicYearId
      ? 'SELECT * FROM teacher_classes WHERE school_id = ? AND academic_year_id = ?'
      : 'SELECT * FROM teacher_classes WHERE school_id = ?';
    const tcRows = (academicYearId
      ? this.db.prepare(tcSql).all(schoolId, academicYearId)
      : this.db.prepare(tcSql).all(schoolId)) as Record<string, unknown>[];

    const subByTeacher = new Map<string, string[]>();
    for (const r of tsRows) {
      if (!subByTeacher.has(r.teacher_id)) subByTeacher.set(r.teacher_id, []);
      subByTeacher.get(r.teacher_id)!.push(r.subject_id);
    }
    const clsByTeacher = new Map<string, Teacher['class_assignments']>();
    for (const r of tcRows) {
      const h = hydrateRow<NonNullable<Teacher['class_assignments']>[number]>(r)!;
      if (!clsByTeacher.has(h.teacher_id)) clsByTeacher.set(h.teacher_id, []);
      clsByTeacher.get(h.teacher_id)!.push(h);
    }

    return teachers.map((t) => ({
      ...t,
      subject_ids: subByTeacher.get(t.id) ?? [],
      class_assignments: clsByTeacher.get(t.id) ?? [],
    }));
  }

  async setTeacherRelations(
    schoolId: string,
    academicYearId: string,
    teacherId: string,
    subjectIds: string[],
    classAssignments: Array<{ class_id: string; section_id?: string | null; subject_id?: string | null; is_class_teacher: boolean }>,
  ): Promise<void> {
    this.runTransaction(() => {
      const now = nowIso();
      this.db.prepare('DELETE FROM teacher_subjects WHERE school_id = ? AND teacher_id = ?').run(schoolId, teacherId);
      const insSub = this.db.prepare(
        'INSERT INTO teacher_subjects (id, school_id, teacher_id, subject_id, proficiency_level, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const sid of Array.from(new Set(subjectIds))) {
        insSub.run(uuid(), schoolId, teacherId, sid, 'primary', now);
      }

      this.db
        .prepare('DELETE FROM teacher_classes WHERE school_id = ? AND academic_year_id = ? AND teacher_id = ?')
        .run(schoolId, academicYearId, teacherId);
      const insCls = this.db.prepare(
        'INSERT INTO teacher_classes (id, school_id, academic_year_id, teacher_id, class_id, section_id, subject_id, is_class_teacher, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      );
      for (const ca of classAssignments) {
        insCls.run(
          uuid(),
          schoolId,
          academicYearId,
          teacherId,
          ca.class_id,
          ca.section_id ?? null,
          ca.subject_id ?? null,
          ca.is_class_teacher ? 1 : 0,
          now,
        );
      }
    });
  }

  async activateAcademicYear(schoolId: string, yearId: string): Promise<AcademicYear | null> {
    return this.runTransaction(() => {
      const now = nowIso();
      this.db.prepare('UPDATE academic_years SET is_active = 0, updated_at = ? WHERE school_id = ?').run(now, schoolId);
      this.db
        .prepare('UPDATE academic_years SET is_active = 1, is_archived = 0, updated_at = ? WHERE school_id = ? AND id = ?')
        .run(now, schoolId, yearId);
      const row = this.db
        .prepare('SELECT * FROM academic_years WHERE school_id = ? AND id = ?')
        .get(schoolId, yearId) as Record<string, unknown> | undefined;
      return hydrateRow<AcademicYear>(row);
    });
  }

  async copyAcademicYearData(schoolId: string, fromYearId: string, toYearId: string): Promise<void> {
    this.runTransaction(() => {
      const now = nowIso();

      // Copy working_days
      const workingDays = this.db
        .prepare('SELECT * FROM working_days WHERE school_id = ? AND academic_year_id = ?')
        .all(schoolId, fromYearId) as Record<string, unknown>[];
      for (const wd of workingDays) {
        this.db
          .prepare(
            `INSERT OR IGNORE INTO working_days (id, school_id, academic_year_id, day_of_week, day_name, is_working, schedule_type, custom_start_time, custom_end_time, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(uuid(), schoolId, toYearId, wd.day_of_week as number, wd.day_name as string, wd.is_working as number, wd.schedule_type as string, wd.custom_start_time as string | null, wd.custom_end_time as string | null, wd.notes as string, now, now);
      }

      // Copy periods
      const periods = this.db
        .prepare('SELECT * FROM periods WHERE school_id = ? AND academic_year_id = ?')
        .all(schoolId, fromYearId) as Record<string, unknown>[];
      for (const p of periods) {
        this.db
          .prepare(
            `INSERT INTO periods (id, school_id, academic_year_id, day_of_week, period_number, name, start_time, end_time, duration_minutes, session_type, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(uuid(), schoolId, toYearId, p.day_of_week as number | null, p.period_number as number, p.name as string, p.start_time as string, p.end_time as string, p.duration_minutes as number, p.session_type as string, p.is_active as number, now, now);
      }

      // Copy classes + map IDs
      const classIdMap = new Map<string, string>();
      const classes = this.db
        .prepare('SELECT * FROM classes WHERE school_id = ? AND academic_year_id = ?')
        .all(schoolId, fromYearId) as Record<string, unknown>[];
      for (const c of classes) {
        const newCid = uuid();
        classIdMap.set(c.id as string, newCid);
        this.db
          .prepare(
            `INSERT INTO classes (id, school_id, academic_year_id, name, code, display_order, level_group, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(newCid, schoolId, toYearId, c.name as string, c.code as string, c.display_order as number, c.level_group as string, c.is_active as number, now, now);
      }

      // Copy sections + map IDs
      const sectionIdMap = new Map<string, string>();
      const sections = this.db
        .prepare('SELECT * FROM sections WHERE school_id = ? AND academic_year_id = ?')
        .all(schoolId, fromYearId) as Record<string, unknown>[];
      for (const s of sections) {
        const newSid = uuid();
        const mappedCid = classIdMap.get(s.class_id as string);
        if (!mappedCid) continue;
        sectionIdMap.set(s.id as string, newSid);
        this.db
          .prepare(
            `INSERT INTO sections (id, school_id, academic_year_id, class_id, name, default_classroom_id, class_teacher_id, student_count, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(newSid, schoolId, toYearId, mappedCid, s.name as string, s.default_classroom_id as string | null, s.class_teacher_id as string | null, s.student_count as number, s.is_active as number, now, now);
      }

      // Copy subjects + map IDs
      const subjectIdMap = new Map<string, string>();
      const subjects = this.db
        .prepare('SELECT * FROM subjects WHERE school_id = ? AND academic_year_id = ?')
        .all(schoolId, fromYearId) as Record<string, unknown>[];
      for (const sub of subjects) {
        const newSubId = uuid();
        subjectIdMap.set(sub.id as string, newSubId);
        this.db
          .prepare(
            `INSERT INTO subjects (id, school_id, academic_year_id, name, code, subject_type, requires_lab, preferred_room_type, default_period_preference, is_compulsory, difficulty_level, preferred_time_slot, color_hex, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            newSubId,
            schoolId,
            toYearId,
            sub.name as string,
            sub.code as string,
            sub.subject_type as string,
            sub.requires_lab as number,
            sub.preferred_room_type as string,
            sub.default_period_preference as string,
            sub.is_compulsory as number,
            sub.difficulty_level as number,
            sub.preferred_time_slot as string,
            sub.color_hex as string,
            sub.is_active as number,
            now,
            now,
          );
      }

      // Copy breaks
      const breaks = this.db
        .prepare('SELECT * FROM breaks WHERE school_id = ? AND academic_year_id = ?')
        .all(schoolId, fromYearId) as Record<string, unknown>[];
      for (const b of breaks) {
        this.db
          .prepare(
            `INSERT INTO breaks (id, school_id, academic_year_id, name, break_type, start_time, end_time, after_period_number, applicable_days, applicable_class_ids, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(uuid(), schoolId, toYearId, b.name as string, b.break_type as string, b.start_time as string, b.end_time as string, b.after_period_number as number, b.applicable_days as string, '[]', b.is_active as number, now, now);
      }

      // Copy subject requirements
      const reqs = this.db
        .prepare('SELECT * FROM subject_requirements WHERE school_id = ? AND academic_year_id = ?')
        .all(schoolId, fromYearId) as Record<string, unknown>[];
      for (const r of reqs) {
        const newCid = classIdMap.get(r.class_id as string);
        const newSubId = subjectIdMap.get(r.subject_id as string);
        const newSecId = r.section_id ? sectionIdMap.get(r.section_id as string) ?? null : null;
        if (!newCid || !newSubId) continue;
        this.db
          .prepare(
            `INSERT INTO subject_requirements (id, school_id, academic_year_id, class_id, section_id, subject_id, periods_per_week, requires_double_period, double_periods_per_week, requires_lab, is_compulsory, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(uuid(), schoolId, toYearId, newCid, newSecId, newSubId, r.periods_per_week as number, r.requires_double_period as number, r.double_periods_per_week as number, r.requires_lab as number, r.is_compulsory as number, now, now);
      }

      // Copy proxy_rules
      const rules = this.db
        .prepare('SELECT * FROM proxy_rules WHERE school_id = ? AND academic_year_id = ?')
        .all(schoolId, fromYearId) as Record<string, unknown>[];
      for (const pr of rules) {
        this.db
          .prepare(
            `INSERT OR IGNORE INTO proxy_rules (id, school_id, academic_year_id, max_proxy_per_day, max_consecutive_proxy, max_total_periods_per_day, prefer_same_subject, prefer_same_class, allow_manual_override, require_principal_approval, priority_order, category_priorities, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(uuid(), schoolId, toYearId, pr.max_proxy_per_day as number, pr.max_consecutive_proxy as number, pr.max_total_periods_per_day as number, pr.prefer_same_subject as number, pr.prefer_same_class as number, pr.allow_manual_override as number, pr.require_principal_approval as number, pr.priority_order as string, pr.category_priorities as string, now, now);
      }
    });
  }

  async saveTimetableVersionWithEntries(params: {
    schoolId: string;
    academicYearId: string;
    name: string;
    createdBy: string;
    summary: GenerationSummary;
    entries: Omit<TimetableEntry, 'id'>[];
  }): Promise<{ version: TimetableVersion; entries: TimetableEntry[] }> {
    return this.runTransaction(() => {
      const maxRow = this.db
        .prepare('SELECT COALESCE(MAX(version_number), 0) AS max_v FROM timetable_versions WHERE school_id = ? AND academic_year_id = ?')
        .get(params.schoolId, params.academicYearId) as { max_v: number };
      const versionNumber = Number(maxRow.max_v) + 1;
      const versionId = uuid();
      const now = nowIso();

      this.db
        .prepare(
          `INSERT INTO timetable_versions (id, school_id, academic_year_id, version_number, name, status, generation_summary, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`,
        )
        .run(
          versionId,
          params.schoolId,
          params.academicYearId,
          versionNumber,
          params.name,
          JSON.stringify(params.summary),
          params.createdBy,
          now,
          now,
        );

      const ins = this.db.prepare(
        `INSERT INTO timetable_entries (id, school_id, academic_year_id, version_id, class_id, section_id, day_of_week, period_number, subject_id, teacher_id, classroom_id, is_double_period, is_locked, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const savedEntries: TimetableEntry[] = [];
      for (const e of params.entries) {
        const eid = uuid();
        ins.run(
          eid,
          params.schoolId,
          params.academicYearId,
          versionId,
          e.class_id,
          e.section_id,
          e.day_of_week,
          e.period_number,
          e.subject_id,
          e.teacher_id,
          e.classroom_id ?? null,
          e.is_double_period ? 1 : 0,
          e.is_locked ? 1 : 0,
          e.notes ?? '',
          now,
          now,
        );
        savedEntries.push({ ...e, id: eid, version_id: versionId });
      }

      const vRow = this.db.prepare('SELECT * FROM timetable_versions WHERE id = ?').get(versionId) as Record<string, unknown>;
      return {
        version: hydrateRow<TimetableVersion>(vRow)!,
        entries: savedEntries,
      };
    });
  }

  async publishTimetableVersion(
    schoolId: string,
    academicYearId: string,
    versionId: string,
    approvedBy: string,
  ): Promise<TimetableVersion | null> {
    return this.runTransaction(() => {
      const now = nowIso();
      this.db
        .prepare(
          `UPDATE timetable_versions SET status = 'approved', updated_at = ?
           WHERE school_id = ? AND academic_year_id = ? AND status = 'published' AND id <> ?`,
        )
        .run(now, schoolId, academicYearId, versionId);

      this.db
        .prepare(
          `UPDATE timetable_versions SET status = 'published', approved_by = ?, published_at = ?, updated_at = ?
           WHERE school_id = ? AND id = ?`,
        )
        .run(approvedBy, now, now, schoolId, versionId);

      const row = this.db
        .prepare('SELECT * FROM timetable_versions WHERE school_id = ? AND id = ?')
        .get(schoolId, versionId) as Record<string, unknown> | undefined;
      return hydrateRow<TimetableVersion>(row);
    });
  }

  async getPublishedOrLatestVersion(schoolId: string, academicYearId: string): Promise<TimetableVersion | null> {
    const pub = this.db
      .prepare(
        `SELECT * FROM timetable_versions WHERE school_id = ? AND academic_year_id = ? AND status = 'published'
         ORDER BY version_number DESC LIMIT 1`,
      )
      .get(schoolId, academicYearId) as Record<string, unknown> | undefined;
    if (pub) return hydrateRow<TimetableVersion>(pub);
    const latest = this.db
      .prepare(
        `SELECT * FROM timetable_versions WHERE school_id = ? AND academic_year_id = ?
         ORDER BY version_number DESC LIMIT 1`,
      )
      .get(schoolId, academicYearId) as Record<string, unknown> | undefined;
    return hydrateRow<TimetableVersion>(latest);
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
    return this.runTransaction(() => {
      const now = nowIso();
      const results: ProxyAssignment[] = [];

      for (const item of params.planItems) {
        const existing = this.db
          .prepare('SELECT * FROM proxy_assignments WHERE school_id = ? AND timetable_entry_id = ? AND proxy_date = ?')
          .get(params.schoolId, item.timetable_entry_id, item.proxy_date) as Record<string, unknown> | undefined;

        let assignmentId: string;
        if (existing && existing.status === 'assigned') {
          // Keep already approved assignment unless explicitly reassigned
          assignmentId = existing.id as string;
        } else if (existing) {
          assignmentId = existing.id as string;
          this.db
            .prepare(
              `UPDATE proxy_assignments
               SET absence_id = ?, proxy_teacher_id = ?, status = ?, recommendation_priority = ?, recommendation_reason = ?, updated_at = ?
               WHERE id = ?`,
            )
            .run(
              item.absence_id,
              item.recommended_teacher_id,
              item.status,
              item.recommendation_priority,
              item.recommendation_reason,
              now,
              assignmentId,
            );
        } else {
          assignmentId = uuid();
          this.db
            .prepare(
              `INSERT INTO proxy_assignments (id, school_id, academic_year_id, absence_id, timetable_entry_id, proxy_date, day_of_week, period_number, class_id, section_id, subject_id, original_teacher_id, proxy_teacher_id, status, recommendation_priority, recommendation_reason, is_manual_override, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
            )
            .run(
              assignmentId,
              params.schoolId,
              params.academicYearId,
              item.absence_id,
              item.timetable_entry_id,
              item.proxy_date,
              item.day_of_week,
              item.period_number,
              item.class_id,
              item.section_id,
              item.subject_id,
              item.original_teacher_id,
              item.recommended_teacher_id,
              item.status,
              item.recommendation_priority,
              item.recommendation_reason,
              now,
              now,
            );
        }

        // Replace candidate snapshot
        this.db.prepare('DELETE FROM proxy_candidates WHERE proxy_assignment_id = ?').run(assignmentId);
        const insCand = this.db.prepare(
          `INSERT INTO proxy_candidates (id, school_id, proxy_assignment_id, candidate_teacher_id, rank_order, priority_tier, score, reason, existing_teaching_periods, existing_proxy_duties, is_qualified_for_subject, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const c of item.candidates) {
          insCand.run(
            uuid(),
            params.schoolId,
            assignmentId,
            c.candidate_teacher_id,
            c.rank_order,
            c.priority_tier,
            c.score,
            c.reason,
            c.existing_teaching_periods,
            c.existing_proxy_duties,
            c.is_qualified_for_subject ? 1 : 0,
            now,
          );
        }

        const row = this.db.prepare('SELECT * FROM proxy_assignments WHERE id = ?').get(assignmentId) as Record<string, unknown>;
        const hydrated = hydrateRow<ProxyAssignment>(row)!;
        hydrated.candidates = item.candidates;
        results.push(hydrated);
      }

      return results;
    });
  }

  async assignProxyAtomic(params: {
    schoolId: string;
    assignmentId: string;
    proxyTeacherId: string;
    approvedBy: string;
    isManualOverride: boolean;
    notes?: string;
  }): Promise<ProxyAssignment> {
    return this.runTransaction(() => {
      const assignmentRow = this.db
        .prepare('SELECT * FROM proxy_assignments WHERE id = ? AND school_id = ?')
        .get(params.assignmentId, params.schoolId) as Record<string, unknown> | undefined;
      if (!assignmentRow) {
        throw new Error('Proxy assignment not found.');
      }
      const assignment = hydrateRow<ProxyAssignment>(assignmentRow)!;

      // 1. Check proxyTeacher is active in same school
      const teacherRow = this.db
        .prepare('SELECT * FROM teachers WHERE id = ? AND school_id = ? AND is_active = 1')
        .get(params.proxyTeacherId, params.schoolId) as Record<string, unknown> | undefined;
      if (!teacherRow) {
        throw new Error('Selected proxy teacher does not exist or is inactive.');
      }

      // 2. Never allocate an absent teacher
      const absences = this.db
        .prepare('SELECT * FROM teacher_absences WHERE school_id = ? AND teacher_id = ? AND absence_date = ? AND status = \'active\'')
        .all(params.schoolId, params.proxyTeacherId, assignment.proxy_date) as Record<string, unknown>[];
      for (const abs of absences) {
        const periods = JSON.parse((abs.affected_periods as string) || '[]') as number[];
        if (abs.absence_type === 'full_day' || periods.length === 0 || periods.includes(assignment.period_number)) {
          throw new Error('Cannot assign proxy: selected teacher is marked absent during this period.');
        }
      }

      // 3. Never allocate an already occupied teacher (regular class in published/latest version)
      const version = this.db
        .prepare(
          `SELECT id FROM timetable_versions WHERE school_id = ? AND academic_year_id = ?
           ORDER BY CASE WHEN status = 'published' THEN 0 ELSE 1 END, version_number DESC LIMIT 1`,
        )
        .get(params.schoolId, assignment.academic_year_id) as { id: string } | undefined;

      if (version) {
        const regClash = this.db
          .prepare(
            `SELECT id FROM timetable_entries
             WHERE school_id = ? AND version_id = ? AND teacher_id = ? AND day_of_week = ? AND period_number = ?`,
          )
          .get(params.schoolId, version.id, params.proxyTeacherId, assignment.day_of_week, assignment.period_number);
        if (regClash) {
          throw new Error('Cannot assign proxy: teacher already has a regular class during this period.');
        }
      }

      // 4. Prevent double proxy assignments on same date & period
      const proxyClash = this.db
        .prepare(
          `SELECT id FROM proxy_assignments
           WHERE school_id = ? AND proxy_date = ? AND period_number = ? AND proxy_teacher_id = ? AND status = 'assigned' AND id <> ?`,
        )
        .get(params.schoolId, assignment.proxy_date, assignment.period_number, params.proxyTeacherId, params.assignmentId);
      if (proxyClash) {
        throw new Error('Cannot assign proxy: teacher is already assigned another proxy in this period.');
      }

      // 5. Never allocate unavailable/restricted teacher unless explicit Principal manual override
      if (!params.isManualOverride) {
        const avail = this.db
          .prepare(
            `SELECT availability_status FROM teacher_availability
             WHERE school_id = ? AND academic_year_id = ? AND teacher_id = ? AND day_of_week = ? AND period_number = ?`,
          )
          .get(
            params.schoolId,
            assignment.academic_year_id,
            params.proxyTeacherId,
            assignment.day_of_week,
            assignment.period_number,
          ) as { availability_status: string } | undefined;
        if (avail && (avail.availability_status === 'unavailable' || avail.availability_status === 'restricted')) {
          throw new Error(`Cannot assign proxy: teacher is marked ${avail.availability_status} during this period.`);
        }
      }

      const now = nowIso();
      this.db
        .prepare(
          `UPDATE proxy_assignments
           SET proxy_teacher_id = ?, status = 'assigned', is_manual_override = ?, approved_by = ?, approved_at = ?, notes = COALESCE(NULLIF(?, ''), notes), updated_at = ?
           WHERE id = ? AND school_id = ?`,
        )
        .run(
          params.proxyTeacherId,
          params.isManualOverride ? 1 : 0,
          params.approvedBy,
          now,
          params.notes ?? '',
          now,
          params.assignmentId,
          params.schoolId,
        );

      const updated = this.db.prepare('SELECT * FROM proxy_assignments WHERE id = ?').get(params.assignmentId) as Record<string, unknown>;
      return hydrateRow<ProxyAssignment>(updated)!;
    });
  }

  async listProxyAssignmentsWithCandidates(schoolId: string, filters: FilterMap): Promise<ProxyAssignment[]> {
    const list = await this.list<ProxyAssignment>('proxy_assignments', schoolId, filters, 'proxy_date DESC, period_number ASC');
    if (list.length === 0) return [];
    const teachers = await this.list<Teacher>('teachers', schoolId);
    const categories = await this.list<{ id: string; name: string }>('teacher_categories', schoolId);
    const teacherMap = new Map(teachers.map((t) => [t.id, t]));
    const catMap = new Map(categories.map((c) => [c.id, c.name]));

    const candStmt = this.db.prepare(
      'SELECT * FROM proxy_candidates WHERE school_id = ? AND proxy_assignment_id = ? ORDER BY rank_order ASC',
    );
    return list.map((pa) => {
      const cRows = candStmt.all(schoolId, pa.id) as Record<string, unknown>[];
      const candidates: ProxyCandidateSummary[] = cRows.map((c) => {
        const t = teacherMap.get(c.candidate_teacher_id as string);
        return {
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
        };
      });
      return { ...pa, candidates };
    });
  }

  async createNotification(data: Omit<Notification, 'id' | 'created_at' | 'is_read' | 'read_at'>): Promise<Notification> {
    return this.insert<Notification>('notifications', { ...data, is_read: false });
  }

  async createAuditLog(data: Omit<AuditLog, 'id' | 'created_at'>): Promise<AuditLog> {
    return this.insert<AuditLog>('audit_logs', data);
  }

  async listSubscriptionPlans(): Promise<SubscriptionPlan[]> {
    const rows = this.db.prepare('SELECT * FROM subscription_plans ORDER BY duration_days ASC').all() as Record<string, unknown>[];
    return rows.map((r) => hydrateRow<SubscriptionPlan>(r)!);
  }

  async upsertSubscriptionPlan(
    plan: Partial<SubscriptionPlan> & { code: string; name: string; billing_cycle: 'trial' | 'monthly' | 'annual'; duration_days: number; price_amount: number },
  ): Promise<SubscriptionPlan> {
    const now = nowIso();
    const id = plan.id || uuid();
    this.db
      .prepare(
        `INSERT INTO subscription_plans (id, code, name, billing_cycle, duration_days, price_amount, currency, max_teachers, max_classes, description, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (code) DO UPDATE SET
           name = excluded.name,
           billing_cycle = excluded.billing_cycle,
           duration_days = excluded.duration_days,
           price_amount = excluded.price_amount,
           currency = excluded.currency,
           max_teachers = excluded.max_teachers,
           max_classes = excluded.max_classes,
           description = excluded.description,
           is_active = excluded.is_active,
           updated_at = excluded.updated_at`,
      )
      .run(
        id,
        plan.code,
        plan.name,
        plan.billing_cycle,
        plan.duration_days,
        plan.price_amount,
        plan.currency ?? 'INR',
        plan.max_teachers ?? 200,
        plan.max_classes ?? 100,
        plan.description ?? '',
        plan.is_active !== false ? 1 : 0,
        now,
        now,
      );
    const row = this.db.prepare('SELECT * FROM subscription_plans WHERE code = ?').get(plan.code) as Record<string, unknown>;
    return hydrateRow<SubscriptionPlan>(row)!;
  }

  async deleteSubscriptionPlan(id: string): Promise<boolean> {
    const info = this.db.prepare('DELETE FROM subscription_plans WHERE id = ?').run(id);
    return Number(info.changes) > 0;
  }

  async getSchoolSubscription(schoolId: string): Promise<SchoolSubscription | null> {
    const row = this.db
      .prepare('SELECT * FROM school_subscriptions WHERE school_id = ?')
      .get(schoolId) as Record<string, unknown> | undefined;
    return hydrateRow<SchoolSubscription>(row);
  }

  async listAllSchoolSubscriptions(): Promise<SchoolSubscription[]> {
    const rows = this.db.prepare('SELECT * FROM school_subscriptions ORDER BY created_at DESC').all() as Record<string, unknown>[];
    return rows.map((r) => hydrateRow<SchoolSubscription>(r)!);
  }

  async upsertSchoolSubscription(sub: Partial<SchoolSubscription> & { school_id: string }): Promise<SchoolSubscription> {
    const now = nowIso();
    const existing = await this.getSchoolSubscription(sub.school_id);
    const id = existing?.id || sub.id || uuid();
    const defaultEnd = new Date(Date.now() + 7 * 86400_000).toISOString();

    this.db
      .prepare(
        `INSERT INTO school_subscriptions (id, school_id, plan_id, plan_code, plan_name, billing_cycle, status, started_at, trial_ends_at, current_period_start, current_period_end, auto_renew, notes, managed_by_user_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (school_id) DO UPDATE SET
           plan_id = excluded.plan_id,
           plan_code = excluded.plan_code,
           plan_name = excluded.plan_name,
           billing_cycle = excluded.billing_cycle,
           status = excluded.status,
           trial_ends_at = excluded.trial_ends_at,
           current_period_start = excluded.current_period_start,
           current_period_end = excluded.current_period_end,
           auto_renew = excluded.auto_renew,
           notes = excluded.notes,
           managed_by_user_id = excluded.managed_by_user_id,
           updated_at = excluded.updated_at`,
      )
      .run(
        id,
        sub.school_id,
        sub.plan_id ?? existing?.plan_id ?? null,
        sub.plan_code ?? existing?.plan_code ?? 'trial_7d',
        sub.plan_name ?? existing?.plan_name ?? '7-Day Free Trial',
        sub.billing_cycle ?? existing?.billing_cycle ?? 'trial',
        sub.status ?? existing?.status ?? 'trial',
        sub.started_at ?? existing?.started_at ?? now,
        sub.trial_ends_at ?? existing?.trial_ends_at ?? defaultEnd,
        sub.current_period_start ?? existing?.current_period_start ?? now,
        sub.current_period_end ?? existing?.current_period_end ?? defaultEnd,
        (sub.auto_renew ?? existing?.auto_renew) ? 1 : 0,
        sub.notes ?? existing?.notes ?? '',
        sub.managed_by_user_id ?? existing?.managed_by_user_id ?? null,
        existing?.created_at ?? now,
        now,
      );

    return (await this.getSchoolSubscription(sub.school_id))!;
  }

  async recordSubscriptionPayment(payment: Omit<SubscriptionPayment, 'id' | 'created_at'>): Promise<SubscriptionPayment> {
    const id = uuid();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO subscription_payments (id, school_id, subscription_id, plan_id, amount, currency, payment_method, reference_no, status, paid_at, notes, recorded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        payment.school_id,
        payment.subscription_id,
        payment.plan_id ?? null,
        payment.amount,
        payment.currency,
        payment.payment_method,
        payment.reference_no,
        payment.status,
        payment.paid_at,
        payment.notes,
        payment.recorded_by ?? null,
        now,
      );
    const row = this.db.prepare('SELECT * FROM subscription_payments WHERE id = ?').get(id) as Record<string, unknown>;
    return hydrateRow<SubscriptionPayment>(row)!;
  }

  async listSubscriptionPayments(schoolId?: string): Promise<SubscriptionPayment[]> {
    const rows = (
      schoolId
        ? this.db.prepare('SELECT * FROM subscription_payments WHERE school_id = ? ORDER BY paid_at DESC').all(schoolId)
        : this.db.prepare('SELECT * FROM subscription_payments ORDER BY paid_at DESC').all()
    ) as Record<string, unknown>[];
    return rows.map((r) => hydrateRow<SubscriptionPayment>(r)!);
  }

  async listAllAuditLogsGlobal(filters: { schoolId?: string; limit?: number } = {}): Promise<Array<AuditLog & { school_name?: string; user_name?: string; user_role?: string }>> {
    const limit = filters.limit ?? 300;
    const sql = filters.schoolId
      ? `SELECT a.*, s.name AS school_name, u.full_name AS user_name, u.role_code AS user_role
         FROM audit_logs a
         LEFT JOIN schools s ON s.id = a.school_id
         LEFT JOIN users u ON u.id = a.user_id
         WHERE a.school_id = ?
         ORDER BY a.created_at DESC LIMIT ?`
      : `SELECT a.*, s.name AS school_name, u.full_name AS user_name, u.role_code AS user_role
         FROM audit_logs a
         LEFT JOIN schools s ON s.id = a.school_id
         LEFT JOIN users u ON u.id = a.user_id
         ORDER BY a.created_at DESC LIMIT ?`;

    const rows = (
      filters.schoolId ? this.db.prepare(sql).all(filters.schoolId, limit) : this.db.prepare(sql).all(limit)
    ) as Record<string, unknown>[];
    return rows.map((r) => hydrateRow<AuditLog & { school_name?: string; user_name?: string; user_role?: string }>(r)!);
  }

  async listAllUsersGlobal(): Promise<Array<User & { school_name?: string }>> {
    const rows = this.db
      .prepare(
        `SELECT u.id, u.school_id, u.role_id, u.role_code, u.email, u.full_name, u.teacher_id, u.is_active, u.failed_login_attempts, u.locked_until, u.last_login_at, u.created_at, u.updated_at, s.name AS school_name
         FROM users u
         LEFT JOIN schools s ON s.id = u.school_id
         ORDER BY u.created_at DESC`,
      )
      .all() as Record<string, unknown>[];
    return rows.map((r) => hydrateRow<User & { school_name?: string }>(r)!);
  }

  private tableHasUpdatedAt(table: string): boolean {
    return ![
      'roles',
      'teacher_subjects',
      'teacher_classes',
      'timetable_locks',
      'proxy_candidates',
      'notifications',
      'audit_logs',
      'subscription_payments',
    ].includes(table);
  }
}
