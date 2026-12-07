import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Calendar, CheckCircle2, Plus } from 'lucide-react';
import type { AcademicYear } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../../components/ui/ToastProvider';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function AcademicYearsPage() {
  const { refreshMe } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    start_date: '',
    end_date: '',
    is_active: true,
    copy_from_year_id: '',
  });

  const { data: years = [] } = useQuery({
    queryKey: ['academic-years'],
    queryFn: () => apiRequest<AcademicYear[]>('/academic-years'),
  });

  const createMut = useMutation({
    mutationFn: (payload: typeof form) =>
      apiRequest<AcademicYear>('/academic-years', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          copy_from_year_id: payload.copy_from_year_id || null,
        }),
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['academic-years'] });
      await refreshMe();
      setOpen(false);
      pushToast({ title: 'Academic year created', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Failed', message: err.message, type: 'error' }),
  });

  const activateMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/academic-years/${id}/activate`, { method: 'POST' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['academic-years'] });
      await refreshMe();
      pushToast({ title: 'Academic year activated', type: 'success' });
    },
  });

  const archiveMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/academic-years/${id}/archive`, { method: 'POST' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['academic-years'] });
      await refreshMe();
      pushToast({ title: 'Academic year archived', type: 'info' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Academic Years</h1>
            <p className="text-sm text-slate-500">Create sessions dynamically, copy previous structures, activate or archive</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({ name: '', start_date: '', end_date: '', is_active: true, copy_from_year_id: years[0]?.id ?? '' });
            setOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> New Academic Year
        </button>
      </div>

      <DataTable
        caption="Academic Years"
        data={years}
        keyExtractor={(y) => y.id}
        searchableText={(y) => y.name}
        columns={[
          { key: 'name', header: 'Session Name', render: (y) => <span className="font-semibold text-slate-900">{y.name}</span> },
          { key: 'dates', header: 'Date Range', render: (y) => `${y.start_date} → ${y.end_date}` },
          {
            key: 'status',
            header: 'Status',
            render: (y) => (
              <StatusBadge status={y.is_active ? 'active' : y.is_archived ? 'archived' : 'inactive'} />
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (y) => (
              <div className="flex items-center gap-2">
                {!y.is_active && !y.is_archived && (
                  <button
                    type="button"
                    onClick={() => activateMut.mutate(y.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#EFF6FF] px-2.5 py-1 text-xs font-semibold text-[#2563EB] hover:bg-blue-100"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Set Active
                  </button>
                )}
                {!y.is_archived && (
                  <button
                    type="button"
                    onClick={() => archiveMut.mutate(y.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <Archive className="h-3.5 w-3.5" /> Archive
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      <ModalDialog open={open} onClose={() => setOpen(false)} title="Create Academic Year">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate(form);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="ay-name" className="block text-sm font-medium text-slate-700">Academic Year Name *</label>
            <input
              id="ay-name"
              required
              placeholder="e.g. Term 2027-2028"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ay-start" className="block text-sm font-medium text-slate-700">Start Date *</label>
              <input
                id="ay-start"
                type="date"
                required
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ay-end" className="block text-sm font-medium text-slate-700">End Date *</label>
              <input
                id="ay-end"
                type="date"
                required
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          {years.length > 0 && (
            <div>
              <label htmlFor="ay-copy" className="block text-sm font-medium text-slate-700">
                Copy Configuration From Previous Year (optional)
              </label>
              <select
                id="ay-copy"
                value={form.copy_from_year_id}
                onChange={(e) => setForm({ ...form, copy_from_year_id: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Start completely blank</option>
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              className="rounded border-slate-300 text-blue-600"
            />
            Activate immediately
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium">
              Cancel
            </button>
            <button type="submit" disabled={createMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">
              Create Academic Year
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
