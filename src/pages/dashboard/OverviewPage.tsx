import React, { useMemo } from 'react';
import { ArrowRight, BookOpen, Bot, Code2, Inbox, LifeBuoy, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { DashboardTab } from '../../components/DashboardLayout';

interface OverviewProps {
  onSelectTab: (tab: DashboardTab) => void;
  onOpenOnboarding: () => void;
}

export function OverviewPage({ onSelectTab, onOpenOnboarding }: OverviewProps) {
  const { bundle } = useAuth();

  const metrics = useMemo(() => {
    if (!bundle) {
      return {
        totalConversations: 0,
        openConversations: 0,
        resolvedConversations: 0,
        aiHandled: 0,
        humanHandoffs: 0,
        totalLeads: 0,
        openTickets: 0,
        avgResponseMs: null as number | null,
        dailySeries: [] as { label: string; count: number }[],
      };
    }

    const realConvs = bundle.conversations.filter((c) => c.channel !== 'dashboard_test');
    const totalConversations = realConvs.length;
    const openConversations = realConvs.filter((c) => c.status === 'open').length;
    const resolvedConversations = realConvs.filter((c) => c.status === 'resolved').length;
    const aiHandled = realConvs.filter((c) => c.mode === 'AI').length;
    const humanHandoffs = realConvs.filter((c) => c.mode === 'HUMAN').length;
    const totalLeads = bundle.leads.length;
    const openTickets = bundle.tickets.filter((t) => t.status !== 'Resolved' && t.status !== 'Closed').length;

    const latencies = realConvs
      .map((c) => c.firstResponseMs)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const avgResponseMs = latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : null;

    const toLocalDateKey = (date: Date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    // Last 7 days activity computed from actual conversation timestamps in local time
    const days: { key: string; label: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000);
      const key = toLocalDateKey(d);
      days.push({
        key,
        label: d.toLocaleDateString(undefined, { weekday: 'short' }),
        count: 0,
      });
    }
    for (const c of realConvs) {
      const parsed = new Date(c.createdAt);
      if (Number.isNaN(parsed.getTime())) continue;
      const dayKey = toLocalDateKey(parsed);
      const slot = days.find((d) => d.key === dayKey);
      if (slot) slot.count += 1;
    }

    return {
      totalConversations,
      openConversations,
      resolvedConversations,
      aiHandled,
      humanHandoffs,
      totalLeads,
      openTickets,
      avgResponseMs,
      dailySeries: days.map(({ label, count }) => ({ label, count })),
    };
  }, [bundle]);

  if (!bundle) return null;

  const maxDaily = Math.max(1, ...metrics.dailySeries.map((d) => d.count));

  const kpis = [
    { label: 'Total Conversations', value: metrics.totalConversations },
    { label: 'Open Conversations', value: metrics.openConversations },
    { label: 'Resolved Conversations', value: metrics.resolvedConversations },
    { label: 'AI-Handled', value: metrics.aiHandled },
    { label: 'Human Handoffs', value: metrics.humanHandoffs },
    { label: 'Total Leads', value: metrics.totalLeads },
    { label: 'Open Support Tickets', value: metrics.openTickets },
    {
      label: 'Avg Response Time',
      value: metrics.avgResponseMs !== null ? `${(metrics.avgResponseMs / 1000).toFixed(2)}s` : '—',
    },
  ];

  const recentConvs = bundle.conversations.filter((c) => c.channel !== 'dashboard_test').slice(0, 5);
  const recentLeads = bundle.leads.slice(0, 5);
  const recentTickets = bundle.tickets.slice(0, 5);

  return (
    <div className="space-y-6">
      {!bundle.workspace.onboardingCompleted && (
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-800 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Complete your business onboarding (Step {bundle.workspace.onboardingStep} of 5)
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Finish configuring your business policies, knowledge base, and website chat widget.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenOnboarding}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
          >
            Resume Onboarding
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Workspace Overview</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectTab('knowledge')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Add Knowledge
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('assistant')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Bot className="w-3.5 h-3.5" />
            Test AI Assistant
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('widget')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            Install Widget
          </button>
        </div>
      </div>

      {/* 8 Real KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">{k.label}</div>
            <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Conversation Activity (Last 7 Days)
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {metrics.totalConversations} total
            </span>
          </div>
          {metrics.totalConversations === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <p>No customer conversations recorded yet. Test your widget or open the Demo Workspace to see live activity.</p>
            </div>
          ) : (
            <div className="h-44 flex items-end gap-3 pt-4">
              {metrics.dailySeries.map((d) => {
                const pct = Math.round((d.count / maxDaily) * 100);
                return (
                  <div key={d.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                    <div className="text-xs font-mono tabular-nums text-slate-500">{d.count}</div>
                    <div className="w-full max-w-[44px] bg-slate-100 dark:bg-slate-800 rounded-t-md h-28 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-slate-900 dark:bg-blue-500 rounded-t-md transition-all"
                        style={{ height: `${Math.max(d.count > 0 ? 10 : 0, pct)}%` }}
                      />
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{d.label}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Conversation Status & Mode
          </h2>
          {metrics.totalConversations === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg p-4 text-center">
              Status breakdown appears once conversations start.
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              {[
                { label: 'Open', count: metrics.openConversations, color: 'bg-blue-600' },
                { label: 'Resolved', count: metrics.resolvedConversations, color: 'bg-emerald-600' },
                { label: 'AI Mode', count: metrics.aiHandled, color: 'bg-slate-900 dark:bg-slate-400' },
                { label: 'Human Mode', count: metrics.humanHandoffs, color: 'bg-amber-600' },
              ].map((item) => {
                const widthPct = Math.round((item.count / metrics.totalConversations) * 100);
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">{item.label}</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {item.count} ({widthPct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className={`h-full ${item.color}`} style={{ width: `${widthPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Activity Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Conversations */}
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Inbox className="w-4 h-4 text-slate-500" />
              Recent Conversations
            </h2>
            <button type="button" onClick={() => onSelectTab('inbox')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
              View Inbox
            </button>
          </div>
          {recentConvs.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No conversations yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentConvs.map((c) => (
                <div key={c.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="truncate">{c.customerName}</span>
                    <span className="font-mono text-slate-500">{c.mode} · {c.status}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 truncate">{c.lastMessage}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Leads */}
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-slate-500" />
              Recent Leads
            </h2>
            <button type="button" onClick={() => onSelectTab('leads')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
              View Leads
            </button>
          </div>
          {recentLeads.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No captured leads yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentLeads.map((l) => (
                <div key={l.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="truncate">{l.name}</span>
                    <span className="text-blue-600 dark:text-blue-400">{l.status}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 truncate">{l.inquiry}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Support Tickets */}
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <LifeBuoy className="w-4 h-4 text-slate-500" />
              Recent Tickets
            </h2>
            <button type="button" onClick={() => onSelectTab('tickets')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
              View Tickets
            </button>
          </div>
          {recentTickets.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No support tickets yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentTickets.map((t) => (
                <div key={t.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="truncate font-mono">{t.ticketNumber} · {t.priority}</span>
                    <span className="text-slate-500">{t.status}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 truncate">{t.subject}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
