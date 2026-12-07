import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarCheck, Lock, Mail, Building2, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../../components/ui/ToastProvider';

export function LoginPage() {
  const { login } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const signedIn = await login({ email, password, school_code: schoolCode || undefined });
      pushToast({ title: 'Welcome to SchoolFlow', type: 'success' });
      navigate(signedIn.role_code === 'super_admin' ? '/super-admin' : '/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F8FAFC] px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl lg:grid lg:grid-cols-12">
        {/* Left Brand Panel */}
        <div className="flex flex-col justify-between bg-[#2563EB] p-8 text-white lg:col-span-5">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
                <CalendarCheck className="h-6 w-6 text-white" />
              </div>
              <span className="text-xl font-bold tracking-tight">SchoolFlow</span>
            </div>
            <h1 className="mt-8 text-2xl font-bold leading-snug">
              Intelligent School Timetable & Proxy Management
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-blue-100">
              Configure your school structure dynamically, generate clash-free timetables, and manage multi-teacher absences with smart proxy allocation.
            </p>
          </div>

          <div className="mt-8 rounded-2xl bg-white/10 p-4 backdrop-blur-sm">
            <div className="text-xs font-semibold uppercase tracking-wider text-blue-100">Multi-Tenant School ERP</div>
            <p className="mt-2 text-xs leading-relaxed text-blue-100">
              New schools can register directly to start a 7-day free trial with full timetable generation and proxy management.
            </p>
          </div>
        </div>

        {/* Right Sign-in Form */}
        <div className="p-8 sm:p-10 lg:col-span-7">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">Sign in to your school portal</h2>
            <p className="mt-1 text-sm text-slate-500">
              Multi-tenant SaaS workspace — your data is isolated to your school.
            </p>
          </div>

          {error && (
            <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="school-code" className="block text-sm font-medium text-slate-700">
                School Code <span className="text-xs text-slate-400">(optional if email is unique)</span>
              </label>
              <div className="relative mt-1">
                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="school-code"
                  name="school_code"
                  type="text"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={schoolCode}
                  onChange={(e) => setSchoolCode(e.target.value)}
                  placeholder="e.g. oakridge"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
                Email Address <span aria-hidden="true" className="text-red-500">*</span>
              </label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                Password <span aria-hidden="true" className="text-red-500">*</span>
              </label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-10 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
            Setting up a brand new school?{' '}
            <Link to="/register-school" className="font-semibold text-[#2563EB] hover:underline">
              Register New School
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
