import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit2, Plus, Table2, Trash2 } from 'lucide-react';
import type { Period } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { DataTable } from '../../components/ui/DataTable';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function PeriodManagementPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Period | null>(null);
  const [form, setForm] = useState({
    period_number: 1,
    name: '',
    start_time: '08:30',
    end_time: '09:15',
    session_type: 'teaching' as Period['session_type'],
    day_of_week: '' as string,
    is_active: true,
  });

  const { data: periods = [] } = useQuery({
    queryKey: ['periods'],
    queryFn: () => apiRequest<Period[]>('/structure/periods'),
  });

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        day_of_week: form.day_of_week === '' ? null : Number(form.day_of_week),
      };
      return editing
        ? apiRequest(`/structure/periods/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : apiRequest('/structure/periods', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['periods'] });
      setOpen(false);
      pushToast({ title: editing ? 'Period updated' : 'Period created', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Validation error', message: err.message, type: 'error' }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/structure/periods/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['periods'] });
      pushToast({ title: 'Period deleted', type: 'info' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Table2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Period Management</h1>
            <p className="text-sm text-slate-500">Add unlimited periods, customize timings, durations, and day-specific overrides</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            const nextNum = periods.length + 1;
            setEditing(null);
            setForm({ period_number: nextNum, name: `Period ${nextNum}`, start_time: '08:30', end_time: '09:15', session_type: 'teaching', day_of_week: '', is_active: true });
            setOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> Add Period
        </button>
      </div>

      <DataTable
        caption="Configured Periods"
        data={periods}
        keyExtractor={(p) => p.id}
        searchableText={(p) => `${p.name} ${p.session_type}`}
        columns={[
          { key: 'num', header: 'Seq #', render: (p) => <span className="font-bold text-[#2563EB]">#{p.period_number}</span> },
          { key: 'name', header: 'Name', render: (p) => <span className="font-semibold text-slate-900">{p.name}</span> },
          { key: 'time', header: 'Timing', render: (p) => `${p.start_time} – ${p.end_time} (${p.duration_minutes}m)` },
          { key: 'type', header: 'Session Type', render: (p) => <span className="capitalize">{p.session_type}</span> },
          { key: 'scope', header: 'Applies To', render: (p) => (p.day_of_week == null ? 'All Working Days' : `Day ${p.day_of_week}`) },
          { key: 'st', header: 'Status', render: (p) => <StatusBadge status={p.is_active ? 'active' : 'inactive'} /> },
          {
            key: 'actions',
            header: 'Actions',
            render: (p) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(p);
                    setForm({
                      period_number: p.period_number,
                      name: p.name,
                      start_time: p.start_time,
                      end_time: p.end_time,
                      session_type: p.session_type,
                      day_of_week: p.day_of_week == null ? '' : String(p.day_of_week),
                      is_active: p.is_active,
                    });
                    setOpen(true);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => deleteMut.mutate(p.id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]}
      />

      <ModalDialog open={open} onClose={() => setOpen(false)} title={editing ? 'Edit Period' : 'Add Period'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="per-num" className="block text-sm font-medium text-slate-700">Period Sequence # *</label>
            <input id="per-num" type="number" min={1} max={20} required value={form.period_number} onChange={(e) => setForm({ ...form, period_number: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="per-name" className="block text-sm font-medium text-slate-700">Period Name *</label>
            <input id="per-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="per-start" className="block text-sm font-medium text-slate-700">Start Time *</label>
            <input id="per-start" type="time" required value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="per-end" className="block text-sm font-medium text-slate-700">End Time *</label>
            <input id="per-end" type="time" required value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="per-type" className="block text-sm font-medium text-slate-700">Session Type</label>
            <select id="per-type" value={form.session_type} onChange={(e) => setForm({ ...form, session_type: e.target.value as Period['session_type'] })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="teaching">Teaching Period</option>
              <option value="assembly">Morning Assembly</option>
              <option value="special">Special Session / Club</option>
            </select>
          </div>
          <div>
            <label htmlFor="per-day" className="block text-sm font-medium text-slate-700">Day Scope</label>
            <select id="per-day" value={form.day_of_week} onChange={(e) => setForm({ ...form, day_of_week: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="">All Working Days</option>
              <option value="1">Monday Only</option>
              <option value="2">Tuesday Only</option>
              <option value="3">Wednesday Only</option>
              <option value="4">Thursday Only</option>
              <option value="5">Friday Only</option>
              <option value="6">Saturday Only</option>
              <option value="0">Sunday Only</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={saveMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Save Period</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
