import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Plus, Settings, Shield, UserCog } from 'lucide-react';
import type { AuditLog, Notification, RoleCode, Teacher, User } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ModalDialog } from '../../components/ui/ModalDialog';

export function UsersRolesPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    role_code: 'timetable_admin' as RoleCode,
    password: '',
    teacher_id: '',
  });

  const { data: users = [] } = useQuery({ queryKey: ['system-users'], queryFn: () => apiRequest<User[]>('/system/users') });
  const { data: teachers = [] } = useQuery({ queryKey: ['teachers'], queryFn: () => apiRequest<Teacher[]>('/teachers') });

  const createMut = useMutation({
    mutationFn: () =>
      apiRequest('/system/users', {
        method: 'POST',
        body: JSON.stringify({ ...form, teacher_id: form.teacher_id || null }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['system-users'] });
      setOpen(false);
      pushToast({ title: 'User account created', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const toggleActiveMut = useMutation({
    mutationFn: (u: User) => apiRequest(`/system/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !u.is_active }) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['system-users'] });
      pushToast({ title: 'User status updated', type: 'info' });
    },
  });

  const unlockMut = useMutation({
    mutationFn: (u: User) => apiRequest(`/system/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ unlock: true }) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['system-users'] });
      pushToast({ title: 'Account unlocked', type: 'success' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <UserCog className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Users & Role-Based Access</h1>
            <p className="text-sm text-slate-500">Manage Principal, Timetable Administrator, and Teacher accounts</p>
          </div>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">
          <Plus className="h-4 w-4" /> Add User
        </button>
      </div>

      <DataTable
        caption="School Users"
        data={users}
        keyExtractor={(u) => u.id}
        searchableText={(u) => `${u.full_name} ${u.email} ${u.role_code}`}
        columns={[
          { key: 'name', header: 'Name', render: (u) => <span className="font-semibold text-slate-900">{u.full_name}</span> },
          { key: 'email', header: 'Email', render: (u) => u.email },
          { key: 'role', header: 'Role', render: (u) => <span className="capitalize font-medium text-[#2563EB]">{u.role_code.replace('_', ' ')}</span> },
          {
            key: 'st',
            header: 'Status',
            render: (u) => {
              const isLocked = Boolean(u.locked_until && Date.parse(u.locked_until) > Date.now());
              return (
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={u.is_active ? 'active' : 'inactive'} />
                  {isLocked && <StatusBadge status="failed" label="Locked (3 fails)" />}
                </div>
              );
            },
          },
          {
            key: 'act',
            header: 'Action',
            render: (u) => {
              const isLocked = Boolean(u.locked_until && Date.parse(u.locked_until) > Date.now());
              return (
                <div className="flex items-center gap-1.5">
                  {isLocked && (
                    <button type="button" onClick={() => unlockMut.mutate(u)} className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-200">
                      Unlock
                    </button>
                  )}
                  <button type="button" onClick={() => toggleActiveMut.mutate(u)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    {u.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              );
            },
          },
        ]}
      />

      <ModalDialog open={open} onClose={() => setOpen(false)} title="Create User Account">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="u-name" className="block text-sm font-medium text-slate-700">Full Name *</label>
            <input id="u-name" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="u-email" className="block text-sm font-medium text-slate-700">Email *</label>
            <input id="u-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="u-role" className="block text-sm font-medium text-slate-700">Role</label>
            <select id="u-role" value={form.role_code} onChange={(e) => setForm({ ...form, role_code: e.target.value as RoleCode })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="timetable_admin">Timetable Administrator</option>
              <option value="teacher">Teacher</option>
              <option value="principal">Principal / Super Admin</option>
            </select>
          </div>
          {form.role_code === 'teacher' && (
            <div>
              <label htmlFor="u-t" className="block text-sm font-medium text-slate-700">Link to Teacher Profile</label>
              <select id="u-t" value={form.teacher_id} onChange={(e) => setForm({ ...form, teacher_id: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                <option value="">None</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.full_name} ({t.employee_id})</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="u-pw" className="block text-sm font-medium text-slate-700">Password *</label>
            <input id="u-pw" type="password" minLength={6} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={createMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Create User</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export function NotificationsPage() {
  const qc = useQueryClient();
  const { data: list = [] } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiRequest<Notification[]>('/system/notifications'),
  });

  const markAllMut = useMutation({
    mutationFn: () => apiRequest('/system/notifications/read-all', { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markOneMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/system/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Notifications</h1>
            <p className="text-sm text-slate-500">Proxy duty alerts, timetable updates, and system notices</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => markAllMut.mutate()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <CheckCheck className="h-4 w-4" /> Mark All Read
        </button>
      </div>

      <div className="space-y-2.5">
        {list.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            No notifications yet.
          </div>
        ) : (
          list.map((n) => (
            <div
              key={n.id}
              className={`flex items-start justify-between gap-3 rounded-2xl border p-4 ${
                n.is_read ? 'border-slate-200 bg-white' : 'border-blue-200 bg-[#EFF6FF]/60'
              }`}
            >
              <div>
                <div className="text-sm font-bold text-slate-900">{n.title}</div>
                <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                <div className="mt-1 text-[11px] text-slate-400">{new Date(n.created_at).toLocaleString()}</div>
              </div>
              {!n.is_read && (
                <button
                  type="button"
                  onClick={() => markOneMut.mutate(n.id)}
                  className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-[#2563EB] border border-blue-100"
                >
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function AuditLogsPage() {
  const { data: logs = [] } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiRequest<AuditLog[]>('/system/audit-logs'),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
          <Shield className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Audit Logs</h1>
          <p className="text-sm text-slate-500">Immutable record of timetable generations, publications, proxy overrides, and configuration edits</p>
        </div>
      </div>

      <DataTable
        caption="Audit Logs"
        data={logs}
        keyExtractor={(l) => l.id}
        searchableText={(l) => `${l.action} ${l.entity_type} ${l.summary}`}
        columns={[
          { key: 'time', header: 'Timestamp', render: (l) => <span className="text-xs text-slate-500">{new Date(l.created_at).toLocaleString()}</span> },
          { key: 'act', header: 'Action', render: (l) => <span className="font-mono text-xs font-semibold text-[#2563EB]">{l.action}</span> },
          { key: 'ent', header: 'Entity', render: (l) => <span className="capitalize">{l.entity_type.replace('_', ' ')}</span> },
          { key: 'sum', header: 'Summary', render: (l) => l.summary },
        ]}
      />
    </div>
  );
}

export function SettingsPage() {
  const { data } = useQuery({
    queryKey: ['system-settings'],
    queryFn: () => apiRequest<{ storageProvider: string }>('/system/settings'),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
          <Settings className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">System Settings & Database Status</h1>
          <p className="text-sm text-slate-500">Deployment & database persistence telemetry</p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <div className="text-sm font-bold text-slate-900">Active Storage Provider</div>
            <div className="text-xs text-slate-500">Determines whether queries execute against Supabase PostgreSQL or Local SQLite</div>
          </div>
          <StatusBadge
            status={data?.storageProvider === 'supabase' ? 'active' : 'draft'}
            label={data?.storageProvider === 'supabase' ? 'Supabase PostgreSQL' : 'Local SQLite (Supabase env unset)'}
          />
        </div>

        <div className="rounded-xl bg-[#F8FAFC] p-4 text-xs text-slate-700 space-y-1.5">
          <div className="font-bold text-slate-900">To connect live Supabase PostgreSQL & Auth:</div>
          <p>1. Apply migrations in <code>supabase/migrations/001_initial_schema.sql</code>, <code>002_rls_policies.sql</code>, and <code>003_rpc_functions.sql</code>.</p>
          <p>2. Set <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code>, and <code>SUPABASE_SERVICE_ROLE_KEY</code> in <code>.env</code>.</p>
          <p>3. Restart the API server — SchoolFlow will automatically switch to Supabase PostgreSQL.</p>
        </div>
      </div>
    </div>
  );
}
