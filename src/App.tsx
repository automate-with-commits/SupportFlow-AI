import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PublicLayout } from './components/PublicLayout';
import type { DashboardTab } from './components/DashboardLayout';
import {
  ContactPage,
  FeaturesPage,
  HomePage,
  HowItWorksPage,
  LiveDemoPage,
  SolutionsPage,
} from './pages/PublicPages';

const DashboardLayout = lazy(() =>
  import('./components/DashboardLayout').then((m) => ({ default: m.DashboardLayout })),
);
const AuthPages = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.AuthPages })));
const OnboardingWizard = lazy(() =>
  import('./pages/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard })),
);
const OverviewPage = lazy(() =>
  import('./pages/dashboard/OverviewPage').then((m) => ({ default: m.OverviewPage })),
);
const InboxPage = lazy(() =>
  import('./pages/dashboard/InboxPage').then((m) => ({ default: m.InboxPage })),
);
const CustomersPage = lazy(() =>
  import('./pages/dashboard/CrmLeadsPage').then((m) => ({ default: m.CustomersPage })),
);
const LeadsPage = lazy(() =>
  import('./pages/dashboard/CrmLeadsPage').then((m) => ({ default: m.LeadsPage })),
);
const TicketsPage = lazy(() =>
  import('./pages/dashboard/TicketsPage').then((m) => ({ default: m.TicketsPage })),
);
const KnowledgeBasePage = lazy(() =>
  import('./pages/dashboard/KnowledgeBasePage').then((m) => ({ default: m.KnowledgeBasePage })),
);
const AutomationsPage = lazy(() =>
  import('./pages/dashboard/AutomationsPage').then((m) => ({ default: m.AutomationsPage })),
);
const AiAssistantPage = lazy(() =>
  import('./pages/dashboard/AiAssistantPage').then((m) => ({ default: m.AiAssistantPage })),
);
const WidgetPage = lazy(() =>
  import('./pages/dashboard/WidgetPage').then((m) => ({ default: m.WidgetPage })),
);
const AnalyticsPage = lazy(() =>
  import('./pages/dashboard/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);
const TeamPage = lazy(() =>
  import('./pages/dashboard/TeamSettingsBillingPage').then((m) => ({ default: m.TeamPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/dashboard/TeamSettingsBillingPage').then((m) => ({ default: m.SettingsPage })),
);
const AdminPanelPage = lazy(() =>
  import('./pages/dashboard/AdminPanelPage').then((m) => ({ default: m.AdminPanelPage })),
);

function PageLoadingFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
      Loading view...
    </div>
  );
}

const VALID_TABS: DashboardTab[] = [
  'overview',
  'inbox',
  'customers',
  'leads',
  'tickets',
  'knowledge',
  'automations',
  'assistant',
  'widget',
  'analytics',
  'team',
  'settings',
  'admin',
];

function getInitialTab(): DashboardTab {
  if (typeof window === 'undefined') return 'overview';
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab') as DashboardTab | null;
  return tab && VALID_TABS.includes(tab) ? tab : 'overview';
}

function AppRouter() {
  const { authReady, authBusy, user, bundle, loadingWorkspace, error, refreshActiveWorkspace } = useAuth();
  const [path, setPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname || '/' : '/',
  );
  const [activeTab, setActiveTab] = useState<DashboardTab>(getInitialTab);

  const navigate = useCallback((nextPath: string) => {
    const clean = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    if (typeof window !== 'undefined' && window.location.pathname !== clean) {
      window.history.pushState({}, '', clean);
    }
    setPath(clean);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const selectTab = useCallback((tab: DashboardTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const url = `/dashboard${tab === 'overview' ? '' : `?tab=${tab}`}`;
      window.history.replaceState({}, '', url);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPath(window.location.pathname || '/');
      setActiveTab(getInitialTab());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Protected route handling for /dashboard and /onboarding
  if (path.startsWith('/dashboard') || path.startsWith('/onboarding')) {
    if (!authReady || authBusy || (user && loadingWorkspace && !bundle)) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
          Loading workspace...
        </div>
      );
    }

    if (!user) {
      return (
        <PublicLayout currentPath="/login" onNavigate={navigate}>
          <Suspense fallback={<PageLoadingFallback />}>
            <AuthPages mode="login" onNavigate={navigate} />
          </Suspense>
        </PublicLayout>
      );
    }

    if (path.startsWith('/onboarding')) {
      return (
        <Suspense fallback={<PageLoadingFallback />}>
          <OnboardingWizard onComplete={() => navigate('/dashboard')} />
        </Suspense>
      );
    }

    return (
      <Suspense fallback={<PageLoadingFallback />}>
        <DashboardLayout
          activeTab={activeTab}
          onSelectTab={selectTab}
          onNavigatePublic={navigate}
        >
          <Suspense fallback={<PageLoadingFallback />}>
            {!bundle ? (
              error ? (
                <div className="max-w-lg mx-auto my-8 p-6 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-3 text-sm text-red-700 dark:text-red-300">
                  <div className="font-semibold">Unable to load workspace</div>
                  <p>{error}</p>
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => refreshActiveWorkspace()}
                      className="px-3.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      className="px-3.5 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-xs font-semibold cursor-pointer"
                    >
                      Return Home
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center text-sm text-slate-500">
                  Initializing workspace data...
                </div>
              )
            ) : activeTab === 'overview' ? (
              <OverviewPage
                onSelectTab={selectTab}
                onOpenOnboarding={() => navigate('/onboarding')}
              />
            ) : activeTab === 'inbox' ? (
              <InboxPage />
            ) : activeTab === 'customers' ? (
              <CustomersPage />
            ) : activeTab === 'leads' ? (
              <LeadsPage />
            ) : activeTab === 'tickets' ? (
              <TicketsPage />
            ) : activeTab === 'knowledge' ? (
              <KnowledgeBasePage />
            ) : activeTab === 'automations' ? (
              <AutomationsPage />
            ) : activeTab === 'assistant' ? (
              <AiAssistantPage />
            ) : activeTab === 'widget' ? (
              <WidgetPage />
            ) : activeTab === 'analytics' ? (
              <AnalyticsPage />
            ) : activeTab === 'team' ? (
              <TeamPage />
            ) : activeTab === 'settings' ? (
              <SettingsPage />
            ) : activeTab === 'admin' ? (
              <AdminPanelPage />
            ) : (
              <OverviewPage
                onSelectTab={selectTab}
                onOpenOnboarding={() => navigate('/onboarding')}
              />
            )}
          </Suspense>
        </DashboardLayout>
      </Suspense>
    );
  }

  // If authenticated user visits /login or /register, route smoothly
  if ((path === '/login' || path === '/register') && authReady && user) {
    return (
      <Suspense fallback={<PageLoadingFallback />}>
        <DashboardLayout
          activeTab={activeTab}
          onSelectTab={selectTab}
          onNavigatePublic={navigate}
        >
          <Suspense fallback={<PageLoadingFallback />}>
            <OverviewPage
              onSelectTab={selectTab}
              onOpenOnboarding={() => navigate('/onboarding')}
            />
          </Suspense>
        </DashboardLayout>
      </Suspense>
    );
  }

  // Public SaaS Marketing & Auth Routes
  return (
    <PublicLayout currentPath={path} onNavigate={navigate}>
      {path === '/features' ? (
        <FeaturesPage onNavigate={navigate} />
      ) : path === '/solutions' ? (
        <SolutionsPage onNavigate={navigate} />
      ) : path === '/how-it-works' ? (
        <HowItWorksPage onNavigate={navigate} />
      ) : path === '/demo' ? (
        <LiveDemoPage onNavigate={navigate} />
      ) : path === '/contact' ? (
        <ContactPage />
      ) : path === '/login' ? (
        <Suspense fallback={<PageLoadingFallback />}>
          <AuthPages mode="login" onNavigate={navigate} />
        </Suspense>
      ) : path === '/register' ? (
        <Suspense fallback={<PageLoadingFallback />}>
          <AuthPages mode="register" onNavigate={navigate} />
        </Suspense>
      ) : (
        <HomePage onNavigate={navigate} />
      )}
    </PublicLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <AppRouter />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
