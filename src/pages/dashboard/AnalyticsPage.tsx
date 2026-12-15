import React, { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';

type DatePreset = 'today' | '7d' | '30d' | 'all' | 'custom';

function formatDurationMs(ms: number | null): string {
  if (ms == null || Number.isNaN(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const min = sec / 60;
  if (min < 60) return `${min.toFixed(1)}m`;
  return `${(min / 60).toFixed(1)}h`;
}

export function AnalyticsPage() {
  const { bundle } = useAuth();
  const [preset, setPreset] = useState<DatePreset>('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const dateBounds = useMemo(() => {
    const now = new Date();
    let start: Date | null = null;
    let end: Date | null = null;
    if (preset === 'today') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (preset === '7d') {
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (preset === '30d') {
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (preset === 'custom') {
      if (customStart) start = new Date(`${customStart}T00:00:00`);
      if (customEnd) end = new Date(`${customEnd}T23:59:59.999`);
    }
    return { start, end };
  }, [preset, customStart, customEnd]);

  const inRange = (iso: string) => {
    const d = new Date(iso);
    if (dateBounds.start && d < dateBounds.start) return false;
    if (dateBounds.end && d > dateBounds.end) return false;
    return true;
  };

  const metrics = useMemo(() => {
    if (!bundle) return null;
    const convs = bundle.conversations.filter((c) => c.channel !== 'dashboard_test' && inRange(c.createdAt));
    const leads = bundle.leads.filter((l) => inRange(l.createdAt));
    const tickets = bundle.tickets.filter((t) => inRange(t.createdAt));

    const totalConvs = convs.length;
    const aiHandled = convs.filter((c) => c.mode === 'AI').length;
    const humanHandled = convs.filter((c) => c.mode === 'HUMAN').length;
    const resolvedConvs = convs.filter((c) => c.status === 'resolved').length;

    const handoffRate = totalConvs > 0 ? Math.round((humanHandled / totalConvs) * 100) : 0;
    const resolutionRate = totalConvs > 0 ? Math.round((resolvedConvs / totalConvs) * 100) : 0;

    const firstRespValues = convs.map((c) => c.firstResponseMs).filter((v): v is number => typeof v === 'number');
    const avgFirstRespMs = firstRespValues.length
      ? firstRespValues.reduce((s, v) => s + v, 0) / firstRespValues.length
      : null;

    const resolutionMsValues = convs
      .filter((c) => c.resolvedAt)
      .map((c) => new Date(c.resolvedAt!).getTime() - new Date(c.createdAt).getTime())
      .filter((ms) => ms > 0);
    const avgResolutionMs = resolutionMsValues.length
      ? resolutionMsValues.reduce((s, v) => s + v, 0) / resolutionMsValues.length
      : null;

    const convertedLeads = leads.filter((l) => l.status === 'Converted').length;
    const leadConvRate = leads.length > 0 ? Math.round((convertedLeads / leads.length) * 100) : 0;

    // Daily trend buckets (last 10 active days in local time)
    const toLocalDateKey = (date: Date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };
    const dayMap = new Map<string, number>();
    for (const c of convs) {
      const parsed = new Date(c.createdAt);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = toLocalDateKey(parsed);
      dayMap.set(key, (dayMap.get(key) || 0) + 1);
    }
    const dailyTrend = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10);

    const ticketBreakdown = [
      { label: 'Open', count: tickets.filter((t) => t.status === 'Open').length },
      { label: 'In Progress', count: tickets.filter((t) => t.status === 'In Progress').length },
      { label: 'Waiting', count: tickets.filter((t) => t.status === 'Waiting for Customer').length },
      { label: 'Resolved / Closed', count: tickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length },
    ];

    const leadBreakdown = [
      { label: 'New', count: leads.filter((l) => l.status === 'New').length },
      { label: 'Contacted', count: leads.filter((l) => l.status === 'Contacted').length },
      { label: 'Qualified', count: leads.filter((l) => l.status === 'Qualified').length },
      { label: 'Converted', count: leads.filter((l) => l.status === 'Converted').length },
    ];

    return {
      totalConvs,
      aiHandled,
      humanHandled,
      resolvedConvs,
      handoffRate,
      resolutionRate,
      avgFirstRespMs,
      avgResolutionMs,
      totalLeads: leads.length,
      convertedLeads,
      leadConvRate,
      totalTickets: tickets.length,
      openTickets: tickets.filter((t) => t.status === 'Open' || t.status === 'In Progress').length,
      dailyTrend,
      ticketBreakdown,
      leadBreakdown,
    };
  }, [bundle, dateBounds]);

  if (!bundle || !metrics) return null;
  const maxTrend = Math.max(1, ...metrics.dailyTrend.map(([, v]) => v));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Support & Conversion Analytics</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Real metrics computed exclusively from {bundle.workspace.name} conversations, leads, and tickets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['today', '7d', '30d', 'all', 'custom'] as DatePreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPreset(p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                preset === p
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              {p === 'today' ? 'Today' : p === '7d' ? 'Last 7 days' : p === '30d' ? 'Last 30 days' : p === 'all' ? 'All time' : 'Custom'}
            </button>
          ))}
        </div>
      </div>

      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <label className="text-xs font-medium flex items-center gap-2">
            Start:
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </label>
          <label className="text-xs font-medium flex items-center gap-2">
            End:
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </label>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Conversations</div>
          <div className="text-3xl font-bold tabular-nums mt-1">{metrics.totalConvs}</div>
          <div className="text-xs text-slate-500 mt-1">
            {metrics.aiHandled} AI · {metrics.humanHandled} Human
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Resolution & Handoff</div>
          <div className="text-3xl font-bold tabular-nums mt-1">{metrics.resolutionRate}%</div>
          <div className="text-xs text-slate-500 mt-1">
            {metrics.resolvedConvs} resolved · {metrics.handoffRate}% handoff rate
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Response & Resolution Speed</div>
          <div className="text-3xl font-bold tabular-nums mt-1">{formatDurationMs(metrics.avgFirstRespMs)}</div>
          <div className="text-xs text-slate-500 mt-1">
            Avg first response · Avg resolve {formatDurationMs(metrics.avgResolutionMs)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Leads & Support Tickets</div>
          <div className="text-3xl font-bold tabular-nums mt-1">
            {metrics.totalLeads} <span className="text-base font-normal text-slate-400">/ {metrics.totalTickets}</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {metrics.leadConvRate}% lead conversion · {metrics.openTickets} open tickets
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Conversation Volume Trend */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-bold">Daily Conversation Volume</h2>
          {metrics.dailyTrend.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-500">
              No conversations recorded in the selected date window.
            </div>
          ) : (
            <svg viewBox="0 0 420 170" className="w-full h-44" role="img" aria-label="Daily conversation trend chart">
              {metrics.dailyTrend.map(([dateStr, count], idx) => {
                const barWidth = Math.max(18, Math.floor(360 / metrics.dailyTrend.length) - 8);
                const x = 24 + idx * (barWidth + 8);
                const barH = Math.max(6, Math.round((count / maxTrend) * 110));
                const y = 135 - barH;
                return (
                  <g key={dateStr}>
                    <rect x={x} y={y} width={barWidth} height={barH} rx={4} className="fill-blue-600 dark:fill-blue-500" />
                    <text x={x + barWidth / 2} y={y - 5} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[10px]">
                      {count}
                    </text>
                    <text x={x + barWidth / 2} y={154} textAnchor="middle" className="fill-slate-400 text-[9px]">
                      {dateStr.slice(5)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* AI vs Human + Breakdown */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <h2 className="text-sm font-bold">Handling Split, Lead Funnel & Ticket Status</h2>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span>AI Handled ({metrics.aiHandled})</span>
              <span>Human Handled ({metrics.humanHandled})</span>
            </div>
            <div className="h-3 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
              <div
                className="bg-blue-600 h-full"
                style={{ width: `${metrics.totalConvs ? (metrics.aiHandled / metrics.totalConvs) * 100 : 0}%` }}
              />
              <div
                className="bg-amber-500 h-full"
                style={{ width: `${metrics.totalConvs ? (metrics.humanHandled / metrics.totalConvs) * 100 : 0}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-500">Lead Pipeline</div>
              {metrics.leadBreakdown.map((row) => (
                <div key={row.label} className="flex items-center justify-between text-xs">
                  <span>{row.label}</span>
                  <span className="font-mono font-semibold tabular-nums">{row.count}</span>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-500">Support Tickets</div>
              {metrics.ticketBreakdown.map((row) => (
                <div key={row.label} className="flex items-center justify-between text-xs">
                  <span>{row.label}</span>
                  <span className="font-mono font-semibold tabular-nums">{row.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
