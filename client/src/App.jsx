import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import CategoryLoader from './components/CategoryLoader.jsx';
import Layout from './components/Layout.jsx';
import PageTransition from './fx/PageTransition.jsx';
import AdminOverview from './pages/admin/AdminOverview.jsx';
import AdminTenants from './pages/admin/AdminTenants.jsx';
import Campaigns from './pages/Campaigns.jsx';
import CustomerDetail from './pages/CustomerDetail.jsx';
import Customers from './pages/Customers.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Insights from './pages/Insights.jsx';
import AdminDatabase from './pages/admin/AdminDatabase.jsx';
import AdminReviews from './pages/admin/AdminReviews.jsx';
import Feedback from './pages/Feedback.jsx';
import Stores from './pages/public/Stores.jsx';
import Login, { AuthLayout } from './pages/Login.jsx';
import Messages from './pages/Messages.jsx';
import Pos from './pages/Pos.jsx';
import QrCheckin from './pages/QrCheckin.jsx';
import Rewards from './pages/Rewards.jsx';
import Settings from './pages/Settings.jsx';
import Signup from './pages/Signup.jsx';
import Subscription from './pages/Subscription.jsx';
import PublicCheckin from './pages/public/PublicCheckin.jsx';
import PublicLookup from './pages/public/PublicLookup.jsx';

// while the saved session is checked: the loader of the section being opened
function Loading() {
  return <CategoryLoader screen />;
}

// Owners land on the dashboard, cashiers (staff) on the till
function BusinessHome() {
  const { user } = useAuth();
  return user?.role === 'owner' ? <Dashboard /> : <Navigate to="/app/pos" replace />;
}

function RequireAuth({ role, children }) {
  const { loading, user } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  if (role === 'superadmin' && user.role !== 'superadmin') return <Navigate to="/app" replace />;
  if (role === 'business' && user.role === 'superadmin') return <Navigate to="/admin" replace />;
  if (role === 'owner' && user.role !== 'owner') return <Navigate to="/app" replace />;
  return children;
}

function Home() {
  const { loading, user } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'superadmin' ? '/admin' : '/app'} replace />;
}

// Pages inside /app and /admin animate within the layout (Layout.jsx), so the
// app-level transition only plays when moving between login, public pages and the app.
// Login and signup count as one area, so their "Log in | Create account" switch is instant.
const areaOf = (path) => (/^\/(login|signup)\/?$/.test(path) ? 'auth' : /^\/(app|admin)(\/|$)/.exec(path)?.[1] || path);

export default function App() {
  const location = useLocation();
  return (
    <PageTransition routeKey={areaOf(location.pathname)} className="page-area">
      <Routes location={location}>
        <Route path="/" element={<Home />} />
        {/* one layout for both: the hero (and the 3D vortex behind it) stays put, only the form swaps */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
        </Route>
        <Route path="/p/:slug" element={<PublicLookup />} />
        <Route path="/c/:token" element={<PublicCheckin />} />
        <Route path="/stores" element={<Stores />} />

        <Route
          path="/app"
          element={
            <RequireAuth role="business">
              <Layout />
            </RequireAuth>
          }
        >
          <Route index element={<BusinessHome />} />
          <Route path="pos" element={<Pos />} />
          <Route path="customers" element={<Customers />} />
          <Route path="customers/:id" element={<CustomerDetail />} />
          <Route path="insights" element={<RequireAuth role="owner"><Insights /></RequireAuth>} />
          <Route path="rewards" element={<RequireAuth role="owner"><Rewards /></RequireAuth>} />
          <Route path="campaigns" element={<RequireAuth role="owner"><Campaigns /></RequireAuth>} />
          <Route path="messages" element={<RequireAuth role="owner"><Messages /></RequireAuth>} />
          <Route path="qr" element={<QrCheckin />} />
          <Route path="subscription" element={<RequireAuth role="owner"><Subscription /></RequireAuth>} />
          <Route path="settings" element={<RequireAuth role="owner"><Settings /></RequireAuth>} />
          <Route path="feedback" element={<RequireAuth role="owner"><Feedback /></RequireAuth>} />
        </Route>

        <Route
          path="/admin"
          element={
            <RequireAuth role="superadmin">
              <Layout admin />
            </RequireAuth>
          }
        >
          <Route index element={<AdminOverview />} />
          <Route path="businesses" element={<AdminTenants />} />
          <Route path="database" element={<AdminDatabase />} />
          <Route path="reviews" element={<AdminReviews />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </PageTransition>
  );
}
