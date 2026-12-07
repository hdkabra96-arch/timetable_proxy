import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Edit2, Plus, Trash2 } from 'lucide-react';
import type { Subject } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { DataTable } from '../../components/ui/DataTable';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { StatusBadge } from '../../components/ui/StatusBadge';

const INITIAL_SUBJECT = {
  name: '',
  code: '',
  subject_type: 'theory' as Subject['subject_type'],
  requires_lab: false,
  preferred_room_type: 'classroom',
  default_period_preference: 'single' as Subject['default_period_preference'],
  is_compulsory: true,
  difficulty_level: 2 as 1 | 2 | 3,
  preferred_time_slot: 'any' as Subject['preferred_time_slot'],
  color_hex: '#2563EB',
  is_active: true,
};

export function SubjectsPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [form, setForm] = useState(INITIAL_SUBJECT);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string; warnings: string[] } | null>(null);

  const { data: subjects = [] } = useQuery({
    queryKey: ['subjects'],
    queryFn: () => apiRequest<Subject[]>('/curriculum/subjects'),
  });

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiRequest(`/curriculum/subjects/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) })
        : apiRequest('/curriculum/subjects', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['subjects'] });
      setOpen(false);
      pushToast({ title: editing ? 'Subject updated' : 'Subject created', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/curriculum/subjects/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['subjects'] });
      setDeleteTarget(null);
      pushToast({ title: 'Subject deleted', type: 'info' });
    },
  });

  const askDelete = async (sub: Subject) => {
    try {
      const impact = await apiRequest<{ warnings: string[] }>('/schools/impact-preview', {
        method: 'POST',
        body: JSON.stringify({ entityType: 'subject', action: 'delete', entityId: sub.id }),
      });
      setDeleteTarget({ id: sub.id, name: sub.name, warnings: impact.warnings });
    } catch {
      setDeleteTarget({ id: sub.id, name: sub.name, warnings: [] });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Subjects</h1>
            <p className="text-sm text-slate-500">Create unlimited subjects with lab, double-period, and timing preferences</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm(INITIAL_SUBJECT);
            setOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> Add Subject
        </button>
      </div>

      <DataTable
        caption="School Subjects"
        data={subjects}
        keyExtractor={(s) => s.id}
        searchableText={(s) => `${s.name} ${s.code} ${s.subject_type}`}
        columns={[
          {
            key: 'name',
            header: 'Subject',
            render: (s) => (
              <div className="flex items-center gap-2.5">
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: s.color_hex }} />
                <div>
                  <div className="font-semibold text-slate-900">{s.name}</div>
                  <div className="text-xs font-mono text-slate-500">{s.code}</div>
                </div>
              </div>
            ),
          },
          { key: 'type', header: 'Classification', render: (s) => <span className="capitalize">{s.subject_type}</span> },
          { key: 'lab', header: 'Lab Required', render: (s) => (s.requires_lab ? 'Yes' : 'No') },
          { key: 'pref', header: 'Period Pref', render: (s) => <span className="capitalize">{s.default_period_preference}</span> },
          { key: 'comp', header: 'Status', render: (s) => <StatusBadge status={s.is_active ? 'active' : 'inactive'} label={s.is_compulsory ? 'Compulsory' : 'Optional'} /> },
          {
            key: 'actions',
            header: 'Actions',
            render: (s) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(s);
                    setForm({
                      name: s.name,
                      code: s.code,
                      subject_type: s.subject_type,
                      requires_lab: s.requires_lab,
                      preferred_room_type: s.preferred_room_type,
                      default_period_preference: s.default_period_preference,
                      is_compulsory: s.is_compulsory,
                      difficulty_level: s.difficulty_level,
                      preferred_time_slot: s.preferred_time_slot,
                      color_hex: s.color_hex,
                      is_active: s.is_active,
                    });
                    setOpen(true);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void askDelete(s)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]}
      />

      <ModalDialog open={open} onClose={() => setOpen(false)} title={editing ? 'Edit Subject' : 'Add Subject'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="sub-name" className="block text-sm font-medium text-slate-700">Subject Name *</label>
            <input id="sub-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="sub-code" className="block text-sm font-medium text-slate-700">Subject Code *</label>
            <input id="sub-code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="sub-type" className="block text-sm font-medium text-slate-700">Classification</label>
            <select id="sub-type" value={form.subject_type} onChange={(e) => setForm({ ...form, subject_type: e.target.value as Subject['subject_type'] })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="theory">Theory</option>
              <option value="practical">Practical</option>
              <option value="both">Theory + Practical</option>
              <option value="activity">Activity</option>
              <option value="sports">Sports / PE</option>
            </select>
          </div>
          <div>
            <label htmlFor="sub-pref" className="block text-sm font-medium text-slate-700">Period Preference</label>
            <select id="sub-pref" value={form.default_period_preference} onChange={(e) => setForm({ ...form, default_period_preference: e.target.value as Subject['default_period_preference'] })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="single">Single Period</option>
              <option value="double">Double Period</option>
              <option value="either">Either</option>
            </select>
          </div>
          <div>
            <label htmlFor="sub-diff" className="block text-sm font-medium text-slate-700">Cognitive Weight</label>
            <select id="sub-diff" value={form.difficulty_level} onChange={(e) => setForm({ ...form, difficulty_level: Number(e.target.value) as 1 | 2 | 3 })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value={1}>Light (Activity / Arts / PE)</option>
              <option value={2}>Medium</option>
              <option value={3}>Heavy (Core Analytical)</option>
            </select>
          </div>
          <div>
            <label htmlFor="sub-slot" className="block text-sm font-medium text-slate-700">Preferred Time Slot</label>
            <select id="sub-slot" value={form.preferred_time_slot} onChange={(e) => setForm({ ...form, preferred_time_slot: e.target.value as Subject['preferred_time_slot'] })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="any">Any Time</option>
              <option value="morning">Morning</option>
              <option value="midday">Midday</option>
              <option value="afternoon">Afternoon</option>
            </select>
          </div>
          <div>
            <label htmlFor="sub-color" className="block text-sm font-medium text-slate-700">Badge Color</label>
            <input id="sub-color" type="color" value={form.color_hex} onChange={(e) => setForm({ ...form, color_hex: e.target.value })} className="mt-1 h-10 w-20 rounded-lg border border-slate-200 p-1" />
          </div>
          <div className="flex flex-col justify-center gap-2 pt-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.requires_lab} onChange={(e) => setForm({ ...form, requires_lab: e.target.checked })} />
              Requires Laboratory
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.is_compulsory} onChange={(e) => setForm({ ...form, is_compulsory: e.target.checked })} />
              Compulsory Subject
            </label>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={saveMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Save Subject</button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name}?`}
        message="Deleting this subject will remove it from future timetables."
        warnings={deleteTarget?.warnings}
        loading={deleteMut.isPending}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
