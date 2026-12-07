import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Save } from 'lucide-react';
import type { Period, Teacher, TeacherAvailability, WorkingDay } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';

type AvailStatus = TeacherAvailability['availability_status'];

const STATUS_STYLE: Record<AvailStatus, { label: string; cls: string }> = {
  available: { label: 'Available', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  preferred: { label: 'Preferred', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  unavailable: { label: 'Unavailable', cls: 'bg-red-50 text-red-700 border-red-200' },
  free_only: { label: 'Proxy Only', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  restricted: { label: 'Restricted', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
};

const CYCLE: AvailStatus[] = ['available', 'preferred', 'unavailable', 'free_only', 'restricted'];

export function TeacherAvailabilityPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const { data: teachers = [] } = useQuery({ queryKey: ['teachers'], queryFn: () => apiRequest<Teacher[]>('/teachers') });
  const { data: workingDays = [] } = useQuery({ queryKey: ['working-days'], queryFn: () => apiRequest<WorkingDay[]>('/structure/working-days') });
  const { data: periods = [] } = useQuery({ queryKey: ['periods'], queryFn: () => apiRequest<Period[]>('/structure/periods') });

  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  useEffect(() => {
    if (!selectedTeacherId && teachers.length > 0) setSelectedTeacherId(teachers[0].id);
  }, [teachers, selectedTeacherId]);

  const { data: availRows = [] } = useQuery({
    queryKey: ['teacher-availability', selectedTeacherId],
    enabled: Boolean(selectedTeacherId),
    queryFn: () => apiRequest<TeacherAvailability[]>(`/teachers/availability?teacher_id=${selectedTeacherId}`),
  });

  const [grid, setGrid] = useState<Record<string, AvailStatus>>({});
  useEffect(() => {
    const next: Record<string, AvailStatus> = {};
    for (const r of availRows) {
      next[`${r.day_of_week}:${r.period_number}`] = r.availability_status;
    }
    setGrid(next);
  }, [availRows]);

  const activeDays = workingDays.filter((d) => d.is_working).sort((a, b) => a.day_of_week - b.day_of_week);
  const uniquePeriods = Array.from(
    new Map(
      periods
        .filter((p) => p.is_active && p.session_type === 'teaching')
        .sort((a, b) => a.period_number - b.period_number)
        .map((p) => [p.period_number, p]),
    ).values(),
  );

  const saveMut = useMutation({
    mutationFn: () => {
      const entries = [];
      for (const wd of activeDays) {
        for (const p of uniquePeriods) {
          entries.push({
            day_of_week: wd.day_of_week,
            period_number: p.period_number,
            availability_status: grid[`${wd.day_of_week}:${p.period_number}`] ?? 'available',
            notes: '',
          });
        }
      }
      return apiRequest('/teachers/availability', {
        method: 'PUT',
        body: JSON.stringify({ teacher_id: selectedTeacherId, entries }),
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['teacher-availability', selectedTeacherId] });
      pushToast({ title: 'Teacher availability saved', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <CalendarCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Teacher Availability Calendar</h1>
            <p className="text-sm text-slate-500">Click any cell to cycle status: Available → Preferred → Unavailable → Proxy Only → Restricted</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <select
            aria-label="Select teacher"
            value={selectedTeacherId}
            onChange={(e) => setSelectedTeacherId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium"
          >
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name} ({t.employee_id})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selectedTeacherId || saveMut.isPending}
            onClick={() => saveMut.mutate()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> Save Availability
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="bg-[#EFF6FF] text-slate-700">
            <tr>
              <th className="border-b border-r border-slate-200 px-3 py-3 font-semibold uppercase">Period</th>
              {activeDays.map((d) => (
                <th key={d.day_of_week} className="border-b border-r last:border-r-0 border-slate-200 px-3 py-3 font-semibold uppercase">
                  {d.day_name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {uniquePeriods.map((p) => (
              <tr key={p.period_number} className="border-b border-slate-100">
                <th scope="row" className="border-r border-slate-200 bg-slate-50 px-3 py-3 font-semibold text-slate-800">
                  {p.name} <span className="font-normal text-slate-500">({p.start_time})</span>
                </th>
                {activeDays.map((d) => {
                  const key = `${d.day_of_week}:${p.period_number}`;
                  const status = grid[key] ?? 'available';
                  const st = STATUS_STYLE[status];
                  return (
                    <td key={d.day_of_week} className="border-r last:border-r-0 border-slate-100 p-2 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          const next = CYCLE[(CYCLE.indexOf(status) + 1) % CYCLE.length];
                          setGrid((prev) => ({ ...prev, [key]: next }));
                        }}
                        className={`w-full rounded-xl border px-2 py-2 font-semibold transition hover:opacity-85 ${st.cls}`}
                      >
                        {st.label}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
