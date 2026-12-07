import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  assignSchoolSubscriptionSchema,
  registerSchoolSchema,
  subscriptionPlanSchema,
  type School,
  type SubscriptionPlan,
} from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { bootstrapNewSchoolDefaults } from '../db/bootstrapSchool.js';
import { ensureSupabaseAuthUser, syncPublicUserToSupabaseAuth } from '../db/supabaseAuth.js';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(authenticate, requireRole('super_admin'));

router.get('/overview', async (_req, res, next) => {
  try {
    const db = await getDb();
    const [schools, subs, plans, payments, users, logs] = await Promise.all([
      db.listSchools(),
      db.listAllSchoolSubscriptions(),
      db.listSubscriptionPlans(),
      db.listSubscriptionPayments(),
      db.listAllUsersGlobal(),
      db.listAllAuditLogsGlobal({ limit: 50 }),
    ]);

    const paidRevenue = payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + Number(p.amount), 0);

    res.json({
      totals: {
        totalSchools: schools.length,
        activeSchools: schools.filter((s) => s.is_active).length,
        trialSchools: subs.filter((s) => s.status === 'trial').length,
        paidActiveSchools: subs.filter((s) => s.status === 'active').length,
        expiredOrSuspendedSchools: subs.filter((s) => s.status === 'expired' || s.status === 'suspended').length,
        totalUsers: users.length,
        totalPrincipals: users.filter((u) => u.role_code === 'principal').length,
        totalPlans: plans.length,
        totalRevenue: paidRevenue,
      },
      recentActivity: logs,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/schools', async (_req, res, next) => {
  try {
    const db = await getDb();
    const [schools, subs, users, payments] = await Promise.all([
      db.listSchools(),
      db.listAllSchoolSubscriptions(),
      db.listAllUsersGlobal(),
      db.listSubscriptionPayments(),
    ]);

    const subMap = new Map(subs.map((s) => [s.school_id, s]));
    const enriched = await Promise.all(
      schools.map(async (school) => {
        const teachers = await db.list<{ id: string }>('teachers', school.id);
        const schoolUsers = users.filter((u) => u.school_id === school.id);
        const schoolPayments = payments.filter((p) => p.school_id === school.id);
        return {
          ...school,
          subscription: subMap.get(school.id) ?? null,
          userCount: schoolUsers.length,
          teacherCount: teachers.length,
          totalPaid: schoolPayments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + Number(p.amount), 0),
        };
      }),
    );

    res.json(enriched);
  } catch (err) {
    next(err);
  }
});

router.post('/schools', validateBody(registerSchoolSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const body = req.body;
    const existing = await db.getSchoolByCode(body.school_code);
    if (existing) {
      return void res.status(409).json({ error: `School code "${body.school_code}" already exists.` });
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
    const principalUser = await db.createUser({
      school_id: school.id,
      role_id: roleId,
      role_code: 'principal',
      email: body.email,
      full_name: body.principal_name,
      password_hash: pwHash,
      is_active: true,
    });
    await syncPublicUserToSupabaseAuth(db, principalUser, body.password);

    const today = new Date();
    await bootstrapNewSchoolDefaults(db, school, {
      name: body.academic_year_name ?? `${today.getFullYear()}-${today.getFullYear() + 1}`,
      start_date: body.academic_year_start ?? `${today.getFullYear()}-04-01`,
      end_date: body.academic_year_end ?? `${today.getFullYear() + 1}-03-31`,
    });

    await db.createAuditLog({
      school_id: school.id,
      user_id: req.user!.id,
      action: 'SUPER_ADMIN_CREATED_SCHOOL',
      entity_type: 'school',
      entity_id: school.id,
      summary: `Super Admin created school ${school.name} (${school.code}) with 7-day free trial`,
      payload: { principal_email: principalUser.email },
    });

    res.status(201).json({ school, principal: principalUser, subscription: await db.getSchoolSubscription(school.id) });
  } catch (err) {
    next(err);
  }
});

router.patch('/schools/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = String(req.params.id);
    const updated = await db.updateSchool(schoolId, req.body);
    if (!updated) return void res.status(404).json({ error: 'School not found.' });

    await db.createAuditLog({
      school_id: schoolId,
      user_id: req.user!.id,
      action: 'SUPER_ADMIN_UPDATED_SCHOOL',
      entity_type: 'school',
      entity_id: schoolId,
      summary: `Super Admin updated school status/profile for ${updated.name}`,
      payload: req.body,
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.put(
  '/schools/:id/subscription',
  validateBody(assignSchoolSubscriptionSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = await getDb();
      const schoolId = String(req.params.id);
      const school = await db.getSchoolById(schoolId);
      if (!school) return void res.status(404).json({ error: 'School not found.' });

      const { plan_id, billing_cycle, status, duration_days, notes, record_payment } = req.body;
      const plans = await db.listSubscriptionPlans();
      const selectedPlan = plan_id
        ? plans.find((p) => p.id === plan_id)
        : plans.find((p) => p.billing_cycle === billing_cycle);

      const days =
        duration_days ??
        selectedPlan?.duration_days ??
        (billing_cycle === 'annual' ? 365 : billing_cycle === 'monthly' ? 30 : 7);

      const now = new Date();
      const end = new Date(now.getTime() + days * 86400_000);

      const sub = await db.upsertSchoolSubscription({
        school_id: schoolId,
        plan_id: selectedPlan?.id ?? null,
        plan_code: selectedPlan?.code ?? `${billing_cycle}_custom`,
        plan_name:
          selectedPlan?.name ??
          (billing_cycle === 'annual' ? 'Full-Year Annual Plan' : billing_cycle === 'monthly' ? 'Monthly Plan' : '7-Day Free Trial'),
        billing_cycle,
        status,
        trial_ends_at: billing_cycle === 'trial' ? end.toISOString() : now.toISOString(),
        current_period_start: now.toISOString(),
        current_period_end: end.toISOString(),
        notes: notes ?? '',
        managed_by_user_id: req.user!.id,
      });

      if (record_payment) {
        await db.recordSubscriptionPayment({
          school_id: schoolId,
          subscription_id: sub.id,
          plan_id: sub.plan_id ?? null,
          amount: record_payment.amount,
          currency: record_payment.currency ?? 'INR',
          payment_method: record_payment.payment_method ?? 'bank_transfer',
          reference_no: record_payment.reference_no ?? '',
          status: 'paid',
          paid_at: now.toISOString(),
          notes: record_payment.notes ?? '',
          recorded_by: req.user!.id,
        });
      }

      await db.createAuditLog({
        school_id: schoolId,
        user_id: req.user!.id,
        action: 'SUPER_ADMIN_SUBSCRIPTION_UPDATED',
        entity_type: 'school_subscription',
        entity_id: sub.id,
        summary: `Super Admin set ${school.name} subscription to ${sub.plan_name} (${sub.status}, ${days} days)`,
        payload: { billing_cycle, status, days, has_payment: Boolean(record_payment) },
      });

      res.json(sub);
    } catch (err) {
      next(err);
    }
  },
);

// ---------- SUBSCRIPTION PLANS ----------
router.get('/plans', async (_req, res, next) => {
  try {
    const db = await getDb();
    res.json(await db.listSubscriptionPlans());
  } catch (err) {
    next(err);
  }
});

router.post('/plans', validateBody(subscriptionPlanSchema), async (req, res, next) => {
  try {
    const db = await getDb();
    const saved = await db.upsertSubscriptionPlan(req.body);
    res.status(201).json(saved);
  } catch (err) {
    next(err);
  }
});

router.delete('/plans/:id', async (req, res, next) => {
  try {
    const db = await getDb();
    await db.deleteSubscriptionPlan(String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ---------- PAYMENTS ----------
router.get('/payments', async (req, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.query.school_id ? String(req.query.school_id) : undefined;
    res.json(await db.listSubscriptionPayments(schoolId));
  } catch (err) {
    next(err);
  }
});

// ---------- CROSS-SCHOOL ACTIVITY & PRINCIPALS MONITOR ----------
router.get('/activity', async (req, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.query.school_id ? String(req.query.school_id) : undefined;
    const roleFilter = req.query.role ? String(req.query.role) : undefined;
    const logs = await db.listAllAuditLogsGlobal({ schoolId, limit: 500 });
    const filtered = roleFilter ? logs.filter((l) => l.user_role === roleFilter) : logs;
    res.json(filtered);
  } catch (err) {
    next(err);
  }
});

// ---------- GLOBAL USERS CONTROL ----------
router.get('/users', async (_req, res, next) => {
  try {
    const db = await getDb();
    res.json(await db.listAllUsersGlobal());
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/users/:id',
  validateBody(
    z.object({
      school_id: z.string().uuid(),
      is_active: z.boolean().optional(),
      unlock: z.boolean().optional(),
      role_code: z.enum(['principal', 'timetable_admin', 'teacher']).optional(),
      new_password: z.string().min(6).optional(),
    }),
  ),
  async (req, res, next) => {
    try {
      const db = await getDb();
      const patch: Record<string, unknown> = {};
      if (typeof req.body.is_active === 'boolean') patch.is_active = req.body.is_active;
      if (req.body.unlock) {
        patch.failed_login_attempts = 0;
        patch.locked_until = null;
      }
      if (req.body.role_code) {
        patch.role_code = req.body.role_code;
        patch.role_id = await db.getRoleIdByCode(req.body.role_code);
      }
      if (req.body.new_password) {
        patch.password_hash = await bcrypt.hash(req.body.new_password, 10);
      }
      const updated = await db.updateUser(req.body.school_id, String(req.params.id), patch);
      if (!updated) return void res.status(404).json({ error: 'User not found.' });
      if (req.body.new_password) {
        await ensureSupabaseAuthUser({
          email: updated.email,
          password: req.body.new_password,
          full_name: updated.full_name,
          role_code: updated.role_code,
          school_id: updated.school_id,
          existingAuthUserId: (updated as { auth_user_id?: string | null }).auth_user_id,
          providerName: db.providerName,
        });
      }
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
