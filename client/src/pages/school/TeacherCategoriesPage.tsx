import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Edit2, Plus, Trash2 } from 'lucide-react';
import type { TeacherCategory } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { DataTable } from '../../components/ui/DataTable';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function TeacherCategoriesPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherCategory | null>(null);
  const [form, setForm] = useState({ name: '', code: '', description: '', proxy_eligible: true, proxy_priority: 10, is_active: true });

  const { data: categories = [] } = useQuery({
    queryKey: ['teacher-categories'],
    queryFn: () => apiRequest<TeacherCategory[]>('/teachers/categories'),
  });

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiRequest(`/teachers/categories/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) })
        : apiRequest('/teachers/categories', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['teacher-categories'] });
      setOpen(false);
      pushToast({ title: editing ? 'Category updated' : 'Category created', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/teachers/categories/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['teacher-categories'] });
      pushToast({ title: 'Category deleted', type: 'info' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Award className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Teacher Categories</h1>
            <p className="text-sm text-slate-500">Configure dynamic teacher types, proxy eligibility, and allocation priority</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({ name: '', code: '', description: '', proxy_eligible: true, proxy_priority: categories.length + 1, is_active: true });
            setOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> Add Category
        </button>
      </div>

      <DataTable
        caption="Teacher Categories"
        data={categories}
        keyExtractor={(c) => c.id}
        searchableText={(c) => `${c.name} ${c.code}`}
        columns={[
          { key: 'prio', header: 'Priority', render: (c) => <span className="font-bold text-[#2563EB]">#{c.proxy_priority}</span> },
          { key: 'name', header: 'Category Name', render: (c) => <span className="font-semibold text-slate-900">{c.name}</span> },
          { key: 'code', header: 'Code', render: (c) => <span className="font-mono text-xs text-slate-500">{c.code}</span> },
          { key: 'elig', header: 'Proxy Eligible', render: (c) => <StatusBadge status={c.proxy_eligible ? 'active' : 'inactive'} label={c.proxy_eligible ? 'Eligible' : 'Excluded'} /> },
          {
            key: 'actions',
            header: 'Actions',
            render: (c) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(c);
                    setForm({
                      name: c.name,
                      code: c.code,
                      description: c.description,
                      proxy_eligible: c.proxy_eligible,
                      proxy_priority: c.proxy_priority,
                      is_active: c.is_active,
                    });
                    setOpen(true);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteMut.mutate(c.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]}
      />

      <ModalDialog open={open} onClose={() => setOpen(false)} title={editing ? 'Edit Category' : 'Add Teacher Category'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="cat-name" className="block text-sm font-medium text-slate-700">Category Name *</label>
            <input id="cat-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cat-code" className="block text-sm font-medium text-slate-700">Code *</label>
              <input id="cat-code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase().replace(/\s+/g, '_') })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="cat-prio" className="block text-sm font-medium text-slate-700">Proxy Priority (1 = highest)</label>
              <input id="cat-prio" type="number" min={1} max={100} value={form.proxy_priority} onChange={(e) => setForm({ ...form, proxy_priority: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label htmlFor="cat-desc" className="block text-sm font-medium text-slate-700">Description</label>
            <input id="cat-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.proxy_eligible} onChange={(e) => setForm({ ...form, proxy_eligible: e.target.checked })} />
            Eligible for Proxy Duties
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={saveMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Save Category</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
