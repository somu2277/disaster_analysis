import React, { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Activity,
  Building,
  History as HistoryIcon,
  User,
  Moon,
  Sun,
  Menu,
  X,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', shortLabel: 'Overview', icon: LayoutDashboard },
  { to: '/thermal-detection', label: 'Thermal Detection', shortLabel: 'Thermal AI', icon: Activity },
  { to: '/building-damage', label: 'Building Damage', shortLabel: 'Damage AI', icon: Building },
  { to: '/history', label: 'History', shortLabel: 'History', icon: HistoryIcon }
];

const MainLayout = ({ children }) => {
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');
  const [isCollapsed, setIsCollapsed] = useState(() => localStorage.getItem('sidebarCollapsed') === 'true');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('sidebarCollapsed', String(isCollapsed));
  }, [isCollapsed]);

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isMobileMenuOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const currentNav = NAV_ITEMS.find((item) => item.to === location.pathname) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-bg-deep text-text-main font-sans selection:bg-brand/30 transition-colors duration-200 flex">
      {/* Desktop Persistent Sidebar */}
      <aside
        aria-label="Primary Navigation"
        className={`hidden lg:flex flex-col shrink-0 border-r border-border-dark bg-bg-charcoal sticky top-0 h-screen transition-[width] duration-200 z-40 ${
          isCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {/* Brand Header */}
        <div className={`h-14 border-b border-border-dark flex items-center ${isCollapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
          <NavLink to="/" className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.jpg"
              alt="AI Disaster Intelligence"
              className="w-8 h-8 rounded object-cover shrink-0 border border-border-dark"
            />
            {!isCollapsed && (
              <div className="flex flex-col leading-tight min-w-0">
                <span className="text-[12px] font-bold tracking-tight text-text-main uppercase truncate">
                  Disaster AI
                </span>
                <span className="text-[10px] text-text-muted uppercase tracking-widest truncate">
                  Command Center
                </span>
              </div>
            )}
          </NavLink>

          {!isCollapsed && (
            <button
              type="button"
              onClick={() => setIsCollapsed(true)}
              className="p-1.5 rounded text-text-muted hover:text-text-main hover:bg-bg-surface transition-colors"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
          <div>
            {!isCollapsed && (
              <div className="px-2.5 mb-2 text-[10px] font-semibold text-text-muted uppercase tracking-widest">
                Operations
              </div>
            )}
            <nav className="space-y-1">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  title={isCollapsed ? label : undefined}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-md text-[13px] font-medium transition-colors border ${
                      isCollapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2.5'
                    } ${
                      isActive
                        ? 'bg-brand-soft text-brand border-brand/25 font-semibold'
                        : 'text-text-sec border-transparent hover:text-text-main hover:bg-bg-surface'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!isCollapsed && <span className="truncate">{label}</span>}
                </NavLink>
              ))}
            </nav>
          </div>
        </div>

        {/* Sidebar Footer Controls */}
        <div className="border-t border-border-dark p-3 space-y-2">
          {isCollapsed && (
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              className="w-full flex items-center justify-center p-2 rounded-md text-text-sec hover:text-text-main hover:bg-bg-surface transition-colors"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}

          {!isCollapsed && (
            <div className="px-3 py-2 rounded-md bg-bg-surface border border-border-dark flex items-center justify-between text-[11px]">
              <span className="text-text-muted font-medium">System Status</span>
              <span className="flex items-center gap-1.5 text-brand font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-brand"></span>
                Operational
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className={`w-full flex items-center gap-2.5 rounded-md border border-border-dark bg-bg-deep hover:bg-bg-surface text-text-sec hover:text-text-main transition-colors text-[12px] font-medium ${
              isCollapsed ? 'justify-center p-2.5' : 'px-3 py-2'
            }`}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-brand shrink-0" /> : <Moon className="w-4 h-4 text-brand shrink-0" />}
            {!isCollapsed && <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Command Bar (Desktop slim bar + Mobile nav bar) */}
        <header className="sticky top-0 z-30 border-b border-border-dark bg-bg-charcoal/95 backdrop-blur-sm transition-colors duration-200">
          <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
            {/* Left: Mobile Brand OR Desktop Breadcrumb */}
            <div className="flex items-center gap-3 min-w-0">
              <NavLink to="/" className="flex lg:hidden items-center gap-2 min-w-0">
                <img
                  src="/logo.jpg"
                  alt="AI Disaster Intelligence"
                  className="w-7 h-7 rounded object-cover shrink-0 border border-border-dark"
                />
                <div className="flex flex-col leading-tight min-w-0">
                  <span className="text-[12px] sm:text-[13px] font-semibold tracking-tight text-text-main uppercase truncate">
                    AI Disaster Intelligence
                  </span>
                  <span className="hidden sm:block text-[9px] text-text-muted uppercase tracking-widest">
                    Emergency Analysis Platform
                  </span>
                </div>
              </NavLink>

              <div className="hidden lg:flex items-center gap-2 text-[12px]">
                <span className="text-text-muted uppercase tracking-wider font-medium">Command Center</span>
                <span className="text-border-light">/</span>
                <span className="text-text-main font-semibold">{currentNav.label}</span>
              </div>
            </div>

            {/* Right: Telemetry, Theme Toggle, Profile, Mobile Toggle */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <div className="hidden sm:flex lg:hidden items-center gap-1.5 px-2.5 py-1 rounded bg-bg-surface border border-border-dark text-[11px] font-medium text-brand">
                <span className="w-1.5 h-1.5 rounded-full bg-brand"></span>
                Operational
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                className="lg:hidden text-text-sec hover:text-text-main transition-colors p-2 rounded-md hover:bg-bg-surface border border-transparent hover:border-border-dark"
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label="Toggle Theme"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-brand" /> : <Moon className="w-4 h-4 text-brand" />}
              </button>

              <div className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-bg-surface border border-border-dark text-[12px] text-text-sec">
                <User className="w-3.5 h-3.5 text-brand" />
                <span className="font-medium text-text-main">Operator</span>
              </div>

              <button
                type="button"
                onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                className="lg:hidden text-text-sec hover:text-text-main transition-colors p-2 rounded-md hover:bg-bg-surface border border-border-dark"
                aria-expanded={isMobileMenuOpen}
                aria-label="Toggle navigation menu"
              >
                {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Mobile & Tablet Navigation Drawer */}
          {isMobileMenuOpen && (
            <div className="lg:hidden border-t border-border-dark bg-bg-charcoal shadow-lg">
              <nav className="px-4 py-3 space-y-1" aria-label="Mobile Navigation">
                {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors border ${
                        isActive
                          ? 'bg-brand-soft text-brand border-brand/25 font-semibold'
                          : 'text-text-sec border-transparent hover:text-text-main hover:bg-bg-surface'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </nav>
              <div className="px-4 py-3 border-t border-border-dark flex items-center justify-between sm:hidden text-xs text-text-muted">
                <span>System Status</span>
                <span className="flex items-center gap-1.5 text-brand font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand"></span>
                  Operational
                </span>
              </div>
            </div>
          )}
        </header>

        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
};

export default MainLayout;
