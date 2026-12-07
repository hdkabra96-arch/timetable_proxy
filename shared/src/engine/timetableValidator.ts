import type {
  Break,
  GenerationConflict,
  Period,
  SchoolClass,
  Section,
  Subject,
  SubjectRequirement,
  Teacher,
  TeacherAvailability,
  TimetableEntry,
  WorkingDay,
} from '../types/domain.js';

export interface TimetableValidationInput {
  workingDays: WorkingDay[];
  periods: Period[];
  breaks: Break[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  requirements: SubjectRequirement[];
  teachers: Teacher[];
  availability: TeacherAvailability[];
  entries: TimetableEntry[];
}

export interface ValidationReport {
  valid: boolean;
  hardViolations: GenerationConflict[];
  warnings: GenerationConflict[];
  requirementAudit: Array<{
    section_id: string;
    class_id: string;
    label: string;
    available_teaching_slots: number;
    total_required_periods: number;
    fits: boolean;
    delta: number;
  }>;
}

export function getTeachingPeriodsForDay(
  dayOfWeek: number,
  periods: Period[],
  breaks: Break[],
  classId?: string,
): Period[] {
  const dayPeriods = periods.filter(
    (p) => p.is_active && p.session_type === 'teaching' && (p.day_of_week == null || p.day_of_week === dayOfWeek),
  );
  // If day-specific periods exist, prefer them over generic ones for that period_number
  const byNum = new Map<number, Period>();
  for (const p of dayPeriods) {
    const existing = byNum.get(p.period_number);
    if (!existing || p.day_of_week === dayOfWeek) {
      byNum.set(p.period_number, p);
    }
  }

  return Array.from(byNum.values())
    .filter((p) => {
      // Ensure period does not overlap any active break for this day/class
      const overlapsBreak = breaks.some((b) => {
        if (!b.is_active) return false;
        if (b.applicable_days.length > 0 && !b.applicable_days.includes(dayOfWeek)) return false;
        if (classId && b.applicable_class_ids.length > 0 && !b.applicable_class_ids.includes(classId)) return false;
        return p.start_time < b.end_time && p.end_time > b.start_time;
      });
      return !overlapsBreak;
    })
    .sort((a, b) => a.period_number - b.period_number);
}

export function resolveSectionRequirements(
  section: Section,
  requirements: SubjectRequirement[],
): SubjectRequirement[] {
  const classDefaults = requirements.filter((r) => r.class_id === section.class_id && !r.section_id);
  const sectionOverrides = requirements.filter((r) => r.class_id === section.class_id && r.section_id === section.id);
  const bySubject = new Map<string, SubjectRequirement>();
  for (const req of classDefaults) bySubject.set(req.subject_id, req);
  for (const req of sectionOverrides) bySubject.set(req.subject_id, req);
  return Array.from(bySubject.values()).filter((r) => r.periods_per_week > 0);
}

export function validateTimetable(input: TimetableValidationInput): ValidationReport {
  const hardViolations: GenerationConflict[] = [];
  const warnings: GenerationConflict[] = [];

  const teacherMap = new Map(input.teachers.map((t) => [t.id, t]));
  const subjectMap = new Map(input.subjects.map((s) => [s.id, s]));
  const sectionMap = new Map(input.sections.map((s) => [s.id, s]));
  const classMap = new Map(input.classes.map((c) => [c.id, c]));
  const workingDaySet = new Set(input.workingDays.filter((d) => d.is_working).map((d) => d.day_of_week));

  const availMap = new Map<string, TeacherAvailability>();
  for (const a of input.availability) {
    availMap.set(`${a.teacher_id}:${a.day_of_week}:${a.period_number}`, a);
  }

  // 1. Check teacher clashes, section clashes, classroom clashes, availability, qualifications
  const teacherSlot = new Map<string, TimetableEntry>();
  const sectionSlot = new Map<string, TimetableEntry>();
  const roomSlot = new Map<string, TimetableEntry>();
  const teacherDayCount = new Map<string, number>();
  const teacherWeekCount = new Map<string, number>();

  for (const entry of input.entries) {
    const tKey = `${entry.teacher_id}:${entry.day_of_week}:${entry.period_number}`;
    const sKey = `${entry.section_id}:${entry.day_of_week}:${entry.period_number}`;
    const teacher = teacherMap.get(entry.teacher_id);
    const subject = subjectMap.get(entry.subject_id);
    const section = sectionMap.get(entry.section_id);
    const cls = section ? classMap.get(section.class_id) : undefined;
    const secLabel = `${cls?.name ?? ''} ${section?.name ?? ''}`.trim();

    if (!workingDaySet.has(entry.day_of_week)) {
      hardViolations.push({
        severity: 'error',
        code: 'NON_WORKING_DAY',
        message: `${secLabel} has an entry on a non-working day (day ${entry.day_of_week}, period ${entry.period_number}).`,
        section_id: entry.section_id,
        day_of_week: entry.day_of_week,
        period_number: entry.period_number,
      });
    }

    if (teacherSlot.has(tKey)) {
      hardViolations.push({
        severity: 'error',
        code: 'TEACHER_CLASH',
        message: `Teacher ${teacher?.full_name ?? entry.teacher_id} is double-booked on day ${entry.day_of_week}, period ${entry.period_number}.`,
        teacher_id: entry.teacher_id,
        section_id: entry.section_id,
        day_of_week: entry.day_of_week,
        period_number: entry.period_number,
      });
    } else {
      teacherSlot.set(tKey, entry);
    }

    if (sectionSlot.has(sKey)) {
      hardViolations.push({
        severity: 'error',
        code: 'CLASS_CLASH',
        message: `Class ${secLabel} has two subjects scheduled simultaneously on day ${entry.day_of_week}, period ${entry.period_number}.`,
        section_id: entry.section_id,
        day_of_week: entry.day_of_week,
        period_number: entry.period_number,
      });
    } else {
      sectionSlot.set(sKey, entry);
    }

    if (entry.classroom_id) {
      const rKey = `${entry.classroom_id}:${entry.day_of_week}:${entry.period_number}`;
      if (roomSlot.has(rKey)) {
        hardViolations.push({
          severity: 'error',
          code: 'CLASSROOM_CLASH',
          message: `Classroom/Lab is double-booked on day ${entry.day_of_week}, period ${entry.period_number}.`,
          section_id: entry.section_id,
          day_of_week: entry.day_of_week,
          period_number: entry.period_number,
        });
      } else {
        roomSlot.set(rKey, entry);
      }
    }

    const avail = availMap.get(tKey);
    if (avail && (avail.availability_status === 'unavailable' || avail.availability_status === 'restricted')) {
      hardViolations.push({
        severity: 'error',
        code: 'TEACHER_UNAVAILABLE',
        message: `${teacher?.full_name ?? 'Teacher'} is marked ${avail.availability_status} on day ${entry.day_of_week}, period ${entry.period_number}.`,
        teacher_id: entry.teacher_id,
        day_of_week: entry.day_of_week,
        period_number: entry.period_number,
      });
    }

    if (teacher && teacher.subject_ids && teacher.subject_ids.length > 0 && !teacher.subject_ids.includes(entry.subject_id)) {
      hardViolations.push({
        severity: 'error',
        code: 'TEACHER_UNQUALIFIED',
        message: `${teacher.full_name} is not qualified to teach ${subject?.name ?? entry.subject_id}.`,
        teacher_id: entry.teacher_id,
        subject_id: entry.subject_id,
        section_id: entry.section_id,
      });
    }

    const tdKey = `${entry.teacher_id}:${entry.day_of_week}`;
    teacherDayCount.set(tdKey, (teacherDayCount.get(tdKey) ?? 0) + 1);
    teacherWeekCount.set(entry.teacher_id, (teacherWeekCount.get(entry.teacher_id) ?? 0) + 1);
  }

  // 2. Teacher workload checks
  for (const teacher of input.teachers) {
    const wk = teacherWeekCount.get(teacher.id) ?? 0;
    if (wk > teacher.max_periods_per_week) {
      hardViolations.push({
        severity: 'error',
        code: 'TEACHER_WEEKLY_LIMIT',
        message: `${teacher.full_name} exceeds weekly limit (${wk}/${teacher.max_periods_per_week} periods).`,
        teacher_id: teacher.id,
      });
    }
    for (const day of workingDaySet) {
      const dc = teacherDayCount.get(`${teacher.id}:${day}`) ?? 0;
      if (dc > teacher.max_periods_per_day) {
        hardViolations.push({
          severity: 'error',
          code: 'TEACHER_DAILY_LIMIT',
          message: `${teacher.full_name} exceeds daily limit on day ${day} (${dc}/${teacher.max_periods_per_day} periods).`,
          teacher_id: teacher.id,
          day_of_week: day,
        });
      }
    }
  }

  // 3. Weekly requirement capacity audit per section
  const requirementAudit = input.sections
    .filter((s) => s.is_active)
    .map((sec) => {
      const cls = classMap.get(sec.class_id);
      let availableSlots = 0;
      for (const day of workingDaySet) {
        availableSlots += getTeachingPeriodsForDay(day, input.periods, input.breaks, sec.class_id).length;
      }
      const reqs = resolveSectionRequirements(sec, input.requirements);
      const totalRequired = reqs.reduce((sum, r) => sum + r.periods_per_week, 0);

      if (totalRequired > availableSlots) {
        warnings.push({
          severity: 'warning',
          code: 'CAPACITY_EXCEEDED',
          message: `${cls?.name ?? ''} ${sec.name} requires ${totalRequired} periods/week but only ${availableSlots} teaching slots exist.`,
          section_id: sec.id,
          class_id: sec.class_id,
          suggestion: 'Reduce weekly subject requirements or add teaching periods/working days.',
        });
      }

      return {
        section_id: sec.id,
        class_id: sec.class_id,
        label: `${cls?.name ?? 'Class'} ${sec.name}`.trim(),
        available_teaching_slots: availableSlots,
        total_required_periods: totalRequired,
        fits: totalRequired <= availableSlots,
        delta: availableSlots - totalRequired,
      };
    });

  return {
    valid: hardViolations.length === 0,
    hardViolations,
    warnings,
    requirementAudit,
  };
}
