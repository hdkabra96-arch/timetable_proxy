import { Router } from 'express';
import {
  assignProxySchema,
  computeGlobalProxyPlan,
  DEFAULT_PROXY_PRIORITY_ORDER,
  proxyRuleSchema,
  teacherAbsenceCreateSchema,
  type ProxyAssignment,
  type ProxyRule,
  type SchoolClass,
  type Section,
  type Subject,
  type TeacherAbsence,
  type TeacherAvailability,
  type TeacherCategory,
  type TimetableEntry,
} from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { notifyTeacherByTeacherId } from '../services/notificationService.js';

const router = Router();
router.use(authenticate);

function getDayOfWeekFromIso(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

async function getOrCreateProxyRule(schoolId: string, yearId: string): Promise<ProxyRule> {
  const db = await getDb();
  const list = await db.list<ProxyRule>('proxy_rules', schoolId, { academic_year_id: yearId });
  if (list.length > 0) return list[0];
  const categories = await db.list<TeacherCategory>('teacher_categories', schoolId);
  return db.insert<ProxyRule>('proxy_rules', {
    school_id: schoolId,
    academic_year_id: yearId,
    max_proxy_per_day: 2,
    max_consecutive_proxy: 2,
    max_total_periods_per_day: 7,
    prefer_same_subject: true,
    prefer_same_class: true,
    allow_manual_override: true,
    require_principal_approval: true,
    priority_order: DEFAULT_PROXY_PRIORITY_ORDER,
    category_priorities: categories.map((c) => ({ category_id: c.id, priority: c.proxy_priority, enabled: c.proxy_eligible })),
  });
}

async function recomputeDatePlan(schoolId: string, yearId: string, targetDate: string): Promise<ProxyAssignment[]> {
  const db = await getDb();
  const dayOfWeek = getDayOfWeekFromIso(targetDate);
  const version = await db.getPublishedOrLatestVersion(schoolId, yearId);
  if (!version) return [];

  const [absences, timetableEntries, teachers, categories, availability, subjects, classes, sections, proxyRule, existingProxies] =
    await Promise.all([
      db.list<TeacherAbsence>('teacher_absences', schoolId, { academic_year_id: yearId, absence_date: targetDate, status: 'active' }),
      db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: version.id }),
      db.listTeachersEnriched(schoolId, yearId),
      db.list<TeacherCategory>('teacher_categories', schoolId),
      db.list<TeacherAvailability>('teacher_availability', schoolId, { academic_year_id: yearId }),
      db.list<Subject>('subjects', schoolId, { academic_year_id: yearId }),
      db.list<SchoolClass>('classes', schoolId, { academic_year_id: yearId }),
      db.list<Section>('sections', schoolId, { academic_year_id: yearId }),
      getOrCreateProxyRule(schoolId, yearId),
      db.list<ProxyAssignment>('proxy_assignments', schoolId, { proxy_date: targetDate }),
    ]);

  // If a previously assigned proxy teacher has now become absent on targetDate, reopen those proxy assignments!
  const absentMap = new Map<string, Set<number> | 'full'>();
  for (const a of absences) {
    if (a.absence_type === 'full_day' || a.affected_periods.length === 0) absentMap.set(a.teacher_id, 'full');
    else {
      const prev = absentMap.get(a.teacher_id);
      if (prev !== 'full') {
        const s = prev ?? new Set<number>();
        for (const p of a.affected_periods) s.add(p);
        absentMap.set(a.teacher_id, s);
      }
    }
  }

  const stillValidAssigned: ProxyAssignment[] = [];
  for (const p of existingProxies) {
    if (p.status === 'assigned' && p.proxy_teacher_id) {
      const rec = absentMap.get(p.proxy_teacher_id);
      const isNowAbsent = rec === 'full' || (rec instanceof Set && rec.has(p.period_number));
      if (isNowAbsent) {
        await db.update('proxy_assignments', schoolId, p.id, {
          proxy_teacher_id: null,
          status: 'pending',
          recommendation_reason: 'Previous proxy teacher became absent — reassigned automatically.',
        });
      } else {
        stillValidAssigned.push(p);
      }
    }
  }

  const plan = computeGlobalProxyPlan({
    schoolId,
    academicYearId: yearId,
    targetDate,
    dayOfWeek,
    absences,
    timetableEntries,
    teachers,
    categories,
    availability,
    subjects,
    classes,
    sections,
    proxyRule,
    existingAssignedProxies: stillValidAssigned,
  });

  return db.createOrUpdateProxyPlan({ schoolId, academicYearId: yearId, planItems: plan });
}

// ---------- PROXY RULES ----------
router.get('/rules', async (req: AuthenticatedRequest, res, next) => {
  try {
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });
    const rule = await getOrCreateProxyRule(req.user!.school_id, yearId);
    res.json(rule);
  } catch (err) {
    next(err);
  }
});

router.put('/rules', requireRole('principal', 'timetable_admin'), validateBody(proxyRuleSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

    const existing = await getOrCreateProxyRule(schoolId, yearId);
    const updated = await db.update<ProxyRule>('proxy_rules', schoolId, existing.id, {
      ...req.body,
      updated_by: req.user!.id,
    });

    await db.createAuditLog({
      school_id: schoolId,
      user_id: req.user!.id,
      action: 'PROXY_RULES_UPDATED',
      entity_type: 'proxy_rules',
      entity_id: existing.id,
      summary: 'Updated proxy priority order and workload rules',
      payload: req.body,
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ---------- PROXY DASHBOARD ----------
router.get('/dashboard', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    const date = (req.query.date as string) || new Date().toISOString().slice(0, 10);
    const dayOfWeek = getDayOfWeekFromIso(date);

    const [absences, assignments, teachers] = await Promise.all([
      db.list<TeacherAbsence>('teacher_absences', schoolId, { absence_date: date, status: 'active' }),
      db.listProxyAssignmentsWithCandidates(schoolId, { proxy_date: date }),
      db.listTeachersEnriched(schoolId, yearId),
    ]);

    const version = yearId ? await db.getPublishedOrLatestVersion(schoolId, yearId) : null;
    const entries = version ? await db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: version.id, day_of_week: dayOfWeek }) : [];

    const absentTeacherIds = new Set(absences.map((a) => a.teacher_id));
    const availableTeachersCount = teachers.filter((t) => t.is_active && !absentTeacherIds.has(t.id)).length;

    // Proxy workload counts
    const proxyCountByTeacher = new Map<string, number>();
    for (const a of assignments) {
      if (a.status === 'assigned' && a.proxy_teacher_id) {
        proxyCountByTeacher.set(a.proxy_teacher_id, (proxyCountByTeacher.get(a.proxy_teacher_id) ?? 0) + 1);
      }
    }
    const maxProxyWorkloadTeachers = teachers
      .map((t) => ({
        teacher_id: t.id,
        teacher_name: t.full_name,
        proxy_count: proxyCountByTeacher.get(t.id) ?? 0,
        regular_periods: entries.filter((e) => e.teacher_id === t.id).length,
      }))
      .filter((x) => x.proxy_count > 0)
      .sort((a, b) => b.proxy_count - a.proxy_count);

    res.json({
      date,
      dayOfWeek,
      metrics: {
        totalAbsentTeachers: absences.length,
        totalAffectedPeriods: assignments.filter((a) => a.status !== 'cancelled').length,
        assignedCount: assignments.filter((a) => a.status === 'assigned').length,
        pendingApprovalsCount: assignments.filter((a) => a.status === 'pending').length,
        manualRequiredCount: assignments.filter((a) => a.status === 'manual_required').length,
        availableTeachersCount,
      },
      absences,
      assignments,
      maxProxyWorkloadTeachers,
    });
  } catch (err) {
    next(err);
  }
});

// ---------- ABSENCES ----------
router.get('/absences', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const filters: Record<string, string> = {};
    if (req.query.date) filters.absence_date = String(req.query.date);
    if (req.query.status) filters.status = String(req.query.status);
    const list = await db.list<TeacherAbsence>('teacher_absences', req.user!.school_id, filters, 'absence_date DESC');
    res.json(list);
  } catch (err) {
    next(err);
  }
});

router.post('/absences', requireRole('principal', 'timetable_admin'), validateBody(teacherAbsenceCreateSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

    const { teacher_id, absence_date, absence_type, affected_periods, reason } = req.body;

    const teacherRec = await db.getOne<{ id: string }>('teachers', schoolId, teacher_id);
    if (!teacherRec) {
      return void res.status(404).json({ error: 'Teacher not found in your school.' });
    }

    // Prevent duplicate active absence for same teacher & date (update instead if exists)
    const existing = await db.list<TeacherAbsence>('teacher_absences', schoolId, {
      teacher_id,
      absence_date,
      status: 'active',
    });

    let absence: TeacherAbsence;
    if (existing.length > 0) {
      absence = (await db.update<TeacherAbsence>('teacher_absences', schoolId, existing[0].id, {
        absence_type,
        affected_periods: absence_type === 'full_day' ? [] : affected_periods,
        reason,
      }))!;
    } else {
      absence = await db.insert<TeacherAbsence>('teacher_absences', {
        school_id: schoolId,
        academic_year_id: yearId,
        teacher_id,
        absence_date,
        absence_type,
        affected_periods: absence_type === 'full_day' ? [] : affected_periods,
        reason: reason ?? '',
        status: 'active',
        recorded_by: req.user!.id,
      });
    }

    const plan = await recomputeDatePlan(schoolId, yearId, absence_date);

    await db.createAuditLog({
      school_id: schoolId,
      user_id: req.user!.id,
      action: 'TEACHER_ABSENCE_RECORDED',
      entity_type: 'teacher_absence',
      entity_id: absence.id,
      summary: `Recorded ${absence_type} absence on ${absence_date} (${plan.length} affected periods processed)`,
      payload: { teacher_id, absence_date, affected_periods },
    });

    res.status(201).json({ absence, assignments: plan });
  } catch (err) {
    next(err);
  }
});

router.post('/absences/:id/cancel', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    const absenceId = String(req.params.id);

    const absence = await db.getOne<TeacherAbsence>('teacher_absences', schoolId, absenceId);
    if (!absence) return void res.status(404).json({ error: 'Absence record not found.' });

    await db.update('teacher_absences', schoolId, absenceId, { status: 'cancelled' });

    const relatedProxies = await db.list<ProxyAssignment>('proxy_assignments', schoolId, { absence_id: absenceId });
    for (const p of relatedProxies) {
      await db.update('proxy_assignments', schoolId, p.id, { status: 'cancelled' });
      if (p.proxy_teacher_id && p.status === 'assigned') {
        await notifyTeacherByTeacherId(db, {
          schoolId,
          teacherId: p.proxy_teacher_id,
          title: 'Proxy Duty Cancelled',
          message: `Your proxy duty on ${p.proxy_date} (Period ${p.period_number}) was cancelled because the regular teacher is available.`,
          notificationType: 'proxy_cancelled',
          metadata: { proxy_assignment_id: p.id },
        });
      }
    }

    if (yearId) {
      await recomputeDatePlan(schoolId, yearId, absence.absence_date);
    }

    res.json({ cancelled: true });
  } catch (err) {
    next(err);
  }
});

router.post('/recompute', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });
    const date = (req.body.date as string) || new Date().toISOString().slice(0, 10);
    const plan = await recomputeDatePlan(req.user!.school_id, yearId, date);
    res.json({ date, assignments: plan });
  } catch (err) {
    next(err);
  }
});

// ---------- ASSIGNMENTS ----------
router.get('/assignments', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const filters: Record<string, string> = {};
    if (req.query.date) filters.proxy_date = String(req.query.date);
    if (req.query.status) filters.status = String(req.query.status);
    if (req.query.teacher_id) filters.proxy_teacher_id = String(req.query.teacher_id);
    if (req.query.class_id) filters.class_id = String(req.query.class_id);
    if (req.query.section_id) filters.section_id = String(req.query.section_id);
    const list = await db.listProxyAssignmentsWithCandidates(req.user!.school_id, filters);
    res.json(list);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/assignments/:id/assign',
  requireRole('principal', 'timetable_admin'),
  validateBody(assignProxySchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = await getDb();
      const schoolId = req.user!.school_id;
      const assignmentId = String(req.params.id);

      const rule = req.activeAcademicYearId ? await getOrCreateProxyRule(schoolId, req.activeAcademicYearId) : null;
      if (req.body.is_manual_override && rule && !rule.allow_manual_override && req.user!.role_code !== 'principal') {
        return void res.status(403).json({ error: 'Manual overrides are restricted to the Principal.' });
      }

      const assigned = await db.assignProxyAtomic({
        schoolId,
        assignmentId,
        proxyTeacherId: req.body.proxy_teacher_id,
        approvedBy: req.user!.id,
        isManualOverride: Boolean(req.body.is_manual_override),
        notes: req.body.notes,
      });

      await notifyTeacherByTeacherId(db, {
        schoolId,
        teacherId: req.body.proxy_teacher_id,
        title: 'New Proxy Duty Approved',
        message: `You have been assigned a proxy class on ${assigned.proxy_date} for Period ${assigned.period_number}.`,
        notificationType: 'proxy_assigned',
        metadata: { proxy_assignment_id: assigned.id, proxy_date: assigned.proxy_date, period_number: assigned.period_number },
      });

      await db.createAuditLog({
        school_id: schoolId,
        user_id: req.user!.id,
        action: req.body.is_manual_override ? 'PROXY_MANUAL_OVERRIDE' : 'PROXY_ASSIGNED',
        entity_type: 'proxy_assignment',
        entity_id: assigned.id,
        summary: `Assigned proxy teacher on ${assigned.proxy_date} Period ${assigned.period_number}`,
        payload: { proxy_teacher_id: req.body.proxy_teacher_id },
      });

      res.json(assigned);
    } catch (err) {
      next(err);
    }
  },
);

router.post('/assignments/:id/skip', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<ProxyAssignment>('proxy_assignments', req.user!.school_id, String(req.params.id), {
      proxy_teacher_id: null,
      status: 'manual_required',
      notes: req.body.notes || 'Skipped for later manual review',
    });
    if (!updated) return void res.status(404).json({ error: 'Proxy assignment not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
