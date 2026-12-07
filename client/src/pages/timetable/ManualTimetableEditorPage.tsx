import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Copy, PencilRuler, Send, Trash2 } from 'lucide-react';
import type {
  Break,
  Classroom,
  Period,
  SchoolClass,
  Section,
  Subject,
  Teacher,
  TimetableEntry,
  TimetableVersion,
  WorkingDay,
} from '@schoolflow/shared';
import { apiRequest, ApiError } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';
import { TimetableGrid } from '../../components/timetable/TimetableGrid';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function ManualTimetableEditorPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const { data: versions = [] } = useQuery({ queryKey: ['timetable-versions'], queryFn: () => apiRequest<TimetableVersion[]>('/timetables/versions') });
  const { data: classes = [] } = useQuery({ queryKey: ['classes'], queryFn: () => apiRequest<SchoolClass[]>('/structure/classes') });
  const { data: sections = [] } = useQuery({ queryKey: ['sections'], queryFn: () => apiRequest<Section[]>('/structure/sections') });
  const { data: subjects = [] } = useQuery({ queryKey: ['subjects'], queryFn: () => apiRequest<Subject[]>('/curriculum/subjects') });
  const { data: teachers = [] } = useQuery({ queryKey: ['teachers'], queryFn: () => apiRequest<Teacher[]>('/teachers') });
  const { data: classrooms = [] } = useQuery({ queryKey: ['classrooms'], queryFn: () => apiRequest<Classroom[]>('/structure/classrooms') });
  const { data: workingDays = [] } = useQuery({ queryKey: ['working-days'], queryFn: () => apiRequest<WorkingDay[]>('/structure/working-days') });
  const { data: periods = [] } = useQuery({ queryKey: ['periods'], queryFn: () => apiRequest<Period[]>('/structure/periods') });
  const { data: breaks = [] } = useQuery({ queryKey: ['breaks'], queryFn: () => apiRequest<Break[]>('/structure/breaks') });

  const [selectedVersionId, setSelectedVersionId] = useState(searchParams.get('versionId') || '');
  const [selectedSectionId, setSelectedSectionId] = useState('');

  useEffect(() => {
    if (!selectedVersionId && versions.length > 0) setSelectedVersionId(versions[0].id);
  }, [versions, selectedVersionId]);

  useEffect(() => {
    if (!selectedSectionId && sections.length > 0) setSelectedSectionId(sections[0].id);
  }, [sections, selectedSectionId]);

  const { data: versionData } = useQuery({
    queryKey: ['timetable-version-entries', selectedVersionId],
    enabled: Boolean(selectedVersionId),
    queryFn: () =>
      apiRequest<{
        version: TimetableVersion;
        entries: TimetableEntry[];
        validation: { valid: boolean; hardViolations: Array<{ message: string }> } | null;
      }>(`/timetables/versions/${selectedVersionId}/entries`),
  });

  const [editModal, setEditModal] = useState<{
    day: number;
    period: number;
    entry?: TimetableEntry;
  } | null>(null);
  const [cellForm, setCellForm] = useState({ subject_id: '', teacher_id: '', classroom_id: '', is_locked: false });
  const [conflictWarning, setConflictWarning] = useState<string[] | null>(null);

  const cloneMut = useMutation({
    mutationFn: (id: string) => apiRequest<{ version: TimetableVersion }>(`/timetables/versions/${id}/clone`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['timetable-versions'] });
      setSelectedVersionId(res.version.id);
      setSearchParams({ versionId: res.version.id });
      pushToast({ title: 'Cloned into editable draft', type: 'success' });
    },
  });

  const saveCellMut = useMutation({
    mutationFn: (forceSave: boolean) =>
      apiRequest(`/timetables/versions/${selectedVersionId}/entries`, {
        method: 'PUT',
        body: JSON.stringify({
          section_id: selectedSectionId,
          day_of_week: editModal!.day,
          period_number: editModal!.period,
          subject_id: cellForm.subject_id,
          teacher_id: cellForm.teacher_id,
          classroom_id: cellForm.classroom_id || null,
          is_locked: cellForm.is_locked,
          force_save: forceSave,
        }),
      }),
    onSuccess: () => {
      setConflictWarning(null);
      setEditModal(null);
      void qc.invalidateQueries({ queryKey: ['timetable-version-entries', selectedVersionId] });
      pushToast({ title: 'Period updated', type: 'success' });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409 && err.data && typeof err.data === 'object' && 'conflicts' in err.data) {
        const list = (err.data as { conflicts: Array<{ message: string }> }).conflicts.map((c) => c.message);
        setConflictWarning(list);
      } else {
        pushToast({ title: 'Error', message: err.message, type: 'error' });
      }
    },
  });

  const swapMut = useMutation({
    mutationFn: (payload: { source_entry_id: string; target_day_of_week: number; target_period_number: number }) =>
      apiRequest(`/timetables/versions/${selectedVersionId}/swap`, { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['timetable-version-entries', selectedVersionId] });
      pushToast({ title: 'Periods swapped cleanly', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Cannot swap', message: err.message, type: 'error' }),
  });

  const lockMut = useMutation({
    mutationFn: (entry: TimetableEntry) =>
      apiRequest(`/timetables/versions/${selectedVersionId}/entries/${entry.id}/lock`, {
        method: 'PATCH',
        body: JSON.stringify({ is_locked: !entry.is_locked }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['timetable-version-entries', selectedVersionId] });
    },
  });

  const deleteEntryMut = useMutation({
    mutationFn: (entryId: string) => apiRequest(`/timetables/versions/${selectedVersionId}/entries/${entryId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setEditModal(null);
      void qc.invalidateQueries({ queryKey: ['timetable-version-entries', selectedVersionId] });
      pushToast({ title: 'Period cleared', type: 'info' });
    },
  });

  const publishMut = useMutation({
    mutationFn: () => apiRequest(`/timetables/versions/${selectedVersionId}/publish`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['timetable-versions'] });
      void qc.invalidateQueries({ queryKey: ['published-timetable'] });
      pushToast({ title: 'Version published live', type: 'success' });
    },
  });

  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const sectionEntries = (versionData?.entries ?? []).filter((e) => e.section_id === selectedSectionId);
  const currentVersion = versionData?.version;
  const isApprovedOrPublished = currentVersion?.status === 'published' || currentVersion?.status === 'approved';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <PencilRuler className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">Manual Timetable Editor</h1>
              {currentVersion && <StatusBadge status={currentVersion.status} />}
            </div>
            <p className="text-sm text-slate-500">Drag & drop cells to swap, click any slot to assign/edit, or lock approved periods</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Timetable version"
            value={selectedVersionId}
            onChange={(e) => {
              setSelectedVersionId(e.target.value);
              setSearchParams({ versionId: e.target.value });
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                v{v.version_number} — {v.name} ({v.status})
              </option>
            ))}
          </select>

          <select
            aria-label="Class and section"
            value={selectedSectionId}
            onChange={(e) => setSelectedSectionId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {classMap.get(s.class_id)} — {s.name}
              </option>
            ))}
          </select>

          {selectedVersionId && (
            <button
              type="button"
              onClick={() => cloneMut.mutate(selectedVersionId)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" /> Clone Draft
            </button>
          )}

          {selectedVersionId && currentVersion?.status !== 'published' && (
            <button
              type="button"
              onClick={() => publishMut.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Send className="h-3.5 w-3.5" /> Publish
            </button>
          )}
        </div>
      </div>

      {isApprovedOrPublished && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <span>You are viewing an approved/published version. To keep version history intact, clone it into a new draft before making major edits.</span>
          <button
            type="button"
            onClick={() => selectedVersionId && cloneMut.mutate(selectedVersionId)}
            className="rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
          >
            Create Editable Draft Copy
          </button>
        </div>
      )}

      {versionData?.validation && !versionData.validation.valid && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <strong>Validation Warnings ({versionData.validation.hardViolations.length}):</strong>{' '}
          {versionData.validation.hardViolations.map((h) => h.message).join(' | ')}
        </div>
      )}

      <TimetableGrid
        workingDays={workingDays}
        periods={periods}
        breaks={breaks}
        entries={sectionEntries}
        subjects={subjects}
        teachers={teachers}
        classes={classes}
        sections={sections}
        classrooms={classrooms}
        mode="editor"
        onToggleLock={(entry) => lockMut.mutate(entry)}
        onDropEntry={(source, targetDay, targetPeriod) => {
          if (source.day_of_week === targetDay && source.period_number === targetPeriod) return;
          swapMut.mutate({ source_entry_id: source.id, target_day_of_week: targetDay, target_period_number: targetPeriod });
        }}
        onCellClick={(day, period, entry) => {
          setConflictWarning(null);
          setEditModal({ day, period, entry });
          setCellForm({
            subject_id: entry?.subject_id ?? subjects[0]?.id ?? '',
            teacher_id: entry?.teacher_id ?? teachers[0]?.id ?? '',
            classroom_id: entry?.classroom_id ?? '',
            is_locked: entry?.is_locked ?? false,
          });
        }}
      />

      <ModalDialog
        open={Boolean(editModal)}
        onClose={() => setEditModal(null)}
        title={`Edit Slot (Day ${editModal?.day ?? ''}, Period ${editModal?.period ?? ''})`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveCellMut.mutate(false);
          }}
          className="space-y-4"
        >
          {conflictWarning && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900 space-y-2">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4" /> Conflict Detected
              </div>
              <ul className="list-disc pl-4 space-y-1">
                {conflictWarning.map((msg, i) => (
                  <li key={i}>{msg}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => saveCellMut.mutate(true)}
                className="rounded-lg bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-700"
              >
                Save Anyway (Override)
              </button>
            </div>
          )}

          <div>
            <label htmlFor="ed-sub" className="block text-sm font-medium text-slate-700">Subject</label>
            <select id="ed-sub" value={cellForm.subject_id} onChange={(e) => setCellForm({ ...cellForm, subject_id: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ed-t" className="block text-sm font-medium text-slate-700">Teacher</label>
            <select id="ed-t" value={cellForm.teacher_id} onChange={(e) => setCellForm({ ...cellForm, teacher_id: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.full_name} ({t.employee_id})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ed-rm" className="block text-sm font-medium text-slate-700">Classroom</label>
            <select id="ed-rm" value={cellForm.classroom_id} onChange={(e) => setCellForm({ ...cellForm, classroom_id: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="">Default / Auto</option>
              {classrooms.map((r) => (
                <option key={r.id} value={r.id}>{r.name} ({r.code})</option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={cellForm.is_locked} onChange={(e) => setCellForm({ ...cellForm, is_locked: e.target.checked })} />
            Lock this period against future auto-regeneration
          </label>
          <div className="flex items-center justify-between pt-2">
            {editModal?.entry ? (
              <button
                type="button"
                onClick={() => deleteEntryMut.mutate(editModal.entry!.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear Slot
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditModal(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={saveCellMut.isPending} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Save Slot</button>
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
