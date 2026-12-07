import { Router } from 'express';
import { academicYearSchema, type AcademicYear } from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const list = await db.list<AcademicYear>('academic_years', req.user!.school_id, {}, 'start_date DESC');
    res.json(list);
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole('principal'), validateBody(academicYearSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const { name, start_date, end_date, is_active, copy_from_year_id } = req.body;
    if (end_date <= start_date) {
      res.status(400).json({ error: 'End date must be after start date.' });
      return;
    }

    const created = await db.insert<AcademicYear>('academic_years', {
      school_id: schoolId,
      name,
      start_date,
      end_date,
      is_active: false,
      is_archived: false,
      copied_from_year_id: copy_from_year_id ?? null,
    });

    if (copy_from_year_id) {
      await db.copyAcademicYearData(schoolId, copy_from_year_id, created.id);
    } else {
      // Ensure working days baseline exists
      const dayDefs = [
        { day_of_week: 1, day_name: 'Monday', is_working: true, schedule_type: 'regular' },
        { day_of_week: 2, day_name: 'Tuesday', is_working: true, schedule_type: 'regular' },
        { day_of_week: 3, day_name: 'Wednesday', is_working: true, schedule_type: 'regular' },
        { day_of_week: 4, day_name: 'Thursday', is_working: true, schedule_type: 'regular' },
        { day_of_week: 5, day_name: 'Friday', is_working: true, schedule_type: 'regular' },
        { day_of_week: 6, day_name: 'Saturday', is_working: false, schedule_type: 'half_day' },
        { day_of_week: 0, day_name: 'Sunday', is_working: false, schedule_type: 'holiday' },
      ];
      await db.insertMany(
        'working_days',
        dayDefs.map((d) => ({ ...d, school_id: schoolId, academic_year_id: created.id, notes: '' })),
      );
    }

    const finalYear = is_active ? await db.activateAcademicYear(schoolId, created.id) : created;
    await db.createAuditLog({
      school_id: schoolId,
      user_id: req.user!.id,
      action: 'ACADEMIC_YEAR_CREATED',
      entity_type: 'academic_year',
      entity_id: created.id,
      summary: `Created academic year ${name}${copy_from_year_id ? ' (copied config)' : ''}`,
      payload: req.body,
    });
    res.status(201).json(finalYear);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/activate', requireRole('principal'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const activated = await db.activateAcademicYear(req.user!.school_id, String(req.params.id));
    if (!activated) {
      res.status(404).json({ error: 'Academic year not found.' });
      return;
    }
    await db.createAuditLog({
      school_id: req.user!.school_id,
      user_id: req.user!.id,
      action: 'ACADEMIC_YEAR_ACTIVATED',
      entity_type: 'academic_year',
      entity_id: activated.id,
      summary: `Activated academic year ${activated.name}`,
      payload: {},
    });
    res.json(activated);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/archive', requireRole('principal'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<AcademicYear>('academic_years', req.user!.school_id, String(req.params.id), {
      is_archived: true,
      is_active: false,
    });
    if (!updated) {
      res.status(404).json({ error: 'Academic year not found.' });
      return;
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireRole('principal'), validateBody(academicYearSchema.partial()), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<AcademicYear>('academic_years', req.user!.school_id, String(req.params.id), req.body);
    if (!updated) {
      res.status(404).json({ error: 'Academic year not found.' });
      return;
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
