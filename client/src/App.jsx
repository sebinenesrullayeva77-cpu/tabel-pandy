import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { LoadingScreen, ErrorBoundary } from './components/UI.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { AdminLayout } from './layouts/AdminLayout.jsx';
import { PortalLayout } from './layouts/PortalLayout.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { ChangePasswordPage } from './pages/ChangePasswordPage.jsx';
import { DashboardPage } from './pages/admin/DashboardPage.jsx';
import { EmployeesPage } from './pages/admin/EmployeesPage.jsx';
import { EmployeeDetailPage } from './pages/admin/EmployeeDetailPage.jsx';
import { TimesheetPage } from './pages/admin/TimesheetPage.jsx';
import { PayrollPage } from './pages/admin/PayrollPage.jsx';
import { ReportsPage } from './pages/admin/ReportsPage.jsx';
import { FinancePage } from './pages/admin/FinancePage.jsx';
import { GoogleSheetsPage } from './pages/admin/GoogleSheetsPage.jsx';
import { ExcelPage } from './pages/admin/ExcelPage.jsx';
import { AccountsPage } from './pages/admin/AccountsPage.jsx';
import { SettingsPage } from './pages/admin/SettingsPage.jsx';
import { AuditPage } from './pages/admin/AuditPage.jsx';
import { PortalOverviewPage } from './pages/portal/PortalOverviewPage.jsx';
import { PortalTimesheetPage } from './pages/portal/PortalTimesheetPage.jsx';
import { PortalSalaryPage } from './pages/portal/PortalSalaryPage.jsx';
import { PortalProfilePage } from './pages/portal/PortalProfilePage.jsx';
import { FeedbackPage as AdminFeedbackPage } from './pages/admin/FeedbackPage.jsx';
import { FeedbackPage as PortalFeedbackPage } from './pages/portal/FeedbackPage.jsx';

function homeFor(user) {
  return user?.role === 'admin' ? '/admin' : '/portal';
}

function RequireRole({ role, children, allowPasswordChange = false }) {
  const { loading, user } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingScreen label="Проверяем доступ…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.mustChangePassword && !allowPasswordChange) {
    return <Navigate to="/change-password" replace />;
  }
  if (role && user.role !== role) return <Navigate to={homeFor(user)} replace />;
  return children;
}

function RootRedirect() {
  const { loading, user } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return <Navigate to={homeFor(user)} replace />;
}

function PasswordRoute() {
  const { loading, user } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  return <ChangePasswordPage />;
}

function NotFound() {
  const { user } = useAuth();
  return (
    <div className="not-found">
      <span className="not-found-code">404</span>
      <h1>Страница заблудилась в бамбуке</h1>
      <p>Такой страницы не существует или у вас нет доступа.</p>
      <a className="btn btn-primary" href={user ? homeFor(user) : '/login'}>
        Вернуться на главную
      </a>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary
      fallback={(error, retry) => (
        <div style={{ padding: '40px 20px', textAlign: 'center', minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ maxWidth: '500px' }}>
            <h2 style={{ marginBottom: '12px', color: 'var(--ink)' }}>Произошла ошибка приложения</h2>
            <p style={{ color: 'var(--muted)', marginBottom: '24px' }}>
              {error?.message || 'Неизвестная ошибка'}
            </p>
            <button type="button" className="btn btn-primary" onClick={retry}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M23 4v6h-6" />
                  <path d="M1 20v-6h6" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
                Перезагрузить приложение
              </span>
            </button>
          </div>
        </div>
      )}
    >
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/change-password" element={<PasswordRoute />} />
        <Route
          path="/admin"
          element={(
            <RequireRole role="admin">
              <AdminLayout />
            </RequireRole>
          )}
        >
          <Route index element={<DashboardPage />} />
          <Route path="employees" element={<EmployeesPage />} />
          <Route path="employees/:id" element={<EmployeeDetailPage />} />
          <Route path="timesheet" element={<TimesheetPage />} />
          <Route path="payroll" element={<PayrollPage />} />
          <Route path="finance" element={<FinancePage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="google-sheets" element={<GoogleSheetsPage />} />
          <Route path="excel" element={<ExcelPage />} />
          <Route path="accounts" element={<AccountsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="feedback" element={<AdminFeedbackPage />} />
        </Route>
        <Route
          path="/portal"
          element={(
            <RequireRole role="employee">
              <PortalLayout />
            </RequireRole>
          )}
        >
          <Route index element={<PortalOverviewPage />} />
          <Route path="timesheet" element={<PortalTimesheetPage />} />
          <Route path="salary" element={<PortalSalaryPage />} />
          <Route path="profile" element={<PortalProfilePage />} />
          <Route path="feedback" element={<PortalFeedbackPage />} />
        </Route>
        <Route path="/" element={<RootRedirect />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  );
}
