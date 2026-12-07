import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Plus, Trash2 } from 'lucide-react';
import type { SchoolTiming } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { DataTable } from '../../components/ui/DataTable';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function SchoolTimingsPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    specific_date: '',
    is_holiday: false,
    is_exceptional_working_day: false,
    start_time: '08:30',
    end_time: '14:40',
    description: '',
  });

  const { data: timings = [] } = useQuery({
    queryKey: ['school-timings'],
    queryFn: () => apiRequest<SchoolTiming[]>('/structure/timings'),
  });

  const addMut = useMutation({
    mutationFn: () =>
      apiRequest('/structure/timings', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          specific_date: form.specific_date || null,
          start_time: form.is_holiday ? null : form.start_time || null,
          end_time: form.is_holiday ? null : form.end_time || null,
        }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['school-timings'] });
      setOpen(false);
      pushToast({ title: 'Schedule exception added', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/structure/timings/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['school-timings'] });
      pushToast({ title: 'Entry removed', type: 'info' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">School Timings & Holidays</h1>
            <p className="text-sm text-slate-500">Define holidays, exceptional working days, and date-specific bell timings</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> Add Timing / Holiday
        </button>
      </div>

      <DataTable
        caption="School Timings & Exceptions"
        data={timings}
        keyExtractor={(t) => t.id}
        searchableText={(t) => `${t.name} ${t.description ?? ''}`}
        columns={[
          { key: 'name', header: 'Title', render: (t) => <span className="font-semibold text-slate-900">{t.name}</span> },
          { key: 'date', header: 'Date', render: (t) => t.specific_date || 'Recurring' },
          {
            key: 'type',
            header: 'Type',
            render: (t) => (
              <StatusBadge
                status={t.is_holiday ? 'cancelled' : t.is_exceptional_working_day ? 'pending' : 'active'}
                label={t.is_holiday ? 'Holiday' : t.is_exceptional_working_day ? 'Exceptional Working Day' : 'Custom Timing'}
              />
            ),
          },
          { key: 'window', header: 'Hours', render: (t) => (t.is_holiday ? '-' : `${t.start_time ?? ''} – ${t.end_time ?? ''}`) },
          {
            key: 'actions',
            header: 'Actions',
            render: (t) => (
              <button type="button" onClick={() => delMut.mutate(t.id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                <Trash2 className="h-4 w-4" />
              </button>
            ),
          },
        ]}
      />

      <ModalDialog open={open} onClose={() => setOpen(false)} title="Add Holiday or Special Timing">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addMut.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="st-name" className="block text-sm font-medium text-slate-700">Title *</label>
            <input id="st-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Annual Sports Day / Public Holiday" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="st-date" className="block text-sm font-medium text-slate-700">Specific Date</label>
            <input id="st-date" type="date" value={form.specific_date} onChange={(e) => setForm({ ...form, specific_date: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.is_holiday} onChange={(e) => setForm({ ...form, is_holiday: e.target.checked, is_exceptional_working_day: false })} />
              Mark as School Holiday
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.is_exceptional_working_day} onChange={(e) => setForm({ ...form, is_exceptional_working_day: e.target.checked, is_holiday: false })} />
              Exceptional Working Day (e.g., Saturday makeup day)
            </label>
          </div>
          {!form.is_holiday && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="st-s" className="block text-sm font-medium text-slate-700">Start Time</label>
                <input id="st-s" type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="st-e" className="block text-sm font-medium text-slate-700">End Time</label>
                <input id="st-e" type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
            </div>
          )}
          <div>
            <label htmlFor="st-desc" className="block text-sm font-medium text-slate-700">Notes</label>
            <input id="st-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={addMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Save</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
