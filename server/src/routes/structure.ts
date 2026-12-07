import { Router } from 'express';
import { z } from 'zod';
import {
  breakSchema,
  classroomSchema,
  classSchema,
  periodSchema,
  schoolTimingSchema,
  sectionSchema,
  workingDaySchema,
  type Break,
  type Classroom,
  type Period,
  type SchoolClass,
  type SchoolTiming,
  type Section,
  type WorkingDay,
} from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

// ---------- WORKING DAYS ----------
router.get('/working-days', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json([]);
    const rows = await db.list<WorkingDay>('working_days', req.user!.school_id, { academic_year_id: yearId }, 'day_of_week ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.put(
  '/working-days',
  requireRole('principal', 'timetable_admin'),
  validateBody(z.array(workingDaySchema)),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = await getDb();
      const schoolId = req.user!.school_id;
      const yearId = req.activeAcademicYearId;
      if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

      const out: WorkingDay[] = [];
      for (const day of req.body) {
        const up = await db.upsert<WorkingDay>(
          'working_days',
          { ...day, school_id: schoolId, academic_year_id: yearId },
          ['school_id', 'academic_year_id', 'day_of_week'],
        );
        out.push(up);
      }
      await db.createAuditLog({
        school_id: schoolId,
        user_id: req.user!.id,
        action: 'WORKING_DAYS_UPDATED',
        entity_type: 'working_days',
        summary: `Updated working days schedule (${out.filter((d) => d.is_working).length} active days)`,
        payload: { count: out.length },
      });
      res.json(out);
    } catch (err) {
      next(err);
    }
  },
);

// ---------- SCHOOL TIMINGS / HOLIDAYS ----------
router.get('/timings', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json([]);
    const rows = await db.list<SchoolTiming>('school_timings', req.user!.school_id, { academic_year_id: yearId });
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/timings', requireRole('principal', 'timetable_admin'), validateBody(schoolTimingSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });
    const created = await db.insert<SchoolTiming>('school_timings', {
      ...req.body,
      school_id: req.user!.school_id,
      academic_year_id: yearId,
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete('/timings/:id', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    await db.remove('school_timings', req.user!.school_id, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ---------- PERIODS ----------
router.get('/periods', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json([]);
    const rows = await db.list<Period>('periods', req.user!.school_id, { academic_year_id: yearId }, 'period_number ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/periods', requireRole('principal', 'timetable_admin'), validateBody(periodSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

    const startMin = toMinutes(req.body.start_time);
    const endMin = toMinutes(req.body.end_time);
    if (endMin <= startMin) {
      return void res.status(400).json({ error: 'Period end time must be after start time.' });
    }
    const duration = req.body.duration_minutes ?? endMin - startMin;

    // Validate time overlaps for matching day_of_week scope
    const existing = await db.list<Period>('periods', schoolId, { academic_year_id: yearId });
    const overlap = existing.find((p) => {
      if (!p.is_active) return false;
      const sameDayScope = p.day_of_week === (req.body.day_of_week ?? null) || p.day_of_week == null || req.body.day_of_week == null;
      if (!sameDayScope) return false;
      return startMin < toMinutes(p.end_time) && endMin > toMinutes(p.start_time);
    });
    if (overlap) {
      return void res.status(400).json({
        error: `Time overlap detected with "${overlap.name}" (${overlap.start_time} - ${overlap.end_time}).`,
      });
    }

    const created = await db.insert<Period>('periods', {
      ...req.body,
      day_of_week: req.body.day_of_week ?? null,
      duration_minutes: duration,
      school_id: schoolId,
      academic_year_id: yearId,
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/periods/:id', requireRole('principal', 'timetable_admin'), validateBody(periodSchema.partial()), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const patch = { ...req.body };
    if (patch.start_time && patch.end_time) {
      const dur = toMinutes(patch.end_time) - toMinutes(patch.start_time);
      if (dur <= 0) return void res.status(400).json({ error: 'End time must be after start time.' });
      patch.duration_minutes = patch.duration_minutes ?? dur;
    }
    const updated = await db.update<Period>('periods', schoolId, String(req.params.id), patch);
    if (!updated) return void res.status(404).json({ error: 'Period not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/periods/:id', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    await db.remove('periods', req.user!.school_id, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ---------- BREAKS ----------
router.get('/breaks', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json([]);
    const rows = await db.list<Break>('breaks', req.user!.school_id, { academic_year_id: yearId }, 'start_time ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/breaks', requireRole('principal', 'timetable_admin'), validateBody(breakSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });
    if (toMinutes(req.body.end_time) <= toMinutes(req.body.start_time)) {
      return void res.status(400).json({ error: 'Break end time must be after start time.' });
    }
    const created = await db.insert<Break>('breaks', {
      ...req.body,
      school_id: req.user!.school_id,
      academic_year_id: yearId,
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/breaks/:id', requireRole('principal', 'timetable_admin'), validateBody(breakSchema.partial()), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<Break>('breaks', req.user!.school_id, String(req.params.id), req.body);
    if (!updated) return void res.status(404).json({ error: 'Break not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/breaks/:id', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    await db.remove('breaks', req.user!.school_id, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ---------- CLASSES ----------
router.get('/classes', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json([]);
    const rows = await db.list<SchoolClass>('classes', req.user!.school_id, { academic_year_id: yearId }, 'display_order ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/classes', requireRole('principal', 'timetable_admin'), validateBody(classSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });
    const created = await db.insert<SchoolClass>('classes', {
      ...req.body,
      school_id: req.user!.school_id,
      academic_year_id: yearId,
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/classes/:id', requireRole('principal', 'timetable_admin'), validateBody(classSchema.partial()), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<SchoolClass>('classes', req.user!.school_id, String(req.params.id), req.body);
    if (!updated) return void res.status(404).json({ error: 'Class not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/classes/:id', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    await db.remove('classes', req.user!.school_id, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ---------- SECTIONS ----------
router.get('/sections', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json([]);
    const rows = await db.list<Section>('sections', req.user!.school_id, { academic_year_id: yearId }, 'name ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/sections', requireRole('principal', 'timetable_admin'), validateBody(sectionSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });
    const cls = await db.getOne('classes', req.user!.school_id, req.body.class_id);
    if (!cls) return void res.status(404).json({ error: 'Class not found in your school.' });
    const created = await db.insert<Section>('sections', {
      ...req.body,
      school_id: req.user!.school_id,
      academic_year_id: yearId,
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/sections/:id', requireRole('principal', 'timetable_admin'), validateBody(sectionSchema.partial()), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<Section>('sections', req.user!.school_id, String(req.params.id), req.body);
    if (!updated) return void res.status(404).json({ error: 'Section not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/sections/:id', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    await db.remove('sections', req.user!.school_id, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ---------- CLASSROOMS ----------
router.get('/classrooms', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const rows = await db.list<Classroom>('classrooms', req.user!.school_id, {}, 'name ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/classrooms', requireRole('principal', 'timetable_admin'), validateBody(classroomSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const created = await db.insert<Classroom>('classrooms', { ...req.body, school_id: req.user!.school_id });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/classrooms/:id', requireRole('principal', 'timetable_admin'), validateBody(classroomSchema.partial()), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<Classroom>('classrooms', req.user!.school_id, String(req.params.id), req.body);
    if (!updated) return void res.status(404).json({ error: 'Classroom not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/classrooms/:id', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    await db.remove('classrooms', req.user!.school_id, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
