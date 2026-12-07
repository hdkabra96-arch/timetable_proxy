import { Router } from 'express';
import multer from 'multer';
import {
  generateSchoolTimetable,
  manualEntryUpsertSchema,
  validateTimetable,
  type Break,
  type Classroom,
  type Period,
  type SchoolClass,
  type Section,
  type Subject,
  type SubjectRequirement,
  type TeacherAvailability,
  type TimetableEntry,
  type TimetableVersion,
  type WorkingDay,
} from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { notifySchoolAdmins } from '../services/notificationService.js';
import { parseTimetableTextToEntries, runImageOcr } from '../services/timetableOcrService.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
});

const router = Router();
router.use(authenticate);

async function loadSchoolSchedulingContext(schoolId: string, yearId: string) {
  const db = await getDb();
  const [workingDays, periods, breaks, classes, sections, classrooms, subjects, requirements, teachers, availability] =
    await Promise.all([
      db.list<WorkingDay>('working_days', schoolId, { academic_year_id: yearId }, 'day_of_week ASC'),
      db.list<Period>('periods', schoolId, { academic_year_id: yearId }, 'period_number ASC'),
      db.list<Break>('breaks', schoolId, { academic_year_id: yearId }, 'start_time ASC'),
      db.list<SchoolClass>('classes', schoolId, { academic_year_id: yearId }, 'display_order ASC'),
      db.list<Section>('sections', schoolId, { academic_year_id: yearId }, 'name ASC'),
      db.list<Classroom>('classrooms', schoolId, {}, 'name ASC'),
      db.list<Subject>('subjects', schoolId, { academic_year_id: yearId }, 'name ASC'),
      db.list<SubjectRequirement>('subject_requirements', schoolId, { academic_year_id: yearId }),
      db.listTeachersEnriched(schoolId, yearId),
      db.list<TeacherAvailability>('teacher_availability', schoolId, { academic_year_id: yearId }),
    ]);

  return { workingDays, periods, breaks, classes, sections, classrooms, subjects, requirements, teachers, availability };
}

router.get('/versions', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json([]);
    const versions = await db.list<TimetableVersion>(
      'timetable_versions',
      req.user!.school_id,
      { academic_year_id: yearId },
      'version_number DESC',
    );
    res.json(versions);
  } catch (err) {
    next(err);
  }
});

router.get('/published', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.json({ version: null, entries: [] });
    const version = await db.getPublishedOrLatestVersion(schoolId, yearId);
    if (!version) return void res.json({ version: null, entries: [] });
    const entries = await db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: version.id });
    res.json({ version, entries });
  } catch (err) {
    next(err);
  }
});

router.get('/versions/:versionId/entries', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    const versionId = String(req.params.versionId);

    const version = await db.getOne<TimetableVersion>('timetable_versions', schoolId, versionId);
    if (!version) return void res.status(404).json({ error: 'Timetable version not found.' });

    const entries = await db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: versionId });
    const ctx = yearId ? await loadSchoolSchedulingContext(schoolId, yearId) : null;
    const validation = ctx ? validateTimetable({ ...ctx, entries }) : null;

    res.json({ version, entries, validation });
  } catch (err) {
    next(err);
  }
});

router.post('/generate', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

    const ctx = await loadSchoolSchedulingContext(schoolId, yearId);
    let lockedEntries: TimetableEntry[] = [];
    if (req.body.preserve_locked_from_version_id) {
      const prevEntries = await db.list<TimetableEntry>('timetable_entries', schoolId, {
        version_id: req.body.preserve_locked_from_version_id,
      });
      lockedEntries = prevEntries.filter((e) => e.is_locked);
    }

    const gen = generateSchoolTimetable({
      schoolId,
      academicYearId: yearId,
      versionId: 'pending',
      ...ctx,
      lockedEntries,
    });

    const versionName =
      typeof req.body.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : `Generated Timetable (${new Date().toLocaleDateString()})`;

    const saved = await db.saveTimetableVersionWithEntries({
      schoolId,
      academicYearId: yearId,
      name: versionName,
      createdBy: req.user!.id,
      summary: gen.summary,
      entries: gen.entries,
    });

    await db.createAuditLog({
      school_id: schoolId,
      user_id: req.user!.id,
      action: 'TIMETABLE_GENERATED',
      entity_type: 'timetable_version',
      entity_id: saved.version.id,
      summary: `Generated ${saved.version.name} (${gen.summary.total_allocated_periods}/${gen.summary.total_required_periods} periods, status: ${gen.summary.status})`,
      payload: { summary: gen.summary },
    });

    res.status(201).json(saved);
  } catch (err) {
    next(err);
  }
});

router.post('/versions/:versionId/clone', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });
    const source = await db.getOne<TimetableVersion>('timetable_versions', schoolId, String(req.params.versionId));
    if (!source) return void res.status(404).json({ error: 'Source timetable version not found.' });

    const sourceEntries = await db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: source.id });
    const cloned = await db.saveTimetableVersionWithEntries({
      schoolId,
      academicYearId: yearId,
      name: req.body.name || `${source.name} (Draft Copy)`,
      createdBy: req.user!.id,
      summary: source.generation_summary,
      entries: sourceEntries.map(({ id: _id, ...rest }) => rest),
    });
    res.status(201).json(cloned);
  } catch (err) {
    next(err);
  }
});

router.put(
  '/versions/:versionId/entries',
  requireRole('principal', 'timetable_admin'),
  validateBody(manualEntryUpsertSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = await getDb();
      const schoolId = req.user!.school_id;
      const yearId = req.activeAcademicYearId;
      if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

      const versionId = String(req.params.versionId);
      const version = await db.getOne<TimetableVersion>('timetable_versions', schoolId, versionId);
      if (!version) return void res.status(404).json({ error: 'Timetable version not found.' });

      const sections = await db.list<Section>('sections', schoolId, { academic_year_id: yearId });
      const targetSec = sections.find((s) => s.id === req.body.section_id);
      if (!targetSec) return void res.status(404).json({ error: 'Section not found.' });

      const [subjCheck, teacherCheck] = await Promise.all([
        db.getOne('subjects', schoolId, req.body.subject_id),
        db.getOne('teachers', schoolId, req.body.teacher_id),
      ]);
      if (!subjCheck) return void res.status(404).json({ error: 'Subject not found in your school.' });
      if (!teacherCheck) return void res.status(404).json({ error: 'Teacher not found in your school.' });

      const existingEntries = await db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: versionId });
      const candidateEntry: TimetableEntry = {
        id: 'candidate',
        school_id: schoolId,
        academic_year_id: yearId,
        version_id: versionId,
        class_id: targetSec.class_id,
        section_id: req.body.section_id,
        day_of_week: req.body.day_of_week,
        period_number: req.body.period_number,
        subject_id: req.body.subject_id,
        teacher_id: req.body.teacher_id,
        classroom_id: req.body.classroom_id ?? null,
        is_double_period: req.body.is_double_period ?? false,
        is_locked: req.body.is_locked ?? false,
      };

      const simulatedEntries = [
        ...existingEntries.filter(
          (e) =>
            !(
              e.section_id === candidateEntry.section_id &&
              e.day_of_week === candidateEntry.day_of_week &&
              e.period_number === candidateEntry.period_number
            ),
        ),
        candidateEntry,
      ];

      const ctx = await loadSchoolSchedulingContext(schoolId, yearId);
      const validation = validateTimetable({ ...ctx, entries: simulatedEntries });

      if (!validation.valid && !req.body.force_save) {
        return void res.status(409).json({
          error: 'Scheduling conflict detected.',
          conflicts: validation.hardViolations,
          warnings: validation.warnings,
        });
      }

      const saved = await db.upsert<TimetableEntry>(
        'timetable_entries',
        {
          school_id: schoolId,
          academic_year_id: yearId,
          version_id: versionId,
          class_id: targetSec.class_id,
          section_id: req.body.section_id,
          day_of_week: req.body.day_of_week,
          period_number: req.body.period_number,
          subject_id: req.body.subject_id,
          teacher_id: req.body.teacher_id,
          classroom_id: req.body.classroom_id ?? null,
          is_double_period: req.body.is_double_period ?? false,
          is_locked: req.body.is_locked ?? false,
        },
        ['version_id', 'section_id', 'day_of_week', 'period_number'],
      );

      res.json({ entry: saved, validation });
    } catch (err) {
      next(err);
    }
  },
);

router.post('/versions/:versionId/swap', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });
    const versionId = String(req.params.versionId);

    const { source_entry_id, target_day_of_week, target_period_number, force_save } = req.body;
    const entries = await db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: versionId });
    const source = entries.find((e) => e.id === source_entry_id);
    if (!source) return void res.status(404).json({ error: 'Source entry not found.' });
    if (source.is_locked) return void res.status(400).json({ error: 'Locked entries cannot be moved.' });

    const target = entries.find(
      (e) =>
        e.section_id === source.section_id &&
        e.day_of_week === target_day_of_week &&
        e.period_number === target_period_number,
    );
    if (target?.is_locked) return void res.status(400).json({ error: 'Target slot is locked.' });

    const simulated = entries.map((e) => {
      if (e.id === source.id) {
        return { ...e, day_of_week: target_day_of_week, period_number: target_period_number };
      }
      if (target && e.id === target.id) {
        return { ...e, day_of_week: source.day_of_week, period_number: source.period_number };
      }
      return e;
    });

    const ctx = await loadSchoolSchedulingContext(schoolId, yearId);
    const validation = validateTimetable({ ...ctx, entries: simulated });
    if (!validation.valid && !force_save) {
      return void res.status(409).json({
        error: 'Swap introduces scheduling conflicts.',
        conflicts: validation.hardViolations,
      });
    }

    // Remove and re-insert cleanly to avoid unique constraint collision during swap
    await db.remove('timetable_entries', schoolId, source.id);
    if (target) await db.remove('timetable_entries', schoolId, target.id);

    await db.insert('timetable_entries', {
      ...source,
      day_of_week: target_day_of_week,
      period_number: target_period_number,
    });
    if (target) {
      await db.insert('timetable_entries', {
        ...target,
        day_of_week: source.day_of_week,
        period_number: source.period_number,
      });
    }

    const updated = await db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: versionId });
    res.json({ entries: updated, validation });
  } catch (err) {
    next(err);
  }
});

router.patch('/versions/:versionId/entries/:entryId/lock', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const updated = await db.update<TimetableEntry>('timetable_entries', req.user!.school_id, String(req.params.entryId), {
      is_locked: Boolean(req.body.is_locked),
    });
    if (!updated) return void res.status(404).json({ error: 'Entry not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/versions/:versionId/entries/:entryId', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    await db.remove('timetable_entries', req.user!.school_id, String(req.params.entryId));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.post('/versions/:versionId/publish', requireRole('principal', 'timetable_admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

    const published = await db.publishTimetableVersion(schoolId, yearId, String(req.params.versionId), req.user!.id);
    if (!published) return void res.status(404).json({ error: 'Timetable version not found.' });

    await db.createAuditLog({
      school_id: schoolId,
      user_id: req.user!.id,
      action: 'TIMETABLE_PUBLISHED',
      entity_type: 'timetable_version',
      entity_id: published.id,
      summary: `Published ${published.name} (v${published.version_number})`,
      payload: {},
    });

    await notifySchoolAdmins(db, {
      schoolId,
      title: 'Timetable Published',
      message: `${published.name} (v${published.version_number}) is now the active school timetable.`,
      notificationType: 'timetable_published',
      metadata: { version_id: published.id },
    });

    res.json(published);
  } catch (err) {
    next(err);
  }
});

// ---------- PRINCIPAL IMAGE OCR IMPORT FOR TEACHER TIMETABLES ----------
router.post(
  '/import-image/parse',
  requireRole('principal', 'timetable_admin'),
  upload.array('images', 10),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schoolId = req.user!.school_id!;
      const yearId = req.activeAcademicYearId;
      if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

      const ctx = await loadSchoolSchedulingContext(schoolId, yearId);
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      const manualRawText = typeof req.body.raw_text === 'string' ? req.body.raw_text : '';

      const ocrResults: Array<{ filename: string; text: string; confidence: number }> = [];
      const allRows = [];

      for (const file of files) {
        const ocr = await runImageOcr(file.buffer);
        ocrResults.push({ filename: file.originalname, text: ocr.text, confidence: ocr.confidence });
        const parsed = parseTimetableTextToEntries({
          rawText: ocr.text,
          sourceFile: file.originalname,
          ocrConfidence: ocr.confidence,
          classes: ctx.classes,
          sections: ctx.sections,
          subjects: ctx.subjects,
          periods: ctx.periods,
          workingDays: ctx.workingDays,
        });
        allRows.push(...parsed);
      }

      if (manualRawText.trim()) {
        const parsed = parseTimetableTextToEntries({
          rawText: manualRawText,
          sourceFile: 'Manual / Edited OCR Text',
          ocrConfidence: 100,
          classes: ctx.classes,
          sections: ctx.sections,
          subjects: ctx.subjects,
          periods: ctx.periods,
          workingDays: ctx.workingDays,
        });
        allRows.push(...parsed);
      }

      res.json({
        ocrResults,
        extractedRows: allRows,
      });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/import-image/commit',
  requireRole('principal', 'timetable_admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = await getDb();
      const schoolId = req.user!.school_id!;
      const yearId = req.activeAcademicYearId;
      if (!yearId) return void res.status(400).json({ error: 'No active academic year selected.' });

      const {
        teacher_id,
        publish_immediately = true,
        auto_create_missing = true,
        entries = [],
      } = req.body as {
        teacher_id: string;
        publish_immediately?: boolean;
        auto_create_missing?: boolean;
        entries: Array<{
          day_of_week: number;
          period_number: number;
          class_id?: string | null;
          section_id?: string | null;
          subject_id?: string | null;
          class_name?: string;
          section_name?: string;
          subject_name?: string;
        }>;
      };

      if (!teacher_id) return void res.status(400).json({ error: 'teacher_id is required.' });
      const teacherCheck = await db.getOne('teachers', schoolId, teacher_id);
      if (!teacherCheck) return void res.status(404).json({ error: 'Teacher not found in your school.' });
      if (!Array.isArray(entries) || entries.length === 0) {
        return void res.status(400).json({ error: 'At least one timetable entry is required to import.' });
      }

      let classes = await db.list<SchoolClass>('classes', schoolId, { academic_year_id: yearId });
      let sections = await db.list<Section>('sections', schoolId, { academic_year_id: yearId });
      let subjects = await db.list<Subject>('subjects', schoolId, { academic_year_id: yearId });

      // Ensure a timetable version exists to hold these entries (so Proxy engine can use them directly)
      let version = await db.getPublishedOrLatestVersion(schoolId, yearId);
      if (!version) {
        const created = await db.saveTimetableVersionWithEntries({
          schoolId,
          academicYearId: yearId,
          name: 'Imported Teacher Timetable v1',
          createdBy: req.user!.id,
          summary: {
            status: 'success',
            total_required_periods: entries.length,
            total_allocated_periods: entries.length,
            unallocated_periods: 0,
            hard_constraint_violations: 0,
            soft_score: 100,
            conflicts: [],
            warnings: [],
            suggested_corrections: [],
            teacher_workload: [],
            class_workload: [],
            duration_ms: 0,
          },
          entries: [],
        });
        version = created.version;
      }

      const subjectIdsForTeacher = new Set<string>(
        (await db.listTeachersEnriched(schoolId, yearId)).find((t) => t.id === teacher_id)?.subject_ids ?? [],
      );

      let importedCount = 0;
      for (const row of entries) {
        let classId = row.class_id || null;
        if (!classId && row.class_name && auto_create_missing) {
          const existingCls = classes.find((c) => c.name.toLowerCase() === row.class_name!.trim().toLowerCase());
          if (existingCls) {
            classId = existingCls.id;
          } else {
            const newCls = await db.insert<SchoolClass>('classes', {
              school_id: schoolId,
              academic_year_id: yearId,
              name: row.class_name.trim(),
              code: row.class_name.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 10).toUpperCase() || 'CLS',
              display_order: classes.length + 1,
              level_group: 'General',
              is_active: true,
            });
            classes.push(newCls);
            classId = newCls.id;
          }
        }
        if (!classId) continue;

        let sectionId = row.section_id || null;
        if (!sectionId && auto_create_missing) {
          const secName = (row.section_name || 'A').trim();
          const existingSec = sections.find(
            (s) => s.class_id === classId && s.name.toLowerCase() === secName.toLowerCase(),
          );
          if (existingSec) {
            sectionId = existingSec.id;
          } else {
            const newSec = await db.insert<Section>('sections', {
              school_id: schoolId,
              academic_year_id: yearId,
              class_id: classId,
              name: secName,
              student_count: 35,
              is_active: true,
            });
            sections.push(newSec);
            sectionId = newSec.id;
          }
        }
        if (!sectionId) continue;

        let subjectId = row.subject_id || null;
        if (!subjectId && row.subject_name && auto_create_missing) {
          const subName = row.subject_name.trim();
          const existingSub = subjects.find((s) => s.name.toLowerCase() === subName.toLowerCase());
          if (existingSub) {
            subjectId = existingSub.id;
          } else {
            const codeBase = subName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || 'SUB';
            const uniqueCode = subjects.some((s) => s.code === codeBase) ? `${codeBase}${subjects.length + 1}` : codeBase;
            const newSub = await db.insert<Subject>('subjects', {
              school_id: schoolId,
              academic_year_id: yearId,
              name: subName,
              code: uniqueCode,
              subject_type: 'theory',
              requires_lab: false,
              preferred_room_type: 'classroom',
              default_period_preference: 'single',
              is_compulsory: true,
              difficulty_level: 2,
              preferred_time_slot: 'any',
              color_hex: '#2563EB',
              is_active: true,
            });
            subjects.push(newSub);
            subjectId = newSub.id;
          }
        }
        if (!subjectId) continue;

        subjectIdsForTeacher.add(subjectId);

        await db.upsert<TimetableEntry>(
          'timetable_entries',
          {
            school_id: schoolId,
            academic_year_id: yearId,
            version_id: version.id,
            class_id: classId,
            section_id: sectionId,
            day_of_week: row.day_of_week,
            period_number: row.period_number,
            subject_id: subjectId,
            teacher_id,
            classroom_id: null,
            is_double_period: false,
            is_locked: false,
            notes: 'Imported from teacher timetable image',
          },
          ['version_id', 'section_id', 'day_of_week', 'period_number'],
        );
        importedCount += 1;
      }

      // Update teacher subject qualifications so proxy recommendations know their subjects
      const teacherRec = (await db.listTeachersEnriched(schoolId, yearId)).find((t) => t.id === teacher_id);
      await db.setTeacherRelations(
        schoolId,
        yearId,
        teacher_id,
        Array.from(subjectIdsForTeacher),
        teacherRec?.class_assignments ?? [],
      );

      if (publish_immediately && version.status !== 'published') {
        version = (await db.publishTimetableVersion(schoolId, yearId, version.id, req.user!.id)) ?? version;
      }

      await db.createAuditLog({
        school_id: schoolId,
        user_id: req.user!.id,
        action: 'TIMETABLE_IMAGE_IMPORTED',
        entity_type: 'timetable_version',
        entity_id: version.id,
        summary: `Imported ${importedCount} timetable entries from uploaded teacher schedule image`,
        payload: { teacher_id, importedCount },
      });

      res.status(201).json({ importedCount, version });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
