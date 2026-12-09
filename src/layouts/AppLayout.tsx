import { useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  CalendarClock,
  ClipboardCheck,
  FileUp,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareQuote,
  Network,
  Settings,
  Stethoscope,
  UserCircle,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Button } from '../components/common/Button';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

const PRIMARY_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { to: '/upload', label: 'Upload Materials', icon: <FileUp className="h-4 w-4" /> },
  { to: '/topics', label: 'Topic Map', icon: <Network className="h-4 w-4" /> },
  { to: '/quiz', label: 'Diagnostic Quiz', icon: <ClipboardCheck className="h-4 w-4" /> },
  { to: '/gap-report', label: 'Gap Report', icon: <Activity className="h-4 w-4" /> },
  { to: '/revision-plan', label: 'Revision Plan', icon: <CalendarClock className="h-4 w-4" /> },
  { to: '/explain', label: 'Explain Topic', icon: <MessageSquareQuote className="h-4 w-4" /> },
];

const ACCOUNT_NAV: NavItem[] = [
  { to: '/profile', label: 'Profile', icon: <UserCircle className="h-4 w-4" /> },
  { to: '/settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
];

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/upload': 'Study Materials',
  '/topics': 'Syllabus Topic Map',
  '/quiz': 'Diagnostic Quiz',
  '/gap-report': 'Diagnostic Gap Report',
  '/revision-plan': 'Revision Plan',
  '/explain': 'Explain Topic',
  '/profile': 'Student Profile',
  '/settings': 'Settings',
};

function SidebarBrand() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500 text-slate-950 shrink-0">
        <Stethoscope className="h-4 w-4" />
      </span>
      <span className="text-base font-bold tracking-tight whitespace-nowrap">GapFinder AI</span>
    </div>
  );
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
      {[PRIMARY_NAV, ACCOUNT_NAV].map((group, groupIndex) => (
        <div
          key={groupIndex}
          className={
            groupIndex > 0
              ? 'pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1'
              : 'space-y-1'
          }
        >
          {group.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 font-medium'
                }`
              }
            >
              <span className="shrink-0">{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const pageTitle = location.pathname.startsWith('/quiz/result')
    ? 'Quiz Evaluation'
    : (PAGE_TITLES[location.pathname] ?? 'GapFinder AI');

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex">
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="flex h-16 items-center px-5 border-b border-slate-200 dark:border-slate-800">
          <SidebarBrand />
        </div>

        <SidebarNav />

        <div className="border-t border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                {user?.full_name}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {user?.email}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800">
            <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800">
              <SidebarBrand />
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <SidebarNav onNavigate={() => setMobileNavOpen(false)} />
            <div className="border-t border-slate-200 dark:border-slate-800 p-4">
              <Button
                variant="secondary"
                className="w-full"
                leftIcon={<LogOut className="h-4 w-4" />}
                onClick={handleLogout}
              >
                Sign Out
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              {pageTitle}
            </h1>
          </div>

          <div className="hidden md:block truncate text-xs text-slate-500 dark:text-slate-400">
            {user?.target_exam || 'Diagnostic Study Workspace'}
          </div>

          <div className="shrink-0">
            <Button size="sm" onClick={() => navigate('/quiz')}>
              New Diagnostic
            </Button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto animate-enter">
          {children}
        </main>
      </div>
    </div>
  );
}
