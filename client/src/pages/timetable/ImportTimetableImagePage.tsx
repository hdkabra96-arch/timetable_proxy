import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileImage, ImagePlus, Plus, ScanText, Trash2, Upload } from 'lucide-react';
import type { SchoolClass, Section, Subject, Teacher } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';

interface ExtractedRow {
  temp_id: string;
  source_file: string;
  day_of_week: number;
  day_name: string;
  period_number: number;
  raw_line: string;
  detected_class_text: string;
  detected_section_text: string;
  detected_subject_text: string;
  matched_class_id: string | null;
  matched_section_id: string | null;
  matched_subject_id: string | null;
  confidence: number;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function ImportTimetableImagePage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const { data: teachers = [] } = useQuery({ queryKey: ['teachers'], queryFn: () => apiRequest<Teacher[]>('/teachers') });
  const { data: classes = [] } = useQuery({ queryKey: ['classes'], queryFn: () => apiRequest<SchoolClass[]>('/structure/classes') });
  const { data: sections = [] } = useQuery({ queryKey: ['sections'], queryFn: () => apiRequest<Section[]>('/structure/sections') });
  const { data: subjects = [] } = useQuery({ queryKey: ['subjects'], queryFn: () => apiRequest<Subject[]>('/curriculum/subjects') });

  const [teacherId, setTeacherId] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [rawText, setRawText] = useState('');
  const [rows, setRows] = useState<ExtractedRow[]>([]);
  const [autoCreate, setAutoCreate] = useState(true);
  const [publishNow, setPublishNow] = useState(true);
  const [committedCount, setCommittedCount] = useState<number | null>(null);

  useEffect(() => {
    if (!teacherId && teachers.length > 0) setTeacherId(teachers[0].id);
  }, [teachers, teacherId]);

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const parseMut = useMutation({
    mutationFn: async (useTextOnly: boolean) => {
      const fd = new FormData();
      if (!useTextOnly) {
        for (const f of files) fd.append('images', f);
      }
      if (rawText.trim()) fd.append('raw_text', rawText);
      return apiRequest<{
        ocrResults: Array<{ filename: string; text: string; confidence: number }>;
        extractedRows: ExtractedRow[];
      }>('/timetables/import-image/parse', {
        method: 'POST',
        body: fd,
      });
    },
    onSuccess: (res, useTextOnly) => {
      if (!useTextOnly && res.ocrResults.length > 0) {
        setRawText(res.ocrResults.map((o) => `--- ${o.filename} (${o.confidence}% confidence) ---\n${o.text}`).join('\n\n'));
      }
      setRows(res.extractedRows);
      setCommittedCount(null);
      pushToast({
        title: `Extracted ${res.extractedRows.length} schedule entries`,
        message: 'Review or adjust any entries below before saving directly into the timetable.',
        type: 'success',
      });
    },
    onError: (err) => pushToast({ title: 'Extraction failed', message: err.message, type: 'error' }),
  });

  const commitMut = useMutation({
    mutationFn: () =>
      apiRequest<{ importedCount: number }>('/timetables/import-image/commit', {
        method: 'POST',
        body: JSON.stringify({
          teacher_id: teacherId,
          publish_immediately: publishNow,
          auto_create_missing: autoCreate,
          entries: rows.map((r) => ({
            day_of_week: r.day_of_week,
            period_number: r.period_number,
            class_id: r.matched_class_id,
            section_id: r.matched_section_id,
            subject_id: r.matched_subject_id,
            class_name: r.detected_class_text,
            section_name: r.detected_section_text,
            subject_name: r.detected_subject_text,
          })),
        }),
      }),
    onSuccess: (res) => {
      setCommittedCount(res.importedCount);
      void qc.invalidateQueries({ queryKey: ['published-timetable'] });
      void qc.invalidateQueries({ queryKey: ['timetable-versions'] });
      void qc.invalidateQueries({ queryKey: ['classes'] });
      void qc.invalidateQueries({ queryKey: ['sections'] });
      void qc.invalidateQueries({ queryKey: ['subjects'] });
      void qc.invalidateQueries({ queryKey: ['teachers'] });
      pushToast({
        title: `Imported ${res.importedCount} periods into Timetable`,
        message: 'The Proxy Management engine can now immediately allocate proxies for this teacher.',
        type: 'success',
      });
    },
    onError: (err) => pushToast({ title: 'Import failed', message: err.message, type: 'error' }),
  });

  const addBlankRow = () => {
    setRows((prev) => [
      ...prev,
      {
        temp_id: `manual-${Date.now()}`,
        source_file: 'Manual Entry',
        day_of_week: 1,
        day_name: 'Monday',
        period_number: 1,
        raw_line: '',
        detected_class_text: classes[0]?.name ?? 'Grade 8',
        detected_section_text: 'A',
        detected_subject_text: subjects[0]?.name ?? 'Mathematics',
        matched_class_id: classes[0]?.id ?? null,
        matched_section_id: sections.find((s) => s.class_id === classes[0]?.id)?.id ?? null,
        matched_subject_id: subjects[0]?.id ?? null,
        confidence: 100,
      },
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <ImagePlus className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Upload Old Teacher Timetable Images</h1>
            <p className="text-sm text-slate-500">
              Upload photos or scans of existing teacher schedules — OCR extracts periods directly into the timetable so Proxy Management works immediately.
            </p>
          </div>
        </div>
      </div>

      {/* Step 1: Select Teacher & Upload Images */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <div>
            <label htmlFor="ocr-teacher" className="block text-sm font-semibold text-slate-800">
              1. Select Teacher for This Timetable *
            </label>
            <select
              id="ocr-teacher"
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name} ({t.employee_id})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ocr-files" className="block text-sm font-semibold text-slate-800">
              2. Upload Teacher Timetable Image(s) (PNG, JPG, WEBP)
            </label>
            <label
              htmlFor="ocr-files"
              className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-200 bg-[#EFF6FF]/40 px-4 py-7 text-center transition hover:border-blue-400 hover:bg-[#EFF6FF]/80"
            >
              <Upload className="h-7 w-7 text-[#2563EB]" />
              <span className="mt-2 text-sm font-semibold text-slate-800">
                Click to select timetable image(s)
              </span>
              <span className="mt-0.5 text-xs text-slate-500">Supports printed charts, scanned sheets, or screenshots</span>
              <input
                id="ocr-files"
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
            </label>

            {previews.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {previews.map((src, idx) => (
                  <div key={src} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-1">
                    <img src={src} alt={files[idx]?.name} className="h-24 w-full rounded-lg object-cover" />
                    <div className="mt-1 truncate text-[10px] text-slate-600">{files[idx]?.name}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={(files.length === 0 && !rawText.trim()) || parseMut.isPending}
            onClick={() => parseMut.mutate(false)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
          >
            <ScanText className="h-4 w-4" />
            {parseMut.isPending ? 'Running OCR Extraction...' : 'Extract Timetable Data from Image'}
          </button>
        </div>

        {/* OCR Raw Text & Manual Re-parse */}
        <div className="flex flex-col justify-between space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <div>
            <label htmlFor="ocr-raw" className="block text-sm font-semibold text-slate-800">
              OCR Extracted Text (Editable — or paste schedule text directly)
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              Format supported: <code>Monday | 8A Math | Free | 9B Math</code> or <code>Mon P1 Grade 8 A Mathematics</code>
            </p>
            <textarea
              id="ocr-raw"
              rows={9}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={'Example:\nMonday P1 Grade 8 A Mathematics\nMonday P3 Grade 9 B Mathematics\nTuesday P2 Grade 8 A Mathematics'}
              className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-mono text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!rawText.trim() || parseMut.isPending}
              onClick={() => parseMut.mutate(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <FileImage className="h-4 w-4 text-[#2563EB]" /> Parse Text Into Table
            </button>
          </div>
        </div>
      </div>

      {/* Step 2: Review & Commit Extracted Timetable */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              3. Review Extracted Periods ({rows.length})
            </h2>
            <p className="text-xs text-slate-500">Verify day, period, class/section, and subject before committing directly into the live timetable</p>
          </div>
          <button
            type="button"
            onClick={addBlankRow}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> Add Row Manually
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="bg-[#EFF6FF] font-semibold uppercase text-slate-700">
              <tr>
                <th className="px-3 py-2.5">Day</th>
                <th className="px-3 py-2.5">Period #</th>
                <th className="px-3 py-2.5">Class</th>
                <th className="px-3 py-2.5">Section</th>
                <th className="px-3 py-2.5">Subject</th>
                <th className="px-3 py-2.5">OCR Source</th>
                <th className="px-3 py-2.5">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Upload a timetable image or enter text above to preview extracted periods.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => (
                  <tr key={r.temp_id}>
                    <td className="px-3 py-2">
                      <select
                        value={r.day_of_week}
                        onChange={(e) => {
                          const d = Number(e.target.value);
                          const copy = [...rows];
                          copy[idx] = { ...r, day_of_week: d, day_name: DAY_NAMES[d] };
                          setRows(copy);
                        }}
                        className="rounded-lg border border-slate-200 px-2 py-1"
                      >
                        {DAY_NAMES.map((dn, dIdx) => (
                          <option key={dn} value={dIdx}>{dn}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={r.period_number}
                        onChange={(e) => {
                          const copy = [...rows];
                          copy[idx] = { ...r, period_number: Number(e.target.value) };
                          setRows(copy);
                        }}
                        className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col gap-1">
                        <select
                          value={r.matched_class_id ?? ''}
                          onChange={(e) => {
                            const cid = e.target.value || null;
                            const cls = classes.find((c) => c.id === cid);
                            const firstSec = sections.find((s) => s.class_id === cid);
                            const copy = [...rows];
                            copy[idx] = {
                              ...r,
                              matched_class_id: cid,
                              matched_section_id: firstSec?.id ?? null,
                              detected_class_text: cls?.name ?? r.detected_class_text,
                            };
                            setRows(copy);
                          }}
                          className="rounded-lg border border-slate-200 px-2 py-1"
                        >
                          <option value="">Auto-create: {r.detected_class_text || 'New Class'}</option>
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                        {!r.matched_class_id && (
                          <input
                            value={r.detected_class_text}
                            onChange={(e) => {
                              const copy = [...rows];
                              copy[idx] = { ...r, detected_class_text: e.target.value };
                              setRows(copy);
                            }}
                            className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px]"
                            placeholder="New class name"
                          />
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {r.matched_class_id ? (
                        <select
                          value={r.matched_section_id ?? ''}
                          onChange={(e) => {
                            const sid = e.target.value || null;
                            const sec = sections.find((s) => s.id === sid);
                            const copy = [...rows];
                            copy[idx] = {
                              ...r,
                              matched_section_id: sid,
                              detected_section_text: sec?.name ?? r.detected_section_text,
                            };
                            setRows(copy);
                          }}
                          className="rounded-lg border border-slate-200 px-2 py-1"
                        >
                          <option value="">Auto-create: {r.detected_section_text || 'A'}</option>
                          {sections
                            .filter((s) => s.class_id === r.matched_class_id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                      ) : (
                        <input
                          value={r.detected_section_text}
                          onChange={(e) => {
                            const copy = [...rows];
                            copy[idx] = { ...r, detected_section_text: e.target.value };
                            setRows(copy);
                          }}
                          className="w-16 rounded-lg border border-slate-200 px-2 py-1"
                        />
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col gap-1">
                        <select
                          value={r.matched_subject_id ?? ''}
                          onChange={(e) => {
                            const sid = e.target.value || null;
                            const sub = subjects.find((s) => s.id === sid);
                            const copy = [...rows];
                            copy[idx] = {
                              ...r,
                              matched_subject_id: sid,
                              detected_subject_text: sub?.name ?? r.detected_subject_text,
                            };
                            setRows(copy);
                          }}
                          className="rounded-lg border border-slate-200 px-2 py-1"
                        >
                          <option value="">Auto-create: {r.detected_subject_text || 'New Subject'}</option>
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                        {!r.matched_subject_id && (
                          <input
                            value={r.detected_subject_text}
                            onChange={(e) => {
                              const copy = [...rows];
                              copy[idx] = { ...r, detected_subject_text: e.target.value };
                              setRows(copy);
                            }}
                            className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px]"
                            placeholder="New subject name"
                          />
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-500 max-w-[160px] truncate" title={r.raw_line}>
                      {r.raw_line || '-'}
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((x) => x.temp_id !== r.temp_id))}
                        className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap gap-5 text-xs font-medium text-slate-700">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={autoCreate} onChange={(e) => setAutoCreate(e.target.checked)} />
              Auto-create unmatched Classes, Sections & Subjects
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} />
              Publish timetable immediately for Proxy Management
            </label>
          </div>

          <button
            type="button"
            disabled={rows.length === 0 || !teacherId || commitMut.isPending}
            onClick={() => commitMut.mutate()}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40"
          >
            <CheckCircle2 className="h-4 w-4" />
            {commitMut.isPending ? 'Saving...' : 'Save Directly into Timetable'}
          </button>
        </div>

        {committedCount !== null && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
            <span>
              Successfully imported <strong>{committedCount}</strong> periods directly into the active timetable!
            </span>
            <div className="flex gap-2">
              <Link to="/timetable/teachers" className="rounded-lg bg-white px-3 py-1 font-semibold text-emerald-800 border border-emerald-200">
                View Teacher Timetable
              </Link>
              <Link to="/proxy/mark-absent" className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white">
                Use in Proxy Management
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
