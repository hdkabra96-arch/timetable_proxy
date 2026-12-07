import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  CreditCard,
  Crown,
  Edit2,
  ExternalLink,
  Layers,
  Plus,
  ShieldAlert,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';
import type { AuditLog, School, SchoolSubscription, SubscriptionPayment, SubscriptionPlan, User } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../../components/ui/ToastProvider';
import { DataTable } from '../../components/ui/DataTable';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { StatusBadge } from '../../components/ui/StatusBadge';

interface EnrichedSchool extends School {
  subscription: SchoolSubscription | null;
  userCount: number;
  teacherCount: number;
  totalPaid: number;
}

export function SuperAdminOverviewPage() {
  const { data } = useQuery({
    queryKey: ['sa-overview'],
    queryFn: () =>
      apiRequest<{
        totals: {
          totalSchools: number;
          activeSchools: number;
          trialSchools: number;
          paidActiveSchools: number;
          expiredOrSuspendedSchools: number;
          totalUsers: number;
          totalPrincipals: number;
          totalPlans: number;
          totalRevenue: number;
        };
        recentActivity: Array<AuditLog & { school_name?: string; user_name?: string; user_role?: string }>;
      }>('/super-admin/overview'),
  });

  const t = data?.totals;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
          <Crown className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Platform Super Admin Console</h1>
          <p className="text-sm text-slate-500">Global multi-school governance, 7-day trials, subscriptions, and Principal activity monitoring</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {[
          { label: 'Total Schools', val: t?.totalSchools ?? 0, icon: Building2, cls: 'text-blue-600 bg-blue-50' },
          { label: '7-Day Trials', val: t?.trialSchools ?? 0, icon: Activity, cls: 'text-amber-600 bg-amber-50' },
          { label: 'Paid Subscriptions', val: t?.paidActiveSchools ?? 0, icon: CreditCard, cls: 'text-emerald-600 bg-emerald-50' },
          { label: 'Expired / Suspended', val: t?.expiredOrSuspendedSchools ?? 0, icon: ShieldAlert, cls: 'text-red-600 bg-red-50' },
          { label: 'Total Principals', val: t?.totalPrincipals ?? 0, icon: Users, cls: 'text-indigo-600 bg-indigo-50' },
          { label: 'Total Platform Users', val: t?.totalUsers ?? 0, icon: UserCog, cls: 'text-sky-600 bg-sky-50' },
          { label: 'Active Plans', val: t?.totalPlans ?? 0, icon: Layers, cls: 'text-purple-600 bg-purple-50' },
          { label: 'Total Revenue (INR)', val: `₹${(t?.totalRevenue ?? 0).toLocaleString()}`, icon: CreditCard, cls: 'text-emerald-600 bg-emerald-50' },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{k.label}</span>
                <div className={`rounded-xl p-2 ${k.cls}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-2.5 text-2xl font-bold text-slate-900">{k.val}</div>
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">Latest Cross-School Principal & Admin Activity</h2>
        <div className="space-y-2">
          {(data?.recentActivity ?? []).slice(0, 15).map((log) => (
            <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
              <div>
                <span className="rounded bg-[#EFF6FF] px-2 py-0.5 font-semibold text-[#2563EB]">{log.school_name ?? 'School'}</span>
                <span className="ml-2 font-semibold text-slate-900">{log.action}</span>
                <span className="ml-2 text-slate-600">— {log.summary}</span>
              </div>
              <div className="text-[11px] text-slate-500">
                {log.user_name ?? 'System'} ({log.user_role ?? 'admin'}) • {new Date(log.created_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SuperAdminSchoolsPage() {
  const { impersonateSchool } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: schools = [] } = useQuery({
    queryKey: ['sa-schools'],
    queryFn: () => apiRequest<EnrichedSchool[]>('/super-admin/schools'),
  });
  const { data: plans = [] } = useQuery({
    queryKey: ['sa-plans'],
    queryFn: () => apiRequest<SubscriptionPlan[]>('/super-admin/plans'),
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    school_name: '',
    school_code: '',
    city: '',
    principal_name: '',
    email: '',
    password: '',
  });

  const [subTarget, setSubTarget] = useState<EnrichedSchool | null>(null);
  const [subForm, setSubForm] = useState({
    plan_id: '',
    billing_cycle: 'monthly' as 'trial' | 'monthly' | 'annual',
    status: 'active' as 'trial' | 'active' | 'expired' | 'suspended',
    duration_days: 30,
    notes: '',
    record_payment: true,
    payment_amount: 1999,
    payment_method: 'bank_transfer',
    reference_no: '',
  });

  const createSchoolMut = useMutation({
    mutationFn: () => apiRequest('/super-admin/schools', { method: 'POST', body: JSON.stringify(createForm) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sa-schools'] });
      void qc.invalidateQueries({ queryKey: ['sa-overview'] });
      setCreateOpen(false);
      pushToast({ title: 'School provisioned with 7-day trial', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const updateSubMut = useMutation({
    mutationFn: () =>
      apiRequest(`/super-admin/schools/${subTarget!.id}/subscription`, {
        method: 'PUT',
        body: JSON.stringify({
          plan_id: subForm.plan_id || null,
          billing_cycle: subForm.billing_cycle,
          status: subForm.status,
          duration_days: subForm.duration_days,
          notes: subForm.notes,
          record_payment: subForm.record_payment
            ? {
                amount: subForm.payment_amount,
                currency: 'INR',
                payment_method: subForm.payment_method,
                reference_no: subForm.reference_no,
                notes: subForm.notes,
              }
            : undefined,
        }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sa-schools'] });
      void qc.invalidateQueries({ queryKey: ['sa-overview'] });
      setSubTarget(null);
      pushToast({ title: 'School subscription updated', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const toggleActiveMut = useMutation({
    mutationFn: (s: EnrichedSchool) =>
      apiRequest(`/super-admin/schools/${s.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !s.is_active }) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sa-schools'] });
      pushToast({ title: 'School status updated', type: 'info' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Schools & Subscription Control</h1>
            <p className="text-sm text-slate-500">Manage 7-day trials, monthly/annual subscriptions, school access, and workspace control</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> Provision New School
        </button>
      </div>

      <DataTable
        caption="All Schools"
        data={schools}
        keyExtractor={(s) => s.id}
        searchableText={(s) => `${s.name} ${s.code} ${s.principal_name} ${s.city}`}
        columns={[
          {
            key: 'school',
            header: 'School',
            render: (s) => (
              <div>
                <div className="font-bold text-slate-900">{s.name}</div>
                <div className="text-xs text-slate-500">
                  Code: <span className="font-mono">{s.code}</span> • Principal: {s.principal_name}
                </div>
              </div>
            ),
          },
          {
            key: 'plan',
            header: 'Plan & Billing',
            render: (s) => (
              <div className="text-xs">
                <div className="font-semibold text-slate-800">{s.subscription?.plan_name ?? '7-Day Free Trial'}</div>
                <div className="capitalize text-slate-500">{s.subscription?.billing_cycle ?? 'trial'}</div>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Subscription',
            render: (s) => (
              <div className="space-y-1">
                <StatusBadge
                  status={
                    !s.is_active || s.subscription?.status === 'suspended'
                      ? 'failed'
                      : s.subscription?.status === 'expired'
                      ? 'manual_required'
                      : s.subscription?.status === 'trial'
                      ? 'pending'
                      : 'active'
                  }
                  label={!s.is_active ? 'Disabled' : (s.subscription?.status ?? 'trial').toUpperCase()}
                />
                {s.subscription?.current_period_end && (
                  <div className="text-[11px] text-slate-500">
                    Ends {new Date(s.subscription.current_period_end).toLocaleDateString()}
                  </div>
                )}
              </div>
            ),
          },
          { key: 'counts', header: 'Teachers / Users', render: (s) => `${s.teacherCount} / ${s.userCount}` },
          { key: 'rev', header: 'Paid', render: (s) => `₹${s.totalPaid.toLocaleString()}` },
          {
            key: 'actions',
            header: 'Super Admin Controls',
            render: (s) => (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const defaultPlan = plans.find((p) => p.billing_cycle === 'monthly');
                    setSubTarget(s);
                    setSubForm({
                      plan_id: defaultPlan?.id ?? '',
                      billing_cycle: s.subscription?.billing_cycle ?? 'monthly',
                      status: 'active',
                      duration_days: defaultPlan?.duration_days ?? 30,
                      notes: '',
                      record_payment: true,
                      payment_amount: defaultPlan?.price_amount ?? 1999,
                      payment_method: 'bank_transfer',
                      reference_no: '',
                    });
                  }}
                  className="rounded-lg bg-[#EFF6FF] px-2.5 py-1 text-xs font-semibold text-[#2563EB] hover:bg-blue-100"
                >
                  Subscription
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await impersonateSchool(s.id);
                    navigate('/');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <ExternalLink className="h-3 w-3" /> Control School
                </button>
                <button
                  type="button"
                  onClick={() => toggleActiveMut.mutate(s)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  {s.is_active ? 'Suspend' : 'Activate'}
                </button>
              </div>
            ),
          },
        ]}
      />

      {/* Provision School Modal */}
      <ModalDialog open={createOpen} onClose={() => setCreateOpen(false)} title="Provision New School (7-Day Trial)">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createSchoolMut.mutate();
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <label htmlFor="sa-sname" className="block text-sm font-medium text-slate-700">School Name *</label>
            <input id="sa-sname" required value={createForm.school_name} onChange={(e) => setCreateForm({ ...createForm, school_name: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="sa-scode" className="block text-sm font-medium text-slate-700">School Code *</label>
            <input id="sa-scode" required value={createForm.school_code} onChange={(e) => setCreateForm({ ...createForm, school_code: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="sa-scity" className="block text-sm font-medium text-slate-700">City</label>
            <input id="sa-scity" value={createForm.city} onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="sa-pname" className="block text-sm font-medium text-slate-700">Principal Name *</label>
            <input id="sa-pname" required value={createForm.principal_name} onChange={(e) => setCreateForm({ ...createForm, principal_name: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="sa-pemail" className="block text-sm font-medium text-slate-700">Principal Email *</label>
            <input id="sa-pemail" type="email" required value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="sa-ppw" className="block text-sm font-medium text-slate-700">Initial Password *</label>
            <input id="sa-ppw" type="password" minLength={6} required value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={createSchoolMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Create School</button>
          </div>
        </form>
      </ModalDialog>

      {/* Manage Subscription Modal */}
      <ModalDialog open={Boolean(subTarget)} onClose={() => setSubTarget(null)} title={`Subscription — ${subTarget?.name ?? ''}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateSubMut.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="sub-plan" className="block text-sm font-medium text-slate-700">Select Subscription Plan</label>
            <select
              id="sub-plan"
              value={subForm.plan_id}
              onChange={(e) => {
                const chosen = plans.find((p) => p.id === e.target.value);
                setSubForm({
                  ...subForm,
                  plan_id: e.target.value,
                  billing_cycle: chosen?.billing_cycle ?? subForm.billing_cycle,
                  duration_days: chosen?.duration_days ?? subForm.duration_days,
                  payment_amount: chosen?.price_amount ?? subForm.payment_amount,
                  status: chosen?.billing_cycle === 'trial' ? 'trial' : 'active',
                  record_payment: chosen ? chosen.price_amount > 0 : subForm.record_payment,
                });
              }}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Custom Cycle</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.billing_cycle}, {p.duration_days} days, ₹{p.price_amount})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="sub-cycle" className="block text-xs font-medium text-slate-700">Billing Cycle</label>
              <select
                id="sub-cycle"
                value={subForm.billing_cycle}
                onChange={(e) => {
                  const cyc = e.target.value as 'trial' | 'monthly' | 'annual';
                  setSubForm({
                    ...subForm,
                    billing_cycle: cyc,
                    duration_days: cyc === 'annual' ? 365 : cyc === 'monthly' ? 30 : 7,
                  });
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="trial">7-Day Trial</option>
                <option value="monthly">Monthly</option>
                <option value="annual">Full-Year Annual</option>
              </select>
            </div>
            <div>
              <label htmlFor="sub-st" className="block text-xs font-medium text-slate-700">Status</label>
              <select id="sub-st" value={subForm.status} onChange={(e) => setSubForm({ ...subForm, status: e.target.value as typeof subForm.status })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                <option value="trial">Trial</option>
                <option value="active">Active (Paid)</option>
                <option value="expired">Expired</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <div>
              <label htmlFor="sub-days" className="block text-xs font-medium text-slate-700">Valid Days</label>
              <input id="sub-days" type="number" min={1} max={3650} value={subForm.duration_days} onChange={(e) => setSubForm({ ...subForm, duration_days: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <input type="checkbox" checked={subForm.record_payment} onChange={(e) => setSubForm({ ...subForm, record_payment: e.target.checked })} />
              Record Payment Transaction
            </label>
            {subForm.record_payment && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="pay-amt" className="block text-xs text-slate-600">Amount (INR)</label>
                  <input id="pay-amt" type="number" min={0} value={subForm.payment_amount} onChange={(e) => setSubForm({ ...subForm, payment_amount: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="pay-m" className="block text-xs text-slate-600">Method</label>
                  <select id="pay-m" value={subForm.payment_method} onChange={(e) => setSubForm({ ...subForm, payment_method: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm">
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                    <option value="invoice">Invoice / Cheque</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="pay-ref" className="block text-xs text-slate-600">Reference #</label>
                  <input id="pay-ref" value={subForm.reference_no} onChange={(e) => setSubForm({ ...subForm, reference_no: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm" />
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="sub-notes" className="block text-sm font-medium text-slate-700">Internal Admin Notes</label>
            <input id="sub-notes" value={subForm.notes} onChange={(e) => setSubForm({ ...subForm, notes: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSubTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={updateSubMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Apply Subscription</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export function SuperAdminPlansPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    code: '',
    name: '',
    billing_cycle: 'monthly' as 'trial' | 'monthly' | 'annual',
    duration_days: 30,
    price_amount: 1999,
    currency: 'INR',
    max_teachers: 300,
    max_classes: 150,
    description: '',
    is_active: true,
  });

  const { data: plans = [] } = useQuery({
    queryKey: ['sa-plans'],
    queryFn: () => apiRequest<SubscriptionPlan[]>('/super-admin/plans'),
  });

  const saveMut = useMutation({
    mutationFn: () => apiRequest('/super-admin/plans', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sa-plans'] });
      setOpen(false);
      pushToast({ title: 'Subscription plan saved', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/super-admin/plans/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sa-plans'] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <CreditCard className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Subscription Plans (Monthly, Annual & Trials)</h1>
            <p className="text-sm text-slate-500">Hidden from schools — managed solely by the Platform Super Admin</p>
          </div>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">
          <Plus className="h-4 w-4" /> Add / Update Plan
        </button>
      </div>

      <DataTable
        caption="Platform Subscription Plans"
        data={plans}
        keyExtractor={(p) => p.id}
        columns={[
          { key: 'name', header: 'Plan Name', render: (p) => <span className="font-bold text-slate-900">{p.name}</span> },
          { key: 'code', header: 'Code', render: (p) => <span className="font-mono text-xs">{p.code}</span> },
          { key: 'cycle', header: 'Billing Cycle', render: (p) => <span className="capitalize font-semibold text-[#2563EB]">{p.billing_cycle}</span> },
          { key: 'dur', header: 'Duration', render: (p) => `${p.duration_days} days` },
          { key: 'price', header: 'Price', render: (p) => `${p.currency} ${Number(p.price_amount).toLocaleString()}` },
          {
            key: 'act',
            header: 'Action',
            render: (p) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={`Edit ${p.name}`}
                  onClick={() => {
                    setForm({
                      code: p.code,
                      name: p.name,
                      billing_cycle: p.billing_cycle,
                      duration_days: p.duration_days,
                      price_amount: Number(p.price_amount),
                      currency: p.currency,
                      max_teachers: p.max_teachers,
                      max_classes: p.max_classes,
                      description: p.description,
                      is_active: p.is_active,
                    });
                    setOpen(true);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
                <button type="button" aria-label={`Delete ${p.name}`} onClick={() => delMut.mutate(p.id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]}
      />

      <ModalDialog open={open} onClose={() => setOpen(false)} title="Create / Update Subscription Plan">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="pl-code" className="block text-sm font-medium text-slate-700">Plan Code *</label>
            <input id="pl-code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g. annual_enterprise" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="pl-name" className="block text-sm font-medium text-slate-700">Plan Name *</label>
            <input id="pl-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Full-Year Enterprise" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="pl-cyc" className="block text-sm font-medium text-slate-700">Billing Cycle</label>
            <select id="pl-cyc" value={form.billing_cycle} onChange={(e) => setForm({ ...form, billing_cycle: e.target.value as typeof form.billing_cycle })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="trial">Trial (7 Days)</option>
              <option value="monthly">Monthly</option>
              <option value="annual">Full-Year Annual</option>
            </select>
          </div>
          <div>
            <label htmlFor="pl-dur" className="block text-sm font-medium text-slate-700">Duration (Days)</label>
            <input id="pl-dur" type="number" min={1} value={form.duration_days} onChange={(e) => setForm({ ...form, duration_days: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="pl-price" className="block text-sm font-medium text-slate-700">Price Amount</label>
            <input id="pl-price" type="number" min={0} value={form.price_amount} onChange={(e) => setForm({ ...form, price_amount: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="pl-cur" className="block text-sm font-medium text-slate-700">Currency</label>
            <input id="pl-cur" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={saveMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Save Plan</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export function SuperAdminActivityPage() {
  const [schoolFilter, setSchoolFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const { data: schools = [] } = useQuery({
    queryKey: ['sa-schools'],
    queryFn: () => apiRequest<EnrichedSchool[]>('/super-admin/schools'),
  });

  const params = new URLSearchParams();
  if (schoolFilter) params.set('school_id', schoolFilter);
  if (roleFilter) params.set('role', roleFilter);
  const qs = params.toString() ? `?${params.toString()}` : '';

  const { data: logs = [] } = useQuery({
    queryKey: ['sa-activity', schoolFilter, roleFilter],
    queryFn: () =>
      apiRequest<Array<AuditLog & { school_name?: string; user_name?: string; user_role?: string }>>(
        `/super-admin/activity${qs}`,
      ),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Global Principal & School Activity Monitor</h1>
            <p className="text-sm text-slate-500">Audit every action performed by every school&apos;s Principal, Admin, and Staff across the platform</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Filter by school" value={schoolFilter} onChange={(e) => setSchoolFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
            <option value="">All Schools</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select aria-label="Filter by role" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
            <option value="">All Roles</option>
            <option value="principal">Principals Only</option>
            <option value="timetable_admin">Timetable Admins</option>
            <option value="teacher">Teachers</option>
            <option value="super_admin">Super Admin</option>
          </select>
        </div>
      </div>

      <DataTable
        caption="Global Activity Logs"
        data={logs}
        keyExtractor={(l) => l.id}
        searchableText={(l) => `${l.school_name ?? ''} ${l.user_name ?? ''} ${l.action} ${l.summary}`}
        columns={[
          { key: 'time', header: 'Timestamp', render: (l) => <span className="text-xs text-slate-500">{new Date(l.created_at).toLocaleString()}</span> },
          { key: 'sch', header: 'School', render: (l) => <span className="font-semibold text-slate-900">{l.school_name ?? l.school_id}</span> },
          {
            key: 'actor',
            header: 'Actor',
            render: (l) => (
              <div className="text-xs">
                <span className="font-semibold text-slate-800">{l.user_name ?? 'System'}</span>{' '}
                <span className="capitalize text-slate-500">({(l.user_role ?? '').replace('_', ' ')})</span>
              </div>
            ),
          },
          { key: 'act', header: 'Action', render: (l) => <span className="font-mono text-xs font-semibold text-[#2563EB]">{l.action}</span> },
          { key: 'sum', header: 'Activity Details', render: (l) => l.summary },
        ]}
        pageSize={25}
      />
    </div>
  );
}

export function SuperAdminUsersPaymentsPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const { data: users = [] } = useQuery({
    queryKey: ['sa-users'],
    queryFn: () => apiRequest<Array<User & { school_name?: string }>>('/super-admin/users'),
  });
  const { data: payments = [] } = useQuery({
    queryKey: ['sa-payments'],
    queryFn: () => apiRequest<SubscriptionPayment[]>('/super-admin/payments'),
  });
  const { data: schools = [] } = useQuery({
    queryKey: ['sa-schools'],
    queryFn: () => apiRequest<EnrichedSchool[]>('/super-admin/schools'),
  });

  const toggleUserMut = useMutation({
    mutationFn: (u: User) =>
      apiRequest(`/super-admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ school_id: u.school_id, is_active: !u.is_active }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sa-users'] });
      pushToast({ title: 'User status updated', type: 'info' });
    },
  });

  const unlockUserMut = useMutation({
    mutationFn: (u: User) =>
      apiRequest(`/super-admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ school_id: u.school_id, unlock: true }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sa-users'] });
      pushToast({ title: 'User account unlocked', type: 'success' });
    },
  });

  const schoolMap = new Map(schools.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Global Users & Payments</h1>
        <DataTable
          caption="All Users Across Schools"
          data={users}
          keyExtractor={(u) => u.id}
          searchableText={(u) => `${u.full_name} ${u.email} ${u.school_name ?? ''} ${u.role_code}`}
          columns={[
            { key: 'name', header: 'User', render: (u) => <span className="font-semibold text-slate-900">{u.full_name}</span> },
            { key: 'email', header: 'Email', render: (u) => u.email },
            { key: 'sch', header: 'School', render: (u) => u.school_name ?? 'Platform' },
            { key: 'role', header: 'Role', render: (u) => <span className="capitalize font-medium text-[#2563EB]">{u.role_code.replace('_', ' ')}</span> },
            {
              key: 'st',
              header: 'Status',
              render: (u) => {
                const isLocked = Boolean(u.locked_until && Date.parse(u.locked_until) > Date.now());
                return (
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={u.is_active ? 'active' : 'inactive'} />
                    {isLocked && <StatusBadge status="failed" label="Locked" />}
                  </div>
                );
              },
            },
            {
              key: 'act',
              header: 'Action',
              render: (u) => {
                const isLocked = Boolean(u.locked_until && Date.parse(u.locked_until) > Date.now());
                return u.role_code !== 'super_admin' && u.school_id ? (
                  <div className="flex items-center gap-1.5">
                    {isLocked && (
                      <button type="button" onClick={() => unlockUserMut.mutate(u)} className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-200">
                        Unlock
                      </button>
                    )}
                    <button type="button" onClick={() => toggleUserMut.mutate(u)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      {u.is_active ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                ) : null;
              },
            },
          ]}
        />
      </div>

      <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">Subscription Payment Ledger</h2>
        <DataTable
          caption="Subscription Payments"
          data={payments}
          keyExtractor={(p) => p.id}
          columns={[
            { key: 'date', header: 'Paid At', render: (p) => new Date(p.paid_at).toLocaleString() },
            { key: 'sch', header: 'School', render: (p) => schoolMap.get(p.school_id) ?? p.school_id },
            { key: 'amt', header: 'Amount', render: (p) => `${p.currency} ${Number(p.amount).toLocaleString()}` },
            { key: 'm', header: 'Method', render: (p) => <span className="capitalize">{p.payment_method.replace('_', ' ')}</span> },
            { key: 'ref', header: 'Reference #', render: (p) => p.reference_no || '-' },
            { key: 'st', header: 'Status', render: (p) => <StatusBadge status={p.status === 'paid' ? 'active' : 'pending'} label={p.status} /> },
          ]}
        />
      </div>
    </div>
  );
}
