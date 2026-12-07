import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, LayoutDashboard, UserCheck } from 'lucide-react';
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
  TimetableVersion,
  WorkingDay,
} from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { TimetableGrid } from '../../components/timetable/TimetableGrid';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';

interface TeacherScheduleResponse {
  teacher: Teacher | null;
  date: string;
  dayOfWeek: number;
  version: TimetableVersion | null;
  weeklyEntries: TimetableEntry[];
  todayRegular: TimetableEntry[];
  todayProxies: ProxyAssignment[];
  proxyHistory: ProxyAssignment[];
}

function useTeacherPortalData(date: string, overrideTeacherId?: string) {
  const query = overrideTeacherId ? `?date=${date}&teacher_id=${overrideTeacherId}` : `?date=${date}`;
  const scheduleQ = useQuery({
    queryKey: ['teacher-portal-schedule', date, overrideTeacherId],
    queryFn: () => apiRequest<TeacherScheduleResponse>(`/teacher-portal/schedule${query}`),
  });
  const teachersQ = useQuery({ queryKey: ['teachers'], queryFn: () => apiRequest<Teacher[]>('/teachers') });
  const classesQ = useQuery({ queryKey: ['classes'], queryFn: () => apiRequest<SchoolClass[]>('/structure/classes') });
  const sectionsQ = useQuery({ queryKey: ['sections'], queryFn: () => apiRequest<Section[]>('/structure/sections') });
  const subjectsQ = useQuery({ queryKey: ['subjects'], queryFn: () => apiRequest<Subject[]>('/curriculum/subjects') });
  const classroomsQ = useQuery({ queryKey: ['classrooms'], queryFn: () => apiRequest<Classroom[]>('/structure/classrooms') });
  const daysQ = useQuery({ queryKey: ['working-days'], queryFn: () => apiRequest<WorkingDay[]>('/structure/working-days') });
  const periodsQ = useQuery({ queryKey: ['periods'], queryFn: () => apiRequest<Period[]>('/structure/periods') });
  const breaksQ = useQuery({ queryKey: ['breaks'], queryFn: () => apiRequest<Break[]>('/structure/breaks') });

  return {
    schedule: scheduleQ.data,
    teachers: teachersQ.data ?? [],
    classes: classesQ.data ?? [],
    sections: sectionsQ.data ?? [],
    subjects: subjectsQ.data ?? [],
    classrooms: classroomsQ.data ?? [],
    workingDays: daysQ.data ?? [],
    periods: periodsQ.data ?? [],
    breaks: breaksQ.data ?? [],
  };
}

export function TeacherDashboardPage() {
  const { user } = useAuth();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [adminViewTeacherId, setAdminViewTeacherId] = useState('');
  const data = useTeacherPortalData(date, adminViewTeacherId || undefined);

  const classMap = new Map(data.classes.map((c) => [c.id, c.name]));
  const secMap = new Map(data.sections.map((s) => [s.id, s.name]));
  const subMap = new Map(data.subjects.map((s) => [s.id, s.name]));
  const teacherMap = new Map(data.teachers.map((t) => [t.id, t.full_name]));
  const periodMap = new Map(data.periods.map((p) => [p.period_number, p]));

  const sch = data.schedule;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <LayoutDashboard className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Teacher Portal {sch?.teacher ? `— ${sch.teacher.full_name}` : ''}
            </h1>
            <p className="text-sm text-slate-500">Today&apos;s regular classes and temporary proxy assignments</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {user?.role_code !== 'teacher' && (
            <select
              aria-label="Preview teacher"
              value={adminViewTeacherId}
              onChange={(e) => setAdminViewTeacherId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              <option value="">Select Teacher to Preview</option>
              {data.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name}
                </option>
              ))}
            </select>
          )}
          <input type="date" aria-label="Schedule date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold text-slate-900">Regular Teaching Schedule ({date})</h2>
          {(sch?.todayRegular ?? []).length === 0 ? (
            <p className="text-xs text-slate-500">No regular periods scheduled for this day.</p>
          ) : (
            <div className="space-y-2">
              {sch!.todayRegular
                .sort((a, b) => a.period_number - b.period_number)
                .map((e) => {
                  const p = periodMap.get(e.period_number);
                  return (
                    <div key={e.id} className="flex items-center justify-between rounded-xl border border-blue-100 bg-[#EFF6FF]/60 px-3.5 py-2.5 text-xs">
                      <div>
                        <div className="font-bold text-slate-900">{subMap.get(e.subject_id) ?? 'Subject'}</div>
                        <div className="text-slate-600">
                          {classMap.get(e.class_id)} {secMap.get(e.section_id)}
                        </div>
                      </div>
                      <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-[#2563EB]">
                        Period {e.period_number} {p ? `(${p.start_time}–${p.end_time})` : ''}
                      </span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold text-amber-900">Temporary Proxy Duties ({date})</h2>
          {(sch?.todayProxies ?? []).length === 0 ? (
            <p className="text-xs text-slate-500">No proxy duties assigned for this date.</p>
          ) : (
            <div className="space-y-2">
              {sch!.todayProxies.map((px) => {
                const p = periodMap.get(px.period_number);
                return (
                  <div key={px.id} className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-bold text-amber-950">
                        PROXY: {subMap.get(px.subject_id)} — {classMap.get(px.class_id)} {secMap.get(px.section_id)}
                      </div>
                      <div className="text-amber-800">Covering for {teacherMap.get(px.original_teacher_id) ?? 'Teacher'}</div>
                    </div>
                    <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-amber-800">
                      Period {px.period_number} {p ? `(${p.start_time}–${p.end_time})` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function MyTimetablePage() {
  const { user } = useAuth();
  const [adminViewTeacherId, setAdminViewTeacherId] = useState('');
  const today = new Date().toISOString().slice(0, 10);
  const data = useTeacherPortalData(today, adminViewTeacherId || undefined);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">My Weekly Timetable</h1>
            <p className="text-sm text-slate-500">Regular weekly classes overlaid with today&apos;s temporary proxy assignments</p>
          </div>
        </div>
        {user?.role_code !== 'teacher' && (
          <select
            aria-label="Preview teacher"
            value={adminViewTeacherId}
            onChange={(e) => setAdminViewTeacherId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value="">Select Teacher to Preview</option>
            {data.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </select>
        )}
      </div>

      <TimetableGrid
        workingDays={data.workingDays}
        periods={data.periods}
        breaks={data.breaks}
        entries={data.schedule?.weeklyEntries ?? []}
        subjects={data.subjects}
        teachers={data.teachers}
        classes={data.classes}
        sections={data.sections}
        classrooms={data.classrooms}
        proxies={data.schedule?.todayProxies ?? []}
        mode="teacher"
      />
    </div>
  );
}

export function MyProxyDutiesPage() {
  const { user } = useAuth();
  const [adminViewTeacherId, setAdminViewTeacherId] = useState('');
  const today = new Date().toISOString().slice(0, 10);
  const data = useTeacherPortalData(today, adminViewTeacherId || undefined);

  const classMap = new Map(data.classes.map((c) => [c.id, c.name]));
  const secMap = new Map(data.sections.map((s) => [s.id, s.name]));
  const subMap = new Map(data.subjects.map((s) => [s.id, s.name]));
  const teacherMap = new Map(data.teachers.map((t) => [t.id, t.full_name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">My Proxy Duties & History</h1>
            <p className="text-sm text-slate-500">All assigned temporary substitutions</p>
          </div>
        </div>
        {user?.role_code !== 'teacher' && (
          <select
            aria-label="Preview teacher"
            value={adminViewTeacherId}
            onChange={(e) => setAdminViewTeacherId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value="">Select Teacher to Preview</option>
            {data.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </select>
        )}
      </div>

      <DataTable
        caption="My Proxy Duties"
        data={data.schedule?.proxyHistory ?? []}
        keyExtractor={(p) => p.id}
        columns={[
          { key: 'date', header: 'Date', render: (p) => <span className="font-semibold">{p.proxy_date}</span> },
          { key: 'period', header: 'Period', render: (p) => `Period ${p.period_number}` },
          { key: 'cls', header: 'Class & Section', render: (p) => `${classMap.get(p.class_id) ?? ''} ${secMap.get(p.section_id) ?? ''}` },
          { key: 'sub', header: 'Subject', render: (p) => subMap.get(p.subject_id) ?? '-' },
          { key: 'orig', header: 'Covering For', render: (p) => teacherMap.get(p.original_teacher_id) ?? '-' },
          { key: 'st', header: 'Status', render: (p) => <StatusBadge status={p.status} /> },
        ]}
      />
    </div>
  );
}
