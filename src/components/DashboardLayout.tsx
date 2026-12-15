import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Code2,
  FlaskConical,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Shield,
  Sun,
  UserPlus,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiFetch } from '../lib/api';

export type DashboardTab =
  | 'overview'
  | 'inbox'
  | 'customers'
  | 'leads'
  | 'tickets'
  | 'knowledge'
  | 'automations'
  | 'assistant'
  | 'widget'
  | 'analytics'
  | 'team'
  | 'settings'
  | 'admin';

interface DashboardLayoutProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  onNavigatePublic: (path: string) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: DashboardTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'leads', label: 'Leads', icon: UserPlus },
  { id: 'tickets', label: 'Support Tickets', icon: LifeBuoy },
  { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
  { id: 'automations', label: 'Automations', icon: Workflow },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'widget', label: 'Website Widget', icon: Code2 },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'team', label: 'Team', icon: Users },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function DashboardLayout({
  activeTab,
  onSelectTab,
  onNavigatePublic,
  children,
}: DashboardLayoutProps) {
  const {
    user,
    workspaces,
    activeWorkspaceId,
    bundle,
    error: authError,
    selectWorkspace,
    createWorkspace,
    launchDemoWorkspace,
    refreshActiveWorkspace,
    logout,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [newWsOpen, setNewWsOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [busyDemo, setBusyDemo] = useState(false);
  const [actionError, setActionError] = useState('');

  const notifications = bundle?.notifications || [];
  const unreadCount = notifications.filter((n) => !n.read).length;

  const markRead = async (notifId: string) => {
    if (!activeWorkspaceId) return;
    await apiFetch(`/api/workspaces/${activeWorkspaceId}/notifications/${notifId}`, {
      method: 'PATCH',
    }).catch(() => {});
    await refreshActiveWorkspace();
  };

  const handleCreateWs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    setActionError('');
    try {
      await createWorkspace(newWsName.trim());
      setNewWsName('');
      setNewWsOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to create workspace.');
    }
  };

  const handleDemo = async () => {
    setActionError('');
    setBusyDemo(true);
    try {
      await launchDemoWorkspace();
      onSelectTab('overview');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to open demo workspace.');
    } finally {
      setBusyDemo(false);
    }
  };

  const activeLabel =
    activeTab === 'admin'
      ? 'Platform Admin'
      : NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-150 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigatePublic('/')}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-white cursor-pointer"
          >
            SupportFlow AI
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Workspace Switcher */}
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Workspace</span>
            <button
              type="button"
              onClick={() => setNewWsOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              New
            </button>
          </div>
          <select
            value={activeWorkspaceId || ''}
            onChange={(e) => selectWorkspace(e.target.value)}
            aria-label="Active workspace"
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold truncate"
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          {newWsOpen && (
            <form onSubmit={handleCreateWs} className="flex gap-1.5 pt-1">
              <input
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="Workspace name"
                className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium cursor-pointer"
              >
                Add
              </button>
            </form>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {user?.isPlatformAdmin && (
            <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  onSelectTab('admin');
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'admin'
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span>Platform Admin</span>
              </button>
            </div>
          )}
        </nav>

        {/* Demo & Account Footer */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <button
            type="button"
            onClick={handleDemo}
            disabled={busyDemo}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5 text-blue-600" />
            {busyDemo
              ? 'Loading Demo...'
              : bundle?.workspace.isDemo
                ? 'Reset Demo Workspace'
                : 'Open Demo Workspace'}
          </button>

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{user?.fullName}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {bundle?.role || 'OWNER'} · {user?.email}
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                onNavigatePublic('/');
              }}
              aria-label="Log out"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate">
              <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                {bundle?.workspace.name || 'Workspace'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-white">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              aria-label="Notifications"
              className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 max-w-[90vw] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-3 space-y-2 z-50">
                <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-semibold">Notifications</span>
                  <span className="text-xs text-slate-500 tabular-nums">{unreadCount} unread</span>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No notifications yet.</p>
                ) : (
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.slice(0, 15).map((n) => (
                      <div key={n.id} className="py-2.5 px-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className={`text-xs font-semibold ${n.read ? 'text-slate-500' : 'text-slate-900 dark:text-white'}`}>
                            {n.title}
                          </span>
                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => markRead(n.id)}
                              className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">{n.body}</p>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {new Date(n.createdAt).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {bundle?.workspace.isDemo && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <span>
              PORTFOLIO DEMO WORKSPACE: Veloce Commerce uses sample customers, conversations, leads, and tickets for demonstration purposes only — these records do not represent real customers.
            </span>
            <button
              type="button"
              onClick={handleDemo}
              className="font-semibold underline cursor-pointer"
            >
              Reset Demo Data
            </button>
          </div>
        )}

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-4">
          {(actionError || (bundle && authError)) && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
              <span>{actionError || authError}</span>
              {actionError && (
                <button
                  type="button"
                  onClick={() => setActionError('')}
                  className="font-semibold underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
