import React from 'react';
import { Lock, Unlock, UserCheck } from 'lucide-react';
import type {
  Break,
  Classroom,
  Period,
  ProxyAssignment,
  SchoolClass,
  Section,
  Subject,
  Teacher,
  TimetableEntry,
  WorkingDay,
} from '@schoolflow/shared';

interface TimetableGridProps {
  workingDays: WorkingDay[];
  periods: Period[];
  breaks: Break[];
  entries: TimetableEntry[];
  subjects: Subject[];
  teachers: Teacher[];
  classes: SchoolClass[];
  sections: Section[];
  classrooms?: Classroom[];
  proxies?: ProxyAssignment[];
  mode: 'class' | 'teacher' | 'editor';
  onCellClick?: (dayOfWeek: number, periodNumber: number, entry?: TimetableEntry) => void;
  onToggleLock?: (entry: TimetableEntry) => void;
  onDropEntry?: (sourceEntry: TimetableEntry, targetDay: number, targetPeriod: number) => void;
}

export function TimetableGrid({
  workingDays,
  periods,
  breaks,
  entries,
  subjects,
  teachers,
  classes,
  sections,
  classrooms = [],
  proxies = [],
  mode,
  onCellClick,
  onToggleLock,
  onDropEntry,
}: TimetableGridProps) {
  const activeDays = workingDays.filter((d) => d.is_working).sort((a, b) => a.day_of_week - b.day_of_week);
  const uniquePeriods = Array.from(
    new Map(
      periods
        .filter((p) => p.is_active && p.session_type === 'teaching')
        .sort((a, b) => a.period_number - b.period_number)
        .map((p) => [p.period_number, p]),
    ).values(),
  );

  const subMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const secMap = new Map(sections.map((s) => [s.id, s]));
  const roomMap = new Map(classrooms.map((r) => [r.id, r]));

  const entryMap = new Map<string, TimetableEntry[]>();
  for (const e of entries) {
    const k = `${e.day_of_week}:${e.period_number}`;
    if (!entryMap.has(k)) entryMap.set(k, []);
    entryMap.get(k)!.push(e);
  }

  const proxyMap = new Map<string, ProxyAssignment>();
  for (const p of proxies) {
    if (p.status !== 'cancelled') {
      proxyMap.set(`${p.day_of_week}:${p.period_number}`, p);
    }
  }

  // Group breaks by after_period_number
  const breaksAfter = new Map<number, Break[]>();
  for (const b of breaks.filter((br) => br.is_active)) {
    const k = b.after_period_number ?? 0;
    if (!breaksAfter.has(k)) breaksAfter.set(k, []);
    breaksAfter.get(k)!.push(b);
  }

  if (activeDays.length === 0 || uniquePeriods.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Configure active working days and teaching periods to view the timetable grid.
      </div>
    );
  }

  const renderBreakRows = (afterPeriod: number) =>
    (breaksAfter.get(afterPeriod) ?? []).map((br) => (
      <tr key={br.id} className="bg-amber-50/60">
        <td className="border-b border-r border-slate-200 px-3 py-2 text-xs font-semibold text-amber-800">
          {br.name}
          <div className="text-[11px] font-normal text-amber-700">
            {br.start_time} – {br.end_time}
          </div>
        </td>
        <td colSpan={activeDays.length} className="border-b border-slate-200 px-3 py-2 text-center text-xs font-medium text-amber-700">
          Scheduled Break ({br.break_type.replace('_', ' ')}) — No Teaching Assignments
        </td>
      </tr>
    ));

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[780px] border-collapse text-left text-xs">
        <thead>
          <tr className="bg-[#EFF6FF] text-slate-700">
            <th className="w-36 border-b border-r border-slate-200 px-3 py-3 font-semibold uppercase tracking-wider">
              Period
            </th>
            {activeDays.map((wd) => (
              <th
                key={wd.day_of_week}
                className="border-b border-r last:border-r-0 border-slate-200 px-3 py-3 font-semibold uppercase tracking-wider"
              >
                <div>{wd.day_name}</div>
                {wd.schedule_type !== 'regular' && (
                  <span className="text-[10px] font-medium text-blue-600">{wd.schedule_type.replace('_', ' ')}</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {renderBreakRows(0)}
          {uniquePeriods.map((period) => (
            <React.Fragment key={period.period_number}>
              <tr className="hover:bg-slate-50/40">
                <th scope="row" className="border-b border-r border-slate-200 bg-slate-50/70 px-3 py-3 align-top font-semibold text-slate-800">
                  <div>{period.name}</div>
                  <div className="mt-0.5 text-[11px] font-normal text-slate-500">
                    {period.start_time} – {period.end_time}
                  </div>
                </th>
                {activeDays.map((wd) => {
                  const cellEntries = entryMap.get(`${wd.day_of_week}:${period.period_number}`) ?? [];
                  const primary = cellEntries[0];
                  const proxy = proxyMap.get(`${wd.day_of_week}:${period.period_number}`);

                  return (
                    <td
                      key={wd.day_of_week}
                      onDragOver={
                        mode === 'editor'
                          ? (e) => {
                              e.preventDefault();
                            }
                          : undefined
                      }
                      onDrop={
                        mode === 'editor' && onDropEntry
                          ? (e) => {
                              e.preventDefault();
                              const raw = e.dataTransfer.getData('application/json');
                              if (!raw) return;
                              try {
                                const dragged = JSON.parse(raw) as TimetableEntry;
                                onDropEntry(dragged, wd.day_of_week, period.period_number);
                              } catch {
                                // ignore invalid drop payload
                              }
                            }
                          : undefined
                      }
                      onClick={() => onCellClick?.(wd.day_of_week, period.period_number, primary)}
                      className={`border-b border-r last:border-r-0 border-slate-200 p-2 align-top transition ${
                        onCellClick ? 'cursor-pointer hover:bg-blue-50/40' : ''
                      }`}
                    >
                      {cellEntries.length === 0 && !proxy && (
                        <div className="flex min-h-[60px] items-center justify-center rounded-xl border border-dashed border-slate-200/80 text-[11px] text-slate-400">
                          {mode === 'editor' ? '+ Assign' : 'Free'}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        {cellEntries.map((entry) => {
                          const subj = subMap.get(entry.subject_id);
                          const teacher = teacherMap.get(entry.teacher_id);
                          const cls = classMap.get(entry.class_id);
                          const sec = secMap.get(entry.section_id);
                          const room = entry.classroom_id ? roomMap.get(entry.classroom_id) : undefined;
                          const color = subj?.color_hex ?? '#2563EB';

                          return (
                            <div
                              key={entry.id}
                              draggable={mode === 'editor' && !entry.is_locked}
                              onDragStart={(e) => {
                                e.dataTransfer.setData('application/json', JSON.stringify(entry));
                              }}
                              style={{ borderLeftColor: color }}
                              className="group relative rounded-xl border border-slate-200 border-l-4 bg-white p-2 shadow-2xs transition hover:shadow-sm"
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="font-semibold text-slate-900">{subj?.name ?? 'Subject'}</span>
                                {mode === 'editor' && onToggleLock && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onToggleLock(entry);
                                    }}
                                    title={entry.is_locked ? 'Unlock period' : 'Lock period'}
                                    className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                  >
                                    {entry.is_locked ? (
                                      <Lock className="h-3.5 w-3.5 text-amber-600" />
                                    ) : (
                                      <Unlock className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100" />
                                    )}
                                  </button>
                                )}
                                {mode !== 'editor' && entry.is_locked && <Lock className="h-3 w-3 text-amber-500" />}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-600">
                                {mode === 'teacher'
                                  ? `${cls?.name ?? ''} ${sec?.name ?? ''}`.trim()
                                  : teacher?.full_name ?? 'Teacher'}
                              </div>
                              {(room || entry.is_double_period) && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {room && (
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                      {room.code}
                                    </span>
                                  )}
                                  {entry.is_double_period && (
                                    <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                      Double
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {proxy && (
                          <div className="rounded-xl border border-amber-300 bg-amber-50 p-2 text-amber-950">
                            <div className="flex items-center gap-1 font-semibold text-amber-800">
                              <UserCheck className="h-3.5 w-3.5" />
                              <span>Proxy Duty</span>
                            </div>
                            <div className="mt-0.5 text-[11px]">
                              {subMap.get(proxy.subject_id)?.name ?? 'Subject'} —{' '}
                              {classMap.get(proxy.class_id)?.name} {secMap.get(proxy.section_id)?.name}
                            </div>
                          </div>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
              {renderBreakRows(period.period_number)}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
