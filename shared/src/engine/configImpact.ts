import type { ProxyAssignment, SubjectRequirement, TimetableEntry } from '../types/domain.js';

export interface ConfigImpactSummary {
  entityType: string;
  action: string;
  affectedTimetableEntries: number;
  affectedSubjectRequirements: number;
  affectedFutureProxies: number;
  requiresConfirmation: boolean;
  warnings: string[];
}

export function calculateConfigImpact(params: {
  entityType: 'teacher' | 'subject' | 'class' | 'section' | 'period' | 'working_day';
  action: 'deactivate' | 'delete' | 'modify';
  entityId?: string;
  dayOfWeek?: number;
  periodNumber?: number;
  timetableEntries: TimetableEntry[];
  requirements: SubjectRequirement[];
  futureProxies: ProxyAssignment[];
}): ConfigImpactSummary {
  const warnings: string[] = [];
  let affectedEntries = 0;
  let affectedReqs = 0;
  let affectedProxies = 0;

  if (params.entityType === 'teacher' && params.entityId) {
    affectedEntries = params.timetableEntries.filter((e) => e.teacher_id === params.entityId).length;
    affectedProxies = params.futureProxies.filter(
      (p) => (p.proxy_teacher_id === params.entityId || p.original_teacher_id === params.entityId) && p.status !== 'cancelled',
    ).length;
    if (affectedEntries > 0) {
      warnings.push(`${affectedEntries} scheduled timetable entries currently assign this teacher.`);
    }
    if (affectedProxies > 0) {
      warnings.push(`${affectedProxies} active/pending proxy records reference this teacher.`);
    }
  } else if (params.entityType === 'subject' && params.entityId) {
    affectedEntries = params.timetableEntries.filter((e) => e.subject_id === params.entityId).length;
    affectedReqs = params.requirements.filter((r) => r.subject_id === params.entityId && r.periods_per_week > 0).length;
    if (affectedEntries > 0) warnings.push(`${affectedEntries} timetable periods teach this subject.`);
    if (affectedReqs > 0) warnings.push(`${affectedReqs} class/section requirement rules reference this subject.`);
  } else if (params.entityType === 'class' && params.entityId) {
    affectedEntries = params.timetableEntries.filter((e) => e.class_id === params.entityId).length;
    affectedReqs = params.requirements.filter((r) => r.class_id === params.entityId).length;
    if (affectedEntries > 0) warnings.push(`${affectedEntries} timetable entries belong to this class.`);
  } else if (params.entityType === 'section' && params.entityId) {
    affectedEntries = params.timetableEntries.filter((e) => e.section_id === params.entityId).length;
    if (affectedEntries > 0) warnings.push(`${affectedEntries} timetable entries belong to this section.`);
  } else if (params.entityType === 'working_day' && params.dayOfWeek !== undefined) {
    affectedEntries = params.timetableEntries.filter((e) => e.day_of_week === params.dayOfWeek).length;
    if (affectedEntries > 0) warnings.push(`${affectedEntries} timetable entries are scheduled on this day.`);
  } else if (params.entityType === 'period' && params.periodNumber !== undefined) {
    affectedEntries = params.timetableEntries.filter((e) => e.period_number === params.periodNumber).length;
    if (affectedEntries > 0) warnings.push(`${affectedEntries} timetable entries occupy period #${params.periodNumber}.`);
  }

  return {
    entityType: params.entityType,
    action: params.action,
    affectedTimetableEntries: affectedEntries,
    affectedSubjectRequirements: affectedReqs,
    affectedFutureProxies: affectedProxies,
    requiresConfirmation: affectedEntries > 0 || affectedProxies > 0 || affectedReqs > 0,
    warnings,
  };
}
