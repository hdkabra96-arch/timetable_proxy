import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './lib/authContext';
import { ToastProvider } from './components/ui/ToastProvider';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/auth/LoginPage';
import { OnboardingPage } from './pages/auth/OnboardingPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { SchoolProfilePage } from './pages/school/SchoolProfilePage';
import { AcademicYearsPage } from './pages/school/AcademicYearsPage';
import { ClassesSectionsPage } from './pages/school/ClassesSectionsPage';
import { SubjectsPage } from './pages/school/SubjectsPage';
import { TeachersPage } from './pages/school/TeachersPage';
import { TeacherCategoriesPage } from './pages/school/TeacherCategoriesPage';
import { ClassroomsPage } from './pages/school/ClassroomsPage';
import { WorkingDaysPage } from './pages/config/WorkingDaysPage';
import { SchoolTimingsPage } from './pages/config/SchoolTimingsPage';
import { PeriodManagementPage } from './pages/config/PeriodManagementPage';
import { BreakManagementPage } from './pages/config/BreakManagementPage';
import { SubjectRequirementsPage } from './pages/config/SubjectRequirementsPage';
import { TeacherAvailabilityPage } from './pages/config/TeacherAvailabilityPage';
import { ProxyRulesPage } from './pages/config/ProxyRulesPage';
import { GenerateTimetablePage } from './pages/timetable/GenerateTimetablePage';
import { ImportTimetableImagePage } from './pages/timetable/ImportTimetableImagePage';
import { ClassTimetablePage } from './pages/timetable/ClassTimetablePage';
import { TeacherTimetablePage } from './pages/timetable/TeacherTimetablePage';
import { ManualTimetableEditorPage } from './pages/timetable/ManualTimetableEditorPage';
import { TimetableVersionsPage } from './pages/timetable/TimetableVersionsPage';
import { PublishedTimetablePage } from './pages/timetable/PublishedTimetablePage';
import { ProxyDashboardPage } from './pages/proxy/ProxyDashboardPage';
import { MarkAbsentPage } from './pages/proxy/MarkAbsentPage';
import { ProxyListPage } from './pages/proxy/ProxyListPage';
import { MyProxyDutiesPage, MyTimetablePage, TeacherDashboardPage } from './pages/teacher/TeacherPortalPages';
import {
  AbsenceReportsPage,
  ProxyReportsPage,
  TeacherWorkloadPage,
  TimetableReportsPage,
} from './pages/reports/ReportsPages';
import { AuditLogsPage, NotificationsPage, SettingsPage, UsersRolesPage } from './pages/system/SystemPages';
import {
  SuperAdminActivityPage,
  SuperAdminOverviewPage,
  SuperAdminPlansPage,
  SuperAdminSchoolsPage,
  SuperAdminUsersPaymentsPage,
} from './pages/superAdmin/SuperAdminPages';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

function ProtectedRoutes() {
  const { user, loading, subscriptionAccess, logout, impersonatingSchoolId } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm font-medium text-slate-500">
        Loading SchoolFlow workspace...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;

  // Schools whose 7-day trial or monthly/annual subscription ended see only this clean renewal lock screen
  // (No Super Admin details, plans, or other schools are ever exposed)
  if (user.role_code !== 'super_admin' && subscriptionAccess && !subscriptionAccess.allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 font-bold text-xl">
            !
          </div>
          <h1 className="text-xl font-bold text-slate-900">Subscription Required</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {subscriptionAccess.message ||
              'Your 7-day trial or subscription period has ended. Please contact SchoolFlow support to activate a Monthly or Full-Year plan.'}
          </p>
          <button
            type="button"
            onClick={logout}
            className="mt-6 w-full rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // If platform super_admin hasn't selected a school to control yet, route "/" directly to /super-admin
  if (user.role_code === 'super_admin' && !impersonatingSchoolId && window.location.pathname === '/') {
    return <Navigate to="/super-admin" replace />;
  }

  return <AppShell />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register-school" element={<OnboardingPage />} />

              <Route element={<ProtectedRoutes />}>
                <Route path="/" element={<DashboardPage />} />

                {/* School Management */}
                <Route path="/school/profile" element={<SchoolProfilePage />} />
                <Route path="/school/academic-years" element={<AcademicYearsPage />} />
                <Route path="/school/classes-sections" element={<ClassesSectionsPage />} />
                <Route path="/school/subjects" element={<SubjectsPage />} />
                <Route path="/school/teachers" element={<TeachersPage />} />
                <Route path="/school/teacher-categories" element={<TeacherCategoriesPage />} />
                <Route path="/school/classrooms" element={<ClassroomsPage />} />

                {/* Configuration */}
                <Route path="/config/working-days" element={<WorkingDaysPage />} />
                <Route path="/config/school-timings" element={<SchoolTimingsPage />} />
                <Route path="/config/periods" element={<PeriodManagementPage />} />
                <Route path="/config/breaks" element={<BreakManagementPage />} />
                <Route path="/config/subject-requirements" element={<SubjectRequirementsPage />} />
                <Route path="/config/teacher-availability" element={<TeacherAvailabilityPage />} />
                <Route path="/config/proxy-rules" element={<ProxyRulesPage />} />

                {/* Timetable */}
                <Route path="/timetable/generate" element={<GenerateTimetablePage />} />
                <Route path="/timetable/import-image" element={<ImportTimetableImagePage />} />
                <Route path="/timetable/classes" element={<ClassTimetablePage />} />
                <Route path="/timetable/teachers" element={<TeacherTimetablePage />} />
                <Route path="/timetable/editor" element={<ManualTimetableEditorPage />} />
                <Route path="/timetable/versions" element={<TimetableVersionsPage />} />
                <Route path="/timetable/published" element={<PublishedTimetablePage />} />

                {/* Proxy Management */}
                <Route path="/proxy/dashboard" element={<ProxyDashboardPage />} />
                <Route path="/proxy/mark-absent" element={<MarkAbsentPage />} />
                <Route path="/proxy/auto-allocation" element={<ProxyListPage mode="auto" />} />
                <Route path="/proxy/pending" element={<ProxyListPage mode="pending" />} />
                <Route path="/proxy/manual" element={<ProxyListPage mode="manual" />} />
                <Route path="/proxy/history" element={<ProxyListPage mode="history" />} />

                {/* Teacher Portal */}
                <Route path="/teacher/dashboard" element={<TeacherDashboardPage />} />
                <Route path="/teacher/my-timetable" element={<MyTimetablePage />} />
                <Route path="/teacher/my-proxies" element={<MyProxyDutiesPage />} />

                {/* Reports */}
                <Route path="/reports/timetables" element={<TimetableReportsPage />} />
                <Route path="/reports/workload" element={<TeacherWorkloadPage />} />
                <Route path="/reports/absences" element={<AbsenceReportsPage />} />
                <Route path="/reports/proxies" element={<ProxyReportsPage />} />

                {/* System */}
                <Route path="/system/users" element={<UsersRolesPage />} />
                <Route path="/system/notifications" element={<NotificationsPage />} />
                <Route path="/system/audit-logs" element={<AuditLogsPage />} />
                <Route path="/system/settings" element={<SettingsPage />} />

                {/* Platform Super Admin (protected strictly by backend RBAC) */}
                <Route path="/super-admin" element={<SuperAdminOverviewPage />} />
                <Route path="/super-admin/schools" element={<SuperAdminSchoolsPage />} />
                <Route path="/super-admin/plans" element={<SuperAdminPlansPage />} />
                <Route path="/super-admin/activity" element={<SuperAdminActivityPage />} />
                <Route path="/super-admin/users" element={<SuperAdminUsersPaymentsPage />} />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
