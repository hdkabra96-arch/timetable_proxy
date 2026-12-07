import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, CalendarCheck, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../../components/ui/ToastProvider';

export function OnboardingPage() {
  const { registerSchool } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    school_name: '',
    school_code: '',
    city: '',
    state: '',
    country: '',
    phone: '',
    principal_name: '',
    email: '',
    password: '',
    academic_year_name: 'Academic Session 1',
    academic_year_start: `${new Date().getFullYear()}-04-01`,
    academic_year_end: `${new Date().getFullYear() + 1}-03-31`,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedEmail = form.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid Principal Email address (for example: principal@wlis.edu or info@wlis.com).');
      return;
    }
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (form.academic_year_end <= form.academic_year_start) {
      setError('Session End Date must be after Session Start Date.');
      return;
    }
    setSubmitting(true);
    try {
      await registerSchool({
        ...form,
        school_name: form.school_name.trim(),
        school_code: form.school_code.trim().toLowerCase(),
        principal_name: form.principal_name.trim(),
        email: trimmedEmail,
        academic_year_name: form.academic_year_name.trim(),
      });
      pushToast({ title: 'School workspace created', message: 'You can now configure working days, classes, and teachers.', type: 'success' });
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-10">
      <div className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-8 shadow-xl">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB] text-white">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Register a New School</h1>
              <p className="text-xs text-slate-500">Create an isolated multi-tenant SchoolFlow workspace</p>
            </div>
          </div>
          <Link to="/login" className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
          </Link>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="reg-sname" className="block text-sm font-medium text-slate-700">School Name *</label>
            <input
              id="reg-sname"
              required
              value={form.school_name}
              onChange={(e) => setForm({ ...form, school_name: e.target.value })}
              placeholder="e.g. St. Xavier High School"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-scode" className="block text-sm font-medium text-slate-700">Unique School Code *</label>
            <input
              id="reg-scode"
              required
              value={form.school_code}
              onChange={(e) => setForm({ ...form, school_code: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })}
              placeholder="e.g. stxavier"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-city" className="block text-sm font-medium text-slate-700">City</label>
            <input
              id="reg-city"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-pname" className="block text-sm font-medium text-slate-700">Principal Full Name *</label>
            <input
              id="reg-pname"
              required
              value={form.principal_name}
              onChange={(e) => setForm({ ...form, principal_name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700">Principal Email *</label>
            <input
              id="reg-email"
              type="email"
              required
              placeholder="e.g. principal@wlis.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-pw" className="block text-sm font-medium text-slate-700">Password (min 6 chars) *</label>
            <div className="relative mt-1">
              <input
                id="reg-pw"
                type={showPassword ? 'text' : 'password'}
                minLength={6}
                required
                placeholder="Minimum 6 characters"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full rounded-xl border border-slate-200 py-2 pl-3 pr-16 text-sm focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{showPassword ? 'Hide' : 'Show'}</span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="reg-ay" className="block text-sm font-medium text-slate-700">Initial Academic Year *</label>
            <input
              id="reg-ay"
              required
              value={form.academic_year_name}
              onChange={(e) => setForm({ ...form, academic_year_name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-start" className="block text-sm font-medium text-slate-700">Session Start Date</label>
            <input
              id="reg-start"
              type="date"
              required
              value={form.academic_year_start}
              onChange={(e) => setForm({ ...form, academic_year_start: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-end" className="block text-sm font-medium text-slate-700">Session End Date</label>
            <input
              id="reg-end"
              type="date"
              required
              value={form.academic_year_end}
              onChange={(e) => setForm({ ...form, academic_year_end: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
            >
              <Building2 className="h-4 w-4" />
              {submitting ? 'Creating School Workspace...' : 'Create School & Launch Dashboard'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
