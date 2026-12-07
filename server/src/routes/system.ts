import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { roleCodeSchema, type AuditLog, type Notification } from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { syncPublicUserToSupabaseAuth } from '../db/supabaseAuth.js';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

const createUserSchema = z.object({
  email: z.string().email(),
  full_name: z.string().min(2).max(120),
  role_code: roleCodeSchema,
  password: z.string().min(6).max(128),
  teacher_id: z.string().uuid().nullable().optional(),
});

router.get('/users', requireRole('principal'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const users = await db.listUsersBySchool(req.user!.school_id);
    res.json(users);
  } catch (err) {
    next(err);
  }
});

router.post('/users', requireRole('principal'), validateBody(createUserSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const roleId = await db.getRoleIdByCode(req.body.role_code);
    const pwHash = await bcrypt.hash(req.body.password, 10);
    const created = await db.createUser({
      school_id: schoolId,
      role_id: roleId,
      role_code: req.body.role_code,
      email: req.body.email,
      full_name: req.body.full_name,
      password_hash: pwHash,
      teacher_id: req.body.teacher_id ?? null,
      is_active: true,
    });
    await syncPublicUserToSupabaseAuth(db, created, req.body.password);
    await db.createAuditLog({
      school_id: schoolId,
      user_id: req.user!.id,
      action: 'USER_CREATED',
      entity_type: 'user',
      entity_id: created.id,
      summary: `Created ${created.role_code} account for ${created.email}`,
      payload: {},
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id', requireRole('principal'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const patch: Record<string, unknown> = {};
    if (typeof req.body.is_active === 'boolean') patch.is_active = req.body.is_active;
    if (req.body.role_code) {
      if (req.body.role_code === 'super_admin') {
        return void res.status(403).json({ error: 'Cannot assign super_admin role.' });
      }
      patch.role_code = req.body.role_code;
      patch.role_id = await db.getRoleIdByCode(req.body.role_code);
    }
    if (req.body.unlock === true) {
      patch.failed_login_attempts = 0;
      patch.locked_until = null;
    }
    const updated = await db.updateUser(req.user!.school_id, String(req.params.id), patch);
    if (!updated) return void res.status(404).json({ error: 'User not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.get('/notifications', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const list = await db.list<Notification>(
      'notifications',
      req.user!.school_id,
      { user_id: req.user!.id },
      'created_at DESC',
    );
    res.json(list);
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/:id/read', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<Notification>('notifications', req.user!.school_id, String(req.params.id), {
      is_read: true,
      read_at: new Date().toISOString(),
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const list = await db.list<Notification>('notifications', req.user!.school_id, {
      user_id: req.user!.id,
      is_read: false,
    });
    const now = new Date().toISOString();
    for (const n of list) {
      await db.update('notifications', req.user!.school_id, n.id, { is_read: true, read_at: now });
    }
    res.json({ updated: list.length });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const logs = await db.list<AuditLog>('audit_logs', req.user!.school_id, {}, 'created_at DESC');
    res.json(logs.slice(0, 200));
  } catch (err) {
    next(err);
  }
});

router.get('/settings', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const rows = await db.list<{ id: string; config_key: string; config_value: unknown }>(
      'school_configurations',
      req.user!.school_id,
    );
    res.json({ storageProvider: db.providerName, configurations: rows });
  } catch (err) {
    next(err);
  }
});

router.put('/settings', requireRole('principal'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const saved = await db.upsert(
      'school_configurations',
      {
        school_id: schoolId,
        academic_year_id: req.activeAcademicYearId ?? null,
        config_key: req.body.config_key || 'general',
        config_value: req.body.config_value ?? {},
        updated_by: req.user!.id,
      },
      ['school_id', 'academic_year_id', 'config_key'],
    );
    res.json(saved);
  } catch (err) {
    next(err);
  }
});

export default router;
