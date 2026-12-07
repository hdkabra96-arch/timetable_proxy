import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles, RefreshCw } from 'lucide-react';
import type { Period, ProxyAssignment, SchoolClass, Section, Subject, Teacher } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { ProxyAllocationBoard } from '../../components/proxy/ProxyAllocationBoard';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function ProxyListPage({
  mode,
}: {
  mode: 'auto' | 'pending' | 'manual' | 'history';
}) {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const statusQuery =
    mode === 'pending' ? '&status=pending' : mode === 'manual' ? '&status=manual_required' : '';
  const url = mode === 'history' ? '/proxies/assignments' : `/proxies/assignments?date=${date}${statusQuery}`;

  const { data: assignments = [] } = useQuery({
    queryKey: ['proxy-assignments', mode, date],
    queryFn: () => apiRequest<ProxyAssignment[]>(url),
  });
  const { data: teachers = [] } = useQuery({ queryKey: ['teachers'], queryFn: () => apiRequest<Teacher[]>('/teachers') });
  const { data: subjects = [] } = useQuery({ queryKey: ['subjects'], queryFn: () => apiRequest<Subject[]>('/curriculum/subjects') });
  const { data: classes = [] } = useQuery({ queryKey: ['classes'], queryFn: () => apiRequest<SchoolClass[]>('/structure/classes') });
  const { data: sections = [] } = useQuery({ queryKey: ['sections'], queryFn: () => apiRequest<Section[]>('/structure/sections') });
  const { data: periods = [] } = useQuery({ queryKey: ['periods'], queryFn: () => apiRequest<Period[]>('/structure/periods') });

  const recomputeMut = useMutation({
    mutationFn: () => apiRequest('/proxies/recompute', { method: 'POST', body: JSON.stringify({ date }) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['proxy-assignments'] });
      pushToast({ title: 'Global proxy plan updated', type: 'success' });
    },
  });

  const titles = {
    auto: 'Automatic Proxy Allocation',
    pending: 'Pending Proxy Approvals',
    manual: 'Manual Proxy Assignment',
    history: 'Complete Proxy History',
  };

  const teacherMap = new Map(teachers.map((t) => [t.id, t.full_name]));
  const subMap = new Map(subjects.map((s) => [s.id, s.name]));
  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const secMap = new Map(sections.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">{titles[mode]}</h1>
            <p className="text-sm text-slate-500">
              {mode === 'history'
                ? 'Historical audit of all proxy allocations across dates'
                : 'Review ranked proxy candidates and approve or override assignments'}
            </p>
          </div>
        </div>

        {mode !== 'history' && (
          <div className="flex items-center gap-2.5">
            <input type="date" aria-label="Target date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" />
            <button
              type="button"
              onClick={() => recomputeMut.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <RefreshCw className="h-4 w-4" /> Run Global Allocator
            </button>
          </div>
        )}
      </div>

      {mode === 'history' ? (
        <DataTable
          caption="Proxy History"
          data={assignments}
          keyExtractor={(a) => a.id}
          searchableText={(a) =>
            `${a.proxy_date} ${teacherMap.get(a.original_teacher_id) ?? ''} ${teacherMap.get(a.proxy_teacher_id ?? '') ?? ''} ${subMap.get(a.subject_id) ?? ''}`
          }
          columns={[
            { key: 'date', header: 'Date', render: (a) => <span className="font-semibold">{a.proxy_date}</span> },
            { key: 'per', header: 'Period', render: (a) => `P${a.period_number}` },
            { key: 'cls', header: 'Class', render: (a) => `${classMap.get(a.class_id) ?? ''} ${secMap.get(a.section_id) ?? ''}` },
            { key: 'sub', header: 'Subject', render: (a) => subMap.get(a.subject_id) ?? '-' },
            { key: 'orig', header: 'Absent Teacher', render: (a) => teacherMap.get(a.original_teacher_id) ?? '-' },
            { key: 'prx', header: 'Proxy Teacher', render: (a) => (a.proxy_teacher_id ? teacherMap.get(a.proxy_teacher_id) ?? '-' : 'Unassigned') },
            { key: 'st', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
          ]}
        />
      ) : (
        <ProxyAllocationBoard
          assignments={assignments}
          teachers={teachers}
          subjects={subjects}
          classes={classes}
          sections={sections}
          periods={periods}
        />
      )}
    </div>
  );
}
