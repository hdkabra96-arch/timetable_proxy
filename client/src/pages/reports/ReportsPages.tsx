import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download, FileSpreadsheet, FileText, Printer, UserX } from 'lucide-react';
import { apiRequest, buildDownloadUrl } from '../../lib/api';
import { DataTable } from '../../components/ui/DataTable';

interface TabularReportResponse {
  title: string;
  subtitle?: string;
  columns: Array<{ key: string; header: string }>;
  rows: Array<Record<string, string | number | boolean | null | undefined>>;
}

function ReportViewer({
  title,
  icon: Icon,
  reportOptions,
  defaultType,
  showDateFilter = false,
  showMonthFilter = false,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  reportOptions: Array<{ value: string; label: string }>;
  defaultType: string;
  showDateFilter?: boolean;
  showMonthFilter?: boolean;
}) {
  const [reportType, setReportType] = useState(defaultType);
  const [date, setDate] = useState('');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));

  const params = new URLSearchParams();
  if (showDateFilter && date) params.set('date', date);
  if (showMonthFilter && month) params.set('month', month);
  const qs = params.toString() ? `?${params.toString()}` : '';

  const { data: report, isLoading } = useQuery({
    queryKey: ['report', reportType, date, month],
    queryFn: () => apiRequest<TabularReportResponse>(`/reports/${reportType}${qs}`),
  });

  const downloadFile = (fmt: 'csv' | 'xlsx' | 'pdf') => {
    const p = new URLSearchParams(params);
    p.set('format', fmt);
    window.open(buildDownloadUrl(`/reports/${reportType}?${p.toString()}`), '_blank');
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">{title}</h1>
            <p className="text-sm text-slate-500">{report?.subtitle ?? 'Exportable in PDF, Excel (.xlsx), CSV, and print-ready A4'}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {reportOptions.length > 1 && (
            <select
              aria-label="Report type"
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              {reportOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          )}
          {showDateFilter && (
            <input type="date" aria-label="Filter date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs" />
          )}
          {showMonthFilter && reportType === 'monthly_proxy' && (
            <input type="month" aria-label="Filter month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs" />
          )}
          <button type="button" onClick={() => downloadFile('xlsx')} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Excel
          </button>
          <button type="button" onClick={() => downloadFile('csv')} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Download className="h-3.5 w-3.5 text-blue-600" /> CSV
          </button>
          <button type="button" onClick={() => downloadFile('pdf')} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <FileText className="h-3.5 w-3.5 text-red-600" /> PDF
          </button>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700">
            <Printer className="h-3.5 w-3.5" /> Print A4
          </button>
        </div>
      </div>

      {isLoading || !report ? (
        <div className="p-6 text-sm text-slate-500">Generating report...</div>
      ) : (
        <DataTable<Record<string, unknown>>
          caption={report.title}
          data={report.rows.map((r, i) => ({ ...r, _rowKey: String(i) }))}
          keyExtractor={(r) => String(r._rowKey)}
          columns={report.columns.map((col) => ({
            key: col.key,
            header: col.header,
            render: (row) => String(row[col.key] ?? ''),
          }))}
          pageSize={25}
        />
      )}
    </div>
  );
}

export function TimetableReportsPage() {
  return (
    <ReportViewer
      title="Timetable Reports"
      icon={FileText}
      defaultType="complete_school"
      reportOptions={[
        { value: 'complete_school', label: 'Complete School Timetable' },
        { value: 'class_wise', label: 'Class-wise Timetable' },
        { value: 'section_wise', label: 'Section-wise Timetable' },
        { value: 'teacher_wise', label: 'Teacher-wise Timetable' },
        { value: 'daily', label: 'Daily Timetable' },
        { value: 'weekly', label: 'Weekly Timetable' },
      ]}
    />
  );
}

export function TeacherWorkloadPage() {
  return (
    <ReportViewer
      title="Teacher Workload Report"
      icon={BarChart3}
      defaultType="teacher_workload"
      reportOptions={[{ value: 'teacher_workload', label: 'Teacher Workload Summary' }]}
    />
  );
}

export function AbsenceReportsPage() {
  return (
    <ReportViewer
      title="Absent Teacher Reports"
      icon={UserX}
      defaultType="absent_teachers"
      showDateFilter
      reportOptions={[{ value: 'absent_teachers', label: 'Absent Teacher Report' }]}
    />
  );
}

export function ProxyReportsPage() {
  return (
    <ReportViewer
      title="Proxy Allocation & Statistics Reports"
      icon={FileSpreadsheet}
      defaultType="daily_proxy"
      showDateFilter
      showMonthFilter
      reportOptions={[
        { value: 'daily_proxy', label: 'Daily Proxy Allocation Report' },
        { value: 'teacher_proxy', label: 'Teacher-wise Proxy Report' },
        { value: 'monthly_proxy', label: 'Monthly Proxy Statistics' },
        { value: 'unresolved_proxy', label: 'Unresolved Proxy Report' },
      ]}
    />
  );
}
