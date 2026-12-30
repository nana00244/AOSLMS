import { PlannerBell } from './planner/PlannerBell';
import { campusId } from './supabase';
import { defaultCrest, primarySchool, schoolPath, websiteEntry } from './currentSchool';
import { useSchoolIdentity } from './useSchoolIdentity';
import { schoolDirectory, normalizeSchoolSite } from './schoolWebsiteModel';
import { invokeBackend as campusRequest } from './backend';
import { lazy, Suspense, useState, useEffect, type ReactNode } from 'react';
import { HashRouter, Routes, Route, Navigate, NavLink, useLocation, Link } from 'react-router-dom';
import {
  GraduationCap,
  NotebookPen,
  HeartHandshake,
  FileChartColumn,
  BookOpenCheck,
  LayoutDashboard,
  Users,
  BookUser,
  ListChecks,
  BookOpen,
  ClipboardCheck,
  CalendarDays,
  Wallet,
  LibraryBig,
  Settings,
  Award,
  MessageSquare,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  ChevronRight,
  Bell,
  ArrowRight,
  User,
  Landmark,
  Monitor,
  PanelLeftClose,
  Sun,
  Moon,
  Receipt as ReceiptIcon,
  Printer as PrinterIcon,
  Globe,
  Network,
} from 'lucide-react';
import { StoreProvider, useStore } from './store';
import schoolSite from './school-site.json';
import { initials, type Role, type SchoolWebsiteContent } from './data';
import { Button, Toast, Avatar, Field } from './components/ui';
import { Dashboard } from './pages/Dashboard';
import { Students } from './pages/Students';
import { Attendance } from './pages/Attendance';
import { Coursework, Reports } from './pages/Academics';
import { Timetable, Resources, Certificates, Community } from './pages/Learning';
import { AdminFinanceDashboard, Finance, Payroll } from './pages/Finance';
import { SettingsPage, UsersPage, Audit } from './pages/Settings';
import { TeacherClassGuard } from './components/TeacherClassGuard';
import { ClassroomDetail } from './pages/ClassroomDetail';
import {
  AccountantDashboard,
  StudentFinanceList,
  PaymentRecorder,
  FeeManagement,
  ExpenditurePage,
  BatchReceiptPrinter,
} from './pages/Accountant';
import {
  StudentStream,
  StudentAssignments,
  AssignmentDetail,
  StudentFees,
  ReportCardView,
  StudentCertificates,
  StudentPerformanceTracking,
  StudentSchedule,
} from './pages/StudentPortal';
import { PublicSchool } from './pages/PublicSchool';
import { OfflineStatus } from './components/OfflineStatus';
const LearningHub = lazy(() =>
  import('./pages/LearningHub').then(({ LearningHub }) => ({ default: LearningHub })),
);
const TeacherPlanner = lazy(() => import('./pages/TeacherPlanner'));
const EducationReporting = lazy(() => import('./pages/EducationReporting'));
const SchoolNetwork = lazy(() => import('./pages/SchoolNetwork'));
const Proprietor = lazy(() => import('./pages/Proprietor'));
const LearnerProfile = lazy(() => import('./pages/LearnerProfile'));
const InterventionDashboard = lazy(() => import('./pages/InterventionDashboard'));
const LearningRecovery = lazy(() =>
  import('./pages/LearningRecovery').then((m) => ({ default: m.LearningRecovery })),
);
const BeceCentre = lazy(() => import('./pages/BECEPreparationCentre'));
const nav = [
  {
    label: 'Overview',
    path: '/',
    icon: LayoutDashboard,
    roles: ['Administrator', 'Teacher', 'Student', 'Accountant'],
  },
  { label: 'Student directory', path: '/students', icon: Users, roles: ['Administrator'] },
  {
    label: 'Interventions',
    path: '/interventions',
    icon: ListChecks,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'Learner profiles',
    path: '/learner-profile',
    icon: BookUser,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'Attendance',
    path: '/attendance',
    icon: ClipboardCheck,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'Coursework',
    path: '/coursework',
    icon: BookOpen,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'Report cards',
    path: '/reports',
    icon: ShieldCheck,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'Ghana reporting',
    path: '/ghana-reporting',
    icon: FileChartColumn,
    roles: ['Administrator'],
  },
  {
    label: 'Schools & integrations',
    path: '/school-network',
    icon: Network,
    roles: ['Administrator'],
  },
  {
    label: 'Timetable',
    path: '/timetable',
    icon: CalendarDays,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'Learning Hub',
    path: '/learning-hub',
    icon: BookOpen,
    roles: ['Administrator', 'Teacher', 'Student'],
  },
  {
    label: 'Teacher planner',
    path: '/teacher-planner',
    icon: BookOpenCheck,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'Learning recovery',
    path: '/learning-recovery',
    icon: HeartHandshake,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'BECE preparation',
    path: '/bece-preparation',
    icon: NotebookPen,
    roles: ['Administrator', 'Teacher', 'Student'],
  },
  {
    label: 'Resource library',
    path: '/resources',
    icon: LibraryBig,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'Certificates',
    path: '/certificates',
    icon: Award,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'Classroom',
    path: '/community',
    icon: MessageSquare,
    roles: ['Administrator', 'Teacher'],
  },
  {
    label: 'Financial treasury',
    path: '/finance',
    icon: Wallet,
    roles: ['Administrator', 'Accountant'],
  },
  { label: 'Payroll', path: '/payroll', icon: Landmark, roles: ['Administrator', 'Accountant'] },
  { label: 'Users & access', path: '/users', icon: Users, roles: ['Administrator'] },
  { label: 'Activity log', path: '/audit', icon: ShieldCheck, roles: ['Administrator'] },
  { label: 'Public website', path: '/admin/website', icon: Globe, roles: ['Administrator'] },
  { label: 'Settings', path: '/settings', icon: Settings, roles: ['Administrator'] },
];
const accountantNav = [
  { label: 'Financial Intelligence', path: '/', icon: LayoutDashboard, roles: ['Accountant'] },
  {
    label: 'Fee Roster & Debtors',
    path: '/accountant/students',
    icon: Users,
    roles: ['Accountant'],
  },
  {
    label: 'Fee Structures & Categories',
    path: '/accountant/fees',
    icon: Settings,
    roles: ['Accountant'],
  },
  {
    label: 'Expenditure & Outflows',
    path: '/accountant/expenditures',
    icon: Landmark,
    roles: ['Accountant'],
  },
  { label: 'Payroll Manager', path: '/accountant/payroll', icon: Wallet, roles: ['Accountant'] },
  {
    label: 'Record Student Payment',
    path: '/accountant/payments/new',
    icon: ReceiptIcon,
    roles: ['Accountant'],
  },
  {
    label: 'Batch Receipts (58mm)',
    path: '/accountant/batch-receipts',
    icon: PrinterIcon,
    roles: ['Accountant'],
  },
];
const studentNav = [
  { label: 'Learning Hub', path: '/learning-hub', icon: BookOpen, roles: ['Student'] },
  { label: 'BECE preparation', path: '/bece-preparation', icon: NotebookPen, roles: ['Student'] },
  { label: 'Class Stream', path: '/student/stream', icon: MessageSquare, roles: ['Student'] },
  { label: 'My Assignments', path: '/student/assignments', icon: BookOpen, roles: ['Student'] },
  { label: 'Fees & Financials', path: '/student/fees', icon: Wallet, roles: ['Student'] },
  {
    label: 'Terminal Report Card',
    path: '/student/report-cards',
    icon: ShieldCheck,
    roles: ['Student'],
  },
  {
    label: 'Performance Tracking',
    path: '/student/performance',
    icon: ClipboardCheck,
    roles: ['Student'],
  },
  { label: 'My Certificates', path: '/student/certificates', icon: Award, roles: ['Student'] },
  { label: 'My Schedule', path: '/student/schedule', icon: CalendarDays, roles: ['Student'] },
];
function Login() {
  const [identity, setIdentity] = useState<SchoolWebsiteContent>();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (!primarySchool)
      void campusRequest('school-website', {
        action: 'public-content',
        ...(campusId ? { school: campusId } : {}),
      })
        .then((r) => {
          if (campusId && !r.site) throw Error('School unavailable');
          setIdentity(normalizeSchoolSite(r.site, campusId ? 'School portal' : schoolSite.brand));
        })
        .catch(() => setUnavailable(true));
  }, []);
  const brand = identity?.brandName || (campusId ? 'School portal' : schoolSite.brand);
  useSchoolIdentity(identity, brand, undefined, 'Sign in');
  const { signIn, authLoading, storageError, theme, toggleTheme, data, refresh } = useStore();
  const logo = identity?.logo || data.settings.crest;
  const pages = identity?.pages || {};
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  return (
    <main className="login-page">
      {storageError && (
        <div role="alert" className="notice">
          {storageError}
          <button
            disabled={submitting}
            onClick={async () => {
              setSubmitting(true);
              setError('');
              try {
                await refresh();
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : 'Unable to load records.');
              } finally {
                setSubmitting(false);
              }
            }}
          >
            Retry loading records
          </button>
        </div>
      )}
      <section className="login-story">
        <div className="brand">
          <span className={`brand-icon ${logo ? 'has-school-logo' : ''}`}>
            {logo ? (
              <img src={logo} alt="School logo" />
            ) : primarySchool ? (
              <GraduationCap />
            ) : (
              <strong aria-hidden="true">{initials(brand).toUpperCase()}</strong>
            )}
          </span>
          <div>
            {brand}
            <small>{primarySchool ? 'Schools' : 'School portal'}</small>
          </div>
          <button
            className="icon-btn theme-toggle login-theme-toggle"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
        <div className="login-story-main">
          <h1>
            {!primarySchool ? (
              pages.home?.title || brand
            ) : (
              <>
                Your school day,
                <br />
                all in one place.
              </>
            )}
          </h1>
          <p>
            {!primarySchool
              ? identity?.pages?.home?.intro || 'Sign in to your school workspace.'
              : 'A thoughtful space for learning, teaching, and everything that makes your school thrive.'}
          </p>
          {!primarySchool ? (
            <nav className="school-register" aria-label="School information">
              {identity &&
                schoolDirectory(identity)
                  .slice(0, 3)
                  .map((link, i) => (
                    <Link key={link.path + i} to={link.path}>
                      {link.label}
                      <ArrowRight size={18} />
                    </Link>
                  ))}
            </nav>
          ) : (
            <dl className="school-register">
              <div>
                <dt>Every day counts</dt>
                <dd>Attendance, made simple</dd>
              </div>
              <div>
                <dt>Room to grow</dt>
                <dd>Celebrate every achievement</dd>
              </div>
            </dl>
          )}
        </div>
        <div className="login-footer">
          {identity?.topLineLeft || data.settings.motto}{' '}
          <span>{identity?.topLineRight || brand}</span>
        </div>
      </section>
      <section className="login-panel">
        <div className="login-form">
          <a
            className="login-public-link"
            href={schoolPath || window.location.pathname + window.location.search + '#/school'}
          >
            <GraduationCap size={16} /> School website <ArrowRight size={15} />
          </a>
          {(!campusId || identity?.logo) && (
            <img className="login-school-logo" src={logo || defaultCrest} alt="School logo" />
          )}
          <h2>{primarySchool ? 'Good to have you here.' : brand}</h2>
          <p>
            {campusId
              ? 'Use the username and password issued by this school.'
              : 'Sign in with the credentials provided by your school administrator to access your portal.'}
          </p>
          {campusId && unavailable ? (
            <p role="alert">
              This school is unavailable. Check the school address or reconnect and reload.
            </p>
          ) : authLoading || (campusId && !identity) ? (
            <p role="status">Checking your session…</p>
          ) : (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                setSubmitting(true);
                setError('');
                try {
                  await signIn(email, password);
                } catch (cause) {
                  setError(cause instanceof Error ? cause.message : 'Unable to sign in.');
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <Field label={campusId ? 'School username' : 'Username or email'}>
                <input
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  placeholder={campusId ? 'Enter school username' : 'Enter username or email'}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              <Field label="Password">
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  placeholder="Enter password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              {error && (
                <p role="alert" className="form-error">
                  {error}
                </p>
              )}
              <Button className="login-continue" type="submit" disabled={submitting}>
                {submitting ? 'Signing in…' : 'Sign in'}
                <ArrowRight size={18} />
              </Button>
            </form>
          )}
          {!campusId && (
            <Link className="login-public-link" to="/proprietor">
              Group proprietor sign-in <ArrowRight size={15} />
            </Link>
          )}
          <div className="login-help">
            {brand} <span>·</span> Official School Information System & LMS
          </div>
        </div>
      </section>
    </main>
  );
}
export function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: ReactNode;
  allowedRoles?: Role[];
}) {
  const { role, user, authLoading } = useStore();
  if (authLoading) return <div className="page-loading">Checking your session…</div>;
  if (!role || !user) return <Navigate to="/" replace />;
  if (allowedRoles && !allowedRoles.includes(role)) return <Navigate to="/unauthorized" replace />;
  return <>{children}</>;
}
function Guard({ path, children }: { path: string; children: ReactNode }) {
  const allowedRoles = nav.find((item) => item.path === path)?.roles as Role[] | undefined;
  return <ProtectedRoute allowedRoles={allowedRoles}>{children}</ProtectedRoute>;
}
function Unauthorized() {
  return (
    <section className="access-restricted">
      <ShieldCheck size={42} />
      <h1>Access denied</h1>
      <p>Your current role does not have permission to open this page.</p>
      <Link className="btn btn-primary" to="/">
        Return to your workspace
      </Link>
    </section>
  );
}
function BottomNav({ role, onOpenMenu }: { role: Role; onOpenMenu: () => void }) {
  const links =
    role === 'Student'
      ? [
          { label: 'Home', path: '/student/stream', icon: LayoutDashboard },
          { label: 'Assignments', path: '/student/assignments', icon: BookOpen },
          { label: 'Fees', path: '/student/fees', icon: Wallet },
          { label: 'Schedule', path: '/student/schedule', icon: CalendarDays },
        ]
      : role === 'Accountant'
        ? [
            { label: 'Home', path: '/', icon: LayoutDashboard },
            { label: 'Students', path: '/accountant/students', icon: Users },
            { label: 'Payments', path: '/accountant/payments/new', icon: ReceiptIcon },
            { label: 'Fees', path: '/accountant/fees', icon: Wallet },
          ]
        : role === 'Teacher'
          ? [
              { label: 'Home', path: '/', icon: LayoutDashboard },
              { label: 'Coursework', path: '/coursework', icon: BookOpen },
              { label: 'Classroom', path: '/community', icon: MessageSquare },
              { label: 'Resources', path: '/resources', icon: LibraryBig },
            ]
          : [
              { label: 'Home', path: '/', icon: LayoutDashboard },
              { label: 'Students', path: '/admin/students', icon: Users },
              { label: 'Classroom', path: '/community', icon: MessageSquare },
              { label: 'Resources', path: '/resources', icon: LibraryBig },
            ];

  return (
    <nav className="bottom-nav" aria-label="Quick navigation">
      {links.map(({ label, path, icon: Icon }) => (
        <NavLink
          key={path}
          to={path}
          end={path === '/'}
          className={({ isActive }) => `bottom-nav-link ${isActive ? 'active' : ''}`}
          aria-label={label}
        >
          <Icon size={19} />
          <span>{label}</span>
        </NavLink>
      ))}
      <button type="button" className="bottom-nav-link" onClick={onOpenMenu} aria-label="Open menu">
        <Menu size={19} />
        <span>Menu</span>
      </button>
    </nav>
  );
}

function Shell() {
  const {
    role,
    user,
    setRole,
    signOut,
    data,
    me,
    toast,
    storageError,
    pendingCount,
    theme,
    toggleTheme,
  } = useStore();
  const [mobile, setMobile] = useState(false);
  const [compact, setCompact] = useState(false);
  const website = data.settings.publicSite;
  const published = website && 'brandName' in website ? website : undefined;
  const logo = data.settings.crest || (!primarySchool && published?.logo);
  useSchoolIdentity(published, data.settings.name, data.settings.crest, role || undefined);
  const location = useLocation();
  useEffect(() => {
    if (!mobile) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobile(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobile]);
  useEffect(() => {
    setMobile(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!mobile) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobile]);
  if (!role) return <Login />;
  if (location.pathname === '/admin/website') {
    return (
      <ProtectedRoute allowedRoles={['Administrator']}>
        <PublicSchool />
      </ProtectedRoute>
    );
  }
  const items = (
    role === 'Accountant' ? accountantNav : role === 'Student' ? studentNav : nav
  ).filter((n) => n.roles.includes(role));
  return (
    <div className={`app-shell ${compact ? 'compact' : ''}`}>
      <a
        href="#main-content"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Skip to content
      </a>
      {mobile && (
        <button
          type="button"
          className="sidebar-backdrop"
          onClick={() => setMobile(false)}
          aria-label="Close navigation menu"
        />
      )}
      <aside className={`sidebar ${mobile ? 'open' : ''}`}>
        <Link to="/" className="brand" onClick={() => setMobile(false)}>
          <span className={`brand-icon ${logo ? 'has-school-logo' : ''}`}>
            {logo ? (
              <img src={logo} alt="School logo" />
            ) : primarySchool ? (
              <GraduationCap size={27} />
            ) : (
              <strong aria-hidden="true">{initials(data.settings.name).toUpperCase()}</strong>
            )}
          </span>
          <div>
            {campusId ? data.settings.name : schoolSite.brand}
            <small>School workspace</small>
          </div>
        </Link>
        <button
          aria-label="Close navigation"
          className="mobile-close icon-btn"
          onClick={() => setMobile(false)}
        >
          <X />
        </button>
        <div className="nav-caption">Your workspace</div>
        <nav aria-label="Main navigation">
          {items.map(({ label, path, icon: Icon }, i) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              title={compact ? label : undefined}
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''} ${i === 9 ? 'nav-divider' : ''}`
              }
              onClick={() => setMobile(false)}
            >
              <Icon size={19} />
              <span>{label}</span>
              {path === location.pathname && <ChevronRight size={15} className="nav-arrow" />}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="term-card">
            Academic term
            <strong>
              Term {data.settings.term} <span>/</span> {data.settings.year}
            </strong>
            <small>Growing together, every day.</small>
          </div>
          <button className="profile-button" onClick={() => void signOut()}>
            <Avatar name={me} />
            <span>
              <strong>{me}</strong>
              <small>{role}</small>
            </span>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <div className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-btn mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={22} />
            </button>
            <button
              className="icon-btn desktop-collapse"
              aria-label="Toggle compact navigation"
              onClick={() => setCompact(!compact)}
            >
              <PanelLeftClose size={18} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{items.find((n) => n.path === location.pathname)?.label || 'Overview'}</strong>
          </div>
          <div className="topbar-right">
            <Link className="workspace-public-link" to="/school">
              <GraduationCap size={17} /> <span>School website</span>
            </Link>
            <button
              className="icon-btn theme-toggle"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            {user?.active && (role === 'Teacher' || role === 'Administrator') ? (
              <PlannerBell
                key={user.id + data.settings.year}
                userId={user.id}
                year={data.settings.year}
              />
            ) : (
              <Link
                to={
                  role === 'Accountant'
                    ? '/finance'
                    : role === 'Student'
                      ? '/student/stream'
                      : '/community'
                }
                aria-label="Open school updates"
                className="notification"
              >
                <Bell size={19} />
              </Link>
            )}
            <Avatar name={me} />
          </div>
        </div>
        <main id="main-content" tabIndex={-1}>
          <OfflineStatus />
          {storageError && !pendingCount && (
            <div className="notice warning" role="alert">
              {storageError}
            </div>
          )}
          <Routes>
            <Route
              path="/"
              element={
                role === 'Accountant' ? (
                  <AccountantDashboard />
                ) : role === 'Student' ? (
                  <Navigate to="/student/stream" replace />
                ) : (
                  <Dashboard />
                )
              }
            />
            <Route path="/unauthorized" element={<Unauthorized />} />
            <Route
              path="/classes/:classId"
              element={
                <TeacherClassGuard>
                  <ClassroomDetail />
                </TeacherClassGuard>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/finance"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <AdminFinanceDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/governance"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <UsersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/students"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <Students />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/teachers"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <UsersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/classes"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <Community />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/classes/:classId/roster"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <ClassroomDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/timetable"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <Timetable />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/reports"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <Reports />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/logs"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <Audit />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/settings"
              element={
                <ProtectedRoute allowedRoles={['Administrator']}>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/stream"
              element={
                <ProtectedRoute allowedRoles={['Student']}>
                  <StudentStream />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/assignments"
              element={
                <ProtectedRoute allowedRoles={['Student']}>
                  <StudentAssignments />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/assignments/:id"
              element={
                <ProtectedRoute allowedRoles={['Student']}>
                  <AssignmentDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/fees"
              element={
                <ProtectedRoute allowedRoles={['Student']}>
                  <StudentFees />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/report-cards"
              element={
                <ProtectedRoute allowedRoles={['Student']}>
                  <ReportCardView />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/certificates"
              element={
                <ProtectedRoute allowedRoles={['Student']}>
                  <StudentCertificates />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/performance"
              element={
                <ProtectedRoute allowedRoles={['Student']}>
                  <StudentPerformanceTracking />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/schedule"
              element={
                <ProtectedRoute allowedRoles={['Student']}>
                  <StudentSchedule />
                </ProtectedRoute>
              }
            />
            <Route
              path="/accountant/students"
              element={
                <ProtectedRoute allowedRoles={['Accountant', 'Administrator']}>
                  <StudentFinanceList />
                </ProtectedRoute>
              }
            />
            <Route
              path="/accountant/fees"
              element={
                <ProtectedRoute allowedRoles={['Accountant', 'Administrator']}>
                  <FeeManagement />
                </ProtectedRoute>
              }
            />
            <Route
              path="/accountant/expenditures"
              element={
                <ProtectedRoute allowedRoles={['Accountant', 'Administrator']}>
                  <ExpenditurePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/accountant/payroll"
              element={
                <ProtectedRoute allowedRoles={['Accountant', 'Administrator']}>
                  <Payroll />
                </ProtectedRoute>
              }
            />
            <Route
              path="/accountant/payments/new"
              element={
                <ProtectedRoute allowedRoles={['Accountant', 'Administrator']}>
                  <PaymentRecorder />
                </ProtectedRoute>
              }
            />
            <Route
              path="/accountant/batch-receipts"
              element={
                <ProtectedRoute allowedRoles={['Accountant', 'Administrator']}>
                  <BatchReceiptPrinter />
                </ProtectedRoute>
              }
            />
            {[
              ['/students', <Students />],
              ['/attendance', <Attendance />],
              ['/coursework', <Coursework />],
              ['/reports', <Reports />],
              [
                '/ghana-reporting',
                <Suspense fallback={<p role="status">Opening reporting workspace…</p>}>
                  <EducationReporting />
                </Suspense>,
              ],
              ['/timetable', <Timetable />],
              [
                '/school-network',
                <Suspense fallback={<p role="status">Opening school network…</p>}>
                  <SchoolNetwork />
                </Suspense>,
              ],
              [
                '/interventions',
                <Suspense fallback={<p role="status">Opening interventions…</p>}>
                  <InterventionDashboard />
                </Suspense>,
              ],
              [
                '/learner-profile',
                <Suspense fallback={<p role="status">Opening learner profile…</p>}>
                  <LearnerProfile />
                </Suspense>,
              ],
              [
                '/learning-hub',
                <Suspense fallback={<p role="status">Loading Learning Hub…</p>}>
                  <LearningHub />
                </Suspense>,
              ],
              [
                '/teacher-planner',
                <Suspense fallback={<p role="status">Opening teacher planner…</p>}>
                  <TeacherPlanner />
                </Suspense>,
              ],
              [
                '/learning-recovery',
                <Suspense fallback={<p role="status">Loading learning recovery…</p>}>
                  <LearningRecovery />
                </Suspense>,
              ],
              [
                '/bece-preparation',
                <Suspense fallback={<p role="status">Loading BECE preparation…</p>}>
                  <BeceCentre />
                </Suspense>,
              ],
              ['/resources', <Resources />],
              ['/certificates', <Certificates />],
              ['/community', <Community />],
              ['/finance', <Finance />],
              ['/payroll', <Payroll />],
              ['/settings', <SettingsPage />],
              ['/users', <UsersPage />],
              ['/audit', <Audit />],
            ].map(([path, el]) => (
              <Route
                key={path as string}
                path={path as string}
                element={<Guard path={path as string}>{el}</Guard>}
              />
            ))}
            <Route path="/practice-arena" element={<Navigate to="/learning-hub" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <footer className="workspace-footer">
            <span>{data.settings.name || schoolSite.brand}</span>
            <span>Made for brighter school days.</span>
          </footer>
        </main>
      </div>
      <Toast message={toast} />
      <BottomNav role={role} onOpenMenu={() => setMobile(true)} />
    </div>
  );
}
export default function App() {
  return (
    <HashRouter>
      <AppRoot />
    </HashRouter>
  );
}
function AppRoot() {
  const location = useLocation();
  if (location.pathname === '/proprietor' && !campusId)
    return (
      <Suspense fallback={<p role="status">Opening school group…</p>}>
        <Proprietor />
      </Suspense>
    );
  return (
    <StoreProvider>
      <AppRoutes />
    </StoreProvider>
  );
}

function AppRoutes() {
  const location = useLocation();
  if (
    (websiteEntry && !window.location.hash) ||
    location.pathname === '/school' ||
    location.pathname === '/school-admin' ||
    location.pathname.startsWith('/school/')
  )
    return <PublicSchool />;
  return <Shell />;
}
