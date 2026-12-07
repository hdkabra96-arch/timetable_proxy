import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { UserX } from 'lucide-react';
import type { Period, ProxyAssignment, SchoolClass, Section, Subject, Teacher } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { ProxyAllocationBoard } from '../../components/proxy/ProxyAllocationBoard';

export function MarkAbsentPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const { data: teachers = [] } = useQuery({ queryKey: ['teachers'], queryFn: () => apiRequest<Teacher[]>('/teachers') });
  const { data: periods = [] } = useQuery({ queryKey: ['periods'], queryFn: () => apiRequest<Period[]>('/structure/periods') });
  const { data: subjects = [] } = useQuery({ queryKey: ['subjects'], queryFn: () => apiRequest<Subject[]>('/curriculum/subjects') });
  const { data: classes = [] } = useQuery({ queryKey: ['classes'], queryFn: () => apiRequest<SchoolClass[]>('/structure/classes') });
  const { data: sections = [] } = useQuery({ queryKey: ['sections'], queryFn: () => apiRequest<Section[]>('/structure/sections') });

  const [teacherId, setTeacherId] = useState('');
  const [absenceDate, setAbsenceDate] = useState(new Date().toISOString().slice(0, 10));
  const [absenceType, setAbsenceType] = useState<'full_day' | 'partial_day' | 'emergency'>('full_day');
  const [selectedPeriods, setSelectedPeriods] = useState<number[]>([]);
  const [reason, setReason] = useState('');
  const [createdAssignments, setCreatedAssignments] = useState<ProxyAssignment[] | null>(null);

  useEffect(() => {
    if (!teacherId && teachers.length > 0) setTeacherId(teachers[0].id);
  }, [teachers, teacherId]);

  const uniquePeriods = Array.from(
    new Map(periods.filter((p) => p.is_active && p.session_type === 'teaching').map((p) => [p.period_number, p])).values(),
  ).sort((a, b) => a.period_number - b.period_number);

  const submitMut = useMutation({
    mutationFn: () =>
      apiRequest<{ assignments: ProxyAssignment[] }>('/proxies/absences', {
        method: 'POST',
        body: JSON.stringify({
          teacher_id: teacherId,
          absence_date: absenceDate,
          absence_type: absenceType,
          affected_periods: absenceType === 'full_day' ? [] : selectedPeriods,
          reason,
        }),
      }),
    onSuccess: (res) => {
      setCreatedAssignments(res.assignments);
      void qc.invalidateQueries({ queryKey: ['proxy-dashboard'] });
      void qc.invalidateQueries({ queryKey: ['proxy-assignments'] });
      pushToast({
        title: 'Absence recorded & proxy recommendations generated',
        message: `${res.assignments.length} affected period(s) evaluated.`,
        type: 'success',
      });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-red-50 p-2.5 text-red-600">
          <UserX className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Mark Teacher Absent</h1>
          <p className="text-sm text-slate-500">Automatically retrieves affected classes and computes conflict-free global proxy recommendations</p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitMut.mutate();
        }}
        className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-3"
      >
        <div>
          <label htmlFor="abs-teacher" className="block text-sm font-medium text-slate-700">Teacher *</label>
          <select id="abs-teacher" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
            {teachers.filter((t) => t.is_active).map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name} ({t.employee_id})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="abs-date" className="block text-sm font-medium text-slate-700">Absence Date *</label>
          <input id="abs-date" type="date" required value={absenceDate} onChange={(e) => setAbsenceDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="abs-type" className="block text-sm font-medium text-slate-700">Absence Type</label>
          <select id="abs-type" value={absenceType} onChange={(e) => setAbsenceType(e.target.value as typeof absenceType)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
            <option value="full_day">Full Day</option>
            <option value="partial_day">Partial Day (Specific Periods)</option>
            <option value="emergency">Emergency Last-Minute</option>
          </select>
        </div>

        {absenceType !== 'full_day' && (
          <div className="sm:col-span-3">
            <span className="block text-sm font-medium text-slate-700 mb-2">Affected Periods</span>
            <div className="flex flex-wrap gap-2">
              {uniquePeriods.map((p) => {
                const checked = selectedPeriods.includes(p.period_number);
                return (
                  <label key={p.period_number} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${checked ? 'border-blue-500 bg-[#EFF6FF] text-[#2563EB]' : 'border-slate-200 text-slate-600'}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedPeriods((prev) =>
                          checked ? prev.filter((x) => x !== p.period_number) : [...prev, p.period_number],
                        )
                      }
                    />
                    {p.name} ({p.start_time})
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="sm:col-span-3">
          <label htmlFor="abs-reason" className="block text-sm font-medium text-slate-700">Reason (Optional)</label>
          <input id="abs-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Medical leave, Official training" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        </div>

        <div className="sm:col-span-3 flex items-center justify-end gap-3 pt-2">
          <button type="button" onClick={() => navigate('/proxy/dashboard')} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium">
            View Proxy Dashboard
          </button>
          <button type="submit" disabled={!teacherId || submitMut.isPending} className="rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50">
            {submitMut.isPending ? 'Evaluating...' : 'Record Absence & Recommend Proxies'}
          </button>
        </div>
      </form>

      {createdAssignments && (
        <div className="space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            Affected Periods & Global Proxy Recommendations for {absenceDate}
          </h2>
          <ProxyAllocationBoard
            assignments={createdAssignments}
            teachers={teachers}
            subjects={subjects}
            classes={classes}
            sections={sections}
            periods={periods}
          />
        </div>
      )}
    </div>
  );
}
