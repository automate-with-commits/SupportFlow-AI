import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AiAssistantConfig,
  AppNotification,
  AuditLog,
  AutomationLog,
  AutomationRule,
  BusinessSettings,
  ChatMessage,
  Conversation,
  Customer,
  DemoRequest,
  KnowledgeDocument,
  KnowledgeEntry,
  Lead,
  SupportTicket,
  TicketMessage,
  UserProfile,
  UserRole,
  WidgetConfig,
  Workspace,
  WorkspaceMember,
} from '../src/types/domain.ts';

const dataDir = path.resolve(process.cwd(), '.data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'supportflow.db');

const SCHEMA_SQL = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    uid TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    photo_url TEXT,
    default_workspace_id TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    auth_provider TEXT NOT NULL DEFAULT 'password',
    reset_token TEXT,
    reset_expires_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    widget_id TEXT NOT NULL UNIQUE,
    is_demo INTEGER NOT NULL DEFAULT 0,
    onboarding_completed INTEGER NOT NULL DEFAULT 0,
    onboarding_step INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON workspaces(owner_id);
  CREATE INDEX IF NOT EXISTS idx_workspaces_widget ON workspaces(widget_id);

  CREATE TABLE IF NOT EXISTS workspace_members (
    workspace_id TEXT NOT NULL,
    uid TEXT NOT NULL,
    email TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (workspace_id, uid)
  );
  CREATE INDEX IF NOT EXISTS idx_members_uid ON workspace_members(uid);
  CREATE INDEX IF NOT EXISTS idx_members_email ON workspace_members(email);

  CREATE TABLE IF NOT EXISTS workspace_settings (
    workspace_id TEXT PRIMARY KEY,
    business_json TEXT NOT NULL,
    ai_json TEXT NOT NULL,
    widget_json TEXT NOT NULL,
    subscription_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS knowledge_entries (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    content TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'published',
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_kb_ws ON knowledge_entries(workspace_id);

  CREATE TABLE IF NOT EXISTS knowledge_documents (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    extracted_text TEXT,
    status TEXT NOT NULL,
    error_message TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_docs_ws ON knowledge_documents(workspace_id);

  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    company TEXT,
    source TEXT NOT NULL,
    notes TEXT,
    total_conversations INTEGER NOT NULL DEFAULT 1,
    first_interaction_at TEXT,
    last_interaction_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_customers_ws ON customers(workspace_id);
  CREATE INDEX IF NOT EXISTS idx_customers_ws_email ON customers(workspace_id, email);
  CREATE INDEX IF NOT EXISTS idx_customers_ws_updated ON customers(workspace_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    customer_id TEXT,
    customer_name TEXT NOT NULL,
    customer_email TEXT,
    channel TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'AI',
    status TEXT NOT NULL DEFAULT 'open',
    assigned_agent_id TEXT,
    assigned_agent_name TEXT,
    last_message TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'English',
    first_response_ms INTEGER,
    resolved_at TEXT,
    synced_to_client INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_conv_ws ON conversations(workspace_id);
  CREATE INDEX IF NOT EXISTS idx_conv_ws_updated ON conversations(workspace_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    sender_type TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id);
  CREATE INDEX IF NOT EXISTS idx_msg_ws_conv_created ON messages(workspace_id, conversation_id, created_at ASC);

  CREATE TABLE IF NOT EXISTS leads (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    conversation_id TEXT,
    customer_id TEXT,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    company TEXT,
    inquiry TEXT NOT NULL,
    product_interest TEXT,
    source TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'New',
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_leads_ws ON leads(workspace_id);
  CREATE INDEX IF NOT EXISTS idx_leads_ws_created ON leads(workspace_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    ticket_number TEXT NOT NULL,
    conversation_id TEXT,
    customer_id TEXT,
    customer_name TEXT NOT NULL,
    customer_email TEXT,
    subject TEXT NOT NULL,
    description TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'Normal',
    status TEXT NOT NULL DEFAULT 'Open',
    assigned_agent_id TEXT,
    assigned_agent_name TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tickets_ws ON support_tickets(workspace_id);
  CREATE INDEX IF NOT EXISTS idx_tickets_ws_updated ON support_tickets(workspace_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS ticket_messages (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    is_internal INTEGER NOT NULL DEFAULT 0,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tktmsg_ticket ON ticket_messages(ticket_id);
  CREATE INDEX IF NOT EXISTS idx_tktmsg_ws_ticket_created ON ticket_messages(workspace_id, ticket_id, created_at ASC);

  CREATE TABLE IF NOT EXISTS automation_rules (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    name TEXT NOT NULL,
    trigger_event TEXT NOT NULL,
    condition_field TEXT,
    condition_operator TEXT NOT NULL DEFAULT 'always',
    condition_value TEXT,
    action TEXT NOT NULL,
    action_target TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_rules_ws ON automation_rules(workspace_id);

  CREATE TABLE IF NOT EXISTS automation_logs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    rule_id TEXT NOT NULL,
    rule_name TEXT NOT NULL,
    trigger_event TEXT NOT NULL,
    event_key TEXT,
    status TEXT NOT NULL,
    detail TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_autologs_ws ON automation_logs(workspace_id);
  CREATE INDEX IF NOT EXISTS idx_autologs_ws_created ON automation_logs(workspace_id, created_at DESC);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_autologs_dedup ON automation_logs(workspace_id, rule_id, event_key) WHERE event_key IS NOT NULL;

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_notif_ws ON notifications(workspace_id);
  CREATE INDEX IF NOT EXISTS idx_notif_ws_created ON notifications(workspace_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT,
    actor_uid TEXT NOT NULL,
    actor_email TEXT,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_audit_ws ON audit_logs(workspace_id);

  CREATE TABLE IF NOT EXISTS demo_requests (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    business_name TEXT NOT NULL,
    business_email TEXT NOT NULL,
    website TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL
  );
`;

function openAndInitDatabase(): DatabaseSync {
  const tryOpen = () => {
    const db = new DatabaseSync(dbPath);
    try {
      db.exec(SCHEMA_SQL);
      return db;
    } catch (err) {
      try {
        db.close();
      } catch {}
      throw err;
    }
  };
  try {
    return tryOpen();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('malformed') || msg.includes('not a database')) {
      for (const suffix of ['', '-wal', '-shm']) {
        const target = `${dbPath}${suffix}`;
        if (fs.existsSync(target)) {
          fs.rmSync(target, { force: true });
        }
      }
      return tryOpen();
    }
    throw err;
  }
}

export const sqlite = openAndInitDatabase();

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function createDefaultWorkspaceBundle(
  workspaceId: string,
  name: string,
  ownerId: string,
  ownerEmail: string,
  ownerName: string,
  isDemo = false,
): {
  workspace: Workspace;
  member: WorkspaceMember;
  business: BusinessSettings;
  ai: AiAssistantConfig;
  widget: WidgetConfig;
} {
  const ts = nowIso();
  const widgetId = isDemo ? `demo_veloce_${workspaceId.slice(-6)}` : `sf_${crypto.randomBytes(6).toString('hex')}`;

  const workspace: Workspace = {
    id: workspaceId,
    name,
    ownerId,
    widgetId,
    isDemo,
    onboardingCompleted: isDemo,
    onboardingStep: isDemo ? 6 : 1,
    status: 'active',
    createdAt: ts,
    updatedAt: ts,
  };

  const member: WorkspaceMember = {
    uid: ownerId,
    workspaceId,
    email: ownerEmail,
    fullName: ownerName,
    role: 'OWNER',
    status: 'active',
    createdAt: ts,
    updatedAt: ts,
  };

  const business: BusinessSettings = {
    workspaceId,
    businessName: name,
    businessType: isDemo ? 'E-commerce Retail' : '',
    websiteUrl: isDemo ? 'https://demo-veloce.example.com' : '',
    description: isDemo
      ? 'DEMO DATA: Veloce Commerce is a sample direct-to-consumer cycling gear brand used to demonstrate SupportFlow AI workflows.'
      : '',
    industry: isDemo ? 'E-commerce' : '',
    businessEmail: ownerEmail,
    country: 'United States',
    supportTopics: isDemo ? 'Order tracking, sizing guidance, warranty claims, returns and exchanges' : '',
    productsServices: isDemo ? 'Aero Road Helmet, Carbon Bottle Cage, All-Weather Cycling Jacket' : '',
    policies: isDemo ? '30-day unused return policy. Free standard shipping on qualifying orders (3-5 business days).' : '',
    workingHours: isDemo ? 'Mon-Fri 9:00 AM - 6:00 PM EST' : '',
    contactInfo: ownerEmail,
    updatedAt: ts,
  };

  const ai: AiAssistantConfig = {
    workspaceId,
    assistantName: isDemo ? 'Clara (Demo Assistant)' : `${name} Assistant`,
    personality: 'Helpful, accurate, and clear customer support specialist.',
    tone: 'professional',
    welcomeMessage: `Hello! Welcome to ${name}. How can I assist you today?`,
    businessInstructions: isDemo
      ? 'Answer questions strictly using Veloce Commerce DEMO DATA policies and catalog. Offer human escalation for damaged items or custom bulk orders.'
      : 'Answer customer questions accurately using the approved business knowledge base. Never guess availability, policies, or delivery dates.',
    defaultLanguage: 'English',
    supportedLanguages: ['English', 'Spanish', 'French', 'German'],
    escalationRules: 'Transfer to a human agent when the customer requests human help, reports order disputes, or asks about topics not in the knowledge base.',
    responseLength: 'balanced',
    isPublished: true,
    updatedAt: ts,
  };

  const widget: WidgetConfig = {
    workspaceId,
    widgetId,
    primaryColor: '#0F172A',
    position: 'bottom-right',
    assistantName: ai.assistantName,
    welcomeMessage: ai.welcomeMessage,
    buttonStyle: 'icon-label',
    showBranding: true,
    logoUrl: '',
    isEnabled: true,
    updatedAt: ts,
  };

  return { workspace, member, business, ai, widget };
}

function runInTransaction<T>(fn: () => T): T {
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    sqlite.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      sqlite.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

export function upsertWorkspaceRuntime(payload: {
  workspace: Workspace;
  members?: WorkspaceMember[];
  business: BusinessSettings;
  ai: AiAssistantConfig;
  widget: WidgetConfig;
  knowledgeEntries?: KnowledgeEntry[];
  documents?: KnowledgeDocument[];
  customers?: Customer[];
  leads?: Lead[];
  conversations?: Conversation[];
  messages?: ChatMessage[];
  tickets?: SupportTicket[];
  ticketMessages?: TicketMessage[];
  automationRules?: AutomationRule[];
}): void {
  const { workspace, business, ai, widget } = payload;
  runInTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO workspaces (id, name, owner_id, widget_id, is_demo, onboarding_completed, onboarding_step, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           widget_id = excluded.widget_id,
           onboarding_completed = excluded.onboarding_completed,
           onboarding_step = excluded.onboarding_step,
           status = excluded.status,
           updated_at = excluded.updated_at`,
      )
      .run(
        workspace.id,
        workspace.name,
        workspace.ownerId,
        workspace.widgetId,
        workspace.isDemo ? 1 : 0,
        workspace.onboardingCompleted ? 1 : 0,
        workspace.onboardingStep,
        workspace.status,
        workspace.createdAt,
        workspace.updatedAt,
      );

    sqlite
      .prepare(
        `INSERT INTO workspace_settings (workspace_id, business_json, ai_json, widget_json, subscription_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           business_json = excluded.business_json,
           ai_json = excluded.ai_json,
           widget_json = excluded.widget_json,
           subscription_json = excluded.subscription_json,
           updated_at = excluded.updated_at`,
      )
      .run(
        workspace.id,
        JSON.stringify(business),
        JSON.stringify(ai),
        JSON.stringify(widget),
        '{}',
        nowIso(),
      );

    if (payload.members) {
      const upsertMember = sqlite.prepare(
        `INSERT INTO workspace_members (workspace_id, uid, email, full_name, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id, uid) DO UPDATE SET
           email = excluded.email,
           full_name = excluded.full_name,
           role = excluded.role,
           status = excluded.status,
           updated_at = excluded.updated_at`,
      );
      for (const m of payload.members) {
        upsertMember.run(
          workspace.id,
          m.uid,
          m.email.toLowerCase(),
          m.fullName,
          m.role,
          m.status,
          m.createdAt,
          m.updatedAt,
        );
      }
    }

    if (payload.knowledgeEntries) {
      sqlite.prepare(`DELETE FROM knowledge_entries WHERE workspace_id = ?`).run(workspace.id);
      const insKb = sqlite.prepare(
        `INSERT INTO knowledge_entries (id, workspace_id, title, category, content, status, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const kb of payload.knowledgeEntries) {
        insKb.run(
          kb.id,
          workspace.id,
          kb.title,
          kb.category,
          kb.content,
          kb.status,
          kb.createdBy ?? null,
          kb.createdAt,
          kb.updatedAt,
        );
      }
    }

    if (payload.documents) {
      sqlite.prepare(`DELETE FROM knowledge_documents WHERE workspace_id = ?`).run(workspace.id);
      const insDoc = sqlite.prepare(
        `INSERT INTO knowledge_documents (id, workspace_id, file_name, mime_type, size_bytes, extracted_text, status, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const doc of payload.documents) {
        insDoc.run(
          doc.id,
          workspace.id,
          doc.fileName,
          doc.mimeType,
          doc.sizeBytes,
          doc.extractedText ?? null,
          doc.status,
          doc.errorMessage ?? null,
          doc.createdAt,
        );
      }
    }

    if (payload.customers && payload.customers.length > 0) {
      const insCust = sqlite.prepare(
        `INSERT OR IGNORE INTO customers (id, workspace_id, name, email, phone, company, source, notes, total_conversations, first_interaction_at, last_interaction_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const c of payload.customers) {
        insCust.run(
          c.id,
          workspace.id,
          c.name,
          c.email ?? null,
          c.phone ?? null,
          c.company ?? null,
          c.source,
          c.notes ?? null,
          Number.isFinite(c.totalConversations) ? c.totalConversations : 1,
          c.firstInteractionAt ?? c.createdAt,
          c.lastInteractionAt ?? c.updatedAt,
          c.createdAt,
          c.updatedAt,
        );
      }
    }

    if (payload.leads && payload.leads.length > 0) {
      const insLead = sqlite.prepare(
        `INSERT OR IGNORE INTO leads (id, workspace_id, conversation_id, customer_id, name, email, phone, company, inquiry, product_interest, source, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const l of payload.leads) {
        insLead.run(
          l.id,
          workspace.id,
          l.conversationId ?? null,
          l.customerId ?? null,
          l.name,
          l.email ?? null,
          l.phone ?? null,
          l.company ?? null,
          l.inquiry,
          l.productInterest ?? null,
          l.source,
          l.status,
          l.notes ?? null,
          l.createdAt,
          l.updatedAt,
        );
      }
    }

    if (payload.conversations && payload.conversations.length > 0) {
      const insConv = sqlite.prepare(
        `INSERT OR IGNORE INTO conversations (id, workspace_id, customer_id, customer_name, customer_email, channel, mode, status, assigned_agent_id, assigned_agent_name, last_message, language, first_response_ms, resolved_at, synced_to_client, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      );
      for (const conv of payload.conversations) {
        insConv.run(
          conv.id,
          workspace.id,
          conv.customerId ?? null,
          conv.customerName,
          conv.customerEmail ?? null,
          conv.channel,
          conv.mode,
          conv.status,
          conv.assignedAgentId ?? null,
          conv.assignedAgentName ?? null,
          conv.lastMessage,
          conv.language ?? 'English',
          conv.firstResponseMs ?? null,
          conv.resolvedAt ?? null,
          conv.createdAt,
          conv.updatedAt,
        );
      }
    }

    if (payload.messages && payload.messages.length > 0) {
      const insMsg = sqlite.prepare(
        `INSERT OR IGNORE INTO messages (id, conversation_id, workspace_id, sender_type, sender_name, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const msg of payload.messages) {
        insMsg.run(
          msg.id,
          msg.conversationId,
          workspace.id,
          msg.senderType,
          msg.senderName,
          msg.content,
          msg.createdAt,
        );
      }
    }

    if (payload.tickets && payload.tickets.length > 0) {
      const insTicket = sqlite.prepare(
        `INSERT OR IGNORE INTO support_tickets (id, workspace_id, ticket_number, conversation_id, customer_id, customer_name, customer_email, subject, description, priority, status, assigned_agent_id, assigned_agent_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const t of payload.tickets) {
        insTicket.run(
          t.id,
          workspace.id,
          t.ticketNumber,
          t.conversationId ?? null,
          t.customerId ?? null,
          t.customerName,
          t.customerEmail ?? null,
          t.subject,
          t.description,
          t.priority,
          t.status,
          t.assignedAgentId ?? null,
          t.assignedAgentName ?? null,
          t.createdAt,
          t.updatedAt,
        );
      }
    }

    if (payload.ticketMessages && payload.ticketMessages.length > 0) {
      const insTktMsg = sqlite.prepare(
        `INSERT OR IGNORE INTO ticket_messages (id, ticket_id, workspace_id, author_name, is_internal, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const tm of payload.ticketMessages) {
        insTktMsg.run(
          tm.id,
          tm.ticketId,
          workspace.id,
          tm.authorName,
          tm.isInternal ? 1 : 0,
          tm.content,
          tm.createdAt,
        );
      }
    }

    if (payload.automationRules && payload.automationRules.length > 0) {
      const insRule = sqlite.prepare(
        `INSERT OR IGNORE INTO automation_rules (id, workspace_id, name, trigger_event, condition_field, condition_operator, condition_value, action, action_target, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const r of payload.automationRules) {
        insRule.run(
          r.id,
          workspace.id,
          r.name,
          r.trigger,
          r.conditionField ?? null,
          r.conditionOperator,
          r.conditionValue ?? null,
          r.action,
          r.actionTarget ?? null,
          r.enabled ? 1 : 0,
          r.createdAt,
          r.updatedAt,
        );
      }
    }
  });
}

function hydrateWorkspaceSettingsFromRow(row: Record<string, unknown>): {
  workspace: Workspace;
  business: BusinessSettings;
  ai: AiAssistantConfig;
  widget: WidgetConfig;
  knowledgeEntries: KnowledgeEntry[];
  documents: KnowledgeDocument[];
} | null {
  const wsId = String(row.id);
  const settingsRow = sqlite
    .prepare(`SELECT * FROM workspace_settings WHERE workspace_id = ?`)
    .get(wsId) as Record<string, string> | undefined;
  if (!settingsRow) return null;

  const kbRows = sqlite
    .prepare(`SELECT * FROM knowledge_entries WHERE workspace_id = ? AND status = 'published'`)
    .all(wsId) as Record<string, unknown>[];

  const docRows = sqlite
    .prepare(`SELECT * FROM knowledge_documents WHERE workspace_id = ? AND status = 'processed'`)
    .all(wsId) as Record<string, unknown>[];

  return {
    workspace: {
      id: wsId,
      name: String(row.name),
      ownerId: String(row.owner_id),
      widgetId: String(row.widget_id),
      isDemo: Boolean(row.is_demo),
      onboardingCompleted: Boolean(row.onboarding_completed),
      onboardingStep: Number(row.onboarding_step),
      status: String(row.status) as 'active' | 'suspended',
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    },
    business: JSON.parse(settingsRow.business_json) as BusinessSettings,
    ai: JSON.parse(settingsRow.ai_json) as AiAssistantConfig,
    widget: JSON.parse(settingsRow.widget_json) as WidgetConfig,
    knowledgeEntries: kbRows.map((k) => ({
      id: String(k.id),
      workspaceId: String(k.workspace_id),
      title: String(k.title),
      category: k.category as KnowledgeEntry['category'],
      content: String(k.content),
      status: k.status as 'published' | 'draft',
      createdBy: k.created_by ? String(k.created_by) : undefined,
      createdAt: String(k.created_at),
      updatedAt: String(k.updated_at),
    })),
    documents: docRows.map((d) => ({
      id: String(d.id),
      workspaceId: String(d.workspace_id),
      fileName: String(d.file_name),
      mimeType: String(d.mime_type),
      sizeBytes: Number(d.size_bytes),
      extractedText: d.extracted_text ? String(d.extracted_text) : undefined,
      status: d.status as 'processed' | 'failed',
      errorMessage: d.error_message ? String(d.error_message) : undefined,
      createdAt: String(d.created_at),
    })),
  };
}

export function getWorkspaceByWidgetId(widgetId: string) {
  const row = sqlite
    .prepare(`SELECT * FROM workspaces WHERE widget_id = ? AND status = 'active'`)
    .get(widgetId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return hydrateWorkspaceSettingsFromRow(row);
}

export function getWorkspaceSettingsBundle(workspaceId: string) {
  const row = sqlite
    .prepare(`SELECT * FROM workspaces WHERE id = ? AND status = 'active'`)
    .get(workspaceId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return hydrateWorkspaceSettingsFromRow(row);
}

export function upsertCustomer(
  workspaceId: string,
  input: {
    name: string;
    email?: string;
    phone?: string;
    company?: string;
    source: string;
  },
): Customer {
  const ts = nowIso();
  const normalizedEmail = input.email?.trim().toLowerCase() || undefined;
  if (normalizedEmail) {
    const existing = sqlite
      .prepare(`SELECT * FROM customers WHERE workspace_id = ? AND lower(email) = ?`)
      .get(workspaceId, normalizedEmail) as Record<string, unknown> | undefined;

    if (existing) {
      const nextCount = Number(existing.total_conversations || 0) + 1;
      sqlite
        .prepare(
          `UPDATE customers SET
             name = COALESCE(NULLIF(?, ''), name),
             phone = COALESCE(NULLIF(?, ''), phone),
             company = COALESCE(NULLIF(?, ''), company),
             total_conversations = ?,
             last_interaction_at = ?,
             updated_at = ?
           WHERE id = ? AND workspace_id = ?`,
        )
        .run(
          input.name,
          input.phone ?? '',
          input.company ?? '',
          nextCount,
          ts,
          ts,
          String(existing.id),
          workspaceId,
        );
      return {
        id: String(existing.id),
        workspaceId,
        name: input.name || String(existing.name),
        email: normalizedEmail,
        phone: input.phone || (existing.phone ? String(existing.phone) : undefined),
        company: input.company || (existing.company ? String(existing.company) : undefined),
        source: String(existing.source),
        notes: existing.notes ? String(existing.notes) : undefined,
        totalConversations: nextCount,
        firstInteractionAt: existing.first_interaction_at ? String(existing.first_interaction_at) : ts,
        lastInteractionAt: ts,
        createdAt: String(existing.created_at),
        updatedAt: ts,
      };
    }
  }

  const cust: Customer = {
    id: makeId('cust'),
    workspaceId,
    name: input.name.trim() || 'Website Visitor',
    email: normalizedEmail,
    phone: input.phone?.trim() || undefined,
    company: input.company?.trim() || undefined,
    source: input.source,
    notes: '',
    totalConversations: 1,
    firstInteractionAt: ts,
    lastInteractionAt: ts,
    createdAt: ts,
    updatedAt: ts,
  };

  sqlite
    .prepare(
      `INSERT INTO customers (id, workspace_id, name, email, phone, company, source, notes, total_conversations, first_interaction_at, last_interaction_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      cust.id,
      workspaceId,
      cust.name,
      cust.email ?? null,
      cust.phone ?? null,
      cust.company ?? null,
      cust.source,
      cust.notes ?? null,
      cust.totalConversations,
      cust.firstInteractionAt ?? ts,
      cust.lastInteractionAt ?? ts,
      ts,
      ts,
    );

  return cust;
}

export function createNotificationRow(
  workspaceId: string,
  type: AppNotification['type'],
  title: string,
  body: string,
): AppNotification {
  const notif: AppNotification = {
    id: makeId('notif'),
    workspaceId,
    type,
    title: title.slice(0, 160),
    body: body.slice(0, 500),
    read: false,
    createdAt: nowIso(),
  };
  sqlite
    .prepare(
      `INSERT INTO notifications (id, workspace_id, type, title, body, read, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`,
    )
    .run(notif.id, notif.workspaceId, notif.type, notif.title, notif.body, notif.createdAt);
  return notif;
}

export function recordAudit(
  actorUid: string,
  actorEmail: string | undefined,
  action: string,
  resourceType: string,
  resourceId?: string,
  workspaceId?: string,
): void {
  const log: AuditLog = {
    id: makeId('audit'),
    workspaceId,
    actorUid,
    actorEmail,
    action,
    resourceType,
    resourceId,
    createdAt: nowIso(),
  };
  sqlite
    .prepare(
      `INSERT INTO audit_logs (id, workspace_id, actor_uid, actor_email, action, resource_type, resource_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      log.id,
      log.workspaceId ?? null,
      log.actorUid,
      log.actorEmail ?? null,
      log.action,
      log.resourceType,
      log.resourceId ?? null,
      log.createdAt,
    );
}

export function generateDemoWorkspaceData(ownerId: string, ownerEmail: string, ownerName: string): {
  workspace: Workspace;
  member: WorkspaceMember;
  business: BusinessSettings;
  ai: AiAssistantConfig;
  widget: WidgetConfig;
  knowledgeEntries: KnowledgeEntry[];
  customers: Customer[];
  conversations: Conversation[];
  messages: ChatMessage[];
  leads: Lead[];
  tickets: SupportTicket[];
  ticketMessages: TicketMessage[];
  automationRules: AutomationRule[];
  automationLogs: AutomationLog[];
  notifications: AppNotification[];
} {
  const wsId = `ws_demo_${ownerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20)}`;
  const bundle = createDefaultWorkspaceBundle(
    wsId,
    'Veloce Commerce [DEMO DATA]',
    ownerId,
    ownerEmail,
    ownerName,
    true,
  );
  const ts = nowIso();
  const earlier1 = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
  const earlier2 = new Date(Date.now() - 28 * 3600 * 1000).toISOString();
  const earlier3 = new Date(Date.now() - 52 * 3600 * 1000).toISOString();

  const knowledgeEntries: KnowledgeEntry[] = [
    {
      id: makeId('kb'),
      workspaceId: wsId,
      title: 'DEMO DATA: Shipping & Delivery Times',
      category: 'Shipping Policies',
      content: 'Qualifying cycling gear orders ship via standard ground courier (3–5 business days within the US, UK, Canada, and Australia). Express 2-day shipping is available at checkout.',
      status: 'published',
      createdBy: ownerId,
      createdAt: earlier3,
      updatedAt: earlier3,
    },
    {
      id: makeId('kb'),
      workspaceId: wsId,
      title: 'DEMO DATA: 30-Day Return & Refund Policy',
      category: 'Refund Policies',
      content: 'Unused cycling gear in original packaging may be returned within 30 days of delivery for a full refund. Damaged items are replaced at no cost once verified by support.',
      status: 'published',
      createdBy: ownerId,
      createdAt: earlier3,
      updatedAt: earlier3,
    },
    {
      id: makeId('kb'),
      workspaceId: wsId,
      title: 'DEMO DATA: Aero Road Helmet Specifications',
      category: 'Products',
      content: 'The Veloce Aero Road Helmet weighs 235g, features MIPS impact protection, and comes in sizes S (51-55cm), M (55-59cm), and L (59-62cm).',
      status: 'published',
      createdBy: ownerId,
      createdAt: earlier3,
      updatedAt: earlier3,
    },
    {
      id: makeId('kb'),
      workspaceId: wsId,
      title: 'DEMO DATA: Fleet & Team Bulk Orders',
      category: 'Catalog & Quotes',
      content: 'Cycling clubs and corporate fleets ordering 10+ helmets qualify for dedicated fleet fulfillment and custom team colorways. Share your email and estimated quantity for a custom quote.',
      status: 'published',
      createdBy: ownerId,
      createdAt: earlier3,
      updatedAt: earlier3,
    },
  ];

  const cust1: Customer = {
    id: makeId('cust'),
    workspaceId: wsId,
    name: 'Hannah Brooks (DEMO DATA)',
    email: 'hannah.brooks.demo@example.com',
    phone: '+1 (415) 555-0142',
    company: 'Pacific Cycling Club',
    source: 'Website Widget',
    notes: 'DEMO DATA: Interested in 15 Aero Road Helmets for club members.',
    totalConversations: 1,
    firstInteractionAt: earlier1,
    lastInteractionAt: earlier1,
    createdAt: earlier1,
    updatedAt: earlier1,
  };

  const cust2: Customer = {
    id: makeId('cust'),
    workspaceId: wsId,
    name: 'Liam OConnor (DEMO DATA)',
    email: 'liam.oconnor.demo@example.com',
    source: 'Website Widget',
    notes: 'DEMO DATA: Reported cracked buckle on shipment #VC-4092.',
    totalConversations: 1,
    firstInteractionAt: earlier2,
    lastInteractionAt: earlier2,
    createdAt: earlier2,
    updatedAt: earlier2,
  };

  const conv1: Conversation = {
    id: makeId('conv'),
    workspaceId: wsId,
    customerId: cust1.id,
    customerName: cust1.name,
    customerEmail: cust1.email,
    channel: 'widget',
    mode: 'AI',
    status: 'open',
    lastMessage: 'Yes, please have someone email me a quote for 15 Medium Aero Helmets.',
    language: 'English',
    firstResponseMs: 920,
    createdAt: earlier1,
    updatedAt: earlier1,
  };

  const conv2: Conversation = {
    id: makeId('conv'),
    workspaceId: wsId,
    customerId: cust2.id,
    customerName: cust2.name,
    customerEmail: cust2.email,
    channel: 'widget',
    mode: 'HUMAN',
    status: 'open',
    assignedAgentId: ownerId,
    assignedAgentName: ownerName,
    lastMessage: 'I would like to speak to a human agent about replacing my damaged helmet.',
    language: 'English',
    firstResponseMs: 1140,
    createdAt: earlier2,
    updatedAt: earlier2,
  };

  const conv3: Conversation = {
    id: makeId('conv'),
    workspaceId: wsId,
    customerName: 'Sophie Laurent (DEMO DATA)',
    customerEmail: 'sophie.laurent.demo@example.com',
    channel: 'widget',
    mode: 'AI',
    status: 'resolved',
    lastMessage: 'Merci beaucoup! That answers my question about shipping.',
    language: 'French',
    firstResponseMs: 840,
    resolvedAt: earlier2,
    createdAt: earlier3,
    updatedAt: earlier2,
  };

  const messages: ChatMessage[] = [
    {
      id: makeId('msg'),
      conversationId: conv1.id,
      workspaceId: wsId,
      senderType: 'customer',
      senderName: cust1.name,
      content: 'Hi, do you offer fleet fulfillment if our club orders 15 Aero Road Helmets?',
      createdAt: earlier1,
    },
    {
      id: makeId('msg'),
      conversationId: conv1.id,
      workspaceId: wsId,
      senderType: 'ai',
      senderName: bundle.ai.assistantName,
      content: 'Yes! Cycling clubs ordering 10 or more Aero Road Helmets qualify for dedicated fleet fulfillment and custom team colorways. Would you like me to prepare a lead inquiry for our team to send a custom quote?',
      createdAt: earlier1,
    },
    {
      id: makeId('msg'),
      conversationId: conv1.id,
      workspaceId: wsId,
      senderType: 'customer',
      senderName: cust1.name,
      content: 'Yes, please have someone email me a quote for 15 Medium Aero Helmets.',
      createdAt: earlier1,
    },
    {
      id: makeId('msg'),
      conversationId: conv2.id,
      workspaceId: wsId,
      senderType: 'customer',
      senderName: cust2.name,
      content: 'My helmet arrived with a cracked strap buckle. I would like to speak to a human agent about replacing my damaged helmet.',
      createdAt: earlier2,
    },
    {
      id: makeId('msg'),
      conversationId: conv2.id,
      workspaceId: wsId,
      senderType: 'ai',
      senderName: bundle.ai.assistantName,
      content: 'I am sorry to hear your helmet arrived with a damaged buckle. Under our policy, damaged items are replaced at no cost. I have switched this chat to a human support specialist and opened a priority ticket.',
      createdAt: earlier2,
    },
    {
      id: makeId('msg'),
      conversationId: conv3.id,
      workspaceId: wsId,
      senderType: 'customer',
      senderName: 'Sophie Laurent (DEMO DATA)',
      content: 'Bonjour, quels sont les délais de livraison standard pour ma commande ?',
      createdAt: earlier3,
    },
    {
      id: makeId('msg'),
      conversationId: conv3.id,
      workspaceId: wsId,
      senderType: 'ai',
      senderName: bundle.ai.assistantName,
      content: 'Bonjour ! Les commandes éligibles sont expédiées par transporteur standard sous 3 à 5 jours ouvrés, avec option express en 2 jours.',
      createdAt: earlier3,
    },
  ];

  const leads: Lead[] = [
    {
      id: makeId('lead'),
      workspaceId: wsId,
      conversationId: conv1.id,
      customerId: cust1.id,
      name: cust1.name,
      email: cust1.email,
      phone: cust1.phone,
      company: cust1.company,
      inquiry: 'Bulk quote request for 15 Medium Aero Road Helmets (fleet fulfillment program).',
      productInterest: 'Aero Road Helmet',
      source: 'AI Chat Capture',
      status: 'Qualified',
      notes: 'DEMO DATA: Captured automatically from widget conversation.',
      createdAt: earlier1,
      updatedAt: earlier1,
    },
  ];

  const ticket1: SupportTicket = {
    id: makeId('tkt'),
    workspaceId: wsId,
    ticketNumber: 'SF-1042',
    conversationId: conv2.id,
    customerId: cust2.id,
    customerName: cust2.name,
    customerEmail: cust2.email,
    subject: 'DEMO DATA: Replacement for cracked helmet buckle (#VC-4092)',
    description: 'Customer reported a cracked strap buckle upon delivery and requested human replacement processing.',
    priority: 'High',
    status: 'In Progress',
    assignedAgentId: ownerId,
    assignedAgentName: ownerName,
    createdAt: earlier2,
    updatedAt: earlier2,
  };

  const ticketMessages: TicketMessage[] = [
    {
      id: makeId('tmsg'),
      ticketId: ticket1.id,
      workspaceId: wsId,
      authorName: bundle.ai.assistantName,
      isInternal: false,
      content: 'Ticket automatically created following customer escalation on damaged shipment.',
      createdAt: earlier2,
    },
    {
      id: makeId('tmsg'),
      ticketId: ticket1.id,
      workspaceId: wsId,
      authorName: ownerName,
      isInternal: true,
      content: 'Internal note: Verified order #VC-4092, preparing replacement dispatch.',
      createdAt: earlier1,
    },
  ];

  const rule1: AutomationRule = {
    id: makeId('rule'),
    workspaceId: wsId,
    name: 'Notify owner on new qualified lead',
    trigger: 'lead_created',
    conditionField: 'source',
    conditionOperator: 'always',
    conditionValue: '',
    action: 'notify_owner',
    actionTarget: ownerId,
    enabled: true,
    createdAt: earlier3,
    updatedAt: earlier3,
  };

  const rule2: AutomationRule = {
    id: makeId('rule'),
    workspaceId: wsId,
    name: 'Escalate & assign human handoff requests',
    trigger: 'human_escalation',
    conditionField: '',
    conditionOperator: 'always',
    conditionValue: '',
    action: 'assign_agent',
    actionTarget: ownerId,
    enabled: true,
    createdAt: earlier3,
    updatedAt: earlier3,
  };

  const automationLogs: AutomationLog[] = [
    {
      id: makeId('alog'),
      workspaceId: wsId,
      ruleId: rule1.id,
      ruleName: rule1.name,
      triggerEvent: 'lead_created',
      eventKey: `demo_${leads[0].id}`,
      status: 'succeeded',
      detail: 'Created owner notification for captured lead Hannah Brooks (DEMO DATA).',
      createdAt: earlier1,
    },
    {
      id: makeId('alog'),
      workspaceId: wsId,
      ruleId: rule2.id,
      ruleName: rule2.name,
      triggerEvent: 'human_escalation',
      eventKey: `demo_${conv2.id}`,
      status: 'succeeded',
      detail: `Assigned escalated conversation to ${ownerName}.`,
      createdAt: earlier2,
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: makeId('notif'),
      workspaceId: wsId,
      type: 'new_lead',
      title: 'DEMO DATA: New lead captured',
      body: 'Hannah Brooks requested a bulk quote for 15 Aero Road Helmets.',
      read: false,
      createdAt: earlier1,
    },
    {
      id: makeId('notif'),
      workspaceId: wsId,
      type: 'human_escalation',
      title: 'DEMO DATA: Human handoff requested',
      body: 'Liam OConnor requested a human agent for damaged shipment #VC-4092.',
      read: false,
      createdAt: earlier2,
    },
  ];

  return {
    ...bundle,
    knowledgeEntries,
    customers: [cust1, cust2],
    conversations: [conv1, conv2, conv3],
    messages,
    leads,
    tickets: [ticket1],
    ticketMessages,
    automationRules: [rule1, rule2],
    automationLogs,
    notifications,
  };
}

export function saveDemoWorkspaceToSqlite(data: ReturnType<typeof generateDemoWorkspaceData>): void {
  runInTransaction(() => {
    sqlite.prepare(`DELETE FROM workspaces WHERE id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM workspace_members WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM workspace_settings WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM knowledge_entries WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM knowledge_documents WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM customers WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM conversations WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM messages WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM leads WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM support_tickets WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM ticket_messages WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM automation_rules WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM automation_logs WHERE workspace_id = ?`).run(data.workspace.id);
    sqlite.prepare(`DELETE FROM notifications WHERE workspace_id = ?`).run(data.workspace.id);

    sqlite
      .prepare(
        `INSERT INTO workspaces (id, name, owner_id, widget_id, is_demo, onboarding_completed, onboarding_step, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        data.workspace.id,
        data.workspace.name,
        data.workspace.ownerId,
        data.workspace.widgetId,
        1,
        data.workspace.onboardingCompleted ? 1 : 0,
        data.workspace.onboardingStep,
        data.workspace.status,
        data.workspace.createdAt,
        data.workspace.updatedAt,
      );

    sqlite
      .prepare(
        `INSERT INTO workspace_settings (workspace_id, business_json, ai_json, widget_json, subscription_json, updated_at)
         VALUES (?, ?, ?, ?, '{}', ?)`,
      )
      .run(
        data.workspace.id,
        JSON.stringify(data.business),
        JSON.stringify(data.ai),
        JSON.stringify(data.widget),
        nowIso(),
      );

    sqlite
      .prepare(
        `INSERT INTO workspace_members (workspace_id, uid, email, full_name, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        data.workspace.id,
        data.member.uid,
        data.member.email.toLowerCase(),
        data.member.fullName,
        data.member.role,
        data.member.status,
        data.member.createdAt,
        data.member.updatedAt,
      );

    const insKb = sqlite.prepare(
      `INSERT INTO knowledge_entries (id, workspace_id, title, category, content, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const kb of data.knowledgeEntries) {
      insKb.run(kb.id, data.workspace.id, kb.title, kb.category, kb.content, kb.status, kb.createdBy ?? null, kb.createdAt, kb.updatedAt);
    }

    const insCust = sqlite.prepare(
      `INSERT INTO customers (id, workspace_id, name, email, phone, company, source, notes, total_conversations, first_interaction_at, last_interaction_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const c of data.customers) {
      insCust.run(c.id, c.workspaceId, c.name, c.email ?? null, c.phone ?? null, c.company ?? null, c.source, c.notes ?? null, c.totalConversations, c.firstInteractionAt ?? null, c.lastInteractionAt ?? null, c.createdAt, c.updatedAt);
    }

    const insConv = sqlite.prepare(
      `INSERT INTO conversations (id, workspace_id, customer_id, customer_name, customer_email, channel, mode, status, assigned_agent_id, assigned_agent_name, last_message, language, first_response_ms, resolved_at, synced_to_client, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    );
    for (const cv of data.conversations) {
      insConv.run(cv.id, cv.workspaceId, cv.customerId ?? null, cv.customerName, cv.customerEmail ?? null, cv.channel, cv.mode, cv.status, cv.assignedAgentId ?? null, cv.assignedAgentName ?? null, cv.lastMessage, cv.language ?? 'English', cv.firstResponseMs ?? null, cv.resolvedAt ?? null, cv.createdAt, cv.updatedAt);
    }

    const insMsg = sqlite.prepare(
      `INSERT INTO messages (id, conversation_id, workspace_id, sender_type, sender_name, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const m of data.messages) {
      insMsg.run(m.id, m.conversationId, m.workspaceId, m.senderType, m.senderName, m.content, m.createdAt);
    }

    const insLead = sqlite.prepare(
      `INSERT INTO leads (id, workspace_id, conversation_id, customer_id, name, email, phone, company, inquiry, product_interest, source, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const l of data.leads) {
      insLead.run(l.id, l.workspaceId, l.conversationId ?? null, l.customerId ?? null, l.name, l.email ?? null, l.phone ?? null, l.company ?? null, l.inquiry, l.productInterest ?? null, l.source, l.status, l.notes ?? null, l.createdAt, l.updatedAt);
    }

    const insTkt = sqlite.prepare(
      `INSERT INTO support_tickets (id, workspace_id, ticket_number, conversation_id, customer_id, customer_name, customer_email, subject, description, priority, status, assigned_agent_id, assigned_agent_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const t of data.tickets) {
      insTkt.run(t.id, t.workspaceId, t.ticketNumber, t.conversationId ?? null, t.customerId ?? null, t.customerName, t.customerEmail ?? null, t.subject, t.description, t.priority, t.status, t.assignedAgentId ?? null, t.assignedAgentName ?? null, t.createdAt, t.updatedAt);
    }

    const insTmsg = sqlite.prepare(
      `INSERT INTO ticket_messages (id, ticket_id, workspace_id, author_name, is_internal, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const tm of data.ticketMessages) {
      insTmsg.run(tm.id, tm.ticketId, tm.workspaceId, tm.authorName, tm.isInternal ? 1 : 0, tm.content, tm.createdAt);
    }

    const insRule = sqlite.prepare(
      `INSERT INTO automation_rules (id, workspace_id, name, trigger_event, condition_field, condition_operator, condition_value, action, action_target, enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const r of data.automationRules) {
      insRule.run(r.id, r.workspaceId, r.name, r.trigger, r.conditionField ?? null, r.conditionOperator, r.conditionValue ?? null, r.action, r.actionTarget ?? null, r.enabled ? 1 : 0, r.createdAt, r.updatedAt);
    }

    const insLog = sqlite.prepare(
      `INSERT INTO automation_logs (id, workspace_id, rule_id, rule_name, trigger_event, event_key, status, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const al of data.automationLogs) {
      insLog.run(al.id, al.workspaceId, al.ruleId, al.ruleName, al.triggerEvent, al.eventKey ?? null, al.status, al.detail, al.createdAt);
    }

    const insNotif = sqlite.prepare(
      `INSERT INTO notifications (id, workspace_id, type, title, body, read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const n of data.notifications) {
      insNotif.run(n.id, n.workspaceId, n.type, n.title, n.body, n.read ? 1 : 0, n.createdAt);
    }
  });
}
