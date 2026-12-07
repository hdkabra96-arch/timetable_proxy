import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Copy, History, PencilRuler, Send } from 'lucide-react';
import type { TimetableVersion } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function TimetableVersionsPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const { data: versions = [] } = useQuery({
    queryKey: ['timetable-versions'],
    queryFn: () => apiRequest<TimetableVersion[]>('/timetables/versions'),
  });

  const publishMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/timetables/versions/${id}/publish`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['timetable-versions'] });
      void qc.invalidateQueries({ queryKey: ['published-timetable'] });
      pushToast({ title: 'Timetable version published', type: 'success' });
    },
  });

  const cloneMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/timetables/versions/${id}/clone`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['timetable-versions'] });
      pushToast({ title: 'Cloned into new draft version', type: 'success' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
          <History className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Timetable Versions</h1>
          <p className="text-sm text-slate-500">Full immutable version history — clone drafts or publish approved schedules</p>
        </div>
      </div>

      <DataTable
        caption="Timetable Versions"
        data={versions}
        keyExtractor={(v) => v.id}
        searchableText={(v) => `${v.name} ${v.status}`}
        columns={[
          { key: 'num', header: 'Version', render: (v) => <span className="font-bold text-[#2563EB]">v{v.version_number}</span> },
          { key: 'name', header: 'Name', render: (v) => <span className="font-semibold text-slate-900">{v.name}</span> },
          { key: 'status', header: 'Status', render: (v) => <StatusBadge status={v.status} /> },
          {
            key: 'stats',
            header: 'Coverage',
            render: (v) =>
              `${v.generation_summary?.total_allocated_periods ?? 0} / ${v.generation_summary?.total_required_periods ?? 0} periods`,
          },
          { key: 'created', header: 'Created', render: (v) => new Date(v.created_at).toLocaleString() },
          {
            key: 'actions',
            header: 'Actions',
            render: (v) => (
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/timetable/editor?versionId=${v.id}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <PencilRuler className="h-3.5 w-3.5" /> Edit
                </Link>
                <button
                  type="button"
                  onClick={() => cloneMut.mutate(v.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" /> Clone
                </button>
                {v.status !== 'published' && (
                  <button
                    type="button"
                    onClick={() => publishMut.mutate(v.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Send className="h-3.5 w-3.5" /> Publish
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
