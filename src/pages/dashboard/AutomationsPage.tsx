import React, { useState } from 'react';
import { Play, Plus, Trash2, Workflow, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import {
  deleteFirestoreAutomationRule,
  saveFirestoreAutomationRule,
} from '../../lib/firestoreWorkspace';
import type {
  AutomationAction,
  AutomationConditionOperator,
  AutomationRule,
  AutomationTrigger,
} from '../../types/domain';

const TRIGGERS: { value: AutomationTrigger; label: string }[] = [
  { value: 'lead_created', label: 'When Lead Captured' },
  { value: 'human_escalation', label: 'When Human Escalation Requested' },
  { value: 'ticket_created', label: 'When Support Ticket Created' },
  { value: 'conversation_resolved', label: 'When Conversation Resolved' },
  { value: 'customer_inquiry', label: 'When New Customer Inquiry Starts' },
];

const OPERATORS: { value: AutomationConditionOperator; label: string }[] = [
  { value: 'always', label: 'Always execute' },
  { value: 'contains', label: 'Field contains text' },
  { value: 'equals', label: 'Field equals text' },
];

const ACTIONS: { value: AutomationAction; label: string }[] = [
  { value: 'notify_owner', label: 'Notify Workspace Owner & Alerts' },
  { value: 'create_crm_record', label: 'Upsert Customer CRM Record' },
  { value: 'assign_agent', label: 'Assign Conversation / Ticket to Agent' },
  { value: 'create_escalation', label: 'Create Escalated Support Ticket' },
  { value: 'record_resolution', label: 'Log Resolution Audit Summary' },
];

export function AutomationsPage() {
  const { user, bundle, refreshActiveWorkspace } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);

  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState<AutomationTrigger>('lead_created');
  const [conditionField, setConditionField] = useState('inquiry');
  const [conditionOperator, setConditionOperator] = useState<AutomationConditionOperator>('always');
  const [conditionValue, setConditionValue] = useState('');
  const [action, setAction] = useState<AutomationAction>('notify_owner');
  const [actionTarget, setActionTarget] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!bundle) return null;
  const canEdit = bundle.role === 'OWNER' || bundle.role === 'ADMIN';

  const openNew = () => {
    setEditingRule(null);
    setName('');
    setTrigger('lead_created');
    setConditionField('inquiry');
    setConditionOperator('always');
    setConditionValue('');
    setAction('notify_owner');
    setActionTarget('');
    setModalOpen(true);
  };

  const openEdit = (rule: AutomationRule) => {
    setEditingRule(rule);
    setName(rule.name);
    setTrigger(rule.trigger);
    setConditionField(rule.conditionField || 'inquiry');
    setConditionOperator(rule.conditionOperator);
    setConditionValue(rule.conditionValue || '');
    setAction(rule.action);
    setActionTarget(rule.actionTarget || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const payload = {
        name: name.trim(),
        trigger,
        conditionField: conditionOperator === 'always' ? undefined : conditionField.trim(),
        conditionOperator,
        conditionValue: conditionOperator === 'always' ? undefined : conditionValue.trim(),
        action,
        actionTarget: actionTarget.trim() || undefined,
        enabled: editingRule ? editingRule.enabled : true,
      };
      if (editingRule) {
        const res = await apiFetch<{ updatedAt: string }>(
          `/api/workspaces/${bundle.workspace.id}/automations/${editingRule.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          },
        );
        if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
          await saveFirestoreAutomationRule({
            ...editingRule,
            ...payload,
            updatedAt: res.updatedAt || new Date().toISOString(),
          });
        }
      } else {
        const created = await apiFetch<AutomationRule>(`/api/workspaces/${bundle.workspace.id}/automations`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
          await saveFirestoreAutomationRule(created);
        }
      }
      setModalOpen(false);
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save automation rule.');
    } finally {
      setBusy(false);
    }
  };

  const toggleRule = async (rule: AutomationRule) => {
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ updatedAt: string }>(
        `/api/workspaces/${bundle.workspace.id}/automations/${rule.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ enabled: !rule.enabled }),
        },
      );
      if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
        await saveFirestoreAutomationRule({
          ...rule,
          enabled: !rule.enabled,
          updatedAt: res.updatedAt || new Date().toISOString(),
        });
      }
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update rule.');
    } finally {
      setBusy(false);
    }
  };

  const deleteRule = async (ruleId: string) => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/workspaces/${bundle.workspace.id}/automations/${ruleId}`, {
        method: 'DELETE',
      });
      if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
        await deleteFirestoreAutomationRule(bundle.workspace.id, ruleId);
      }
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete rule.');
    } finally {
      setBusy(false);
    }
  };

  const testTrigger = async (rule: AutomationRule) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ logs: Array<{ status: string; detail: string }> }>(
        `/api/workspaces/${bundle.workspace.id}/automations/trigger`,
        {
          method: 'POST',
          body: JSON.stringify({
            trigger: rule.trigger,
            eventKey: `manual_test_${rule.id}_${Date.now()}`,
            payload: {
              customerName: 'Test Customer',
              customerEmail: 'test@example.com',
              inquiry: rule.conditionValue || 'Manual rule verification event',
              subject: 'Test Escalation Verification',
              priority: rule.conditionValue || 'High',
            },
          }),
        },
      );
      await refreshActiveWorkspace();
      setNotice(`Executed ${res.logs.length} matching rule(s) for trigger "${rule.trigger}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger automation test.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Workflow Automations</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Configure deterministic TRIGGER → CONDITION → ACTION workflows that execute automatically on real workspace events.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Automation Rule
          </button>
        )}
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

      {/* Rules List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Workflow className="w-4 h-4 text-blue-600" />
            Configured Rules ({bundle.automationRules.length})
          </h2>
        </div>

        {bundle.automationRules.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No automation rules configured yet. Create a rule to auto-notify owners on new leads or route escalated tickets.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {bundle.automationRules.map((rule) => (
              <div key={rule.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold text-sm">{rule.name}</span>
                    <span
                      className={`text-xs font-medium ${
                        rule.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      · {rule.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                    {TRIGGERS.find((t) => t.value === rule.trigger)?.label || rule.trigger}
                    {' → '}
                    {rule.conditionOperator === 'always'
                      ? 'Always'
                      : `${rule.conditionField || 'field'} ${rule.conditionOperator} "${rule.conditionValue || ''}"`}
                    {' → '}
                    {ACTIONS.find((a) => a.value === rule.action)?.label || rule.action}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || !rule.enabled}
                    onClick={() => testTrigger(rule)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                  >
                    <Play className="w-3 h-3" />
                    Test Trigger
                  </button>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => toggleRule(rule)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {rule.enabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEdit(rule)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => deleteRule(rule.id)}
                        aria-label="Delete rule"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Execution History Log */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-bold">Execution Logs ({bundle.automationLogs.length})</h2>
        </div>
        {bundle.automationLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No automation runs recorded yet. Logs appear here whenever a trigger fires.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/60 dark:bg-slate-950/40">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                  <th className="py-2.5 px-4 font-semibold">Rule</th>
                  <th className="py-2.5 px-4 font-semibold">Trigger</th>
                  <th className="py-2.5 px-4 font-semibold">Outcome</th>
                  <th className="py-2.5 px-4 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bundle.automationLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-semibold">{log.ruleName}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                      {log.triggerEvent}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`font-semibold ${
                          log.status === 'succeeded'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : log.status === 'failed'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{log.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingRule ? 'Edit Automation Rule' : 'Create Automation Rule'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium mb-1">Rule Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Notify owner on fleet or bulk quote leads"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">1. Trigger</label>
                <select
                  value={trigger}
                  onChange={(e) => setTrigger(e.target.value as AutomationTrigger)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {TRIGGERS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">2. Condition</label>
                  <select
                    value={conditionOperator}
                    onChange={(e) => setConditionOperator(e.target.value as AutomationConditionOperator)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {OPERATORS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                {conditionOperator !== 'always' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium mb-1">Payload Field</label>
                      <input
                        value={conditionField}
                        onChange={(e) => setConditionField(e.target.value)}
                        placeholder="inquiry / priority"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Match Text</label>
                      <input
                        value={conditionValue}
                        onChange={(e) => setConditionValue(e.target.value)}
                        placeholder="fleet / Urgent"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                  </>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">3. Action</label>
                <select
                  value={action}
                  onChange={(e) => setAction(e.target.value as AutomationAction)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {ACTIONS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>

              {action === 'assign_agent' && (
                <div>
                  <label className="block text-xs font-medium mb-1">Target Team Member</label>
                  <select
                    value={actionTarget}
                    onChange={(e) => setActionTarget(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="">First available workspace agent</option>
                    {bundle.members.map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.fullName} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Save Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
