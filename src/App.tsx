import React, { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PublicLayout } from './components/PublicLayout';
import { DashboardLayout, type DashboardTab } from './components/DashboardLayout';
import {
  ContactPage,
  FeaturesPage,
  HomePage,
  HowItWorksPage,
  PricingPage,
  SolutionsPage,
} from './pages/PublicPages';
import { AuthPages } from './pages/AuthPages';
import { OnboardingWizard } from './pages/OnboardingWizard';
import { OverviewPage } from './pages/dashboard/OverviewPage';
import { InboxPage } from './pages/dashboard/InboxPage';
import { CustomersPage, LeadsPage } from './pages/dashboard/CrmLeadsPage';
import { TicketsPage } from './pages/dashboard/TicketsPage';
import { KnowledgeBasePage } from './pages/dashboard/KnowledgeBasePage';
import { AutomationsPage } from './pages/dashboard/AutomationsPage';
import { AiAssistantPage } from './pages/dashboard/AiAssistantPage';
import { WidgetPage } from './pages/dashboard/WidgetPage';
import { AnalyticsPage } from './pages/dashboard/AnalyticsPage';
import { SettingsPage, TeamPage } from './pages/dashboard/TeamSettingsBillingPage';
import { AdminPanelPage } from './pages/dashboard/AdminPanelPage';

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
  const { authReady, user, bundle, loadingWorkspace } = useAuth();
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
    if (!authReady || (user && loadingWorkspace && !bundle)) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
          Loading workspace...
        </div>
      );
    }

    if (!user) {
      return (
        <PublicLayout currentPath="/login" onNavigate={navigate}>
          <AuthPages mode="login" onNavigate={navigate} />
        </PublicLayout>
      );
    }

    if (path.startsWith('/onboarding')) {
      return <OnboardingWizard onComplete={() => navigate('/dashboard')} />;
    }

    return (
      <DashboardLayout
        activeTab={activeTab}
        onSelectTab={selectTab}
        onNavigatePublic={navigate}
      >
        {!bundle ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Initializing workspace data...
          </div>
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
      </DashboardLayout>
    );
  }

  // If authenticated user visits /login or /register, route smoothly
  if ((path === '/login' || path === '/register') && authReady && user) {
    return (
      <DashboardLayout
        activeTab={activeTab}
        onSelectTab={selectTab}
        onNavigatePublic={navigate}
      >
        <OverviewPage
          onSelectTab={selectTab}
          onOpenOnboarding={() => navigate('/onboarding')}
        />
      </DashboardLayout>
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
      ) : path === '/pricing' ? (
        <PricingPage onNavigate={navigate} />
      ) : path === '/contact' ? (
        <ContactPage />
      ) : path === '/login' ? (
        <AuthPages mode="login" onNavigate={navigate} />
      ) : path === '/register' ? (
        <AuthPages mode="register" onNavigate={navigate} />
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
