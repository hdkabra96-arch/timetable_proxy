import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Plus, Trash2, Edit2 } from 'lucide-react';
import type { Classroom, SchoolClass, Section } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function ClassesSectionsPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const { data: classes = [] } = useQuery({ queryKey: ['classes'], queryFn: () => apiRequest<SchoolClass[]>('/structure/classes') });
  const { data: sections = [] } = useQuery({ queryKey: ['sections'], queryFn: () => apiRequest<Section[]>('/structure/sections') });
  const { data: classrooms = [] } = useQuery({ queryKey: ['classrooms'], queryFn: () => apiRequest<Classroom[]>('/structure/classrooms') });

  const [classModal, setClassModal] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [classForm, setClassForm] = useState({ name: '', code: '', display_order: 1, level_group: 'General', is_active: true });

  const [secModal, setSecModal] = useState(false);
  const [secForm, setSecForm] = useState({ class_id: '', name: '', default_classroom_id: '', student_count: 35, is_active: true });

  const [deleteTarget, setDeleteTarget] = useState<{ type: 'class' | 'section'; id: string; label: string; warnings: string[] } | null>(null);

  const saveClassMut = useMutation({
    mutationFn: () =>
      editingClass
        ? apiRequest(`/structure/classes/${editingClass.id}`, { method: 'PUT', body: JSON.stringify(classForm) })
        : apiRequest('/structure/classes', { method: 'POST', body: JSON.stringify(classForm) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['classes'] });
      setClassModal(false);
      pushToast({ title: editingClass ? 'Class updated' : 'Class created', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const saveSecMut = useMutation({
    mutationFn: () =>
      apiRequest('/structure/sections', {
        method: 'POST',
        body: JSON.stringify({ ...secForm, default_classroom_id: secForm.default_classroom_id || null }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sections'] });
      setSecModal(false);
      pushToast({ title: 'Section added', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const confirmDeleteMut = useMutation({
    mutationFn: () => {
      if (!deleteTarget) return Promise.resolve();
      const path = deleteTarget.type === 'class' ? `/structure/classes/${deleteTarget.id}` : `/structure/sections/${deleteTarget.id}`;
      return apiRequest(path, { method: 'DELETE' });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['classes'] });
      void qc.invalidateQueries({ queryKey: ['sections'] });
      setDeleteTarget(null);
      pushToast({ title: 'Removed successfully', type: 'info' });
    },
  });

  const askDelete = async (type: 'class' | 'section', id: string, label: string) => {
    try {
      const impact = await apiRequest<{ warnings: string[] }>('/schools/impact-preview', {
        method: 'POST',
        body: JSON.stringify({ entityType: type, action: 'delete', entityId: id }),
      });
      setDeleteTarget({ type, id, label, warnings: impact.warnings });
    } catch {
      setDeleteTarget({ type, id, label, warnings: [] });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Classes & Sections</h1>
            <p className="text-sm text-slate-500">Define unlimited custom grades (Nursery to Senior Secondary) and sections</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingClass(null);
              setClassForm({ name: '', code: '', display_order: classes.length + 1, level_group: 'General', is_active: true });
              setClassModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" /> Add Class
          </button>
          <button
            type="button"
            disabled={classes.length === 0}
            onClick={() => {
              setSecForm({ class_id: classes[0]?.id ?? '', name: '', default_classroom_id: '', student_count: 35, is_active: true });
              setSecModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Plus className="h-4 w-4" /> Add Section
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {classes.map((cls) => {
          const clsSections = sections.filter((s) => s.class_id === cls.id);
          return (
            <div key={cls.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">{cls.name}</h2>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-600">{cls.code}</span>
                    <StatusBadge status={cls.is_active ? 'active' : 'inactive'} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">Group: {cls.level_group}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Edit ${cls.name}`}
                    onClick={() => {
                      setEditingClass(cls);
                      setClassForm({
                        name: cls.name,
                        code: cls.code,
                        display_order: cls.display_order,
                        level_group: cls.level_group,
                        is_active: cls.is_active,
                      });
                      setClassModal(true);
                    }}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${cls.name}`}
                    onClick={() => void askDelete('class', cls.id, cls.name)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {clsSections.length === 0 ? (
                  <span className="text-xs text-slate-400">No sections added yet</span>
                ) : (
                  clsSections.map((sec) => {
                    const room = classrooms.find((r) => r.id === sec.default_classroom_id);
                    return (
                      <div
                        key={sec.id}
                        className="inline-flex items-center gap-2 rounded-xl border border-blue-100 bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#2563EB]"
                      >
                        <span>
                          Section {sec.name}
                          {room ? ` (${room.code})` : ''}
                        </span>
                        <button
                          type="button"
                          aria-label={`Delete section ${sec.name}`}
                          onClick={() => void askDelete('section', sec.id, `${cls.name} ${sec.name}`)}
                          className="rounded text-blue-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSecForm({ class_id: cls.id, name: '', default_classroom_id: '', student_count: 35, is_active: true });
                    setSecModal(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-blue-400 hover:text-[#2563EB]"
                >
                  <Plus className="h-3 w-3" /> Section
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Class Modal */}
      <ModalDialog open={classModal} onClose={() => setClassModal(false)} title={editingClass ? 'Edit Class' : 'Add New Class'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveClassMut.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="cls-name" className="block text-sm font-medium text-slate-700">Class / Grade Name *</label>
            <input
              id="cls-name"
              required
              placeholder="e.g. Nursery, Grade 10, Junior College"
              value={classForm.name}
              onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cls-code" className="block text-sm font-medium text-slate-700">Short Code *</label>
              <input
                id="cls-code"
                required
                placeholder="e.g. G10"
                value={classForm.code}
                onChange={(e) => setClassForm({ ...classForm, code: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="cls-order" className="block text-sm font-medium text-slate-700">Display Order</label>
              <input
                id="cls-order"
                type="number"
                value={classForm.display_order}
                onChange={(e) => setClassForm({ ...classForm, display_order: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="cls-group" className="block text-sm font-medium text-slate-700">Level Group</label>
            <input
              id="cls-group"
              placeholder="e.g. Pre-Primary, Primary, Middle, Senior"
              value={classForm.level_group}
              onChange={(e) => setClassForm({ ...classForm, level_group: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={classForm.is_active} onChange={(e) => setClassForm({ ...classForm, is_active: e.target.checked })} />
            Active
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setClassModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={saveClassMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Save Class</button>
          </div>
        </form>
      </ModalDialog>

      {/* Section Modal */}
      <ModalDialog open={secModal} onClose={() => setSecModal(false)} title="Add Section">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveSecMut.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="sec-class" className="block text-sm font-medium text-slate-700">Class *</label>
            <select
              id="sec-class"
              value={secForm.class_id}
              onChange={(e) => setSecForm({ ...secForm, class_id: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sec-name" className="block text-sm font-medium text-slate-700">Section Name *</label>
              <input
                id="sec-name"
                required
                placeholder="e.g. A, B, Rose, Alpha"
                value={secForm.name}
                onChange={(e) => setSecForm({ ...secForm, name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="sec-count" className="block text-sm font-medium text-slate-700">Students</label>
              <input
                id="sec-count"
                type="number"
                value={secForm.student_count}
                onChange={(e) => setSecForm({ ...secForm, student_count: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="sec-room" className="block text-sm font-medium text-slate-700">Home Classroom</label>
            <select
              id="sec-room"
              value={secForm.default_classroom_id}
              onChange={(e) => setSecForm({ ...secForm, default_classroom_id: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">None (Assign dynamically)</option>
              {classrooms.map((r) => (
                <option key={r.id} value={r.id}>{r.name} ({r.code})</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSecModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={saveSecMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Add Section</button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.label}?`}
        message="This will remove the selected record from the active academic year."
        warnings={deleteTarget?.warnings}
        confirmLabel="Delete"
        loading={confirmDeleteMut.isPending}
        onConfirm={() => confirmDeleteMut.mutate()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
