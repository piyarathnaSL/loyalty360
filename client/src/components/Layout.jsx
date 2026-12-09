import {
  BarChart3, Building2, CreditCard, Database, Gift, LayoutDashboard, LineChart, LogOut, Megaphone, Menu, MessageSquare, MessageSquareHeart, QrCode,
  ScanBarcode, Settings, ShieldCheck, Users,
} from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Logo } from './ui.jsx';

const BUSINESS_NAV = [
  { to: '/app', label: 'Dashboard', Icon: LayoutDashboard, end: true, owner: true },
  { to: '/app/pos', label: 'Point of sale', Icon: ScanBarcode },
  { to: '/app/customers', label: 'Customers', Icon: Users },
  { to: '/app/insights', label: 'Insights', Icon: LineChart, owner: true },
  { to: '/app/rewards', label: 'Rewards', Icon: Gift, owner: true },
  { to: '/app/campaigns', label: 'Campaigns', Icon: Megaphone, owner: true },
  { to: '/app/messages', label: 'Messages', Icon: MessageSquare, owner: true },
  { to: '/app/qr', label: 'QR Check-in', Icon: QrCode },
  { to: '/app/subscription', label: 'Subscription', Icon: CreditCard, owner: true },
  { to: '/app/settings', label: 'Settings', Icon: Settings, owner: true },
  { to: '/app/feedback', label: 'Review Loyalty360', Icon: MessageSquareHeart, owner: true },
];

const ADMIN_NAV = [
  { to: '/admin', label: 'Overview', Icon: BarChart3, end: true },
  { to: '/admin/businesses', label: 'Businesses', Icon: Building2 },
  { to: '/admin/reviews', label: 'Reviews', Icon: MessageSquareHeart },
  { to: '/admin/database', label: 'Database inside', Icon: Database },
];

export function Brand({ style }) {
  return (
    <div className="brand" style={style}>
      <img className="brand-logo" src="/brand/logo-128.png" alt="" />
      <span className="wordmark">LOYALTY<b>360</b></span>
    </div>
  );
}

export default function Layout({ admin = false }) {
  const { user, tenant, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const nav = admin ? ADMIN_NAV : BUSINESS_NAV.filter((n) => !n.owner || user.role === 'owner');

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <Brand />
        <nav className="nav" onClick={() => setOpen(false)}>
          {nav.map(({ to, label, Icon, end }) => (
            <NavLink key={to} to={to} end={end}>
              <span className="ico"><Icon size={18} strokeWidth={1.8} /></span>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="spacer" />
        <div className="tenant-chip stack" style={{ gap: 10 }}>
          <div className="row">
            {admin ? (
              <div className="logo tenant-logo" style={{ background: '#27272a', width: 34, height: 34, borderRadius: 10 }}>
                <ShieldCheck size={18} />
              </div>
            ) : (
              <Logo branding={tenant?.branding} />
            )}
            <div className="grow">
              <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {admin ? 'Super admin' : tenant?.name}
              </div>
              <div className="small muted">
                {user.name} · {admin ? 'platform' : user.role === 'owner' ? `${tenant?.limits?.name} plan` : 'cashier'}
              </div>
            </div>
          </div>
          <button
            className="btn sm block"
            onClick={() => {
              logout();
              navigate('/login');
            }}
          >
            <LogOut size={15} /> Log out
          </button>
        </div>
      </aside>
      <main className="main" key={location.pathname.split('/')[2] || 'home'}>
        <div className="topbar-mobile">
          <button className="btn sm" onClick={() => setOpen((o) => !o)} aria-label="Menu"><Menu size={16} /> Menu</button>
          <Brand style={{ padding: 0 }} />
        </div>
        <Outlet />
      </main>
    </div>
  );
}
