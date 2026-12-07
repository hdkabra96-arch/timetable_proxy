import { Router } from 'express';
import {
  calculateConfigImpact,
  schoolUpdateSchema,
  type ProxyAssignment,
  type SubjectRequirement,
  type TimetableEntry,
} from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);

router.get('/profile', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const school = await db.getSchoolById(req.user!.school_id);
    if (!school) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    res.json(school);
  } catch (err) {
    next(err);
  }
});

router.put('/profile', requireRole('principal'), validateBody(schoolUpdateSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.updateSchool(req.user!.school_id, req.body);
    await db.createAuditLog({
      school_id: req.user!.school_id,
      user_id: req.user!.id,
      action: 'SCHOOL_PROFILE_UPDATED',
      entity_type: 'school',
      entity_id: req.user!.school_id,
      summary: `Updated school profile for ${updated?.name}`,
      payload: req.body,
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard-summary', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    const todayStr = (req.query.date as string) || new Date().toISOString().slice(0, 10);

    const [teachers, classes, sections, subjects, classrooms, years] = await Promise.all([
      db.list<{ id: string; is_active: boolean }>('teachers', schoolId),
      yearId ? db.list<{ id: string; is_active: boolean }>('classes', schoolId, { academic_year_id: yearId }) : [],
      yearId ? db.list<{ id: string; is_active: boolean }>('sections', schoolId, { academic_year_id: yearId }) : [],
      yearId ? db.list<{ id: string; is_active: boolean }>('subjects', schoolId, { academic_year_id: yearId }) : [],
      db.list<{ id: string; is_active: boolean }>('classrooms', schoolId),
      db.list<{ id: string; name: string; is_active: boolean }>('academic_years', schoolId),
    ]);

    const publishedVersion = yearId ? await db.getPublishedOrLatestVersion(schoolId, yearId) : null;
    const entries = publishedVersion
      ? await db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: publishedVersion.id })
      : [];

    const absencesToday = await db.list<{ id: string; status: string }>('teacher_absences', schoolId, {
      absence_date: todayStr,
      status: 'active',
    });
    const proxiesToday = await db.list<ProxyAssignment>('proxy_assignments', schoolId, { proxy_date: todayStr });
    const unreadNotifs = await db.list<{ id: string }>('notifications', schoolId, {
      user_id: req.user!.id,
      is_read: false,
    });

    res.json({
      storageProvider: db.providerName,
      activeAcademicYear: years.find((y) => y.id === yearId) ?? null,
      counts: {
        activeTeachers: teachers.filter((t) => t.is_active).length,
        activeClasses: classes.filter((c) => c.is_active).length,
        activeSections: sections.filter((s) => s.is_active).length,
        activeSubjects: subjects.filter((s) => s.is_active).length,
        activeClassrooms: classrooms.filter((r) => r.is_active).length,
        scheduledPeriods: entries.length,
        absentToday: absencesToday.length,
        proxiesAssignedToday: proxiesToday.filter((p) => p.status === 'assigned').length,
        proxiesPendingToday: proxiesToday.filter((p) => p.status === 'pending').length,
        proxiesManualToday: proxiesToday.filter((p) => p.status === 'manual_required').length,
        unreadNotifications: unreadNotifs.length,
      },
      publishedVersion,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/impact-preview', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) {
      res.status(400).json({ error: 'No active academic year selected.' });
      return;
    }

    const version = await db.getPublishedOrLatestVersion(schoolId, yearId);
    const timetableEntries = version
      ? await db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: version.id })
      : [];
    const requirements = await db.list<SubjectRequirement>('subject_requirements', schoolId, { academic_year_id: yearId });
    const todayStr = new Date().toISOString().slice(0, 10);
    const allProxies = await db.list<ProxyAssignment>('proxy_assignments', schoolId, { academic_year_id: yearId });
    const futureProxies = allProxies.filter((p) => p.proxy_date >= todayStr);

    const impact = calculateConfigImpact({
      entityType: req.body.entityType,
      action: req.body.action ?? 'modify',
      entityId: req.body.entityId,
      dayOfWeek: req.body.dayOfWeek,
      periodNumber: req.body.periodNumber,
      timetableEntries,
      requirements,
      futureProxies,
    });

    res.json(impact);
  } catch (err) {
    next(err);
  }
});

export default router;
