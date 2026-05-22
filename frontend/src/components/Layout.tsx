import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FileSpreadsheet,
  BarChart3,
  GitFork,
  FileText,
  Mic,
  ShieldAlert,
  Shield,
  LogOut,
  Scale,
  Sparkles,
  Menu,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../hooks/useAuth';

type AIModel = 'gpt-4.1' | 'whisper-v3' | 'benford';

interface NavItem {
  to: string;
  icon: typeof LayoutDashboard;
  label: string;
  ai?: AIModel;
}

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Analysis',
    items: [
      { to: '/',                  icon: LayoutDashboard,  label: 'Dashboard',       ai: 'gpt-4.1' },
      { to: '/journal-entries',   icon: FileSpreadsheet,  label: 'JE Analysis',     ai: 'gpt-4.1' },
      { to: '/sampling',          icon: BarChart3,        label: 'Sampling' },
      { to: '/fraud',             icon: ShieldAlert,      label: 'Fraud Detection', ai: 'benford' },
    ],
  },
  {
    label: 'Documentation',
    items: [
      { to: '/workpapers',        icon: FileText,         label: 'Workpapers',      ai: 'gpt-4.1' },
      { to: '/interviews',        icon: Mic,              label: 'Interviews',      ai: 'whisper-v3' },
    ],
  },
  {
    label: 'Compliance',
    items: [
      { to: '/reconciliation',    icon: GitFork,          label: 'Reconciliation' },
      { to: '/audit-trail',       icon: Shield,           label: 'Audit Trail' },
    ],
  },
];

const AI_DOT_COLOR: Record<AIModel, string> = {
  'gpt-4.1':    'from-violet-400 to-indigo-500',
  'whisper-v3': 'from-sky-400 to-cyan-500',
  benford:      'from-emerald-400 to-teal-500',
};

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close the mobile drawer on every route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Mobile top bar — only visible below md */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-30 h-14 bg-slate-900 border-b border-slate-700 flex items-center px-4 gap-3">
        <button
          onClick={() => setMobileOpen(true)}
          className="text-white p-1.5 rounded-lg hover:bg-slate-800"
          aria-label="Open navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-500 flex items-center justify-center">
            <Scale className="w-4 h-4 text-white" />
          </div>
          <p className="text-white font-bold text-sm">AuditLens AI</p>
        </div>
      </div>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}

      {/* Sidebar — fixed-position drawer on mobile, static on md+ */}
      <aside
        className={clsx(
          'fixed md:static inset-y-0 left-0 z-50 w-64 flex-shrink-0 bg-slate-900 flex flex-col transition-transform duration-200 ease-out',
          'md:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
        )}
        aria-label="Primary navigation"
      >
        {/* Logo */}
        <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-700">
          <div className="w-9 h-9 bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-500 rounded-xl flex items-center justify-center shadow-md">
            <Scale className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-white font-bold text-sm leading-tight">AuditLens AI</p>
            <p className="text-slate-400 text-[10px] uppercase tracking-widest">PCAOB Compliant</p>
          </div>
          {/* Close button (mobile only) */}
          <button
            onClick={() => setMobileOpen(false)}
            className="md:hidden text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 overflow-y-auto space-y-5">
          {NAV_GROUPS.map(({ label, items }) => (
            <div key={label}>
              <p className="px-3 mb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                {label}
              </p>
              <div className="space-y-0.5">
                {items.map(({ to, icon: Icon, label: itemLabel, ai }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    className={({ isActive }) =>
                      clsx(
                        'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      )
                    }
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" />
                    <span className="flex-1">{itemLabel}</span>
                    {ai && (
                      <span
                        className={clsx(
                          'w-1.5 h-1.5 rounded-full bg-gradient-to-r animate-sparkle-pulse',
                          AI_DOT_COLOR[ai],
                        )}
                        title={`Powered by ${ai}`}
                        aria-hidden
                      />
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* AI Status */}
        <div className="px-3 pb-2">
          <div className="rounded-xl border border-violet-500/20 bg-gradient-to-br from-violet-900/30 via-indigo-900/30 to-slate-900 px-3 py-2.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Sparkles className="w-3.5 h-3.5 text-violet-300 animate-sparkle-pulse" />
              <p className="text-[11px] font-semibold text-white">AI Systems</p>
              <span className="ml-auto inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <ul className="space-y-1 text-[10px] text-slate-300">
              <li className="flex justify-between"><span>GPT-4.1-nano</span><span className="text-emerald-300">online</span></li>
              <li className="flex justify-between"><span>Whisper v3</span><span className="text-emerald-300">online</span></li>
              <li className="flex justify-between"><span>Benford engine</span><span className="text-emerald-300">online</span></li>
            </ul>
          </div>
        </div>

        {/* User */}
        <div className="border-t border-slate-700 px-4 py-4">
          {user && (
            <div className="mb-3">
              <p className="text-white text-sm font-medium truncate">{user.full_name}</p>
              <p className="text-slate-400 text-xs capitalize">{user.role.replace('_', ' ')}</p>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 text-slate-400 hover:text-white text-sm transition-colors w-full"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto pt-14 md:pt-0">
        {children}
      </main>
    </div>
  );
}
