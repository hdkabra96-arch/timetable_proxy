import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Save, Sliders } from 'lucide-react';
import type { SchoolClass, Section, Subject, SubjectRequirement } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';

interface ReqAuditRow {
  section_id: string;
  class_id: string;
  label: string;
  available_teaching_slots: number;
  total_required_periods: number;
  fits: boolean;
  delta: number;
}

export function SubjectRequirementsPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const { data: classes = [] } = useQuery({ queryKey: ['classes'], queryFn: () => apiRequest<SchoolClass[]>('/structure/classes') });
  const { data: sections = [] } = useQuery({ queryKey: ['sections'], queryFn: () => apiRequest<Section[]>('/structure/sections') });
  const { data: subjects = [] } = useQuery({ queryKey: ['subjects'], queryFn: () => apiRequest<Subject[]>('/curriculum/subjects') });
  const { data: reqData } = useQuery({
    queryKey: ['subject-requirements'],
    queryFn: () => apiRequest<{ requirements: SubjectRequirement[]; audit: ReqAuditRow[] }>('/curriculum/requirements'),
  });

  // Matrix key: `${classId}:${subjectId}` -> periods_per_week
  const [matrix, setMatrix] = useState<Record<string, { periods: number; double: boolean }>>({});

  useEffect(() => {
    if (!reqData) return;
    const next: Record<string, { periods: number; double: boolean }> = {};
    for (const r of reqData.requirements) {
      if (!r.section_id) {
        next[`${r.class_id}:${r.subject_id}`] = {
          periods: r.periods_per_week,
          double: r.requires_double_period,
        };
      }
    }
    setMatrix(next);
  }, [reqData]);

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = [];
      for (const cls of classes) {
        for (const sub of subjects) {
          const cell = matrix[`${cls.id}:${sub.id}`];
          if (cell !== undefined) {
            payload.push({
              class_id: cls.id,
              section_id: null,
              subject_id: sub.id,
              periods_per_week: cell.periods,
              requires_double_period: cell.double,
              double_periods_per_week: cell.double ? 1 : 0,
              requires_lab: sub.requires_lab,
              is_compulsory: sub.is_compulsory,
            });
          }
        }
      }
      return apiRequest('/curriculum/requirements', { method: 'PUT', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['subject-requirements'] });
      pushToast({ title: 'Subject requirements saved', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  const auditByClass = new Map<string, ReqAuditRow>();
  for (const a of reqData?.audit ?? []) {
    if (!auditByClass.has(a.class_id)) auditByClass.set(a.class_id, a);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Sliders className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Weekly Subject Requirements Matrix</h1>
            <p className="text-sm text-slate-500">Edit weekly periods per subject & class and verify weekly slot capacity</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => saveMut.mutate()}
          disabled={saveMut.isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
        >
          <Save className="h-4 w-4" /> {saveMut.isPending ? 'Saving...' : 'Save Requirements Matrix'}
        </button>
      </div>

      {/* Live Capacity Audit */}
      {(reqData?.audit ?? []).length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {reqData!.audit.map((a) => (
            <div
              key={a.section_id}
              className={`flex items-center justify-between rounded-xl border p-3.5 text-xs ${
                a.fits ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <div>
                <div className="font-bold">{a.label}</div>
                <div className="mt-0.5">
                  Required: {a.total_required_periods} / {a.available_teaching_slots} slots
                </div>
              </div>
              {a.fits ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <AlertTriangle className="h-5 w-5 text-red-600" />}
            </div>
          ))}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-[#EFF6FF] text-xs font-semibold uppercase text-slate-700">
            <tr>
              <th className="border-b border-slate-200 px-4 py-3">Subject</th>
              {classes.map((cls) => (
                <th key={cls.id} className="border-b border-slate-200 px-4 py-3 text-center">
                  {cls.name}
                  <div className="text-[10px] font-normal text-slate-500">
                    ({sections.filter((s) => s.class_id === cls.id).length} sections)
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {subjects.map((sub) => (
              <tr key={sub.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3 font-semibold text-slate-900">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: sub.color_hex }} />
                    <span>{sub.name}</span>
                    <span className="text-xs font-mono text-slate-400">({sub.code})</span>
                  </div>
                </td>
                {classes.map((cls) => {
                  const k = `${cls.id}:${sub.id}`;
                  const cell = matrix[k] ?? { periods: 0, double: false };
                  return (
                    <td key={cls.id} className="px-4 py-2.5 text-center">
                      <div className="inline-flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={30}
                          aria-label={`${sub.name} periods for ${cls.name}`}
                          value={cell.periods}
                          onChange={(e) =>
                            setMatrix((prev) => ({
                              ...prev,
                              [k]: { ...cell, periods: Math.max(0, Number(e.target.value)) },
                            }))
                          }
                          className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center text-sm font-semibold"
                        />
                        <label title="Requires double period block" className="flex items-center gap-1 text-[11px] text-slate-500">
                          <input
                            type="checkbox"
                            checked={cell.double}
                            onChange={(e) =>
                              setMatrix((prev) => ({
                                ...prev,
                                [k]: { ...cell, double: e.target.checked },
                              }))
                            }
                          />
                          2x
                        </label>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="bg-slate-50 font-bold text-slate-900">
              <td className="px-4 py-3">Total Weekly Periods</td>
              {classes.map((cls) => {
                const total = subjects.reduce((s, sub) => s + (matrix[`${cls.id}:${sub.id}`]?.periods ?? 0), 0);
                const avail = auditByClass.get(cls.id)?.available_teaching_slots;
                const over = avail !== undefined && total > avail;
                return (
                  <td key={cls.id} className={`px-4 py-3 text-center ${over ? 'text-red-600' : 'text-[#2563EB]'}`}>
                    {total} {avail !== undefined ? `/ ${avail}` : ''}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
