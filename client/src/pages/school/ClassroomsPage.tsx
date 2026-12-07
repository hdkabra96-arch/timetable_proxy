import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DoorOpen, Edit2, Plus, Trash2 } from 'lucide-react';
import type { Classroom } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { DataTable } from '../../components/ui/DataTable';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function ClassroomsPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Classroom | null>(null);
  const [form, setForm] = useState({
    name: '',
    code: '',
    room_type: 'classroom' as Classroom['room_type'],
    capacity: 40,
    floor: '',
    building: '',
    is_active: true,
  });

  const { data: rooms = [] } = useQuery({
    queryKey: ['classrooms'],
    queryFn: () => apiRequest<Classroom[]>('/structure/classrooms'),
  });

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiRequest(`/structure/classrooms/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) })
        : apiRequest('/structure/classrooms', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['classrooms'] });
      setOpen(false);
      pushToast({ title: editing ? 'Classroom updated' : 'Classroom added', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/structure/classrooms/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['classrooms'] });
      pushToast({ title: 'Classroom removed', type: 'info' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <DoorOpen className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Classrooms & Laboratories</h1>
            <p className="text-sm text-slate-500">Manage rooms, science labs, computer labs, and sports facilities</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({ name: '', code: '', room_type: 'classroom', capacity: 40, floor: '', building: '', is_active: true });
            setOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> Add Room
        </button>
      </div>

      <DataTable
        caption="Classrooms & Labs"
        data={rooms}
        keyExtractor={(r) => r.id}
        searchableText={(r) => `${r.name} ${r.code} ${r.room_type}`}
        columns={[
          { key: 'name', header: 'Room Name', render: (r) => <span className="font-semibold text-slate-900">{r.name}</span> },
          { key: 'code', header: 'Code', render: (r) => <span className="font-mono text-xs">{r.code}</span> },
          { key: 'type', header: 'Type', render: (r) => <span className="capitalize">{r.room_type.replace('_', ' ')}</span> },
          { key: 'cap', header: 'Capacity', render: (r) => r.capacity },
          { key: 'loc', header: 'Location', render: (r) => [r.building, r.floor].filter(Boolean).join(', ') || '-' },
          { key: 'st', header: 'Status', render: (r) => <StatusBadge status={r.is_active ? 'active' : 'inactive'} /> },
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(r);
                    setForm({ name: r.name, code: r.code, room_type: r.room_type, capacity: r.capacity, floor: r.floor, building: r.building, is_active: r.is_active });
                    setOpen(true);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteMut.mutate(r.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]}
      />

      <ModalDialog open={open} onClose={() => setOpen(false)} title={editing ? 'Edit Room' : 'Add Classroom / Lab'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="rm-name" className="block text-sm font-medium text-slate-700">Room Name *</label>
            <input id="rm-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="rm-code" className="block text-sm font-medium text-slate-700">Code *</label>
            <input id="rm-code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="rm-type" className="block text-sm font-medium text-slate-700">Room Type</label>
            <select id="rm-type" value={form.room_type} onChange={(e) => setForm({ ...form, room_type: e.target.value as Classroom['room_type'] })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="classroom">Classroom</option>
              <option value="laboratory">Laboratory</option>
              <option value="computer_lab">Computer Lab</option>
              <option value="activity_room">Activity Room</option>
              <option value="library">Library</option>
              <option value="ground">Sports Ground</option>
              <option value="auditorium">Auditorium</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label htmlFor="rm-cap" className="block text-sm font-medium text-slate-700">Capacity</label>
            <input id="rm-cap" type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="rm-bldg" className="block text-sm font-medium text-slate-700">Building</label>
            <input id="rm-bldg" value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="rm-flr" className="block text-sm font-medium text-slate-700">Floor</label>
            <input id="rm-flr" value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={saveMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Save Room</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
