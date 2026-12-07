import type {
  ProxyAssignment,
  ProxyCandidateSummary,
  ProxyRule,
  SchoolClass,
  Section,
  Subject,
  Teacher,
  TeacherAbsence,
  TeacherAvailability,
  TeacherCategory,
  TimetableEntry,
} from '../types/domain.js';

export interface GlobalProxyAllocationInput {
  schoolId: string;
  academicYearId: string;
  targetDate: string; // YYYY-MM-DD
  dayOfWeek: number;
  absences: TeacherAbsence[];
  timetableEntries: TimetableEntry[];
  teachers: Teacher[];
  categories: TeacherCategory[];
  availability: TeacherAvailability[];
  subjects: Subject[];
  classes: SchoolClass[];
  sections: Section[];
  proxyRule: ProxyRule;
  existingAssignedProxies?: ProxyAssignment[]; // Already approved/assigned proxies on this date
}

export interface GlobalProxyPlanItem {
  absence_id: string;
  timetable_entry_id: string;
  proxy_date: string;
  day_of_week: number;
  period_number: number;
  class_id: string;
  section_id: string;
  subject_id: string;
  original_teacher_id: string;
  recommended_teacher_id: string | null;
  status: 'pending' | 'manual_required';
  recommendation_priority: number | null;
  recommendation_reason: string;
  candidates: ProxyCandidateSummary[];
}

export const DEFAULT_PROXY_PRIORITY_ORDER: ProxyRule['priority_order'] = [
  { key: 'same_subject_qualified', label: 'Same-Subject Qualified Teacher', enabled: true, weight: 100 },
  { key: 'same_class_teacher', label: 'Teacher Teaching Same Class (Other Subject)', enabled: true, weight: 80 },
  { key: 'other_qualified_subject', label: 'Other Qualified Subject Teacher', enabled: true, weight: 65 },
  { key: 'activity_teacher', label: 'Available Activity Teacher', enabled: true, weight: 45 },
  { key: 'pe_sports_teacher', label: 'Available PE / Sports Teacher', enabled: true, weight: 35 },
  { key: 'other_eligible_category', label: 'Other Eligible Teacher Categories', enabled: true, weight: 20 },
];

/**
 * Global Multi-Absence Proxy Allocation Engine.
 * Processes all absent teachers and affected periods for a given date together
 * so that no teacher is ever double-booked or overloaded, respecting configurable
 * school proxy rules, teacher availability, and category priorities.
 */
export function computeGlobalProxyPlan(input: GlobalProxyAllocationInput): GlobalProxyPlanItem[] {
  const activeAbsences = input.absences.filter(
    (a) => a.status === 'active' && a.absence_date === input.targetDate,
  );
  if (activeAbsences.length === 0) return [];

  const categoryMap = new Map(input.categories.map((c) => [c.id, c]));
  const subjectMap = new Map(input.subjects.map((s) => [s.id, s]));
  const classMap = new Map(input.classes.map((c) => [c.id, c]));
  const availMap = new Map<string, TeacherAvailability['availability_status']>();
  for (const a of input.availability) {
    availMap.set(`${a.teacher_id}:${a.day_of_week}:${a.period_number}`, a.availability_status);
  }

  // Determine which teachers are absent in which periods on targetDate
  const absentTeacherPeriods = new Map<string, Set<number> | 'full'>();
  for (const abs of activeAbsences) {
    if (abs.absence_type === 'full_day' || abs.affected_periods.length === 0) {
      absentTeacherPeriods.set(abs.teacher_id, 'full');
    } else {
      const existing = absentTeacherPeriods.get(abs.teacher_id);
      if (existing !== 'full') {
        const set = existing ?? new Set<number>();
        for (const p of abs.affected_periods) set.add(p);
        absentTeacherPeriods.set(abs.teacher_id, set);
      }
    }
  }

  const isTeacherAbsentAt = (teacherId: string, periodNumber: number): boolean => {
    const rec = absentTeacherPeriods.get(teacherId);
    if (!rec) return false;
    return rec === 'full' || rec.has(periodNumber);
  };

  // Identify every affected timetable entry for targetDate's day_of_week
  const dayEntries = input.timetableEntries.filter((e) => e.day_of_week === input.dayOfWeek);
  const affectedItems: Array<{ absence: TeacherAbsence; entry: TimetableEntry }> = [];
  const seenEntryIds = new Set<string>();

  for (const abs of activeAbsences) {
    for (const entry of dayEntries) {
      if (entry.teacher_id !== abs.teacher_id) continue;
      const affected =
        abs.absence_type === 'full_day' ||
        abs.affected_periods.length === 0 ||
        abs.affected_periods.includes(entry.period_number);
      if (!affected || seenEntryIds.has(entry.id)) continue;
      seenEntryIds.add(entry.id);
      affectedItems.push({ absence: abs, entry });
    }
  }

  // Regular teaching occupancy for non-absent teachers on dayOfWeek
  const regularBusy = new Set<string>(); // `${teacherId}:${period}`
  const regularPeriodsByTeacher = new Map<string, Set<number>>();
  const teacherSectionsSet = new Map<string, Set<string>>();

  for (const e of dayEntries) {
    regularBusy.add(`${e.teacher_id}:${e.period_number}`);
    if (!regularPeriodsByTeacher.has(e.teacher_id)) regularPeriodsByTeacher.set(e.teacher_id, new Set());
    regularPeriodsByTeacher.get(e.teacher_id)!.add(e.period_number);
  }
  for (const e of input.timetableEntries) {
    if (!teacherSectionsSet.has(e.teacher_id)) teacherSectionsSet.set(e.teacher_id, new Set());
    teacherSectionsSet.get(e.teacher_id)!.add(e.section_id);
  }

  // Existing approved/assigned proxy occupancy on targetDate (excluding items we are re-planning)
  const proxyBusy = new Set<string>(); // `${teacherId}:${period}`
  const proxyPeriodsByTeacher = new Map<string, Set<number>>();

  for (const p of input.existingAssignedProxies ?? []) {
    if (p.proxy_date === input.targetDate && p.status === 'assigned' && p.proxy_teacher_id) {
      proxyBusy.add(`${p.proxy_teacher_id}:${p.period_number}`);
      if (!proxyPeriodsByTeacher.has(p.proxy_teacher_id)) proxyPeriodsByTeacher.set(p.proxy_teacher_id, new Set());
      proxyPeriodsByTeacher.get(p.proxy_teacher_id)!.add(p.period_number);
    }
  }

  const rule = input.proxyRule;
  const activePrioritySteps = (rule.priority_order?.length ? rule.priority_order : DEFAULT_PROXY_PRIORITY_ORDER)
    .filter((step) => step.enabled);
  const catPriorityOverride = new Map(
    (rule.category_priorities ?? []).map((cp) => [cp.category_id, cp]),
  );

  // Evaluate candidate pool for an entry (snapshot without mutating global proxyBusy yet)
  const evaluateCandidatesForEntry = (entry: TimetableEntry): ProxyCandidateSummary[] => {
    const candidates: ProxyCandidateSummary[] = [];

    for (const teacher of input.teachers) {
      if (!teacher.is_active) continue;
      if (teacher.id === entry.teacher_id) continue;
      if (isTeacherAbsentAt(teacher.id, entry.period_number)) continue;

      // Never allocate already-occupied teacher (regular class or already-assigned proxy)
      if (regularBusy.has(`${teacher.id}:${entry.period_number}`)) continue;
      if (proxyBusy.has(`${teacher.id}:${entry.period_number}`)) continue;

      // Availability check
      const avail = availMap.get(`${teacher.id}:${input.dayOfWeek}:${entry.period_number}`) ?? 'available';
      if (avail === 'unavailable' || avail === 'restricted') continue;

      // Category eligibility check
      const category = teacher.category_id ? categoryMap.get(teacher.category_id) : undefined;
      const catOverride = category ? catPriorityOverride.get(category.id) : undefined;
      if (catOverride && !catOverride.enabled) continue;
      if (category && !category.proxy_eligible) continue;

      // Workload checks
      const regPeriods = regularPeriodsByTeacher.get(teacher.id)?.size ?? 0;
      const prxPeriodsSet = proxyPeriodsByTeacher.get(teacher.id) ?? new Set<number>();
      const prxCount = prxPeriodsSet.size;
      const teacherMaxProxy = Math.min(teacher.max_proxy_per_day, rule.max_proxy_per_day);
      if (prxCount >= teacherMaxProxy) continue;

      const totalToday = regPeriods + prxCount;
      if (totalToday >= Math.min(teacher.max_periods_per_day + teacherMaxProxy, rule.max_total_periods_per_day)) {
        continue;
      }

      // Max consecutive proxy check
      const nextProxySet = new Set(prxPeriodsSet);
      nextProxySet.add(entry.period_number);
      const sortedPrx = Array.from(nextProxySet).sort((a, b) => a - b);
      let maxConsecPrx = 0;
      let curRun = 0;
      let prev = -99;
      for (const pn of sortedPrx) {
        curRun = pn === prev + 1 ? curRun + 1 : 1;
        if (curRun > maxConsecPrx) maxConsecPrx = curRun;
        prev = pn;
      }
      if (maxConsecPrx > rule.max_consecutive_proxy) continue;

      // Determine matching priority step according to configurable priority_order
      const isQualifiedSameSubject = Boolean(teacher.subject_ids?.includes(entry.subject_id));
      const teachesSameClass =
        Boolean(teacherSectionsSet.get(teacher.id)?.has(entry.section_id)) ||
        Boolean(
          (teacher.class_assignments ?? []).some(
            (ca) => ca.class_id === entry.class_id && (!ca.section_id || ca.section_id === entry.section_id),
          ),
        );

      const catCode = (category?.code ?? '').toLowerCase();
      const isActivityTeacher = catCode.includes('activity') || catCode.includes('art') || catCode.includes('music') || catCode.includes('dance') || catCode.includes('yoga') || catCode.includes('librarian');
      const isPeSportsTeacher = catCode.includes('pe') || catCode.includes('sport');
      const isOtherSubjectTeacher = !isActivityTeacher && !isPeSportsTeacher && (teacher.subject_ids?.length ?? 0) > 0;

      let matchedTierIndex = -1;
      let matchedReason = '';
      let baseWeight = 0;

      for (let idx = 0; idx < activePrioritySteps.length; idx++) {
        const step = activePrioritySteps[idx];
        const matches =
          (step.key === 'same_subject_qualified' && isQualifiedSameSubject) ||
          (step.key === 'same_class_teacher' && teachesSameClass) ||
          (step.key === 'other_qualified_subject' && isOtherSubjectTeacher) ||
          (step.key === 'activity_teacher' && isActivityTeacher) ||
          (step.key === 'pe_sports_teacher' && isPeSportsTeacher) ||
          (step.key === 'other_eligible_category');

        if (matches) {
          matchedTierIndex = idx + 1;
          matchedReason = step.label;
          baseWeight = step.weight;
          break;
        }
      }

      if (matchedTierIndex === -1) continue;

      // Fine-grained tie-breaker score
      let score = (activePrioritySteps.length - matchedTierIndex + 1) * 1000 + baseWeight;
      if (rule.prefer_same_subject && isQualifiedSameSubject) score += 120;
      if (rule.prefer_same_class && teachesSameClass) score += 80;
      if (avail === 'preferred') score += 35;
      if (category) {
        const catPrio = catOverride?.priority ?? category.proxy_priority;
        score += Math.max(0, 50 - catPrio * 2);
      }
      // Fairness: penalize teachers with more existing proxy duties & more daily classes
      score -= prxCount * 90;
      score -= regPeriods * 15;

      // Apply Principal-defined Custom Proxy Rules dynamically
      const entryClass = classMap.get(entry.class_id);
      const customRuleNotes: string[] = [];
      let excludedByCustomRule = false;
      for (const cr of rule.custom_rules ?? []) {
        if (!cr.enabled) continue;
        const val = (cr.condition_value ?? '').trim();
        const condMatches =
          (cr.condition_type === 'subject_match' && isQualifiedSameSubject) ||
          (cr.condition_type === 'same_class' && teachesSameClass) ||
          (cr.condition_type === 'category_code' && catCode === val.toLowerCase()) ||
          (cr.condition_type === 'designation_contains' &&
            val !== '' &&
            teacher.designation.toLowerCase().includes(val.toLowerCase())) ||
          (cr.condition_type === 'period_number' && Number(val) === entry.period_number) ||
          (cr.condition_type === 'class_level_group' &&
            Boolean(entryClass?.level_group && entryClass.level_group.toLowerCase() === val.toLowerCase())) ||
          (cr.condition_type === 'max_daily_load_lte' && totalToday <= Number(val || 0)) ||
          (cr.condition_type === 'teacher_id' && teacher.id === val);

        if (!condMatches) continue;

        if (cr.action === 'exclude') {
          excludedByCustomRule = true;
          break;
        }
        if (cr.action === 'require_same_subject' && !isQualifiedSameSubject) {
          excludedByCustomRule = true;
          break;
        }
        if (cr.action === 'boost_score') {
          score += Math.abs(cr.score_delta || 100);
          customRuleNotes.push(`Rule "${cr.name}" (+${Math.abs(cr.score_delta || 100)})`);
        } else if (cr.action === 'penalize_score') {
          score -= Math.abs(cr.score_delta || 100);
          customRuleNotes.push(`Rule "${cr.name}" (-${Math.abs(cr.score_delta || 100)})`);
        }
      }
      if (excludedByCustomRule) continue;

      const subjectName = subjectMap.get(entry.subject_id)?.name ?? 'Subject';
      const detailParts = [matchedReason];
      if (isQualifiedSameSubject) detailParts.push(`Qualified in ${subjectName}`);
      if (teachesSameClass) detailParts.push('Knows this class');
      if (customRuleNotes.length > 0) detailParts.push(...customRuleNotes);
      detailParts.push(`${regPeriods} regular / ${prxCount} proxy today`);

      candidates.push({
        candidate_teacher_id: teacher.id,
        teacher_name: teacher.full_name,
        employee_id: teacher.employee_id,
        category_name: category?.name ?? 'Teacher',
        rank_order: 0,
        priority_tier: matchedTierIndex,
        score: Math.round(score * 100) / 100,
        reason: detailParts.join(' • '),
        existing_teaching_periods: regPeriods,
        existing_proxy_duties: prxCount,
        is_qualified_for_subject: isQualifiedSameSubject,
        teaches_same_class: teachesSameClass,
        availability_status: avail,
      });
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates.map((c, idx) => ({ ...c, rank_order: idx + 1 }));
  };

  // Global MRV assignment loop: at each step pick the remaining affected entry with the FEWEST eligible candidates
  // so constrained periods get matched before unconstrained ones.
  const remaining = [...affectedItems];
  const results: GlobalProxyPlanItem[] = [];

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestCandidates: ProxyCandidateSummary[] = [];

    for (let i = 0; i < remaining.length; i++) {
      const cands = evaluateCandidatesForEntry(remaining[i].entry);
      if (i === 0 || cands.length < bestCandidates.length) {
        bestIdx = i;
        bestCandidates = cands;
      }
      if (cands.length === 0) break;
    }

    const chosen = remaining.splice(bestIdx, 1)[0];
    const top = bestCandidates[0] ?? null;

    if (top) {
      // Reserve this teacher globally for this period on targetDate
      proxyBusy.add(`${top.candidate_teacher_id}:${chosen.entry.period_number}`);
      if (!proxyPeriodsByTeacher.has(top.candidate_teacher_id)) {
        proxyPeriodsByTeacher.set(top.candidate_teacher_id, new Set());
      }
      proxyPeriodsByTeacher.get(top.candidate_teacher_id)!.add(chosen.entry.period_number);
    }

    results.push({
      absence_id: chosen.absence.id,
      timetable_entry_id: chosen.entry.id,
      proxy_date: input.targetDate,
      day_of_week: input.dayOfWeek,
      period_number: chosen.entry.period_number,
      class_id: chosen.entry.class_id,
      section_id: chosen.entry.section_id,
      subject_id: chosen.entry.subject_id,
      original_teacher_id: chosen.entry.teacher_id,
      recommended_teacher_id: top ? top.candidate_teacher_id : null,
      status: top ? 'pending' : 'manual_required',
      recommendation_priority: top ? top.priority_tier : null,
      recommendation_reason: top ? top.reason : 'MANUAL ALLOCATION REQUIRED: No eligible free teacher satisfies all proxy rules.',
      candidates: bestCandidates,
    });
  }

  // Sort chronologically by period_number for clean presentation
  results.sort((a, b) => a.period_number - b.period_number);
  return results;
}
