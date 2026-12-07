import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer, Table2 } from 'lucide-react';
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

export function ClassTimetablePage() {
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

  const [selectedSectionId, setSelectedSectionId] = useState('');
  useEffect(() => {
    if (!selectedSectionId && sections.length > 0) setSelectedSectionId(sections[0].id);
  }, [sections, selectedSectionId]);

  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const filteredEntries = (published?.entries ?? []).filter((e) => e.section_id === selectedSectionId);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Table2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Class & Section Timetable</h1>
            <p className="text-sm text-slate-500">
              {published?.version ? `Showing ${published.version.name} (v${published.version.version_number})` : 'No timetable generated yet'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <select
            aria-label="Select class and section"
            value={selectedSectionId}
            onChange={(e) => setSelectedSectionId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold"
          >
            {sections.map((sec) => (
              <option key={sec.id} value={sec.id}>
                {classMap.get(sec.class_id) ?? 'Class'} — Section {sec.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" /> Print A4
          </button>
        </div>
      </div>

      <TimetableGrid
        workingDays={workingDays}
        periods={periods}
        breaks={breaks}
        entries={filteredEntries}
        subjects={subjects}
        teachers={teachers}
        classes={classes}
        sections={sections}
        classrooms={classrooms}
        mode="class"
      />
    </div>
  );
}
