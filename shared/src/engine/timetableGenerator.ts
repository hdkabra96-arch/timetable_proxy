import type {
  Break,
  Classroom,
  GenerationConflict,
  GenerationSummary,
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
import { getTeachingPeriodsForDay, resolveSectionRequirements, validateTimetable } from './timetableValidator.js';

export interface GenerateTimetableInput {
  schoolId: string;
  academicYearId: string;
  versionId: string;
  workingDays: WorkingDay[];
  periods: Period[];
  breaks: Break[];
  classes: SchoolClass[];
  sections: Section[];
  classrooms: Classroom[];
  subjects: Subject[];
  requirements: SubjectRequirement[];
  teachers: Teacher[];
  availability: TeacherAvailability[];
  lockedEntries?: TimetableEntry[];
}

export interface GenerateTimetableOutput {
  entries: Omit<TimetableEntry, 'id'>[];
  summary: GenerationSummary;
}

interface DemandBlock {
  key: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  isDouble: boolean;
  requiresLab: boolean;
  difficulty: 1 | 2 | 3;
  preferredTimeSlot: 'any' | 'morning' | 'midday' | 'afternoon';
  candidateTeachers: Teacher[];
  preferredTeacherIds: Set<string>;
}

/**
 * Constraint-based school timetable optimization engine.
 * Enforces all hard constraints strictly and optimizes soft constraints
 * (weekly subject spread, avoiding unnecessary consecutive same-subject periods,
 * teacher workload balance, consecutive-period limits, difficulty pacing,
 * preferred timing slots, and minimizing teacher schedule gaps).
 */
export function generateSchoolTimetable(input: GenerateTimetableInput): GenerateTimetableOutput {
  const startMs = Date.now();
  const activeWorkingDays = input.workingDays
    .filter((d) => d.is_working)
    .sort((a, b) => a.day_of_week - b.day_of_week);
  const activeSections = input.sections.filter((s) => s.is_active);
  const activeTeachers = input.teachers.filter((t) => t.is_active);
  const subjectMap = new Map(input.subjects.map((s) => [s.id, s]));
  const classMap = new Map(input.classes.map((c) => [c.id, c]));
  const sectionMap = new Map(activeSections.map((s) => [s.id, s]));
  const labRooms = input.classrooms.filter(
    (r) => r.is_active && (r.room_type === 'laboratory' || r.room_type === 'computer_lab'),
  );
  const regularRooms = input.classrooms.filter((r) => r.is_active && r.room_type === 'classroom');

  const conflicts: GenerationConflict[] = [];
  const warnings: string[] = [];
  const suggestedCorrections: string[] = [];

  if (activeWorkingDays.length === 0) {
    return buildFailure(startMs, 'NO_WORKING_DAYS', 'No active working days are configured for this academic year.', 'Enable at least one working day in Configuration -> Working Days.');
  }
  if (activeSections.length === 0) {
    return buildFailure(startMs, 'NO_SECTIONS', 'No active classes/sections found.', 'Add classes and sections in School Management -> Classes & Sections.');
  }
  if (input.periods.filter((p) => p.is_active && p.session_type === 'teaching').length === 0) {
    return buildFailure(startMs, 'NO_TEACHING_PERIODS', 'No active teaching periods are configured.', 'Add teaching periods in Configuration -> Period Management.');
  }

  // Availability lookup
  const availMap = new Map<string, TeacherAvailability['availability_status']>();
  for (const a of input.availability) {
    availMap.set(`${a.teacher_id}:${a.day_of_week}:${a.period_number}`, a.availability_status);
  }
  const getAvail = (teacherId: string, day: number, period: number) =>
    availMap.get(`${teacherId}:${day}:${period}`) ?? 'available';

  // Available teaching slots per section per day
  const sectionDaySlots = new Map<string, Map<number, Period[]>>();
  for (const sec of activeSections) {
    const dMap = new Map<number, Period[]>();
    for (const wd of activeWorkingDays) {
      dMap.set(wd.day_of_week, getTeachingPeriodsForDay(wd.day_of_week, input.periods, input.breaks, sec.class_id));
    }
    sectionDaySlots.set(sec.id, dMap);
  }

  // Tracking occupancy
  const entries: Omit<TimetableEntry, 'id'>[] = [];
  const sectionBusy = new Set<string>(); // `${sectionId}:${day}:${period}`
  const teacherBusy = new Set<string>(); // `${teacherId}:${day}:${period}`
  const roomBusy = new Set<string>();    // `${roomId}:${day}:${period}`
  const teacherDayPeriods = new Map<string, Set<number>>(); // `${teacherId}:${day}` -> Set<period_number>
  const teacherWeekCount = new Map<string, number>();
  const sectionSubjectDayCount = new Map<string, number>(); // `${sectionId}:${subjectId}:${day}` -> count
  const fulfilledSectionSubject = new Map<string, number>(); // `${sectionId}:${subjectId}` -> count

  const markOccupied = (entry: Omit<TimetableEntry, 'id'>) => {
    entries.push(entry);
    sectionBusy.add(`${entry.section_id}:${entry.day_of_week}:${entry.period_number}`);
    teacherBusy.add(`${entry.teacher_id}:${entry.day_of_week}:${entry.period_number}`);
    if (entry.classroom_id) {
      roomBusy.add(`${entry.classroom_id}:${entry.day_of_week}:${entry.period_number}`);
    }
    const tdKey = `${entry.teacher_id}:${entry.day_of_week}`;
    if (!teacherDayPeriods.has(tdKey)) teacherDayPeriods.set(tdKey, new Set());
    teacherDayPeriods.get(tdKey)!.add(entry.period_number);
    teacherWeekCount.set(entry.teacher_id, (teacherWeekCount.get(entry.teacher_id) ?? 0) + 1);
    const ssdKey = `${entry.section_id}:${entry.subject_id}:${entry.day_of_week}`;
    sectionSubjectDayCount.set(ssdKey, (sectionSubjectDayCount.get(ssdKey) ?? 0) + 1);
    const ssKey = `${entry.section_id}:${entry.subject_id}`;
    fulfilledSectionSubject.set(ssKey, (fulfilledSectionSubject.get(ssKey) ?? 0) + 1);
  };

  // Seed locked entries first
  for (const locked of input.lockedEntries ?? []) {
    markOccupied({
      school_id: input.schoolId,
      academic_year_id: input.academicYearId,
      version_id: input.versionId,
      class_id: locked.class_id,
      section_id: locked.section_id,
      day_of_week: locked.day_of_week,
      period_number: locked.period_number,
      subject_id: locked.subject_id,
      teacher_id: locked.teacher_id,
      classroom_id: locked.classroom_id ?? null,
      is_double_period: locked.is_double_period,
      is_locked: true,
      notes: locked.notes ?? '',
    });
  }

  // Build demand blocks from subject requirements
  const blocks: DemandBlock[] = [];
  let totalRequiredPeriods = 0;

  for (const sec of activeSections) {
    const cls = classMap.get(sec.class_id);
    const reqs = resolveSectionRequirements(sec, input.requirements);
    const totalSecSlots = Array.from(sectionDaySlots.get(sec.id)?.values() ?? []).reduce((a, b) => a + b.length, 0);
    const totalSecReq = reqs.reduce((s, r) => s + r.periods_per_week, 0);
    if (totalSecReq > totalSecSlots) {
      const msg = `${cls?.name ?? ''} ${sec.name} requires ${totalSecReq} periods/week, exceeding ${totalSecSlots} available teaching slots.`;
      warnings.push(msg);
      suggestedCorrections.push(`Reduce subject periods or add teaching periods for ${cls?.name ?? ''} ${sec.name}.`);
    }

    for (const req of reqs) {
      const subject = subjectMap.get(req.subject_id);
      if (!subject || !subject.is_active) continue;

      totalRequiredPeriods += req.periods_per_week;
      const alreadyLocked = fulfilledSectionSubject.get(`${sec.id}:${req.subject_id}`) ?? 0;
      let remaining = Math.max(0, req.periods_per_week - alreadyLocked);
      if (remaining === 0) continue;

      // Qualified teachers
      const qualified = activeTeachers.filter(
        (t) => !t.subject_ids || t.subject_ids.length === 0 || t.subject_ids.includes(req.subject_id),
      );
      if (qualified.length === 0) {
        conflicts.push({
          severity: 'error',
          code: 'NO_QUALIFIED_TEACHER',
          message: `No active teacher is qualified to teach ${subject.name} for ${cls?.name ?? ''} ${sec.name}.`,
          class_id: sec.class_id,
          section_id: sec.id,
          subject_id: req.subject_id,
          suggestion: `Assign at least one qualified teacher to ${subject.name} in School Management -> Teachers.`,
        });
        suggestedCorrections.push(`Assign a qualified teacher for ${subject.name}.`);
        continue;
      }

      // Preferred teachers assigned explicitly to this class/section/subject
      const preferredIds = new Set<string>();
      for (const t of qualified) {
        const matchesClass = (t.class_assignments ?? []).some(
          (ca) =>
            ca.class_id === sec.class_id &&
            (!ca.section_id || ca.section_id === sec.id) &&
            (!ca.subject_id || ca.subject_id === req.subject_id),
        );
        if (matchesClass) preferredIds.add(t.id);
      }

      const doubleBlocksCount = req.requires_double_period
        ? Math.min(Math.floor(remaining / 2), Math.max(1, req.double_periods_per_week || 1))
        : 0;

      for (let d = 0; d < doubleBlocksCount; d++) {
        blocks.push({
          key: `${sec.id}:${req.subject_id}:D${d}`,
          classId: sec.class_id,
          sectionId: sec.id,
          subjectId: req.subject_id,
          isDouble: true,
          requiresLab: req.requires_lab || subject.requires_lab,
          difficulty: subject.difficulty_level,
          preferredTimeSlot: subject.preferred_time_slot,
          candidateTeachers: qualified,
          preferredTeacherIds: preferredIds,
        });
        remaining -= 2;
      }

      for (let s = 0; s < remaining; s++) {
        blocks.push({
          key: `${sec.id}:${req.subject_id}:S${s}`,
          classId: sec.class_id,
          sectionId: sec.id,
          subjectId: req.subject_id,
          isDouble: false,
          requiresLab: req.requires_lab || subject.requires_lab,
          difficulty: subject.difficulty_level,
          preferredTimeSlot: subject.preferred_time_slot,
          candidateTeachers: qualified,
          preferredTeacherIds: preferredIds,
        });
      }
    }
  }

  // Sort blocks by MRV (Most Constrained First):
  // 1. Double periods first, 2. Lab requirements first, 3. Fewest qualified teachers, 4. Higher difficulty
  blocks.sort((a, b) => {
    if (a.isDouble !== b.isDouble) return a.isDouble ? -1 : 1;
    if (a.requiresLab !== b.requiresLab) return a.requiresLab ? -1 : 1;
    if (a.candidateTeachers.length !== b.candidateTeachers.length) {
      return a.candidateTeachers.length - b.candidateTeachers.length;
    }
    return b.difficulty - a.difficulty;
  });

  // Track preferred primary teacher per (sectionId, subjectId) so one teacher teaches a subject to a section consistently
  const sectionSubjectPrimaryTeacher = new Map<string, string>();
  for (const e of entries) {
    sectionSubjectPrimaryTeacher.set(`${e.section_id}:${e.subject_id}`, e.teacher_id);
  }

  const pickClassroom = (section: Section, subject: Subject | undefined, day: number, periodNumbers: number[]): string | null => {
    const needsLab = subject?.requires_lab || subject?.subject_type === 'practical';
    if (needsLab) {
      const pool = labRooms.filter((r) => {
        if (subject?.preferred_room_type && subject.preferred_room_type !== 'classroom' && r.room_type !== subject.preferred_room_type) {
          return false;
        }
        return periodNumbers.every((pn) => !roomBusy.has(`${r.id}:${day}:${pn}`));
      });
      if (pool.length > 0) return pool[0].id;
      const anyLab = labRooms.find((r) => periodNumbers.every((pn) => !roomBusy.has(`${r.id}:${day}:${pn}`)));
      return anyLab ? anyLab.id : null;
    }
    if (section.default_classroom_id) {
      const free = periodNumbers.every((pn) => !roomBusy.has(`${section.default_classroom_id}:${day}:${pn}`));
      if (free) return section.default_classroom_id;
    }
    const freeRegular = regularRooms.find((r) => periodNumbers.every((pn) => !roomBusy.has(`${r.id}:${day}:${pn}`)));
    return freeRegular ? freeRegular.id : null;
  };

  const countConsecutiveAfterAdding = (teacherId: string, day: number, addPeriods: number[]): number => {
    const existing = new Set(teacherDayPeriods.get(`${teacherId}:${day}`) ?? []);
    for (const p of addPeriods) existing.add(p);
    const sorted = Array.from(existing).sort((a, b) => a - b);
    let maxRun = 0;
    let cur = 0;
    let prev = -999;
    for (const p of sorted) {
      cur = p === prev + 1 ? cur + 1 : 1;
      if (cur > maxRun) maxRun = cur;
      prev = p;
    }
    return maxRun;
  };

  const canPlaceTeacher = (teacher: Teacher, day: number, periodNumbers: number[]): boolean => {
    const wk = teacherWeekCount.get(teacher.id) ?? 0;
    if (wk + periodNumbers.length > teacher.max_periods_per_week) return false;
    const daySet = teacherDayPeriods.get(`${teacher.id}:${day}`);
    const dayCount = daySet ? daySet.size : 0;
    if (dayCount + periodNumbers.length > teacher.max_periods_per_day) return false;
    if (countConsecutiveAfterAdding(teacher.id, day, periodNumbers) > teacher.max_consecutive_periods) return false;

    for (const pn of periodNumbers) {
      if (teacherBusy.has(`${teacher.id}:${day}:${pn}`)) return false;
      const avail = getAvail(teacher.id, day, pn);
      if (avail === 'unavailable' || avail === 'restricted' || avail === 'free_only') return false;
    }
    return true;
  };

  interface PlacementCandidate {
    day: number;
    periodNumbers: number[];
    teacher: Teacher;
    classroomId: string | null;
    score: number;
  }

  const findBestPlacement = (block: DemandBlock): PlacementCandidate | null => {
    const sec = sectionMap.get(block.sectionId)!;
    const subject = subjectMap.get(block.subjectId);
    const ssKey = `${block.sectionId}:${block.subjectId}`;
    const existingPrimaryTeacherId = sectionSubjectPrimaryTeacher.get(ssKey);
    const dayMap = sectionDaySlots.get(block.sectionId)!;

    // Order candidate teachers: existing primary teacher for this section+subject first, then preferred, then lowest utilization
    const orderedTeachers = [...block.candidateTeachers].sort((a, b) => {
      if (existingPrimaryTeacherId) {
        if (a.id === existingPrimaryTeacherId && b.id !== existingPrimaryTeacherId) return -1;
        if (b.id === existingPrimaryTeacherId && a.id !== existingPrimaryTeacherId) return 1;
      }
      const aPref = block.preferredTeacherIds.has(a.id) ? 1 : 0;
      const bPref = block.preferredTeacherIds.has(b.id) ? 1 : 0;
      if (aPref !== bPref) return bPref - aPref;
      const aLoad = (teacherWeekCount.get(a.id) ?? 0) / Math.max(1, a.max_periods_per_week);
      const bLoad = (teacherWeekCount.get(b.id) ?? 0) / Math.max(1, b.max_periods_per_week);
      return aLoad - bLoad;
    });

    let best: PlacementCandidate | null = null;

    for (const wd of activeWorkingDays) {
      const dayPeriods = dayMap.get(wd.day_of_week) ?? [];
      if (dayPeriods.length === 0) continue;

      const span = block.isDouble ? 2 : 1;
      for (let i = 0; i <= dayPeriods.length - span; i++) {
        const slice = dayPeriods.slice(i, i + span);
        if (block.isDouble && slice[1].period_number !== slice[0].period_number + 1) continue;
        const pNums = slice.map((p) => p.period_number);

        if (pNums.some((pn) => sectionBusy.has(`${block.sectionId}:${wd.day_of_week}:${pn}`))) {
          continue;
        }

        // Check lab room availability if required
        const classroomId = pickClassroom(sec, subject, wd.day_of_week, pNums);
        if (block.requiresLab && labRooms.length > 0 && !classroomId) {
          continue;
        }

        for (const teacher of orderedTeachers) {
          if (!canPlaceTeacher(teacher, wd.day_of_week, pNums)) continue;

          // Compute soft constraint score
          let score = 100;

          // 1. Same teacher continuity for this section+subject
          if (existingPrimaryTeacherId && teacher.id === existingPrimaryTeacherId) score += 60;
          else if (block.preferredTeacherIds.has(teacher.id)) score += 40;

          // 2. Weekly distribution: strongly prefer days where this subject hasn't appeared yet
          const sameDayCount = sectionSubjectDayCount.get(`${block.sectionId}:${block.subjectId}:${wd.day_of_week}`) ?? 0;
          score -= sameDayCount * 45;

          // 3. Avoid back-to-back identical single periods
          if (!block.isDouble) {
            const adj = entries.some(
              (e) =>
                e.section_id === block.sectionId &&
                e.day_of_week === wd.day_of_week &&
                e.subject_id === block.subjectId &&
                Math.abs(e.period_number - pNums[0]) === 1,
            );
            if (adj) score -= 30;
          }

          // 4. Preferred subject timing & heavy subject morning preference
          const idxRatio = (i + 1) / Math.max(1, dayPeriods.length);
          if (block.preferredTimeSlot === 'morning' || (block.preferredTimeSlot === 'any' && block.difficulty === 3)) {
            score += idxRatio <= 0.45 ? 18 : -10;
          } else if (block.preferredTimeSlot === 'afternoon' || (block.preferredTimeSlot === 'any' && block.difficulty === 1)) {
            score += idxRatio >= 0.55 ? 14 : 0;
          }

          // 5. Teacher preferred slot & minimizing teacher gaps
          for (const pn of pNums) {
            if (getAvail(teacher.id, wd.day_of_week, pn) === 'preferred') score += 20;
          }
          const tDaySet = teacherDayPeriods.get(`${teacher.id}:${wd.day_of_week}`);
          if (tDaySet && tDaySet.size > 0) {
            const adjacentToExisting = pNums.some((pn) => tDaySet.has(pn - 1) || tDaySet.has(pn + 1));
            if (adjacentToExisting) score += 12; // reduces gaps
          }

          // 6. Workload balance across teachers
          const util = (teacherWeekCount.get(teacher.id) ?? 0) / Math.max(1, teacher.max_periods_per_week);
          score -= util * 25;

          if (!best || score > best.score) {
            best = {
              day: wd.day_of_week,
              periodNumbers: pNums,
              teacher,
              classroomId,
              score,
            };
          }
        }
      }
    }

    return best;
  };

  const unplacedBlocks: DemandBlock[] = [];
  for (const block of blocks) {
    const candidate = findBestPlacement(block);
    if (!candidate) {
      unplacedBlocks.push(block);
      continue;
    }

    sectionSubjectPrimaryTeacher.set(`${block.sectionId}:${block.subjectId}`, candidate.teacher.id);
    for (const pn of candidate.periodNumbers) {
      markOccupied({
        school_id: input.schoolId,
        academic_year_id: input.academicYearId,
        version_id: input.versionId,
        class_id: block.classId,
        section_id: block.sectionId,
        day_of_week: candidate.day,
        period_number: pn,
        subject_id: block.subjectId,
        teacher_id: candidate.teacher.id,
        classroom_id: candidate.classroomId,
        is_double_period: block.isDouble,
        is_locked: false,
        notes: '',
      });
    }
  }

  // Repair pass for unplaced single blocks via 1-hop relocation of an unlocked entry
  const stillUnplaced: DemandBlock[] = [];
  for (const block of unplacedBlocks) {
    if (block.isDouble) {
      stillUnplaced.push(block);
      continue;
    }

    let repaired = false;
    const sec = sectionMap.get(block.sectionId)!;
    const subject = subjectMap.get(block.subjectId);
    const dayMap = sectionDaySlots.get(block.sectionId)!;

    outer: for (const wd of activeWorkingDays) {
      const dayPeriods = dayMap.get(wd.day_of_week) ?? [];
      for (const p of dayPeriods) {
        if (sectionBusy.has(`${block.sectionId}:${wd.day_of_week}:${p.period_number}`)) continue;
        // Find a qualified teacher who is currently busy teaching ANOTHER unlocked class at this slot
        for (const teacher of block.candidateTeachers) {
          if (!teacherBusy.has(`${teacher.id}:${wd.day_of_week}:${p.period_number}`)) continue;
          const avail = getAvail(teacher.id, wd.day_of_week, p.period_number);
          if (avail === 'unavailable' || avail === 'restricted' || avail === 'free_only') continue;

          const blockingIdx = entries.findIndex(
            (e) =>
              !e.is_locked &&
              !e.is_double_period &&
              e.teacher_id === teacher.id &&
              e.day_of_week === wd.day_of_week &&
              e.period_number === p.period_number,
          );
          if (blockingIdx === -1) continue;
          const blockingEntry = entries[blockingIdx];

          // Try finding an alternate free slot for blockingEntry with the same or another qualified teacher
          const blockingDayMap = sectionDaySlots.get(blockingEntry.section_id);
          if (!blockingDayMap) continue;
          for (const altWd of activeWorkingDays) {
            for (const altP of blockingDayMap.get(altWd.day_of_week) ?? []) {
              if (sectionBusy.has(`${blockingEntry.section_id}:${altWd.day_of_week}:${altP.period_number}`)) continue;
              if (teacherBusy.has(`${blockingEntry.teacher_id}:${altWd.day_of_week}:${altP.period_number}`)) continue;
              const altAvail = getAvail(blockingEntry.teacher_id, altWd.day_of_week, altP.period_number);
              if (altAvail === 'unavailable' || altAvail === 'restricted' || altAvail === 'free_only') continue;
              const altDayCount = teacherDayPeriods.get(`${blockingEntry.teacher_id}:${altWd.day_of_week}`)?.size ?? 0;
              const blockingTeacherObj = activeTeachers.find((t) => t.id === blockingEntry.teacher_id);
              if (!blockingTeacherObj) continue;
              if (altWd.day_of_week !== blockingEntry.day_of_week && altDayCount + 1 > blockingTeacherObj.max_periods_per_day) continue;
              if (
                altWd.day_of_week !== blockingEntry.day_of_week &&
                countConsecutiveAfterAdding(blockingEntry.teacher_id, altWd.day_of_week, [altP.period_number]) >
                  blockingTeacherObj.max_consecutive_periods
              ) {
                continue;
              }
              if (!canPlaceTeacher(teacher, wd.day_of_week, [p.period_number])) {
                // Only valid if freeing blockingEntry frees teacher at (wd, p)
                const tempDaySet = new Set(teacherDayPeriods.get(`${teacher.id}:${wd.day_of_week}`) ?? []);
                tempDaySet.delete(p.period_number);
                if (tempDaySet.size + 1 > teacher.max_periods_per_day) continue;
              }

              // Perform swap: move blockingEntry to (altWd, altP), then place block at (wd, p)
              teacherBusy.delete(`${blockingEntry.teacher_id}:${blockingEntry.day_of_week}:${blockingEntry.period_number}`);
              sectionBusy.delete(`${blockingEntry.section_id}:${blockingEntry.day_of_week}:${blockingEntry.period_number}`);
              teacherDayPeriods.get(`${blockingEntry.teacher_id}:${blockingEntry.day_of_week}`)?.delete(blockingEntry.period_number);

              blockingEntry.day_of_week = altWd.day_of_week;
              blockingEntry.period_number = altP.period_number;

              teacherBusy.add(`${blockingEntry.teacher_id}:${altWd.day_of_week}:${altP.period_number}`);
              sectionBusy.add(`${blockingEntry.section_id}:${altWd.day_of_week}:${altP.period_number}`);
              if (!teacherDayPeriods.has(`${blockingEntry.teacher_id}:${altWd.day_of_week}`)) {
                teacherDayPeriods.set(`${blockingEntry.teacher_id}:${altWd.day_of_week}`, new Set());
              }
              teacherDayPeriods.get(`${blockingEntry.teacher_id}:${altWd.day_of_week}`)!.add(altP.period_number);

              const classroomId = pickClassroom(sec, subject, wd.day_of_week, [p.period_number]);
              markOccupied({
                school_id: input.schoolId,
                academic_year_id: input.academicYearId,
                version_id: input.versionId,
                class_id: block.classId,
                section_id: block.sectionId,
                day_of_week: wd.day_of_week,
                period_number: p.period_number,
                subject_id: block.subjectId,
                teacher_id: teacher.id,
                classroom_id: classroomId,
                is_double_period: false,
                is_locked: false,
                notes: '',
              });
              repaired = true;
              break outer;
            }
          }
        }
      }
    }

    // Symmetric 1-hop relocation within the SAME section:
    // Find an occupied unlocked entry in block.sectionId at (wd, p) where block's teacher IS free,
    // and move that existing entry to an empty slot (altWd, altP) in block.sectionId!
    if (!repaired) {
      symOuter: for (const wd of activeWorkingDays) {
        for (const p of dayMap.get(wd.day_of_week) ?? []) {
          const blockingEntry = entries.find(
            (e) =>
              !e.is_locked &&
              !e.is_double_period &&
              e.section_id === block.sectionId &&
              e.day_of_week === wd.day_of_week &&
              e.period_number === p.period_number,
          );
          if (!blockingEntry) continue;

          const chosenTeacher = block.candidateTeachers.find((t) => canPlaceTeacher(t, wd.day_of_week, [p.period_number]));
          if (!chosenTeacher) continue;

          const blockingTeacherObj = activeTeachers.find((t) => t.id === blockingEntry.teacher_id);
          if (!blockingTeacherObj) continue;

          for (const altWd of activeWorkingDays) {
            for (const altP of dayMap.get(altWd.day_of_week) ?? []) {
              if (sectionBusy.has(`${block.sectionId}:${altWd.day_of_week}:${altP.period_number}`)) continue;
              if (teacherBusy.has(`${blockingEntry.teacher_id}:${altWd.day_of_week}:${altP.period_number}`)) continue;
              const altAvail = getAvail(blockingEntry.teacher_id, altWd.day_of_week, altP.period_number);
              if (altAvail === 'unavailable' || altAvail === 'restricted' || altAvail === 'free_only') continue;

              const altDayCount = teacherDayPeriods.get(`${blockingEntry.teacher_id}:${altWd.day_of_week}`)?.size ?? 0;
              if (altWd.day_of_week !== blockingEntry.day_of_week && altDayCount + 1 > blockingTeacherObj.max_periods_per_day) continue;
              if (
                altWd.day_of_week !== blockingEntry.day_of_week &&
                countConsecutiveAfterAdding(blockingEntry.teacher_id, altWd.day_of_week, [altP.period_number]) >
                  blockingTeacherObj.max_consecutive_periods
              ) {
                continue;
              }

              // Relocate blockingEntry to (altWd, altP), and place block at (wd, p)
              teacherBusy.delete(`${blockingEntry.teacher_id}:${blockingEntry.day_of_week}:${blockingEntry.period_number}`);
              sectionBusy.delete(`${blockingEntry.section_id}:${blockingEntry.day_of_week}:${blockingEntry.period_number}`);
              teacherDayPeriods.get(`${blockingEntry.teacher_id}:${blockingEntry.day_of_week}`)?.delete(blockingEntry.period_number);

              blockingEntry.day_of_week = altWd.day_of_week;
              blockingEntry.period_number = altP.period_number;

              teacherBusy.add(`${blockingEntry.teacher_id}:${altWd.day_of_week}:${altP.period_number}`);
              sectionBusy.add(`${blockingEntry.section_id}:${altWd.day_of_week}:${altP.period_number}`);
              if (!teacherDayPeriods.has(`${blockingEntry.teacher_id}:${altWd.day_of_week}`)) {
                teacherDayPeriods.set(`${blockingEntry.teacher_id}:${altWd.day_of_week}`, new Set());
              }
              teacherDayPeriods.get(`${blockingEntry.teacher_id}:${altWd.day_of_week}`)!.add(altP.period_number);

              const classroomId = pickClassroom(sec, subject, wd.day_of_week, [p.period_number]);
              markOccupied({
                school_id: input.schoolId,
                academic_year_id: input.academicYearId,
                version_id: input.versionId,
                class_id: block.classId,
                section_id: block.sectionId,
                day_of_week: wd.day_of_week,
                period_number: p.period_number,
                subject_id: block.subjectId,
                teacher_id: chosenTeacher.id,
                classroom_id: classroomId,
                is_double_period: false,
                is_locked: false,
                notes: '',
              });
              repaired = true;
              break symOuter;
            }
          }
        }
      }
    }

    if (!repaired) stillUnplaced.push(block);
  }

  for (const ub of stillUnplaced) {
    const sec = sectionMap.get(ub.sectionId);
    const cls = sec ? classMap.get(sec.class_id) : undefined;
    const subj = subjectMap.get(ub.subjectId);
    conflicts.push({
      severity: 'error',
      code: 'UNALLOCATED_PERIOD',
      message: `Could not allocate ${ub.isDouble ? 'double ' : ''}period for ${subj?.name ?? ub.subjectId} in ${cls?.name ?? ''} ${sec?.name ?? ''}.`,
      class_id: ub.classId,
      section_id: ub.sectionId,
      subject_id: ub.subjectId,
      suggestion: 'Increase qualified teacher availability/max periods or reduce conflicting slot constraints.',
    });
  }

  // Final strict validation check
  const validation = validateTimetable({
    workingDays: input.workingDays,
    periods: input.periods,
    breaks: input.breaks,
    classes: input.classes,
    sections: input.sections,
    subjects: input.subjects,
    requirements: input.requirements,
    teachers: input.teachers,
    availability: input.availability,
    entries: entries.map((e, idx) => ({ ...e, id: `gen-${idx}` })),
  });

  const allConflicts = [...conflicts, ...validation.hardViolations];
  const allocatedCount = entries.length;
  const unallocatedCount = Math.max(0, totalRequiredPeriods - allocatedCount);

  const teacherWorkload = activeTeachers.map((t) => {
    const assigned = teacherWeekCount.get(t.id) ?? 0;
    return {
      teacher_id: t.id,
      teacher_name: t.full_name,
      assigned_periods: assigned,
      max_periods_per_week: t.max_periods_per_week,
      utilization_pct: Math.round((assigned / Math.max(1, t.max_periods_per_week)) * 100),
    };
  });

  const classWorkload = validation.requirementAudit.map((r) => ({
    class_id: r.class_id,
    section_id: r.section_id,
    label: r.label,
    required_periods: r.total_required_periods,
    allocated_periods: entries.filter((e) => e.section_id === r.section_id).length,
    available_slots: r.available_teaching_slots,
  }));

  const status: GenerationSummary['status'] =
    allConflicts.length === 0 && unallocatedCount === 0
      ? 'success'
      : allocatedCount > 0
      ? 'partial'
      : 'failed';

  return {
    entries,
    summary: {
      status,
      total_required_periods: totalRequiredPeriods,
      total_allocated_periods: allocatedCount,
      unallocated_periods: unallocatedCount,
      hard_constraint_violations: validation.hardViolations.length,
      soft_score: Math.max(0, 100 - unallocatedCount * 5),
      conflicts: allConflicts,
      warnings: [...warnings, ...validation.warnings.map((w) => w.message)],
      suggested_corrections: Array.from(new Set(suggestedCorrections)),
      teacher_workload: teacherWorkload,
      class_workload: classWorkload,
      duration_ms: Date.now() - startMs,
    },
  };
}

function buildFailure(startMs: number, code: string, message: string, suggestion: string): GenerateTimetableOutput {
  return {
    entries: [],
    summary: {
      status: 'failed',
      total_required_periods: 0,
      total_allocated_periods: 0,
      unallocated_periods: 0,
      hard_constraint_violations: 1,
      soft_score: 0,
      conflicts: [{ severity: 'error', code, message, suggestion }],
      warnings: [message],
      suggested_corrections: [suggestion],
      teacher_workload: [],
      class_workload: [],
      duration_ms: Date.now() - startMs,
    },
  };
}
