import { Router } from 'express';
import { z } from 'zod';
import {
  subjectRequirementItemSchema,
  subjectSchema,
  validateTimetable,
  type Break,
  type Period,
  type SchoolClass,
  type Section,
  type Subject,
  type SubjectRequirement,
  type Teacher,
  type WorkingDay,
} from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

router.get('/subjects', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json([]);
    const rows = await db.list<Subject>('subjects', req.user!.school_id, { academic_year_id: yearId }, 'name ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/subjects', requireRole('principal', 'timetable_admin'), validateBody(subjectSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });
    const created = await db.insert<Subject>('subjects', {
      ...req.body,
      school_id: req.user!.school_id,
      academic_year_id: yearId,
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/subjects/:id', requireRole('principal', 'timetable_admin'), validateBody(subjectSchema.partial()), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<Subject>('subjects', req.user!.school_id, String(req.params.id), req.body);
    if (!updated) return void res.status(404).json({ error: 'Subject not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/subjects/:id', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    await db.remove('subjects', req.user!.school_id, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.get('/requirements', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json({ requirements: [], audit: [] });

    const [requirements, workingDays, periods, breaks, classes, sections, subjects, teachers] = await Promise.all([
      db.list<SubjectRequirement>('subject_requirements', schoolId, { academic_year_id: yearId }),
      db.list<WorkingDay>('working_days', schoolId, { academic_year_id: yearId }),
      db.list<Period>('periods', schoolId, { academic_year_id: yearId }),
      db.list<Break>('breaks', schoolId, { academic_year_id: yearId }),
      db.list<SchoolClass>('classes', schoolId, { academic_year_id: yearId }),
      db.list<Section>('sections', schoolId, { academic_year_id: yearId }),
      db.list<Subject>('subjects', schoolId, { academic_year_id: yearId }),
      db.list<Teacher>('teachers', schoolId),
    ]);

    const validation = validateTimetable({
      workingDays,
      periods,
      breaks,
      classes,
      sections,
      subjects,
      requirements,
      teachers,
      availability: [],
      entries: [],
    });

    res.json({ requirements, audit: validation.requirementAudit });
  } catch (err) {
    next(err);
  }
});

router.put(
  '/requirements',
  requireRole('principal', 'timetable_admin'),
  validateBody(z.array(subjectRequirementItemSchema)),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = await getDb();
      const schoolId = req.user!.school_id;
      const yearId = req.activeAcademicYearId;
      if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

      const saved: SubjectRequirement[] = [];
      for (const item of req.body) {
        if (item.section_id == null) {
          await db.removeWhere('subject_requirements', schoolId, {
            academic_year_id: yearId,
            class_id: item.class_id,
            section_id: null,
            subject_id: item.subject_id,
          });
          const inserted = await db.insert<SubjectRequirement>('subject_requirements', {
            ...item,
            section_id: null,
            school_id: schoolId,
            academic_year_id: yearId,
          });
          saved.push(inserted);
        } else {
          const up = await db.upsert<SubjectRequirement>(
            'subject_requirements',
            { ...item, school_id: schoolId, academic_year_id: yearId },
            ['school_id', 'academic_year_id', 'class_id', 'section_id', 'subject_id'],
          );
          saved.push(up);
        }
      }

      await db.createAuditLog({
        school_id: schoolId,
        user_id: req.user!.id,
        action: 'SUBJECT_REQUIREMENTS_UPDATED',
        entity_type: 'subject_requirements',
        summary: `Updated ${saved.length} subject period requirement rules`,
        payload: { count: saved.length },
      });

      res.json(saved);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
