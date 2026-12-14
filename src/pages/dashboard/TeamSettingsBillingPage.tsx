import React, { useEffect, useState } from 'react';
import { Check, CreditCard, Lock, Mail, Plus, ShieldAlert, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import { saveFirestoreWorkspaceSettings } from '../../lib/firestoreWorkspace';
import { PLAN_CATALOG, type BusinessSettings, type PlanTier, type UserRole } from '../../types/domain';

interface IntegrationStatus {
  geminiConfigured: boolean;
  geminiModel: string;
  emailConfigured: boolean;
  stripeConfigured: boolean;
}

export function TeamPage() {
  const { bundle, user, refreshActiveWorkspace } = useAuth();
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'ADMIN' | 'AGENT'>('AGENT');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!bundle || !user) return null;
  const isOwner = bundle.role === 'OWNER';

  const getAvatar = (fullName: string) => {
    const lower = fullName.toLowerCase();
    if (lower.includes('sarah')) return '/src/assets/images/avatar_agent_sarah_1797265906084.jpg';
    if (lower.includes('david')) return '/src/assets/images/avatar_agent_david_1797265905649.jpg';
    return null;
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ notice: string }>(`/api/workspaces/${bundle.workspace.id}/team/invite`, {
        method: 'POST',
        body: JSON.stringify({
          fullName: inviteName.trim(),
          email: inviteEmail.trim(),
          role: inviteRole,
        }),
      });
      setInviteName('');
      setInviteEmail('');
      setNotice(res.notice);
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite team member.');
    } finally {
      setBusy(false);
    }
  };

  const updateMemberRole = async (memberUid: string, role: UserRole) => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/workspaces/${bundle.workspace.id}/team/${memberUid}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update member role.');
    } finally {
      setBusy(false);
    }
  };

  const removeMember = async (memberUid: string) => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/workspaces/${bundle.workspace.id}/team/${memberUid}`, {
        method: 'DELETE',
      });
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove team member.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Team & Access Control</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Manage workspace members with server-enforced OWNER, ADMIN, and AGENT permissions.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200">
          {notice}
        </div>
      )}

      {!isOwner ? (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>
            You are signed in as {bundle.role}. Only the workspace OWNER can invite new teammates or modify member roles.
          </span>
        </div>
      ) : (
        <form
          onSubmit={handleInvite}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-sm font-bold flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-600" />
            Invite Team Member
          </h2>
          <div className="grid sm:grid-cols-4 gap-3">
            <input
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Full Name"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <input
              required
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as 'ADMIN' | 'AGENT')}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              <option value="AGENT">AGENT (Assigned Inbox & Tickets)</option>
              <option value="ADMIN">ADMIN (Full Operations & KB)</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {busy ? 'Inviting...' : 'Send Invite'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-bold">
          Workspace Members ({bundle.members.length})
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {bundle.members.map((m) => {
            const avatar = getAvatar(m.fullName);
            const initials = m.fullName
              .split(' ')
              .map((p) => p[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            return (
              <div key={m.uid} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {avatar ? (
                    <img
                      src={avatar}
                      alt={m.fullName}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold">
                      {initials}
                    </div>
                  )}
                  <div>
                    <div className="text-sm font-semibold">{m.fullName}</div>
                    <div className="text-xs text-slate-500">
                      {m.email} · {m.status}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {isOwner && m.uid !== user.uid ? (
                    <>
                      <select
                        value={m.role}
                        disabled={busy}
                        onChange={(e) => updateMemberRole(m.uid, e.target.value as UserRole)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                      >
                        <option value="OWNER">OWNER</option>
                        <option value="ADMIN">ADMIN</option>
                        <option value="AGENT">AGENT</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => removeMember(m.uid)}
                        aria-label="Remove member"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{m.role}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { user, bundle, refreshActiveWorkspace } = useAuth();
  const [biz, setBiz] = useState<BusinessSettings | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [savingBiz, setSavingBiz] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [subNotice, setSubNotice] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (bundle) setBiz(bundle.business);
    apiFetch<IntegrationStatus>('/api/integrations/status')
      .then(setIntegrations)
      .catch(() => {});
  }, [bundle?.workspace.id, bundle?.business.updatedAt]);

  if (!bundle || !user || !biz) return null;
  const canEditSettings = bundle.role === 'OWNER' || bundle.role === 'ADMIN';
  const isOwner = bundle.role === 'OWNER';

  const saveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSettings || savingBiz) return;
    setSavingBiz(true);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/workspaces/${bundle.workspace.id}/settings`, {
        method: 'PUT',
        body: JSON.stringify({
          workspacePatch: { name: biz.businessName },
          business: biz,
        }),
      });
      if (user.authProvider === 'google') {
        await saveFirestoreWorkspaceSettings({
          workspaceId: bundle.workspace.id,
          workspacePatch: { name: biz.businessName },
          business: biz,
        });
      }
      await refreshActiveWorkspace();
      setNotice('Business settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingBiz(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPw) return;
    setSavingPw(true);
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Password updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change password.');
    } finally {
      setSavingPw(false);
    }
  };

  const handlePlanChange = async (plan: PlanTier) => {
    setSubNotice('');
    setError('');
    try {
      await apiFetch(`/api/workspaces/${bundle.workspace.id}/subscription`, {
        method: 'PUT',
        body: JSON.stringify({ plan }),
      });
      await refreshActiveWorkspace();
      setSubNotice(`Subscription updated to ${PLAN_CATALOG[plan].name}.`);
    } catch (err) {
      setSubNotice(err instanceof Error ? err.message : 'Billing change could not be processed.');
    }
  };

  const usagePct = Math.min(
    100,
    Math.round((bundle.subscription.conversationsUsed / Math.max(1, bundle.subscription.monthlyConversationLimit)) * 100),
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Workspace Settings & Billing</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Update business profile details, security settings, integration status, and subscription usage.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Business Profile Form */}
      <form
        onSubmit={saveBusiness}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
      >
        <h2 className="text-base font-bold pb-2 border-b border-slate-200 dark:border-slate-800">
          Business Profile
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Business / Workspace Name</label>
            <input
              required
              disabled={!canEditSettings}
              value={biz.businessName}
              onChange={(e) => setBiz({ ...biz, businessName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Industry</label>
            <input
              disabled={!canEditSettings}
              value={biz.industry || ''}
              onChange={(e) => setBiz({ ...biz, industry: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Website URL</label>
            <input
              disabled={!canEditSettings}
              value={biz.websiteUrl || ''}
              onChange={(e) => setBiz({ ...biz, websiteUrl: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Support Email</label>
            <input
              disabled={!canEditSettings}
              value={biz.businessEmail || ''}
              onChange={(e) => setBiz({ ...biz, businessEmail: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Working Hours</label>
            <input
              disabled={!canEditSettings}
              value={biz.workingHours || ''}
              onChange={(e) => setBiz({ ...biz, workingHours: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Country</label>
            <input
              disabled={!canEditSettings}
              value={biz.country || ''}
              onChange={(e) => setBiz({ ...biz, country: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Business Overview & Offerings</label>
          <textarea
            rows={3}
            disabled={!canEditSettings}
            value={biz.description || ''}
            onChange={(e) => setBiz({ ...biz, description: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />
        </div>
        {canEditSettings && (
          <button
            type="submit"
            disabled={savingBiz}
            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
          >
            {savingBiz ? 'Saving...' : 'Save Business Settings'}
          </button>
        )}
      </form>

      {/* Subscription & Usage */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-blue-600" />
              Subscription & Usage
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Current Plan: {PLAN_CATALOG[bundle.subscription.plan].name} ({bundle.subscription.status})
              {bundle.subscription.trialEndsAt
                ? ` · Trial ends ${new Date(bundle.subscription.trialEndsAt).toLocaleDateString()}`
                : ''}
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums">
            {bundle.subscription.conversationsUsed} / {bundle.subscription.monthlyConversationLimit} monthly conversations ({usagePct}%)
          </div>
        </div>

        <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div className="h-full bg-blue-600" style={{ width: `${usagePct}%` }} />
        </div>

        {subNotice && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
            {subNotice}
          </div>
        )}

        <div className="grid md:grid-cols-3 gap-4">
          {(['starter', 'professional', 'business'] as PlanTier[]).map((tier) => {
            const p = PLAN_CATALOG[tier];
            const active = bundle.subscription.plan === tier;
            return (
              <div
                key={tier}
                className={`p-4 rounded-xl border flex flex-col justify-between space-y-4 ${
                  active
                    ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm">{p.name}</span>
                    <span className="font-bold tabular-nums">${p.priceMonthly}/mo</span>
                  </div>
                  <p className="text-xs text-slate-500">{p.audience}</p>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 pt-1">
                    {p.features.slice(0, 4).map((f) => (
                      <li key={f} className="flex items-start gap-1.5">
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  disabled={active || !isOwner}
                  onClick={() => handlePlanChange(tier)}
                  className={`w-full py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    active
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 cursor-default'
                      : 'bg-slate-900 dark:bg-blue-600 text-white disabled:opacity-40'
                  }`}
                >
                  {active ? 'Current Plan' : isOwner ? `Select ${p.name}` : 'Owner Required'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Security & Integration Status */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-600" />
            Account Security
          </h2>
          {user.authProvider === 'google' ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              You are authenticated with Google Sign-In ({user.email}). Password management and 2FA are controlled by your Google Account.
            </p>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">New Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingPw}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
              >
                {savingPw ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Mail className="w-4 h-4 text-blue-600" />
            External Provider Configuration
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="py-2.5 flex justify-between">
              <span>Gemini AI Engine ({integrations?.geminiModel || 'server'})</span>
              <span className={integrations?.geminiConfigured ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                {integrations ? (integrations.geminiConfigured ? 'Configured' : 'GEMINI_API_KEY Missing') : 'Checking...'}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span>Transactional Email Delivery</span>
              <span className={integrations?.emailConfigured ? 'text-emerald-600 font-semibold' : 'text-slate-500'}>
                {integrations ? (integrations.emailConfigured ? 'Configured' : 'Unconfigured (EMAIL_PROVIDER_API_KEY)') : 'Checking...'}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span>Stripe Live Billing</span>
              <span className={integrations?.stripeConfigured ? 'text-emerald-600 font-semibold' : 'text-slate-500'}>
                {integrations ? (integrations.stripeConfigured ? 'Configured' : 'Unconfigured (STRIPE_SECRET_KEY)') : 'Checking...'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
