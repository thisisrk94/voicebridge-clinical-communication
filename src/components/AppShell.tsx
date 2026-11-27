import { useState, type ReactNode } from 'react';
import {
  FileText,
  LayoutDashboard,
  Menu,
  Mic,
  Plus,
  ShieldAlert,
  X,
} from 'lucide-react';

export type AppRoute = 'dashboard' | 'new-consultation' | 'history' | 'review';

interface AppShellProps {
  activeRoute: AppRoute;
  breadcrumbTrail: string[];
  pendingReviewCount: number;
  onNavigate: (route: AppRoute) => void;
  children: ReactNode;
}

export function AppShell({
  activeRoute,
  breadcrumbTrail,
  pendingReviewCount,
  onNavigate,
  children,
}: AppShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navItems: Array<{
    id: AppRoute;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'new-consultation', label: 'New Consultation', icon: Mic },
    {
      id: 'history',
      label: 'Consultation Records',
      icon: FileText,
      count: pendingReviewCount > 0 ? pendingReviewCount : undefined,
    },
  ];

  const handleSelectNav = (route: AppRoute) => {
    onNavigate(route);
    setMobileNavOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0F2942] text-slate-100">
      {/* Brand Wordmark */}
      <div className="h-16 px-6 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => handleSelectNav('dashboard')}
          className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 rounded-md"
        >
          <span className="w-7 h-7 rounded-md bg-teal-600 flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="w-4 h-4 text-white"
              aria-hidden="true"
            >
              <path
                d="M4 12h3l2-5 3 10 2.5-6.5L16.5 12H20"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="text-base font-semibold tracking-tight text-white whitespace-nowrap font-[var(--font-display)]">
            VoiceBridge
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded-md"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Primary Navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeRoute === item.id ||
            (activeRoute === 'review' && item.id === 'history');

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-teal-700/35 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-teal-300' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span className="font-mono text-xs tabular-nums text-amber-300 ml-2">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Clinician Context & Educational Notice */}
      <div className="px-5 py-4 border-t border-white/10 space-y-3">
        <div>
          <p className="text-xs font-medium text-white truncate">
            Dr. Karthik Subramanian
          </p>
          <p className="text-xs text-slate-400 truncate">
            General Surgery · Inpatient Unit
          </p>
        </div>
        <div className="pt-3 border-t border-white/10">
          <div className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-300">
            <ShieldAlert className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Educational prototype. Synthetic demo data only. Not a production EMR or legal consent tool.
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F9FC] text-[#0F2942]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10 shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb Left + 1 Primary Action Right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-[#0F2942] rounded-md"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              {breadcrumbTrail.map((crumb, index) => {
                const isLast = index === breadcrumbTrail.length - 1;
                return (
                  <span key={`${crumb}-${index}`} className="flex items-center gap-2 min-w-0">
                    {index > 0 && (
                      <span className="text-slate-300 select-none" aria-hidden="true">
                        /
                      </span>
                    )}
                    <span
                      className={`truncate ${
                        isLast
                          ? 'font-semibold text-[#0F2942]'
                          : 'text-slate-500 hidden sm:inline'
                      }`}
                    >
                      {crumb}
                    </span>
                  </span>
                );
              })}
            </nav>
          </div>

          <div className="shrink-0">
            {activeRoute !== 'new-consultation' && (
              <button
                type="button"
                onClick={() => onNavigate('new-consultation')}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Start New Consultation</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {children}
        </main>

        {/* Quiet Clinical Scope Footer */}
        <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4 mt-auto">
          <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
            <span>
              VoiceBridge – Clinical Communication Assistant · Inpatient Documentation Prototype
            </span>
            <span>
              Synthetic demonstration records only · Does not replace clinician judgement or legal hospital consent
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
