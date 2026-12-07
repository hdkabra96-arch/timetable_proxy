import React, { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coffee,
  CreditCard,
  Crown,
  DoorOpen,
  FileSpreadsheet,
  FileText,
  History,
  ImagePlus,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  PencilRuler,
  PlusCircle,
  Scale,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Table2,
  UserCheck,
  UserCog,
  Users,
  UserX,
  Wand2,
  X,
} from 'lucide-react';
import { useAuth } from '../../lib/authContext';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: Array<'principal' | 'timetable_admin' | 'teacher'>;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'OVERVIEW',
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    title: 'SCHOOL MANAGEMENT',
    items: [
      { to: '/school/profile', label: 'School Profile', icon: Building2, roles: ['principal', 'timetable_admin'] },
      { to: '/school/academic-years', label: 'Academic Years', icon: Calendar, roles: ['principal', 'timetable_admin'] },
      { to: '/school/classes-sections', label: 'Classes & Sections', icon: Layers, roles: ['principal', 'timetable_admin'] },
      { to: '/school/subjects', label: 'Subjects', icon: BookOpen, roles: ['principal', 'timetable_admin'] },
      { to: '/school/teachers', label: 'Teachers', icon: Users, roles: ['principal', 'timetable_admin'] },
      { to: '/school/teacher-categories', label: 'Teacher Categories', icon: Award, roles: ['principal', 'timetable_admin'] },
      { to: '/school/classrooms', label: 'Classrooms', icon: DoorOpen, roles: ['principal', 'timetable_admin'] },
    ],
  },
  {
    title: 'CONFIGURATION',
    items: [
      { to: '/config/working-days', label: 'Working Days', icon: CalendarDays, roles: ['principal', 'timetable_admin'] },
      { to: '/config/school-timings', label: 'School Timings', icon: Clock, roles: ['principal', 'timetable_admin'] },
      { to: '/config/periods', label: 'Period Management', icon: Table2, roles: ['principal', 'timetable_admin'] },
      { to: '/config/breaks', label: 'Break Management', icon: Coffee, roles: ['principal', 'timetable_admin'] },
      { to: '/config/subject-requirements', label: 'Subject Requirements', icon: Sliders, roles: ['principal', 'timetable_admin'] },
      { to: '/config/teacher-availability', label: 'Teacher Availability', icon: CalendarCheck, roles: ['principal', 'timetable_admin'] },
      { to: '/config/proxy-rules', label: 'Proxy Rules', icon: Scale, roles: ['principal', 'timetable_admin'] },
    ],
  },
  {
    title: 'TIMETABLE',
    items: [
      { to: '/timetable/generate', label: 'Generate Timetable', icon: Wand2, roles: ['principal', 'timetable_admin'] },
      { to: '/timetable/import-image', label: 'Upload Timetable Image', icon: ImagePlus, roles: ['principal', 'timetable_admin'] },
      { to: '/timetable/classes', label: 'Class Timetable', icon: Table2 },
      { to: '/timetable/teachers', label: 'Teacher Timetable', icon: Users },
      { to: '/timetable/editor', label: 'Manual Timetable Editor', icon: PencilRuler, roles: ['principal', 'timetable_admin'] },
      { to: '/timetable/versions', label: 'Timetable Versions', icon: History, roles: ['principal', 'timetable_admin'] },
      { to: '/timetable/published', label: 'Published Timetable', icon: CheckCircle2 },
    ],
  },
  {
    title: 'PROXY MANAGEMENT',
    items: [
      { to: '/proxy/dashboard', label: "Today's Proxy Dashboard", icon: Activity, roles: ['principal', 'timetable_admin'] },
      { to: '/proxy/mark-absent', label: 'Mark Teacher Absent', icon: UserX, roles: ['principal', 'timetable_admin'] },
      { to: '/proxy/auto-allocation', label: 'Automatic Proxy Allocation', icon: Sparkles, roles: ['principal', 'timetable_admin'] },
      { to: '/proxy/pending', label: 'Pending Approvals', icon: ClipboardCheck, roles: ['principal', 'timetable_admin'] },
      { to: '/proxy/manual', label: 'Manual Proxy Assignment', icon: UserCheck, roles: ['principal', 'timetable_admin'] },
      { to: '/proxy/history', label: 'Proxy History', icon: History, roles: ['principal', 'timetable_admin'] },
    ],
  },
  {
    title: 'TEACHER PORTAL',
    items: [
      { to: '/teacher/dashboard', label: 'Teacher Dashboard', icon: LayoutDashboard },
      { to: '/teacher/my-timetable', label: 'My Timetable', icon: CalendarDays },
      { to: '/teacher/my-proxies', label: 'My Proxy Duties', icon: UserCheck },
    ],
  },
  {
    title: 'REPORTS',
    items: [
      { to: '/reports/timetables', label: 'Timetable Reports', icon: FileText, roles: ['principal', 'timetable_admin'] },
      { to: '/reports/workload', label: 'Teacher Workload', icon: BarChart3, roles: ['principal', 'timetable_admin'] },
      { to: '/reports/absences', label: 'Absence Reports', icon: UserX, roles: ['principal', 'timetable_admin'] },
      { to: '/reports/proxies', label: 'Proxy Reports', icon: FileSpreadsheet, roles: ['principal', 'timetable_admin'] },
    ],
  },
  {
    title: 'SYSTEM',
    items: [
      { to: '/system/users', label: 'Users & Roles', icon: UserCog, roles: ['principal'] },
      { to: '/system/notifications', label: 'Notifications', icon: Bell },
      { to: '/system/audit-logs', label: 'Audit Logs', icon: Shield, roles: ['principal', 'timetable_admin'] },
      { to: '/system/settings', label: 'Settings', icon: Settings, roles: ['principal'] },
    ],
  },
];

const SUPER_ADMIN_NAV: NavGroup[] = [
  {
    title: 'PLATFORM SUPER ADMIN',
    items: [
      { to: '/super-admin', label: 'Platform Overview', icon: Crown },
      { to: '/super-admin/schools', label: 'Schools & Subscriptions', icon: Building2 },
      { to: '/super-admin/plans', label: 'Subscription Plans', icon: CreditCard },
      { to: '/super-admin/activity', label: 'Principal Activity Monitor', icon: Activity },
      { to: '/super-admin/users', label: 'Users & Payments', icon: UserCog },
    ],
  },
];

export function AppShell() {
  const {
    user,
    school,
    academicYears,
    activeAcademicYear,
    selectAcademicYear,
    subscriptionAccess,
    storageProvider,
    impersonatingSchoolId,
    impersonateSchool,
    logout,
  } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const isPlatformOnlySuperAdmin = user?.role_code === 'super_admin' && !impersonatingSchoolId;
  const role: 'principal' | 'timetable_admin' | 'teacher' =
    user?.role_code === 'super_admin' ? 'principal' : user?.role_code ?? 'teacher';

  const groupsToRender = isPlatformOnlySuperAdmin ? SUPER_ADMIN_NAV : NAV_GROUPS;

  const renderNav = () => (
    <nav aria-label="Primary navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {groupsToRender.map((group) => {
        const visibleItems = isPlatformOnlySuperAdmin
          ? group.items
          : group.items.filter((i) => !i.roles || i.roles.includes(role));
        if (visibleItems.length === 0) return null;
        return (
          <div key={group.title}>
            <div className="px-3 pb-1.5 text-[11px] font-bold tracking-wider text-slate-400">{group.title}</div>
            <ul className="space-y-0.5">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      onClick={() => setMobileNavOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                          isActive
                            ? 'bg-[#2563EB] text-white shadow-sm'
                            : 'text-slate-700 hover:bg-[#EFF6FF] hover:text-[#2563EB]'
                        }`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-68 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-100 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-sm">
            <CalendarCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-slate-900">SchoolFlow</div>
            <div className="truncate text-[11px] font-medium text-slate-500">{school?.name ?? 'School ERP'}</div>
          </div>
        </div>
        {renderNav()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-100 px-4">
              <span className="text-sm font-bold text-[#2563EB]">SchoolFlow</span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNav()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
              {isPlatformOnlySuperAdmin ? (
                <span className="rounded-full bg-[#2563EB] px-2.5 py-1 font-semibold text-white">
                  PLATFORM SUPER ADMIN
                </span>
              ) : (
                <span className="rounded-full bg-[#EFF6FF] px-2.5 py-1 font-semibold text-[#2563EB]">
                  {school?.code?.toUpperCase()}
                </span>
              )}
              {user?.role_code === 'super_admin' && impersonatingSchoolId && (
                <button
                  type="button"
                  onClick={async () => {
                    await impersonateSchool(null);
                    navigate('/super-admin/schools');
                  }}
                  className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900 hover:bg-amber-200"
                >
                  Controlling {school?.name} • Exit to Super Admin
                </button>
              )}
              {user?.role_code === 'principal' && subscriptionAccess?.status === 'trial' && (
                <span
                  title={
                    subscriptionAccess.trialEndsAt
                      ? `7-Day Free Trial ends on ${new Date(subscriptionAccess.trialEndsAt).toLocaleDateString()}`
                      : '7-Day Free Trial'
                  }
                  className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800"
                >
                  Free Trial: {subscriptionAccess.daysRemaining ?? 7} day(s) left
                </span>
              )}
              {storageProvider === 'local' && (
                <span
                  title="Running on local relational SQLite database (configure SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in .env for Supabase)"
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600"
                >
                  Local SQLite Mode
                </span>
              )}
              {storageProvider === 'supabase' && (
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                  Supabase Live
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {academicYears.length > 0 && (
              <div className="flex items-center gap-1.5">
                <label htmlFor="header-ay" className="hidden text-xs font-medium text-slate-500 md:inline">
                  Session:
                </label>
                <select
                  id="header-ay"
                  value={activeAcademicYear?.id ?? ''}
                  onChange={(e) => void selectAcademicYear(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-blue-500 focus:outline-none"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name} {y.is_active ? '(Active)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => navigate('/system/notifications')}
              aria-label="View notifications"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-[#EFF6FF] hover:text-[#2563EB]"
            >
              <Bell className="h-4 w-4" />
            </button>

            <div className="hidden h-6 w-px bg-slate-200 sm:block" />

            <div className="hidden sm:flex flex-col items-end">
              <span className="text-xs font-semibold text-slate-800">{user?.full_name}</span>
              <span className="text-[11px] capitalize text-slate-500">{user?.role_code?.replace('_', ' ')}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login');
              }}
              title="Sign out"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-red-50 hover:text-red-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main key={location.pathname} className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
