import { sqlite, makeId, nowIso, createNotificationRow, upsertCustomer } from './db.ts';
import type { AutomationLog, AutomationRule, AutomationTrigger } from '../src/types/domain.ts';

export interface AutomationEventContext {
  workspaceId: string;
  trigger: AutomationTrigger;
  eventKey: string;
  payload: {
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    company?: string;
    source?: string;
    inquiry?: string;
    ticketId?: string;
    ticketNumber?: string;
    conversationId?: string;
    subject?: string;
    priority?: string;
    createdAt?: string;
  };
}

function evaluateCondition(rule: AutomationRule, context: AutomationEventContext): boolean {
  if (rule.conditionOperator === 'always') return true;
  const fieldKey = (rule.conditionField || '').trim();
  const expected = (rule.conditionValue || '').trim().toLowerCase();
  if (!fieldKey || !expected) return true;

  const rawValue = String((context.payload as Record<string, unknown>)[fieldKey] || '').toLowerCase();
  if (rule.conditionOperator === 'equals') {
    return rawValue === expected;
  }
  if (rule.conditionOperator === 'contains') {
    return rawValue.includes(expected);
  }
  return false;
}

export function runAutomationsForEvent(context: AutomationEventContext): AutomationLog[] {
  const rulesRows = sqlite
    .prepare(
      `SELECT * FROM automation_rules WHERE workspace_id = ? AND trigger_event = ? AND enabled = 1`,
    )
    .all(context.workspaceId, context.trigger) as Record<string, unknown>[];

  const executedLogs: AutomationLog[] = [];

  for (const r of rulesRows) {
    const rule: AutomationRule = {
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      name: String(r.name),
      trigger: String(r.trigger_event) as AutomationTrigger,
      conditionField: r.condition_field ? String(r.condition_field) : undefined,
      conditionOperator: String(r.condition_operator) as AutomationRule['conditionOperator'],
      conditionValue: r.condition_value ? String(r.condition_value) : undefined,
      action: String(r.action) as AutomationRule['action'],
      actionTarget: r.action_target ? String(r.action_target) : undefined,
      enabled: Boolean(r.enabled),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };

    // Idempotency guard: prevent duplicate execution for same rule + eventKey
    const existingLog = sqlite
      .prepare(
        `SELECT id FROM automation_logs WHERE workspace_id = ? AND rule_id = ? AND event_key = ?`,
      )
      .get(context.workspaceId, rule.id, context.eventKey);
    if (existingLog) {
      continue;
    }

    const matches = evaluateCondition(rule, context);
    if (!matches) {
      const skipped: AutomationLog = {
        id: makeId('alog'),
        workspaceId: context.workspaceId,
        ruleId: rule.id,
        ruleName: rule.name,
        triggerEvent: context.trigger,
        eventKey: context.eventKey,
        status: 'skipped',
        detail: `Condition did not match (${rule.conditionField || 'field'} ${rule.conditionOperator} "${rule.conditionValue || ''}").`,
        createdAt: nowIso(),
      };
      sqlite
        .prepare(
          `INSERT INTO automation_logs (id, workspace_id, rule_id, rule_name, trigger_event, event_key, status, detail, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          skipped.id,
          skipped.workspaceId,
          skipped.ruleId,
          skipped.ruleName,
          skipped.triggerEvent,
          skipped.eventKey ?? null,
          skipped.status,
          skipped.detail,
          skipped.createdAt,
        );
      executedLogs.push(skipped);
      continue;
    }

    let status: AutomationLog['status'] = 'succeeded';
    let detail = '';

    try {
      switch (rule.action) {
        case 'notify_owner': {
          const title =
            context.trigger === 'lead_created'
              ? `New Lead: ${context.payload.customerName || 'Prospect'}`
              : context.trigger === 'ticket_created'
                ? `New Ticket: ${context.payload.ticketNumber || ''}`
                : `Automation Alert (${context.trigger})`;
          const body =
            context.payload.inquiry ||
            context.payload.subject ||
            `Triggered by rule "${rule.name}".`;
          createNotificationRow(
            context.workspaceId,
            context.trigger === 'lead_created'
              ? 'new_lead'
              : context.trigger === 'ticket_created'
                ? 'new_ticket'
                : 'human_escalation',
            title,
            body,
          );
          detail = `Sent in-app notification to workspace owner/team ("${title}").`;
          break;
        }

        case 'create_crm_record': {
          const cust = upsertCustomer(context.workspaceId, {
            name: context.payload.customerName || 'Website Visitor',
            email: context.payload.customerEmail,
            phone: context.payload.customerPhone,
            company: context.payload.company,
            source: context.payload.source || 'Automation Rule',
          });
          detail = `Created/updated CRM customer record "${cust.name}" (${cust.id}).`;
          break;
        }

        case 'assign_agent': {
          const targetUid = rule.actionTarget;
          let targetMember: { uid: string; full_name: string } | undefined;
          if (targetUid) {
            targetMember = sqlite
              .prepare(
                `SELECT uid, full_name FROM workspace_members WHERE workspace_id = ? AND uid = ? AND status = 'active'`,
              )
              .get(context.workspaceId, targetUid) as { uid: string; full_name: string } | undefined;
          }
          if (!targetMember) {
            targetMember = sqlite
              .prepare(
                `SELECT uid, full_name FROM workspace_members WHERE workspace_id = ? AND status = 'active' ORDER BY created_at ASC LIMIT 1`,
              )
              .get(context.workspaceId) as { uid: string; full_name: string } | undefined;
          }

          if (!targetMember) {
            throw new Error('No active workspace agent available for assignment.');
          }

          if (context.payload.ticketId) {
            const res = sqlite
              .prepare(
                `UPDATE support_tickets SET assigned_agent_id = ?, assigned_agent_name = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`,
              )
              .run(
                targetMember.uid,
                targetMember.full_name,
                nowIso(),
                context.payload.ticketId,
                context.workspaceId,
              );
            if (res.changes === 0) {
              throw new Error(`Ticket ${context.payload.ticketId} not found.`);
            }
            detail = `Assigned ticket ${context.payload.ticketNumber || context.payload.ticketId} to ${targetMember.full_name}.`;
          } else if (context.payload.conversationId) {
            const res = sqlite
              .prepare(
                `UPDATE conversations SET assigned_agent_id = ?, assigned_agent_name = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`,
              )
              .run(
                targetMember.uid,
                targetMember.full_name,
                nowIso(),
                context.payload.conversationId,
                context.workspaceId,
              );
            if (res.changes === 0) {
              throw new Error(`Conversation ${context.payload.conversationId} not found.`);
            }
            detail = `Assigned conversation to ${targetMember.full_name}.`;
          } else {
            throw new Error('No ticketId or conversationId in trigger payload to assign.');
          }
          break;
        }

        case 'create_escalation': {
          if (context.payload.conversationId) {
            sqlite
              .prepare(
                `UPDATE conversations SET mode = 'HUMAN', updated_at = ? WHERE id = ? AND workspace_id = ?`,
              )
              .run(nowIso(), context.payload.conversationId, context.workspaceId);
          }
          createNotificationRow(
            context.workspaceId,
            'human_escalation',
            `Human Escalation: ${context.payload.customerName || 'Customer'}`,
            context.payload.inquiry || 'Customer requested human agent assistance.',
          );
          detail = 'Switched conversation to HUMAN mode and notified support team.';
          break;
        }

        case 'record_resolution': {
          if (!context.payload.conversationId) {
            throw new Error('Missing conversationId for resolution tracking.');
          }
          const ts = nowIso();
          sqlite
            .prepare(
              `UPDATE conversations SET status = 'resolved', resolved_at = COALESCE(resolved_at, ?), updated_at = ? WHERE id = ? AND workspace_id = ?`,
            )
            .run(ts, ts, context.payload.conversationId, context.workspaceId);
          detail = `Recorded conversation resolution timestamp (${ts}).`;
          break;
        }

        default:
          throw new Error(`Unsupported automation action: ${String(rule.action)}`);
      }
    } catch (err) {
      status = 'failed';
      detail = err instanceof Error ? err.message : 'Automation execution failed.';
      createNotificationRow(
        context.workspaceId,
        'automation_failure',
        `Automation Failed: ${rule.name}`,
        detail,
      );
    }

    const log: AutomationLog = {
      id: makeId('alog'),
      workspaceId: context.workspaceId,
      ruleId: rule.id,
      ruleName: rule.name,
      triggerEvent: context.trigger,
      eventKey: context.eventKey,
      status,
      detail: detail.slice(0, 500),
      createdAt: nowIso(),
    };

    sqlite
      .prepare(
        `INSERT INTO automation_logs (id, workspace_id, rule_id, rule_name, trigger_event, event_key, status, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        log.id,
        log.workspaceId,
        log.ruleId,
        log.ruleName,
        log.triggerEvent,
        log.eventKey ?? null,
        log.status,
        log.detail,
        log.createdAt,
      );

    executedLogs.push(log);
  }

  return executedLogs;
}
