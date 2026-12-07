import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Printer } from 'lucide-react';
import type {
  Break,
  Classroom,
  Period,
  SchoolClass,
  Section,
  Subject,
  Teacher,
  TimetableEntry,
  TimetableVersion,
  WorkingDay,
} from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { TimetableGrid } from '../../components/timetable/TimetableGrid';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';

export function PublishedTimetablePage() {
  const { data: classes = [] } = useQuery({ queryKey: ['classes'], queryFn: () => apiRequest<SchoolClass[]>('/structure/classes') });
  const { data: sections = [] } = useQuery({ queryKey: ['sections'], queryFn: () => apiRequest<Section[]>('/structure/sections') });
  const { data: subjects = [] } = useQuery({ queryKey: ['subjects'], queryFn: () => apiRequest<Subject[]>('/curriculum/subjects') });
  const { data: teachers = [] } = useQuery({ queryKey: ['teachers'], queryFn: () => apiRequest<Teacher[]>('/teachers') });
  const { data: classrooms = [] } = useQuery({ queryKey: ['classrooms'], queryFn: () => apiRequest<Classroom[]>('/structure/classrooms') });
  const { data: workingDays = [] } = useQuery({ queryKey: ['working-days'], queryFn: () => apiRequest<WorkingDay[]>('/structure/working-days') });
  const { data: periods = [] } = useQuery({ queryKey: ['periods'], queryFn: () => apiRequest<Period[]>('/structure/periods') });
  const { data: breaks = [] } = useQuery({ queryKey: ['breaks'], queryFn: () => apiRequest<Break[]>('/structure/breaks') });
  const { data: published } = useQuery({
    queryKey: ['published-timetable'],
    queryFn: () => apiRequest<{ version: TimetableVersion | null; entries: TimetableEntry[] }>('/timetables/published'),
  });

  const classMap = new Map(classes.map((c) => [c.id, c.name]));

  if (!published?.version) {
    return (
      <EmptyState
        title="No Published Timetable Yet"
        description="Generate and publish a timetable version to view the master school schedule."
      />
    );
  }

  return (
    <div className="space-y-8">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-600">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">Published Master Timetable</h1>
              <StatusBadge status={published.version.status} />
            </div>
            <p className="text-sm text-slate-500">
              {published.version.name} (v{published.version.version_number})
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Printer className="h-4 w-4" /> Print Complete School A4
        </button>
      </div>

      {sections.map((sec) => {
        const secEntries = published.entries.filter((e) => e.section_id === sec.id);
        return (
          <section key={sec.id} className="space-y-3 break-inside-avoid">
            <h2 className="text-base font-bold text-slate-900">
              {classMap.get(sec.class_id) ?? 'Class'} — Section {sec.name}
            </h2>
            <TimetableGrid
              workingDays={workingDays}
              periods={periods}
              breaks={breaks}
              entries={secEntries}
              subjects={subjects}
              teachers={teachers}
              classes={classes}
              sections={sections}
              classrooms={classrooms}
              mode="class"
            />
          </section>
        );
      })}
    </div>
  );
}
