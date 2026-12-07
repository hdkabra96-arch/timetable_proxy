import { Router } from 'express';
import bcrypt from 'bcryptjs';
import {
  availabilityBatchSchema,
  teacherCategorySchema,
  teacherSchema,
  type Teacher,
  type TeacherAvailability,
  type TeacherCategory,
} from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { syncPublicUserToSupabaseAuth } from '../db/supabaseAuth.js';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

// ---------- TEACHER CATEGORIES ----------
router.get('/categories', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const rows = await db.list<TeacherCategory>('teacher_categories', req.user!.school_id, {}, 'proxy_priority ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/categories', requireRole('principal', 'timetable_admin'), validateBody(teacherCategorySchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const created = await db.insert<TeacherCategory>('teacher_categories', {
      ...req.body,
      school_id: req.user!.school_id,
      is_system_default: false,
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/categories/:id', requireRole('principal', 'timetable_admin'), validateBody(teacherCategorySchema.partial()), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<TeacherCategory>('teacher_categories', req.user!.school_id, String(req.params.id), req.body);
    if (!updated) return void res.status(404).json({ error: 'Category not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/categories/:id', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    await db.remove('teacher_categories', req.user!.school_id, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ---------- TEACHERS ----------
router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const list = await db.listTeachersEnriched(req.user!.school_id, req.activeAcademicYearId);
    res.json(list);
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole('principal', 'timetable_admin'), validateBody(teacherSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    const { subject_ids, class_assignments, create_login, login_password, ...teacherFields } = req.body;

    let userId: string | null = null;
    if (create_login) {
      const roleId = await db.getRoleIdByCode('teacher');
      const rawPassword = login_password || 'Teacher@123';
      const pwHash = await bcrypt.hash(rawPassword, 10);
      const user = await db.createUser({
        school_id: schoolId,
        role_id: roleId,
        role_code: 'teacher',
        email: teacherFields.email,
        full_name: teacherFields.full_name,
        password_hash: pwHash,
        is_active: true,
      });
      await syncPublicUserToSupabaseAuth(db, user, rawPassword);
      userId = user.id;
    }

    const created = await db.insert<Teacher>('teachers', {
      ...teacherFields,
      school_id: schoolId,
      user_id: userId,
    });

    if (userId) {
      await db.updateUser(schoolId, userId, { teacher_id: created.id });
    }

    if (yearId) {
      await db.setTeacherRelations(schoolId, yearId, created.id, subject_ids ?? [], class_assignments ?? []);
    }

    const enriched = (await db.listTeachersEnriched(schoolId, yearId)).find((t) => t.id === created.id) ?? created;
    await db.createAuditLog({
      school_id: schoolId,
      user_id: req.user!.id,
      action: 'TEACHER_CREATED',
      entity_type: 'teacher',
      entity_id: created.id,
      summary: `Added teacher ${created.full_name} (${created.employee_id})`,
      payload: { subject_ids },
    });
    res.status(201).json(enriched);
  } catch (err) {
    next(err);
  }
});

// ---------- TEACHER AVAILABILITY ----------
router.get('/availability', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json([]);
    const teacherId = req.query.teacher_id as string | undefined;
    const filters: Record<string, string> = { academic_year_id: yearId };
    if (teacherId) filters.teacher_id = teacherId;
    const rows = await db.list<TeacherAvailability>('teacher_availability', schoolId, filters);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.put('/availability', requireRole('principal', 'timetable_admin'), validateBody(availabilityBatchSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

    const { teacher_id, entries } = req.body;
    const saved: TeacherAvailability[] = [];
    for (const item of entries) {
      const up = await db.upsert<TeacherAvailability>(
        'teacher_availability',
        {
          school_id: schoolId,
          academic_year_id: yearId,
          teacher_id,
          day_of_week: item.day_of_week,
          period_number: item.period_number,
          availability_status: item.availability_status,
          notes: item.notes ?? '',
        },
        ['school_id', 'academic_year_id', 'teacher_id', 'day_of_week', 'period_number'],
      );
      saved.push(up);
    }
    res.json(saved);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireRole('principal', 'timetable_admin'), validateBody(teacherSchema.partial()), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    const teacherId = String(req.params.id);
    const { subject_ids, class_assignments, create_login: _cl, login_password: _lp, ...patch } = req.body;

    const updated = await db.update<Teacher>('teachers', schoolId, teacherId, patch);
    if (!updated) return void res.status(404).json({ error: 'Teacher not found.' });

    if (yearId && (subject_ids !== undefined || class_assignments !== undefined)) {
      const current = (await db.listTeachersEnriched(schoolId, yearId)).find((t) => t.id === teacherId);
      await db.setTeacherRelations(
        schoolId,
        yearId,
        teacherId,
        subject_ids ?? current?.subject_ids ?? [],
        class_assignments ?? current?.class_assignments ?? [],
      );
    }

    const enriched = (await db.listTeachersEnriched(schoolId, yearId)).find((t) => t.id === teacherId) ?? updated;
    res.json(enriched);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    await db.remove('teachers', req.user!.school_id, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
