import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer, Users } from 'lucide-react';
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

export function TeacherTimetablePage() {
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

  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  useEffect(() => {
    if (!selectedTeacherId && teachers.length > 0) setSelectedTeacherId(teachers[0].id);
  }, [teachers, selectedTeacherId]);

  const selectedTeacher = teachers.find((t) => t.id === selectedTeacherId);
  const filteredEntries = (published?.entries ?? []).filter((e) => e.teacher_id === selectedTeacherId);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Teacher Timetable</h1>
            <p className="text-sm text-slate-500">
              {selectedTeacher
                ? `${filteredEntries.length} / ${selectedTeacher.max_periods_per_week} weekly periods scheduled`
                : 'Select a teacher'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <select
            aria-label="Select teacher"
            value={selectedTeacherId}
            onChange={(e) => setSelectedTeacherId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold"
          >
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name} ({t.employee_id})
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
        mode="teacher"
      />
    </div>
  );
}
