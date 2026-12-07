import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit2, Plus, Trash2, Users } from 'lucide-react';
import type { Subject, Teacher, TeacherCategory } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { DataTable } from '../../components/ui/DataTable';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function TeachersPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const { data: teachers = [] } = useQuery({ queryKey: ['teachers'], queryFn: () => apiRequest<Teacher[]>('/teachers') });
  const { data: categories = [] } = useQuery({ queryKey: ['teacher-categories'], queryFn: () => apiRequest<TeacherCategory[]>('/teachers/categories') });
  const { data: subjects = [] } = useQuery({ queryKey: ['subjects'], queryFn: () => apiRequest<Subject[]>('/curriculum/subjects') });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string; warnings: string[] } | null>(null);

  const [form, setForm] = useState({
    employee_id: '',
    full_name: '',
    email: '',
    phone: '',
    designation: 'Teacher',
    category_id: '',
    max_periods_per_day: 6,
    max_periods_per_week: 28,
    max_consecutive_periods: 3,
    max_proxy_per_day: 2,
    special_responsibilities: '',
    is_part_time: false,
    is_active: true,
    subject_ids: [] as string[],
    create_login: false,
    login_password: '',
  });

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiRequest(`/teachers/${editing.id}`, {
            method: 'PUT',
            body: JSON.stringify({ ...form, category_id: form.category_id || null }),
          })
        : apiRequest('/teachers', {
            method: 'POST',
            body: JSON.stringify({ ...form, category_id: form.category_id || null }),
          }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['teachers'] });
      setOpen(false);
      pushToast({ title: editing ? 'Teacher updated' : 'Teacher created', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/teachers/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['teachers'] });
      setDeleteTarget(null);
      pushToast({ title: 'Teacher removed', type: 'info' });
    },
  });

  const askDelete = async (t: Teacher) => {
    try {
      const impact = await apiRequest<{ warnings: string[] }>('/schools/impact-preview', {
        method: 'POST',
        body: JSON.stringify({ entityType: 'teacher', action: 'delete', entityId: t.id }),
      });
      setDeleteTarget({ id: t.id, name: t.full_name, warnings: impact.warnings });
    } catch {
      setDeleteTarget({ id: t.id, name: t.full_name, warnings: [] });
    }
  };

  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const subMap = new Map(subjects.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Teachers</h1>
            <p className="text-sm text-slate-500">Manage faculty profiles, subject eligibility, workload caps, and portal logins</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({
              employee_id: '',
              full_name: '',
              email: '',
              phone: '',
              designation: 'Teacher',
              category_id: categories[0]?.id ?? '',
              max_periods_per_day: 6,
              max_periods_per_week: 28,
              max_consecutive_periods: 3,
              max_proxy_per_day: 2,
              special_responsibilities: '',
              is_part_time: false,
              is_active: true,
              subject_ids: [],
              create_login: true,
              login_password: '',
            });
            setOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> Add Teacher
        </button>
      </div>

      <DataTable
        caption="Teachers Directory"
        data={teachers}
        keyExtractor={(t) => t.id}
        searchableText={(t) => `${t.full_name} ${t.employee_id} ${t.email} ${t.designation}`}
        columns={[
          {
            key: 'name',
            header: 'Teacher',
            render: (t) => (
              <div>
                <div className="font-semibold text-slate-900">{t.full_name}</div>
                <div className="text-xs text-slate-500">
                  {t.employee_id} • {t.email}
                </div>
              </div>
            ),
          },
          { key: 'cat', header: 'Category', render: (t) => (t.category_id ? catMap.get(t.category_id) ?? '-' : '-') },
          {
            key: 'subjects',
            header: 'Qualified Subjects',
            render: (t) => (
              <div className="flex flex-wrap gap-1">
                {(t.subject_ids ?? []).map((sid) => (
                  <span key={sid} className="rounded-md bg-[#EFF6FF] px-2 py-0.5 text-xs font-medium text-[#2563EB]">
                    {subMap.get(sid) ?? sid}
                  </span>
                ))}
              </div>
            ),
          },
          { key: 'limits', header: 'Max Day / Week', render: (t) => `${t.max_periods_per_day} / ${t.max_periods_per_week} (Proxy ${t.max_proxy_per_day})` },
          { key: 'status', header: 'Status', render: (t) => <StatusBadge status={t.is_active ? 'active' : 'inactive'} /> },
          {
            key: 'actions',
            header: 'Actions',
            render: (t) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(t);
                    setForm({
                      employee_id: t.employee_id,
                      full_name: t.full_name,
                      email: t.email,
                      phone: t.phone,
                      designation: t.designation,
                      category_id: t.category_id ?? '',
                      max_periods_per_day: t.max_periods_per_day,
                      max_periods_per_week: t.max_periods_per_week,
                      max_consecutive_periods: t.max_consecutive_periods,
                      max_proxy_per_day: t.max_proxy_per_day,
                      special_responsibilities: t.special_responsibilities,
                      is_part_time: t.is_part_time,
                      is_active: t.is_active,
                      subject_ids: t.subject_ids ?? [],
                      create_login: false,
                      login_password: '',
                    });
                    setOpen(true);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void askDelete(t)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]}
      />

      <ModalDialog open={open} onClose={() => setOpen(false)} title={editing ? 'Edit Teacher' : 'Add Teacher'} maxWidthClass="max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="t-name" className="block text-sm font-medium text-slate-700">Full Name *</label>
            <input id="t-name" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="t-emp" className="block text-sm font-medium text-slate-700">Employee ID *</label>
            <input id="t-emp" required value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="t-email" className="block text-sm font-medium text-slate-700">Email *</label>
            <input id="t-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="t-phone" className="block text-sm font-medium text-slate-700">Phone</label>
            <input id="t-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="t-cat" className="block text-sm font-medium text-slate-700">Category</label>
            <select id="t-cat" value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="">Uncategorized</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="t-desig" className="block text-sm font-medium text-slate-700">Designation</label>
            <input id="t-desig" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="t-mpd" className="block text-xs font-medium text-slate-700">Max / Day</label>
              <input id="t-mpd" type="number" min={1} max={16} value={form.max_periods_per_day} onChange={(e) => setForm({ ...form, max_periods_per_day: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="t-mpw" className="block text-xs font-medium text-slate-700">Max / Week</label>
              <input id="t-mpw" type="number" min={1} max={80} value={form.max_periods_per_week} onChange={(e) => setForm({ ...form, max_periods_per_week: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="t-mcon" className="block text-xs font-medium text-slate-700">Max Consecutive</label>
              <input id="t-mcon" type="number" min={1} max={12} value={form.max_consecutive_periods} onChange={(e) => setForm({ ...form, max_consecutive_periods: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="t-mprx" className="block text-xs font-medium text-slate-700">Max Proxy / Day</label>
              <input id="t-mprx" type="number" min={0} max={10} value={form.max_proxy_per_day} onChange={(e) => setForm({ ...form, max_proxy_per_day: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="sm:col-span-2">
            <span className="block text-sm font-medium text-slate-700 mb-1.5">Qualified Subjects</span>
            <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 p-3">
              {subjects.map((sub) => {
                const checked = form.subject_ids.includes(sub.id);
                return (
                  <label key={sub.id} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${checked ? 'border-blue-500 bg-[#EFF6FF] text-[#2563EB]' : 'border-slate-200 text-slate-600'}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setForm((prev) => ({
                          ...prev,
                          subject_ids: checked
                            ? prev.subject_ids.filter((id) => id !== sub.id)
                            : [...prev.subject_ids, sub.id],
                        }))
                      }
                    />
                    {sub.name}
                  </label>
                );
              })}
            </div>
          </div>

          {!editing && (
            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <input type="checkbox" checked={form.create_login} onChange={(e) => setForm({ ...form, create_login: e.target.checked })} />
                Create Teacher Portal login account
              </label>
              {form.create_login && (
                <div>
                  <label htmlFor="t-lpw" className="block text-xs font-medium text-slate-600">Initial Password (defaults to Teacher@123 if blank)</label>
                  <input id="t-lpw" type="password" value={form.login_password} onChange={(e) => setForm({ ...form, login_password: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm" />
                </div>
              )}
            </div>
          )}

          <div className="sm:col-span-2 flex items-center justify-between pt-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              Active Teacher
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={saveMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Save Teacher</button>
            </div>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Remove ${deleteTarget?.name}?`}
        message="This will remove the teacher record from the school."
        warnings={deleteTarget?.warnings}
        loading={deleteMut.isPending}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
