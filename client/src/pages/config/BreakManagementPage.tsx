import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Coffee, Edit2, Plus, Trash2 } from 'lucide-react';
import type { Break } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { DataTable } from '../../components/ui/DataTable';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function BreakManagementPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Break | null>(null);
  const [form, setForm] = useState({
    name: '',
    break_type: 'short_break' as Break['break_type'],
    start_time: '10:00',
    end_time: '10:15',
    after_period_number: 2,
    applicable_days: [1, 2, 3, 4, 5],
    is_active: true,
  });

  const { data: breaks = [] } = useQuery({
    queryKey: ['breaks'],
    queryFn: () => apiRequest<Break[]>('/structure/breaks'),
  });

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiRequest(`/structure/breaks/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) })
        : apiRequest('/structure/breaks', { method: 'POST', body: JSON.stringify({ ...form, applicable_class_ids: [] }) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['breaks'] });
      setOpen(false);
      pushToast({ title: editing ? 'Break updated' : 'Break created', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/structure/breaks/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['breaks'] });
      pushToast({ title: 'Break deleted', type: 'info' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Coffee className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Break Management</h1>
            <p className="text-sm text-slate-500">Assemblies, short breaks, lunch recesses — automatically protected from teaching assignments</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({ name: '', break_type: 'short_break', start_time: '10:00', end_time: '10:15', after_period_number: 2, applicable_days: [1, 2, 3, 4, 5], is_active: true });
            setOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> Add Break
        </button>
      </div>

      <DataTable
        caption="Configured Breaks"
        data={breaks}
        keyExtractor={(b) => b.id}
        searchableText={(b) => `${b.name} ${b.break_type}`}
        columns={[
          { key: 'name', header: 'Break Name', render: (b) => <span className="font-semibold text-slate-900">{b.name}</span> },
          { key: 'type', header: 'Type', render: (b) => <span className="capitalize">{b.break_type.replace('_', ' ')}</span> },
          { key: 'time', header: 'Time Window', render: (b) => `${b.start_time} – ${b.end_time}` },
          { key: 'after', header: 'Appears After', render: (b) => (b.after_period_number === 0 ? 'Before Period 1' : `Period ${b.after_period_number}`) },
          { key: 'st', header: 'Status', render: (b) => <StatusBadge status={b.is_active ? 'active' : 'inactive'} /> },
          {
            key: 'actions',
            header: 'Actions',
            render: (b) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(b);
                    setForm({
                      name: b.name,
                      break_type: b.break_type,
                      start_time: b.start_time,
                      end_time: b.end_time,
                      after_period_number: b.after_period_number,
                      applicable_days: b.applicable_days,
                      is_active: b.is_active,
                    });
                    setOpen(true);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => deleteMut.mutate(b.id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]}
      />

      <ModalDialog open={open} onClose={() => setOpen(false)} title={editing ? 'Edit Break' : 'Add Break'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="br-name" className="block text-sm font-medium text-slate-700">Break Name *</label>
            <input id="br-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Lunch Recess" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="br-type" className="block text-sm font-medium text-slate-700">Type</label>
            <select id="br-type" value={form.break_type} onChange={(e) => setForm({ ...form, break_type: e.target.value as Break['break_type'] })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="assembly">Morning Assembly</option>
              <option value="short_break">Short Break</option>
              <option value="recess">Recess</option>
              <option value="lunch">Lunch</option>
              <option value="evening_break">Evening Break</option>
              <option value="custom">Custom</option>
            </select>
          </div>
          <div>
            <label htmlFor="br-start" className="block text-sm font-medium text-slate-700">Start Time *</label>
            <input id="br-start" type="time" required value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="br-end" className="block text-sm font-medium text-slate-700">End Time *</label>
            <input id="br-end" type="time" required value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="br-after" className="block text-sm font-medium text-slate-700">Display After Period # (0 = before Period 1)</label>
            <input id="br-after" type="number" min={0} max={20} value={form.after_period_number} onChange={(e) => setForm({ ...form, after_period_number: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={saveMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Save Break</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
