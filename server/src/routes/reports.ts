import { Router } from 'express';
import type {
  Period,
  ProxyAssignment,
  SchoolClass,
  Section,
  Subject,
  Teacher,
  TeacherAbsence,
  TimetableEntry,
  WorkingDay,
} from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  generateCsvBuffer,
  generateExcelBuffer,
  generatePdfBuffer,
  type TabularReport,
} from '../services/exportService.js';

const router = Router();
router.use(authenticate);

async function buildReport(
  reportType: string,
  schoolId: string,
  yearId: string | undefined,
  query: Record<string, string | undefined>,
): Promise<TabularReport> {
  const db = await getDb();
  const [school, classes, sections, subjects, teachers, periods, workingDays] = await Promise.all([
    db.getSchoolById(schoolId),
    yearId ? db.list<SchoolClass>('classes', schoolId, { academic_year_id: yearId }) : [],
    yearId ? db.list<Section>('sections', schoolId, { academic_year_id: yearId }) : [],
    yearId ? db.list<Subject>('subjects', schoolId, { academic_year_id: yearId }) : [],
    db.list<Teacher>('teachers', schoolId),
    yearId ? db.list<Period>('periods', schoolId, { academic_year_id: yearId }) : [],
    yearId ? db.list<WorkingDay>('working_days', schoolId, { academic_year_id: yearId }) : [],
  ]);

  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const secMap = new Map(sections.map((s) => [s.id, s.name]));
  const subMap = new Map(subjects.map((s) => [s.id, s.name]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t.full_name]));
  const dayMap = new Map(workingDays.map((d) => [d.day_of_week, d.day_name]));
  const periodMap = new Map(periods.map((p) => [p.period_number, `${p.name} (${p.start_time}-${p.end_time})`]));

  const version = yearId ? await db.getPublishedOrLatestVersion(schoolId, yearId) : null;
  const entries = version ? await db.list<TimetableEntry>('timetable_entries', schoolId, { version_id: version.id }) : [];
  const absences = await db.list<TeacherAbsence>('teacher_absences', schoolId, {}, 'absence_date DESC');
  const proxies = await db.list<ProxyAssignment>('proxy_assignments', schoolId, {}, 'proxy_date DESC');

  const schoolTitle = school?.name ?? 'SchoolFlow';

  if (['complete_school', 'class_wise', 'section_wise', 'teacher_wise', 'daily', 'weekly'].includes(reportType)) {
    let filtered = entries;
    if (query.class_id) filtered = filtered.filter((e) => e.class_id === query.class_id);
    if (query.section_id) filtered = filtered.filter((e) => e.section_id === query.section_id);
    if (query.teacher_id) filtered = filtered.filter((e) => e.teacher_id === query.teacher_id);
    if (query.day_of_week !== undefined && query.day_of_week !== '') {
      filtered = filtered.filter((e) => e.day_of_week === Number(query.day_of_week));
    }
    filtered.sort((a, b) => a.day_of_week - b.day_of_week || a.period_number - b.period_number);

    const titleMap: Record<string, string> = {
      complete_school: 'Complete School Timetable Report',
      class_wise: 'Class-wise Timetable Report',
      section_wise: 'Section-wise Timetable Report',
      teacher_wise: 'Teacher-wise Timetable Report',
      daily: 'Daily Timetable Report',
      weekly: 'Weekly Timetable Report',
    };

    return {
      title: `${schoolTitle} — ${titleMap[reportType]}`,
      subtitle: version ? `Version: ${version.name} (v${version.version_number})` : 'No timetable version available',
      columns: [
        { key: 'day', header: 'Day', width: 14 },
        { key: 'period', header: 'Period & Time', width: 24 },
        { key: 'class_section', header: 'Class / Section', width: 18 },
        { key: 'subject', header: 'Subject', width: 22 },
        { key: 'teacher', header: 'Teacher', width: 24 },
        { key: 'locked', header: 'Locked', width: 10 },
      ],
      rows: filtered.map((e) => ({
        day: dayMap.get(e.day_of_week) ?? `Day ${e.day_of_week}`,
        period: periodMap.get(e.period_number) ?? `Period ${e.period_number}`,
        class_section: `${classMap.get(e.class_id) ?? ''} ${secMap.get(e.section_id) ?? ''}`.trim(),
        subject: subMap.get(e.subject_id) ?? e.subject_id,
        teacher: teacherMap.get(e.teacher_id) ?? e.teacher_id,
        locked: e.is_locked ? 'Yes' : 'No',
      })),
    };
  }

  if (reportType === 'teacher_workload') {
    return {
      title: `${schoolTitle} — Teacher Workload Report`,
      subtitle: version ? `Based on ${version.name}` : 'All active teachers',
      columns: [
        { key: 'employee_id', header: 'Employee ID', width: 15 },
        { key: 'teacher', header: 'Teacher Name', width: 24 },
        { key: 'assigned_week', header: 'Weekly Periods', width: 16 },
        { key: 'max_week', header: 'Max / Week', width: 14 },
        { key: 'utilization', header: 'Utilization %', width: 15 },
        { key: 'proxy_count', header: 'Total Proxies', width: 14 },
      ],
      rows: teachers.map((t) => {
        const assigned = entries.filter((e) => e.teacher_id === t.id).length;
        const proxyCount = proxies.filter((p) => p.proxy_teacher_id === t.id && p.status === 'assigned').length;
        return {
          employee_id: t.employee_id,
          teacher: t.full_name,
          assigned_week: assigned,
          max_week: t.max_periods_per_week,
          utilization: `${Math.round((assigned / Math.max(1, t.max_periods_per_week)) * 100)}%`,
          proxy_count: proxyCount,
        };
      }),
    };
  }

  if (reportType === 'absent_teachers') {
    const filtered = query.date ? absences.filter((a) => a.absence_date === query.date) : absences;
    return {
      title: `${schoolTitle} — Absent Teacher Report`,
      subtitle: query.date ? `Date: ${query.date}` : 'All recorded absences',
      columns: [
        { key: 'date', header: 'Date', width: 14 },
        { key: 'teacher', header: 'Teacher', width: 24 },
        { key: 'type', header: 'Absence Type', width: 15 },
        { key: 'periods', header: 'Affected Periods', width: 20 },
        { key: 'reason', header: 'Reason', width: 28 },
        { key: 'status', header: 'Status', width: 12 },
      ],
      rows: filtered.map((a) => ({
        date: a.absence_date,
        teacher: teacherMap.get(a.teacher_id) ?? a.teacher_id,
        type: a.absence_type,
        periods: a.absence_type === 'full_day' ? 'Full Day' : a.affected_periods.join(', '),
        reason: a.reason || '-',
        status: a.status,
      })),
    };
  }

  if (reportType === 'monthly_proxy') {
    const monthPrefix = query.month || new Date().toISOString().slice(0, 7);
    const filtered = proxies.filter((p) => p.proxy_date.startsWith(monthPrefix));
    const byTeacher = new Map<string, { assigned: number; override: number }>();
    for (const p of filtered) {
      if (p.status !== 'assigned' || !p.proxy_teacher_id) continue;
      const cur = byTeacher.get(p.proxy_teacher_id) ?? { assigned: 0, override: 0 };
      cur.assigned += 1;
      if (p.is_manual_override) cur.override += 1;
      byTeacher.set(p.proxy_teacher_id, cur);
    }
    return {
      title: `${schoolTitle} — Monthly Proxy Statistics (${monthPrefix})`,
      subtitle: `Total Proxy Records: ${filtered.length}`,
      columns: [
        { key: 'teacher', header: 'Proxy Teacher', width: 26 },
        { key: 'total_assigned', header: 'Approved Proxies', width: 18 },
        { key: 'manual_overrides', header: 'Manual Overrides', width: 18 },
      ],
      rows: Array.from(byTeacher.entries()).map(([tid, stats]) => ({
        teacher: teacherMap.get(tid) ?? tid,
        total_assigned: stats.assigned,
        manual_overrides: stats.override,
      })),
    };
  }

  // daily_proxy, teacher_proxy, unresolved_proxy
  let filteredProxies = proxies;
  if (query.date) filteredProxies = filteredProxies.filter((p) => p.proxy_date === query.date);
  if (query.teacher_id) filteredProxies = filteredProxies.filter((p) => p.proxy_teacher_id === query.teacher_id);
  if (reportType === 'unresolved_proxy') {
    filteredProxies = filteredProxies.filter((p) => p.status === 'pending' || p.status === 'manual_required');
  }

  return {
    title: `${schoolTitle} — ${
      reportType === 'unresolved_proxy'
        ? 'Unresolved Proxy Report'
        : reportType === 'teacher_proxy'
        ? 'Teacher-wise Proxy Report'
        : 'Daily Proxy Allocation Report'
    }`,
    subtitle: query.date ? `Date: ${query.date}` : 'All dates',
    columns: [
      { key: 'date', header: 'Date', width: 14 },
      { key: 'period', header: 'Period', width: 12 },
      { key: 'class_section', header: 'Class / Section', width: 18 },
      { key: 'subject', header: 'Subject', width: 20 },
      { key: 'original_teacher', header: 'Absent Teacher', width: 22 },
      { key: 'proxy_teacher', header: 'Proxy Teacher', width: 22 },
      { key: 'status', header: 'Status', width: 16 },
      { key: 'reason', header: 'Allocation Reason', width: 32 },
    ],
    rows: filteredProxies.map((p) => ({
      date: p.proxy_date,
      period: `Period ${p.period_number}`,
      class_section: `${classMap.get(p.class_id) ?? ''} ${secMap.get(p.section_id) ?? ''}`.trim(),
      subject: subMap.get(p.subject_id) ?? p.subject_id,
      original_teacher: teacherMap.get(p.original_teacher_id) ?? p.original_teacher_id,
      proxy_teacher: p.proxy_teacher_id ? teacherMap.get(p.proxy_teacher_id) ?? p.proxy_teacher_id : 'Unassigned',
      status: p.status,
      reason: p.recommendation_reason,
    })),
  };
}

router.get('/:type', async (req: AuthenticatedRequest, res, next) => {
  try {
    const reportType = String(req.params.type);
    const format = String(req.query.format || 'json').toLowerCase();
    const query: Record<string, string | undefined> = {
      class_id: req.query.class_id ? String(req.query.class_id) : undefined,
      section_id: req.query.section_id ? String(req.query.section_id) : undefined,
      teacher_id: req.query.teacher_id ? String(req.query.teacher_id) : undefined,
      day_of_week: req.query.day_of_week !== undefined ? String(req.query.day_of_week) : undefined,
      date: req.query.date ? String(req.query.date) : undefined,
      month: req.query.month ? String(req.query.month) : undefined,
    };

    const report = await buildReport(reportType, req.user!.school_id, req.activeAcademicYearId, query);

    if (format === 'csv') {
      const buf = generateCsvBuffer(report);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${reportType}.csv"`);
      return void res.send(buf);
    }
    if (format === 'xlsx' || format === 'excel') {
      const buf = await generateExcelBuffer(report);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${reportType}.xlsx"`);
      return void res.send(buf);
    }
    if (format === 'pdf') {
      const buf = await generatePdfBuffer(report);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${reportType}.pdf"`);
      return void res.send(buf);
    }

    res.json(report);
  } catch (err) {
    next(err);
  }
});

export default router;
