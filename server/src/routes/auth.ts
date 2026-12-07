import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { loginSchema, registerSchoolSchema } from '@schoolflow/shared';
import type { School } from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { bootstrapNewSchoolDefaults } from '../db/bootstrapSchool.js';
import { signInWithSupabaseAuth, syncPublicUserToSupabaseAuth } from '../db/supabaseAuth.js';
import {
  authenticate,
  checkSchoolSubscriptionAccess,
  requireRole,
  signAppToken,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

router.post('/register-school', validateBody(registerSchoolSchema), async (req, res, next) => {
  try {
    const db = await getDb();
    const body = req.body;
    const existing = await db.getSchoolByCode(body.school_code);
    if (existing) {
      res.status(409).json({ error: `School code "${body.school_code}" is already taken.` });
      return;
    }

    const today = new Date();
    const startDefault = body.academic_year_start ?? `${today.getFullYear()}-04-01`;
    const endDefault = body.academic_year_end ?? `${today.getFullYear() + 1}-03-31`;
    if (endDefault <= startDefault) {
      res.status(400).json({ error: 'Session End Date must be later than Session Start Date.' });
      return;
    }

    const school = await db.createSchool({
      name: body.school_name,
      code: body.school_code.toLowerCase(),
      address: '',
      city: body.city ?? '',
      state: body.state ?? '',
      country: body.country ?? '',
      phone: body.phone ?? '',
      email: body.email,
      website: '',
      principal_name: body.principal_name,
      logo_url: '',
      timezone: body.timezone ?? 'Asia/Kolkata',
      is_active: true,
    });

    const roleId = await db.getRoleIdByCode('principal');
    const pwHash = await bcrypt.hash(body.password, 10);
    const createdUser = await db.createUser({
      school_id: school.id,
      role_id: roleId,
      role_code: 'principal',
      email: body.email,
      full_name: body.principal_name,
      password_hash: pwHash,
      is_active: true,
    });
    await syncPublicUserToSupabaseAuth(db, createdUser, body.password);
    const user = (await db.getUserById(createdUser.id)) ?? createdUser;
    const supabaseSession = await signInWithSupabaseAuth(body.email, body.password, db.providerName);

    const { academicYear } = await bootstrapNewSchoolDefaults(db, school, {
      name: body.academic_year_name ?? `${today.getFullYear()}-${today.getFullYear() + 1}`,
      start_date: startDefault,
      end_date: endDefault,
    });

    await db.createAuditLog({
      school_id: school.id,
      user_id: user.id,
      action: 'SCHOOL_REGISTERED',
      entity_type: 'school',
      entity_id: school.id,
      summary: `Registered school ${school.name} (${school.code}) with Principal ${user.full_name}`,
      payload: { academic_year_id: academicYear.id },
    });

    const subscriptionAccess = await checkSchoolSubscriptionAccess(school.id);
    const token = signAppToken(user);
    res.status(201).json({ token, supabaseSession, user, school, activeAcademicYear: academicYear, subscriptionAccess });
  } catch (err) {
    next(err);
  }
});

const MAX_FAILED_LOGIN_ATTEMPTS = 3;
const LOCKOUT_DURATION_MS = 15 * 60_000;

router.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const db = await getDb();
    const { email, password, school_code } = req.body;
    const userWithPw = await db.getUserByEmail(email, school_code);
    if (!userWithPw || !userWithPw.is_active) {
      res.status(401).json({ error: 'Invalid email, password, or school code.' });
      return;
    }

    // Check active 3-attempt lockout window
    if (userWithPw.locked_until) {
      const lockedUntilMs = Date.parse(userWithPw.locked_until);
      if (!Number.isNaN(lockedUntilMs) && lockedUntilMs > Date.now()) {
        const minsLeft = Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 60_000));
        res.status(423).json({
          error: `Account temporarily locked after ${MAX_FAILED_LOGIN_ATTEMPTS} failed login attempts. Try again in ${minsLeft} minute(s) or contact your administrator to unlock.`,
          code: 'ACCOUNT_LOCKED',
          lockedUntil: userWithPw.locked_until,
          attemptsRemaining: 0,
        });
        return;
      }
    }

    const ok = await bcrypt.compare(password, userWithPw.password_hash);
    if (!ok) {
      // If lockout already expired, start fresh from 1
      const prevExpired = userWithPw.locked_until && Date.parse(userWithPw.locked_until) <= Date.now();
      const nextAttempts = prevExpired ? 1 : (userWithPw.failed_login_attempts ?? 0) + 1;

      if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        const lockUntil = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
        await db.updateUserLoginSecurity(userWithPw.id, {
          failed_login_attempts: nextAttempts,
          locked_until: lockUntil,
        });
        if (userWithPw.school_id) {
          await db.createAuditLog({
            school_id: userWithPw.school_id,
            user_id: userWithPw.id,
            action: 'LOGIN_ACCOUNT_LOCKED',
            entity_type: 'user',
            entity_id: userWithPw.id,
            summary: `User ${userWithPw.email} locked for 15 minutes after ${MAX_FAILED_LOGIN_ATTEMPTS} failed login attempts`,
            payload: {},
          });
        }
        res.status(423).json({
          error: `Account locked after ${MAX_FAILED_LOGIN_ATTEMPTS} failed login attempts. Please wait 15 minutes or contact your Principal / Administrator.`,
          code: 'ACCOUNT_LOCKED',
          lockedUntil: lockUntil,
          attemptsRemaining: 0,
        });
        return;
      }

      await db.updateUserLoginSecurity(userWithPw.id, {
        failed_login_attempts: nextAttempts,
        locked_until: null,
      });
      const remaining = MAX_FAILED_LOGIN_ATTEMPTS - nextAttempts;
      res.status(401).json({
        error: `Invalid email or password. ${remaining} attempt(s) remaining before account lockout.`,
        attemptsRemaining: remaining,
      });
      return;
    }

    const { password_hash: _, failed_login_attempts: _f, locked_until: _l, ...user } = userWithPw;
    const now = new Date().toISOString();

    if (!userWithPw.auth_user_id) {
      await syncPublicUserToSupabaseAuth(db, userWithPw, password);
    }
    const supabaseSession = await signInWithSupabaseAuth(user.email, password, db.providerName);

    // Platform Super Admin login (no school tenant)
    if (user.role_code === 'super_admin' || !user.school_id) {
      await db.updateUserLoginSecurity(user.id, { failed_login_attempts: 0, locked_until: null, last_login_at: now });
      const token = signAppToken(user);
      return void res.json({
        token,
        supabaseSession,
        user,
        school: null,
        activeAcademicYear: null,
        subscriptionAccess: { allowed: true, status: 'active' },
      });
    }

    const school = await db.getSchoolById(user.school_id);
    if (!school || !school.is_active) {
      res.status(403).json({ error: 'School account is inactive.' });
      return;
    }

    await db.updateUserLoginSecurity(user.id, { failed_login_attempts: 0, locked_until: null, last_login_at: now });

    const years = await db.list<{ id: string; is_active: boolean }>('academic_years', school.id);
    const activeAcademicYear = years.find((y) => y.is_active) ?? years[0] ?? null;
    const subscriptionAccess = await checkSchoolSubscriptionAccess(school.id);

    const token = signAppToken(user);
    res.json({ token, supabaseSession, user, school, activeAcademicYear, subscriptionAccess });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const user = req.user!;
    if (user.role_code === 'super_admin' || !user.school_id) {
      return void res.json({
        user,
        school: null,
        academicYears: [],
        activeAcademicYear: null,
        subscriptionAccess: { allowed: true, status: 'active' },
        storageProvider: db.providerName,
      });
    }
    const school = await db.getSchoolById(user.school_id);
    const years = await db.list<{ id: string; is_active: boolean; name: string }>('academic_years', user.school_id, {}, 'start_date DESC');
    const activeAcademicYear = years.find((y) => y.id === req.activeAcademicYearId) ?? years.find((y) => y.is_active) ?? years[0] ?? null;
    const subscriptionAccess = await checkSchoolSubscriptionAccess(user.school_id);
    res.json({
      user,
      school,
      academicYears: years,
      activeAcademicYear,
      subscriptionAccess,
      storageProvider: db.providerName,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/schools-directory', authenticate, requireRole('super_admin'), async (_req, res, next) => {
  try {
    const db = await getDb();
    const schools = await db.listSchools();
    res.json(schools.map((s: School) => ({ id: s.id, name: s.name, code: s.code, city: s.city })));
  } catch (err) {
    next(err);
  }
});

export default router;
