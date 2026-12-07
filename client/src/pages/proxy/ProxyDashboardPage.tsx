import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Activity, RefreshCw, UserX, XCircle } from 'lucide-react';
import type { Period, ProxyAssignment, SchoolClass, Section, Subject, Teacher, TeacherAbsence } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { ProxyAllocationBoard } from '../../components/proxy/ProxyAllocationBoard';

interface ProxyDashboardResponse {
  date: string;
  dayOfWeek: number;
  metrics: {
    totalAbsentTeachers: number;
    totalAffectedPeriods: number;
    assignedCount: number;
    pendingApprovalsCount: number;
    manualRequiredCount: number;
    availableTeachersCount: number;
  };
  absences: TeacherAbsence[];
  assignments: ProxyAssignment[];
  maxProxyWorkloadTeachers: Array<{ teacher_id: string; teacher_name: string; proxy_count: number; regular_periods: number }>;
}

export function ProxyDashboardPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [statusFilter, setStatusFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [teacherFilter, setTeacherFilter] = useState('all');

  const { data: dash } = useQuery({
    queryKey: ['proxy-dashboard', date],
    queryFn: () => apiRequest<ProxyDashboardResponse>(`/proxies/dashboard?date=${date}`),
  });
  const { data: teachers = [] } = useQuery({ queryKey: ['teachers'], queryFn: () => apiRequest<Teacher[]>('/teachers') });
  const { data: subjects = [] } = useQuery({ queryKey: ['subjects'], queryFn: () => apiRequest<Subject[]>('/curriculum/subjects') });
  const { data: classes = [] } = useQuery({ queryKey: ['classes'], queryFn: () => apiRequest<SchoolClass[]>('/structure/classes') });
  const { data: sections = [] } = useQuery({ queryKey: ['sections'], queryFn: () => apiRequest<Section[]>('/structure/sections') });
  const { data: periods = [] } = useQuery({ queryKey: ['periods'], queryFn: () => apiRequest<Period[]>('/structure/periods') });

  const recomputeMut = useMutation({
    mutationFn: () => apiRequest('/proxies/recompute', { method: 'POST', body: JSON.stringify({ date }) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['proxy-dashboard', date] });
      pushToast({ title: 'Global proxy plan recomputed', type: 'success' });
    },
  });

  const cancelAbsenceMut = useMutation({
    mutationFn: (absenceId: string) => apiRequest(`/proxies/absences/${absenceId}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['proxy-dashboard', date] });
      pushToast({ title: 'Absence cancelled & proxies updated', type: 'info' });
    },
  });

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const filteredAssignments = (dash?.assignments ?? []).filter((a) => {
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (classFilter !== 'all' && a.class_id !== classFilter) return false;
    if (teacherFilter !== 'all' && a.original_teacher_id !== teacherFilter && a.proxy_teacher_id !== teacherFilter) return false;
    return true;
  });

  const m = dash?.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Proxy Management Dashboard</h1>
            <p className="text-sm text-slate-500">Global conflict-free coverage for absent teachers</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            aria-label="Select proxy date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium"
          />
          <button
            type="button"
            onClick={() => recomputeMut.mutate()}
            disabled={recomputeMut.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" /> Recompute All
          </button>
          <Link
            to="/proxy/mark-absent"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <UserX className="h-4 w-4" /> Mark Teacher Absent
          </Link>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Absent Teachers', val: m?.totalAbsentTeachers ?? 0, clr: 'text-red-600' },
          { label: 'Affected Periods', val: m?.totalAffectedPeriods ?? 0, clr: 'text-slate-900' },
          { label: 'Assigned', val: m?.assignedCount ?? 0, clr: 'text-emerald-600' },
          { label: 'Pending Approvals', val: m?.pendingApprovalsCount ?? 0, clr: 'text-amber-600' },
          { label: 'Manual Required', val: m?.manualRequiredCount ?? 0, clr: 'text-red-600' },
          { label: 'Available Teachers', val: m?.availableTeachersCount ?? 0, clr: 'text-[#2563EB]' },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-[11px] font-semibold uppercase text-slate-500">{kpi.label}</div>
            <div className={`mt-1.5 text-2xl font-bold ${kpi.clr}`}>{kpi.val}</div>
          </div>
        ))}
      </div>

      {/* Absent Teachers Today & Max Proxy Workload */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-2.5 text-sm font-bold text-slate-900">Absent Teachers on {date}</h2>
          {(dash?.absences ?? []).length === 0 ? (
            <p className="text-xs text-slate-500">No absences recorded for this date.</p>
          ) : (
            <div className="space-y-2">
              {dash!.absences.map((ab) => (
                <div key={ab.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-[#F8FAFC] px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{teacherMap.get(ab.teacher_id)?.full_name ?? ab.teacher_id}</span>
                    <span className="ml-2 text-slate-500">
                      ({ab.absence_type.replace('_', ' ')}
                      {ab.affected_periods.length > 0 ? `: P${ab.affected_periods.join(', P')}` : ''})
                    </span>
                    {ab.reason && <div className="text-[11px] text-slate-500">{ab.reason}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => cancelAbsenceMut.mutate(ab.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-red-50 hover:text-red-600"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Cancel Absence
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-2.5 text-sm font-bold text-slate-900">Teachers with Proxy Workload Today</h2>
          {(dash?.maxProxyWorkloadTeachers ?? []).length === 0 ? (
            <p className="text-xs text-slate-500">No proxy duties approved yet for {date}.</p>
          ) : (
            <div className="space-y-2">
              {dash!.maxProxyWorkloadTeachers.map((tw) => (
                <div key={tw.teacher_id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-[#F8FAFC] px-3 py-2 text-xs">
                  <span className="font-semibold text-slate-900">{tw.teacher_name}</span>
                  <span className="font-semibold text-[#2563EB]">
                    {tw.proxy_count} proxy + {tw.regular_periods} regular
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5">
        <select aria-label="Filter status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium">
          <option value="all">All Statuses</option>
          <option value="assigned">Assigned</option>
          <option value="pending">Pending</option>
          <option value="manual_required">Manual Required</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select aria-label="Filter class" value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium">
          <option value="all">All Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select aria-label="Filter teacher" value={teacherFilter} onChange={(e) => setTeacherFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium">
          <option value="all">All Teachers</option>
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>{t.full_name}</option>
          ))}
        </select>
      </div>

      <ProxyAllocationBoard
        assignments={filteredAssignments}
        teachers={teachers}
        subjects={subjects}
        classes={classes}
        sections={sections}
        periods={periods}
        invalidateKeys={[['proxy-dashboard', date], ['proxy-assignments']]}
      />
    </div>
  );
}
