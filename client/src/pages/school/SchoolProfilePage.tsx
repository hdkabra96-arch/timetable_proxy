import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Save } from 'lucide-react';
import type { School } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../../components/ui/ToastProvider';

export function SchoolProfilePage() {
  const { refreshMe } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const { data: school, isLoading } = useQuery({
    queryKey: ['school-profile'],
    queryFn: () => apiRequest<School>('/schools/profile'),
  });

  const [form, setForm] = useState({
    name: '',
    address: '',
    city: '',
    state: '',
    country: '',
    phone: '',
    email: '',
    website: '',
    principal_name: '',
    timezone: 'Asia/Kolkata',
  });

  useEffect(() => {
    if (school) {
      setForm({
        name: school.name ?? '',
        address: school.address ?? '',
        city: school.city ?? '',
        state: school.state ?? '',
        country: school.country ?? '',
        phone: school.phone ?? '',
        email: school.email ?? '',
        website: school.website ?? '',
        principal_name: school.principal_name ?? '',
        timezone: school.timezone ?? 'Asia/Kolkata',
      });
    }
  }, [school]);

  const mutation = useMutation({
    mutationFn: (payload: typeof form) =>
      apiRequest<School>('/schools/profile', { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['school-profile'] });
      await refreshMe();
      pushToast({ title: 'School profile saved', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Save failed', message: err.message, type: 'error' }),
  });

  if (isLoading) return <div className="p-6 text-sm text-slate-500">Loading school profile...</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
          <Building2 className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">School Profile</h1>
          <p className="text-sm text-slate-500">Manage institutional details and tenant identity ({school?.code})</p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate(form);
        }}
        className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-2"
      >
        <div className="sm:col-span-2">
          <label htmlFor="sp-name" className="block text-sm font-medium text-slate-700">School Name *</label>
          <input
            id="sp-name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sp-principal" className="block text-sm font-medium text-slate-700">Principal Name</label>
          <input
            id="sp-principal"
            value={form.principal_name}
            onChange={(e) => setForm({ ...form, principal_name: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sp-email" className="block text-sm font-medium text-slate-700">Official Email</label>
          <input
            id="sp-email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sp-phone" className="block text-sm font-medium text-slate-700">Phone</label>
          <input
            id="sp-phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sp-tz" className="block text-sm font-medium text-slate-700">Timezone</label>
          <input
            id="sp-tz"
            value={form.timezone}
            onChange={(e) => setForm({ ...form, timezone: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="sp-addr" className="block text-sm font-medium text-slate-700">Address</label>
          <input
            id="sp-addr"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sp-city" className="block text-sm font-medium text-slate-700">City</label>
          <input
            id="sp-city"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sp-state" className="block text-sm font-medium text-slate-700">State / Province</label>
          <input
            id="sp-state"
            value={form.state}
            onChange={(e) => setForm({ ...form, state: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sp-country" className="block text-sm font-medium text-slate-700">Country</label>
          <input
            id="sp-country"
            value={form.country}
            onChange={(e) => setForm({ ...form, country: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sp-web" className="block text-sm font-medium text-slate-700">Website</label>
          <input
            id="sp-web"
            value={form.website}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div className="sm:col-span-2 flex justify-end pt-2">
          <button
            type="submit"
            disabled={mutation.isPending}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {mutation.isPending ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
