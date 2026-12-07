import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, SkipForward, Sparkles, UserCheck } from 'lucide-react';
import type { Period, ProxyAssignment, SchoolClass, Section, Subject, Teacher } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../ui/ToastProvider';
import { StatusBadge } from '../ui/StatusBadge';
import { ModalDialog } from '../ui/ModalDialog';

interface ProxyAllocationBoardProps {
  assignments: ProxyAssignment[];
  teachers: Teacher[];
  subjects: Subject[];
  classes: SchoolClass[];
  sections: Section[];
  periods: Period[];
  invalidateKeys?: string[][];
}

export function ProxyAllocationBoard({
  assignments,
  teachers,
  subjects,
  classes,
  sections,
  periods,
  invalidateKeys = [['proxy-dashboard'], ['proxy-assignments']],
}: ProxyAllocationBoardProps) {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [manualModal, setManualModal] = useState<ProxyAssignment | null>(null);
  const [manualTeacherId, setManualTeacherId] = useState('');
  const [manualNotes, setManualNotes] = useState('');

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const subMap = new Map(subjects.map((s) => [s.id, s]));
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const secMap = new Map(sections.map((s) => [s.id, s]));
  const periodMap = new Map(periods.map((p) => [p.period_number, p]));

  const refreshAll = async () => {
    for (const k of invalidateKeys) {
      await qc.invalidateQueries({ queryKey: k });
    }
    await qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const assignMut = useMutation({
    mutationFn: (payload: { id: string; proxy_teacher_id: string; is_manual_override: boolean; notes?: string }) =>
      apiRequest(`/proxies/assignments/${payload.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          proxy_teacher_id: payload.proxy_teacher_id,
          is_manual_override: payload.is_manual_override,
          notes: payload.notes ?? '',
        }),
      }),
    onSuccess: async () => {
      setManualModal(null);
      await refreshAll();
      pushToast({ title: 'Proxy approved & teacher notified', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Cannot assign proxy', message: err.message, type: 'error' }),
  });

  const skipMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/proxies/assignments/${id}/skip`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: async () => {
      await refreshAll();
      pushToast({ title: 'Marked for manual review later', type: 'info' });
    },
  });

  if (assignments.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        No proxy assignments match your current selection.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {assignments.map((pa) => {
        const cls = classMap.get(pa.class_id);
        const sec = secMap.get(pa.section_id);
        const sub = subMap.get(pa.subject_id);
        const origTeacher = teacherMap.get(pa.original_teacher_id);
        const assignedTeacher = pa.proxy_teacher_id ? teacherMap.get(pa.proxy_teacher_id) : undefined;
        const periodInfo = periodMap.get(pa.period_number);
        const candidates = pa.candidates ?? [];
        const bestCandidate = candidates[0];

        return (
          <div key={pa.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-[#EFF6FF] px-2.5 py-1 text-xs font-bold text-[#2563EB]">
                    Period {pa.period_number} {periodInfo ? `(${periodInfo.start_time}–${periodInfo.end_time})` : ''}
                  </span>
                  <span className="text-sm font-bold text-slate-900">
                    {cls?.name} {sec?.name} — {sub?.name}
                  </span>
                  <StatusBadge status={pa.status} />
                  {pa.is_manual_override && (
                    <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-700">
                      Manual Override
                    </span>
                  )}
                </div>
                <div className="mt-1.5 text-xs text-slate-500">
                  Date: <span className="font-semibold text-slate-700">{pa.proxy_date}</span> • Absent Teacher:{' '}
                  <span className="font-semibold text-slate-700">{origTeacher?.full_name ?? 'Teacher'}</span>
                  {pa.recommendation_priority && (
                    <span> • Recommendation Priority #{pa.recommendation_priority}</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {pa.status === 'pending' && bestCandidate && (
                  <button
                    type="button"
                    disabled={assignMut.isPending}
                    onClick={() =>
                      assignMut.mutate({
                        id: pa.id,
                        proxy_teacher_id: pa.proxy_teacher_id || bestCandidate.candidate_teacher_id,
                        is_manual_override: false,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Approve & Assign ({assignedTeacher?.full_name ?? bestCandidate.teacher_name})
                  </button>
                )}
                {pa.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualModal(pa);
                      setManualTeacherId(pa.proxy_teacher_id ?? bestCandidate?.candidate_teacher_id ?? teachers[0]?.id ?? '');
                      setManualNotes(pa.notes ?? '');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> Select / Manual Override
                  </button>
                )}
                {pa.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => skipMut.mutate(pa.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-500 hover:bg-slate-50"
                  >
                    <SkipForward className="h-3.5 w-3.5" /> Skip
                  </button>
                )}
              </div>
            </div>

            {pa.status === 'manual_required' && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                MANUAL ALLOCATION REQUIRED — {pa.recommendation_reason}
              </div>
            )}

            {pa.status === 'assigned' && assignedTeacher && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                Assigned to <strong>{assignedTeacher.full_name}</strong> ({assignedTeacher.designation}) • {pa.recommendation_reason}
              </div>
            )}

            {candidates.length > 0 && pa.status !== 'cancelled' && (
              <div className="mt-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" /> Recommended Candidates ({candidates.length})
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
                  {candidates.slice(0, 6).map((c) => {
                    const isBest = c.rank_order === 1;
                    return (
                      <div
                        key={c.candidate_teacher_id}
                        className={`flex flex-col justify-between rounded-xl border p-3 text-xs ${
                          isBest ? 'border-blue-300 bg-[#EFF6FF]/60' : 'border-slate-200 bg-[#F8FAFC]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              #{c.rank_order} {c.teacher_name}
                            </span>
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB] border border-blue-100">
                              Tier {c.priority_tier}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-600">{c.category_name}</div>
                          <div className="mt-1 text-[11px] text-slate-500">{c.reason}</div>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between border-t border-slate-200/70 pt-2">
                          <span className="text-[10px] font-medium text-slate-500">
                            {c.is_qualified_for_subject ? 'Subject Qualified' : 'Fallback'}
                          </span>
                          <button
                            type="button"
                            disabled={assignMut.isPending}
                            onClick={() =>
                              assignMut.mutate({
                                id: pa.id,
                                proxy_teacher_id: c.candidate_teacher_id,
                                is_manual_override: false,
                              })
                            }
                            className="rounded-lg bg-[#2563EB] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                          >
                            Assign
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}

      <ModalDialog open={Boolean(manualModal)} onClose={() => setManualModal(null)} title="Manual Proxy Assignment / Override">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualModal) return;
            assignMut.mutate({
              id: manualModal.id,
              proxy_teacher_id: manualTeacherId,
              is_manual_override: true,
              notes: manualNotes,
            });
          }}
          className="space-y-4"
        >
          <p className="text-xs text-slate-500">
            Select any active teacher to assign as proxy. Backend validations will still block absent or double-booked teachers.
          </p>
          <div>
            <label htmlFor="mp-teacher" className="block text-sm font-medium text-slate-700">Proxy Teacher *</label>
            <select
              id="mp-teacher"
              value={manualTeacherId}
              onChange={(e) => setManualTeacherId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              {teachers
                .filter((t) => t.is_active && t.id !== manualModal?.original_teacher_id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name} ({t.employee_id}) — {t.designation}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="mp-notes" className="block text-sm font-medium text-slate-700">Override / Assignment Notes</label>
            <input
              id="mp-notes"
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Optional reason for manual assignment"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setManualModal(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">
              Cancel
            </button>
            <button type="submit" disabled={assignMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">
              Confirm Assignment
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
