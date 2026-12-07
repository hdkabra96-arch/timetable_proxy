import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, PencilRuler, Play, Send, Wand2 } from 'lucide-react';
import type { TimetableEntry, TimetableVersion } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function GenerateTimetablePage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [name, setName] = useState('');
  const [preserveFromId, setPreserveFromId] = useState('');
  const [latestResult, setLatestResult] = useState<{ version: TimetableVersion; entries: TimetableEntry[] } | null>(null);

  const { data: versions = [] } = useQuery({
    queryKey: ['timetable-versions'],
    queryFn: () => apiRequest<TimetableVersion[]>('/timetables/versions'),
  });

  const genMut = useMutation({
    mutationFn: () =>
      apiRequest<{ version: TimetableVersion; entries: TimetableEntry[] }>('/timetables/generate', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim() || undefined,
          preserve_locked_from_version_id: preserveFromId || undefined,
        }),
      }),
    onSuccess: (res) => {
      setLatestResult(res);
      void qc.invalidateQueries({ queryKey: ['timetable-versions'] });
      void qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      pushToast({
        title: `Timetable generated (${res.version.generation_summary.status})`,
        message: `${res.version.generation_summary.total_allocated_periods}/${res.version.generation_summary.total_required_periods} periods scheduled.`,
        type: res.version.generation_summary.status === 'failed' ? 'error' : 'success',
      });
    },
    onError: (err) => pushToast({ title: 'Generation failed', message: err.message, type: 'error' }),
  });

  const publishMut = useMutation({
    mutationFn: (versionId: string) => apiRequest(`/timetables/versions/${versionId}/publish`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['timetable-versions'] });
      void qc.invalidateQueries({ queryKey: ['published-timetable'] });
      pushToast({ title: 'Timetable published live', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Publish failed', message: err.message, type: 'error' }),
  });

  const summary = latestResult?.version.generation_summary;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-[#EFF6FF] p-3 text-[#2563EB]">
              <Wand2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Automatic Timetable Generator</h1>
              <p className="mt-0.5 text-sm text-slate-500">
                Constraint-satisfaction optimization across all classes, sections, teachers, labs, and availability rules.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={genMut.isPending}
            onClick={() => genMut.mutate()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-6 py-3 text-sm font-bold text-white shadow-md transition hover:bg-blue-700 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {genMut.isPending ? 'Generating Schedule...' : 'GENERATE COMPLETE SCHOOL TIMETABLE'}
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
          <div>
            <label htmlFor="gen-name" className="block text-xs font-semibold uppercase text-slate-500">
              Version Label (Optional)
            </label>
            <input
              id="gen-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Term 1 Optimized Schedule"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="gen-lock" className="block text-xs font-semibold uppercase text-slate-500">
              Regenerate Unlocked Portions From (Optional)
            </label>
            <select
              id="gen-lock"
              value={preserveFromId}
              onChange={(e) => setPreserveFromId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Fresh full generation (no locked seed)</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version_number} — {v.name} ({v.status})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {summary && latestResult && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Status</div>
              <div className="mt-2">
                <StatusBadge status={summary.status} />
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Allocated Periods</div>
              <div className="mt-1 text-2xl font-bold text-[#2563EB]">
                {summary.total_allocated_periods} / {summary.total_required_periods}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Unallocated</div>
              <div className={`mt-1 text-2xl font-bold ${summary.unallocated_periods > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                {summary.unallocated_periods}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Hard Violations</div>
              <div className={`mt-1 text-2xl font-bold ${summary.hard_constraint_violations > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                {summary.hard_constraint_violations}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-[#EFF6FF] p-4">
            <div className="text-sm font-medium text-slate-800">
              Saved as <span className="font-bold">v{latestResult.version.version_number}: {latestResult.version.name}</span> ({summary.duration_ms}ms)
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to={`/timetable/editor?versionId=${latestResult.version.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <PencilRuler className="h-4 w-4" /> Edit Manually
              </Link>
              <button
                type="button"
                disabled={publishMut.isPending}
                onClick={() => publishMut.mutate(latestResult.version.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Send className="h-4 w-4" /> Publish Timetable
              </button>
            </div>
          </div>

          {summary.conflicts.length > 0 && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 space-y-2">
              <div className="flex items-center gap-2 font-bold text-red-900">
                <AlertCircle className="h-5 w-5" />
                Conflicts & Diagnostics ({summary.conflicts.length})
              </div>
              <ul className="list-disc pl-5 text-sm text-red-800 space-y-1">
                {summary.conflicts.map((c, i) => (
                  <li key={i}>
                    {c.message} {c.suggestion && <span className="font-medium">— {c.suggestion}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {summary.conflicts.length === 0 && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
              <CheckCircle2 className="h-5 w-5" />
              Zero hard-constraint violations! Every teacher, class, room, and weekly requirement constraint is satisfied.
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">Teacher Workload Distribution</h2>
              <div className="space-y-2.5">
                {summary.teacher_workload.map((tw) => (
                  <div key={tw.teacher_id} className="text-xs">
                    <div className="flex justify-between font-medium text-slate-700">
                      <span>{tw.teacher_name}</span>
                      <span>
                        {tw.assigned_periods} / {tw.max_periods_per_week} ({tw.utilization_pct}%)
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-[#2563EB]" style={{ width: `${Math.min(100, tw.utilization_pct)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">Class & Section Coverage</h2>
              <div className="space-y-2">
                {summary.class_workload.map((cw) => (
                  <div key={cw.section_id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-[#F8FAFC] px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-800">{cw.label}</span>
                    <span className="text-slate-600">
                      {cw.allocated_periods} / {cw.required_periods} scheduled (slots: {cw.available_slots})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
