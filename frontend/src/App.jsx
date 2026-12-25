import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';

// Eager layout & public entry routes
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Home from './pages/Home.jsx';
import Forbidden from './pages/Forbidden.jsx';

// Lazy-loaded role dashboards (split chunks by role)
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard.jsx'));
const ManagerDashboard = lazy(() => import('./pages/manager/ManagerDashboard.jsx'));
const CashierDashboard = lazy(() => import('./pages/cashier/CashierDashboard.jsx'));
const LoanOfficerDashboard = lazy(() => import('./pages/loan_officer/LoanOfficerDashboard.jsx'));
const BccDashboard = lazy(() => import('./pages/bcc/BccDashboard.jsx'));
const CustomerDashboard = lazy(() => import('./pages/customer/CustomerDashboard.jsx'));

// Lazy-loaded shared feature pages
const ClientsPage = lazy(() => import('./components/ClientsPage.jsx'));
const LoansPage = lazy(() => import('./components/LoansPage.jsx'));
const RepaymentsPage = lazy(() => import('./components/RepaymentsPage.jsx'));
const SavingsPage = lazy(() => import('./components/SavingsPage.jsx'));
const ReportsPage = lazy(() => import('./components/ReportsPage.jsx'));
const UsersPage = lazy(() => import('./components/UsersPage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const AuditLogsPage = lazy(() => import('./pages/components/AuditLogsPage.jsx'));
const ClientDetailPage = lazy(() => import('./pages/components/ClientDetailPage.jsx'));
const LoanDetailPage = lazy(() => import('./pages/components/LoanDetailPage.jsx'));
const ArrearsPage = lazy(() => import('./pages/arrears/ArrearsPage.jsx'));
const BranchesPage = lazy(() => import('./pages/admin/BranchesPage.jsx'));
const RolesPage = lazy(() => import('./pages/admin/RolesPage.jsx'));

// Full-screen / inline loader used while session or lazy chunk is loading
function FullPageLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

// 1. Protected Route Wrapper (private pages: must be logged in)
function Protected({ children }) {
  const { user, loading } = useAuth();

  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

// 2. Guest Route Wrapper (landing + login: logged-in users skip straight to their dashboard)
function GuestOnly({ children }) {
  const { user, loading } = useAuth();

  if (loading) return <FullPageLoader />;
  if (user) return <Navigate to="/dashboard" replace />;
  return children;
}

// 3. Role Guard (Restricts access based on roles)
function RequireRole({ roles, children }) {
  const { user } = useAuth();
  if (!roles.includes(user?.role)) return <Forbidden />;
  return children;
}

// 4. Role Router (Switches dashboard based on logged-in user)
function DashboardRouter() {
  const { user } = useAuth();

  switch (user?.role) {
    case 'admin': return <AdminDashboard />;
    case 'manager': return <ManagerDashboard />;
    case 'cashier': return <CashierDashboard />;
    case 'loan_officer': return <LoanOfficerDashboard />;
    case 'bcc': return <BccDashboard />;
    case 'customer': return <CustomerDashboard />;
    default: return <div className="p-6 text-gray-500 dark:text-slate-400">Unknown Role. Please contact support.</div>;
  }
}

// 5. Main App Routes
export default function App() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <Routes>
        {/* ───── Public ───── */}
        <Route
          path="/"
          element={
            <GuestOnly>
              <Landing />
            </GuestOnly>
          }
        />
        <Route
          path="/login"
          element={
            <GuestOnly>
              <Login />
            </GuestOnly>
          }
        />

        {/* ───── Private (sidebar + header layout, no path of its own) ───── */}
        <Route
          element={
            <Protected>
              <Home />
            </Protected>
          }
        >
          {/* Dashboard uses the router we built above */}
          <Route path="/dashboard" element={<DashboardRouter />} />

          {/* Shared Pages */}
          <Route path="/clients" element={<ClientsPage />} />
          <Route path="clients/:id" element={<ClientDetailPage />} />
          <Route path="/loans" element={<LoansPage />} />
          <Route path="loans/:id" element={<LoanDetailPage />} />
          <Route path="/repayments" element={<RepaymentsPage />} />
          <Route path="/arrears" element={<RequireRole roles={['admin', 'manager', 'loan_officer', 'bcc']}><ArrearsPage /></RequireRole>} />
          <Route path="/savings" element={<SavingsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/branches" element={<RequireRole roles={['admin']}><BranchesPage /></RequireRole>} />
          <Route path="/roles" element={<RequireRole roles={['admin']}><RolesPage /></RequireRole>} />
          <Route path="/users" element={<RequireRole roles={['admin']}><UsersPage /></RequireRole>} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="audit-logs" element={<RequireRole roles={['admin']}><AuditLogsPage /></RequireRole>} />
        </Route>

        {/* Anything unknown goes to the landing page (logged-in users get sent on to /dashboard) */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
