import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Save } from 'lucide-react';
import type { WorkingDay } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';

export function WorkingDaysPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const { data: days = [], isLoading } = useQuery({
    queryKey: ['working-days'],
    queryFn: () => apiRequest<WorkingDay[]>('/structure/working-days'),
  });

  const [draft, setDraft] = useState<WorkingDay[]>([]);

  useEffect(() => {
    setDraft(days);
  }, [days]);

  const saveMut = useMutation({
    mutationFn: () =>
      apiRequest('/structure/working-days', {
        method: 'PUT',
        body: JSON.stringify(
          draft.map((d) => ({
            day_of_week: d.day_of_week,
            day_name: d.day_name,
            is_working: d.is_working,
            schedule_type: d.schedule_type,
            custom_start_time: d.custom_start_time || null,
            custom_end_time: d.custom_end_time || null,
            notes: d.notes ?? '',
          })),
        ),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['working-days'] });
      pushToast({ title: 'Working days saved', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  if (isLoading) return <div className="p-6 text-sm text-slate-500">Loading working days...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Working Days Configuration</h1>
            <p className="text-sm text-slate-500">Enable any working days (Mon–Fri, Mon–Sat, Mon–Sun) and set special day schedules</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => saveMut.mutate()}
          disabled={saveMut.isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
        >
          <Save className="h-4 w-4" /> {saveMut.isPending ? 'Saving...' : 'Save Working Days'}
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#EFF6FF] text-xs font-semibold uppercase text-slate-700">
            <tr>
              <th className="px-4 py-3">Day</th>
              <th className="px-4 py-3">Working</th>
              <th className="px-4 py-3">Schedule Type</th>
              <th className="px-4 py-3">Custom Start</th>
              <th className="px-4 py-3">Custom End</th>
              <th className="px-4 py-3">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {draft.map((d, idx) => (
              <tr key={d.day_of_week} className="hover:bg-slate-50/50">
                <td className="px-4 py-3 font-semibold text-slate-900">{d.day_name}</td>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label={`${d.day_name} working`}
                    checked={d.is_working}
                    onChange={(e) => {
                      const next = [...draft];
                      next[idx] = {
                        ...d,
                        is_working: e.target.checked,
                        schedule_type: e.target.checked ? (d.schedule_type === 'holiday' ? 'regular' : d.schedule_type) : 'holiday',
                      };
                      setDraft(next);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                </td>
                <td className="px-4 py-3">
                  <select
                    value={d.schedule_type}
                    onChange={(e) => {
                      const next = [...draft];
                      next[idx] = { ...d, schedule_type: e.target.value as WorkingDay['schedule_type'] };
                      setDraft(next);
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  >
                    <option value="regular">Regular</option>
                    <option value="half_day">Half Day</option>
                    <option value="special">Special Schedule</option>
                    <option value="holiday">Holiday</option>
                  </select>
                </td>
                <td className="px-4 py-3">
                  <input
                    type="time"
                    value={d.custom_start_time ?? ''}
                    onChange={(e) => {
                      const next = [...draft];
                      next[idx] = { ...d, custom_start_time: e.target.value || null };
                      setDraft(next);
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="time"
                    value={d.custom_end_time ?? ''}
                    onChange={(e) => {
                      const next = [...draft];
                      next[idx] = { ...d, custom_end_time: e.target.value || null };
                      setDraft(next);
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="text"
                    value={d.notes ?? ''}
                    placeholder="e.g. Special Saturday"
                    onChange={(e) => {
                      const next = [...draft];
                      next[idx] = { ...d, notes: e.target.value };
                      setDraft(next);
                    }}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
