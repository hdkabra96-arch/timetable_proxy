import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Clock,
  ImagePlus,
  Layers,
  UserCheck,
  Users,
  UserX,
  Wand2,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { StatusBadge } from '../../components/ui/StatusBadge';

interface DashboardSummary {
  storageProvider: string;
  activeAcademicYear: { id: string; name: string } | null;
  counts: {
    activeTeachers: number;
    activeClasses: number;
    activeSections: number;
    activeSubjects: number;
    activeClassrooms: number;
    scheduledPeriods: number;
    absentToday: number;
    proxiesAssignedToday: number;
    proxiesPendingToday: number;
    proxiesManualToday: number;
    unreadNotifications: number;
  };
  publishedVersion: { id: string; name: string; version_number: number; status: string } | null;
}

export function DashboardPage() {
  const { user, school, subscriptionAccess } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-summary', today],
    queryFn: () => apiRequest<DashboardSummary>(`/schools/dashboard-summary?date=${today}`),
  });

  if (isLoading) {
    return <div className="p-8 text-sm text-slate-500">Loading school dashboard...</div>;
  }

  const c = data?.counts;
  const isTeacher = user?.role_code === 'teacher';

  const stats = [
    { label: 'Active Teachers', value: c?.activeTeachers ?? 0, icon: Users, color: 'text-blue-600 bg-blue-50', to: '/school/teachers' },
    { label: 'Classes & Sections', value: `${c?.activeClasses ?? 0} / ${c?.activeSections ?? 0}`, icon: Layers, color: 'text-indigo-600 bg-indigo-50', to: '/school/classes-sections' },
    { label: 'Active Subjects', value: c?.activeSubjects ?? 0, icon: BookOpen, color: 'text-sky-600 bg-sky-50', to: '/school/subjects' },
    { label: 'Scheduled Periods', value: c?.scheduledPeriods ?? 0, icon: CalendarCheck, color: 'text-emerald-600 bg-emerald-50', to: '/timetable/published' },
    { label: 'Absent Today', value: c?.absentToday ?? 0, icon: UserX, color: 'text-red-600 bg-red-50', to: '/proxy/dashboard' },
    { label: 'Proxies Assigned', value: c?.proxiesAssignedToday ?? 0, icon: UserCheck, color: 'text-emerald-600 bg-emerald-50', to: '/proxy/dashboard' },
    { label: 'Pending Approvals', value: c?.proxiesPendingToday ?? 0, icon: Clock, color: 'text-amber-600 bg-amber-50', to: '/proxy/pending' },
    { label: 'Manual Required', value: c?.proxiesManualToday ?? 0, icon: AlertTriangle, color: 'text-red-600 bg-red-50', to: '/proxy/manual' },
  ];

  return (
    <div className="space-y-6">
      {user?.role_code === 'principal' && subscriptionAccess?.status === 'trial' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-950 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <Clock className="h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <span className="font-bold">
                7-Day Free Trial Active — {subscriptionAccess.daysRemaining ?? 7} day(s) remaining
              </span>
              {subscriptionAccess.trialEndsAt && (
                <span className="ml-2 text-xs text-amber-800">
                  (Ends on {new Date(subscriptionAccess.trialEndsAt).toLocaleDateString()})
                </span>
              )}
              <div className="text-xs text-amber-800">
                You are currently on the free trial period. Purchase a Monthly or Full-Year plan before the trial ends to continue uninterrupted access.
              </div>
            </div>
          </div>
          <span className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900">
            Trial Period
          </span>
        </div>
      )}

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">{school?.name}</h1>
            {data?.publishedVersion && <StatusBadge status={data.publishedVersion.status} />}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Active Session: <span className="font-semibold text-slate-700">{data?.activeAcademicYear?.name ?? 'None'}</span> •{' '}
            Signed in as <span className="font-semibold text-slate-700">{user?.full_name}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {!isTeacher ? (
            <>
              <Link
                to="/timetable/generate"
                className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
              >
                <Wand2 className="h-4 w-4" />
                Generate Timetable
              </Link>
              <Link
                to="/timetable/import-image"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ImagePlus className="h-4 w-4 text-[#2563EB]" />
                Upload Teacher Timetable Image
              </Link>
              <Link
                to="/proxy/mark-absent"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[#EFF6FF] px-4 py-2 text-sm font-semibold text-[#2563EB] hover:bg-blue-100"
              >
                <UserX className="h-4 w-4" />
                Mark Absence & Proxy
              </Link>
            </>
          ) : (
            <Link
              to="/teacher/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <CalendarCheck className="h-4 w-4" />
              Open My Teacher Portal
            </Link>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Link
              key={s.label}
              to={isTeacher ? '/teacher/dashboard' : s.to}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-200 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{s.label}</span>
                <div className={`rounded-xl p-2 ${s.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 text-2xl font-bold text-slate-900">{s.value}</div>
            </Link>
          );
        })}
      </div>

      {/* Quick Workflow Cards */}
      {!isTeacher && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <CheckCircle2 className="h-4 w-4 text-[#2563EB]" />
              1. Dynamic School Setup
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              Customize working days, period bells, breaks, unlimited classes/sections, subjects, and weekly period matrices.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/config/working-days" className="rounded-lg bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#2563EB]">
                Working Days
              </Link>
              <Link to="/config/periods" className="rounded-lg bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#2563EB]">
                Periods
              </Link>
              <Link to="/config/subject-requirements" className="rounded-lg bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#2563EB]">
                Subject Matrix
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Wand2 className="h-4 w-4 text-[#2563EB]" />
              2. Constraint-Based Timetable
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              Automatically schedule every section with zero hard clashes, lock approved cells, edit manually, and publish versions.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/timetable/generate" className="rounded-lg bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#2563EB]">
                Auto Generator
              </Link>
              <Link to="/timetable/editor" className="rounded-lg bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#2563EB]">
                Manual Editor
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Activity className="h-4 w-4 text-[#2563EB]" />
              3. Intelligent Proxy Engine
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              Process single or multiple teacher absences together, rank candidates by school rules, and approve proxies atomically.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/proxy/dashboard" className="rounded-lg bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#2563EB]">
                Proxy Dashboard
              </Link>
              <Link to="/config/proxy-rules" className="rounded-lg bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#2563EB]">
                Proxy Rules
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
