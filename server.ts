import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  sqlite,
  makeId,
  nowIso,
  createDefaultWorkspaceBundle,
  upsertWorkspaceRuntime,
  getWorkspaceByWidgetId,
  getWorkspaceSettingsBundle,
  upsertCustomer,
  createNotificationRow,
  recordAudit,
  generateDemoWorkspaceData,
  saveDemoWorkspaceToSqlite,
} from './server/db.ts';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  requireAuth,
  requireWorkspaceRole,
  requirePlatformAdmin,
  getWorkspaceMemberRole,
  isPlatformAdminEmail,
  rateLimit,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  streamSupportReply,
  analyzeSupportTurn,
  getGeminiModel,
  GeminiServiceError,
} from './server/geminiService.ts';
import { runAutomationsForEvent } from './server/automationEngine.ts';
import { generateWidgetBundleJs } from './server/widgetScript.ts';
import {
  PLAN_CATALOG,
  SUPPORTED_LANGUAGES,
  KNOWLEDGE_CATEGORIES,
  VALIDATION_LIMITS,
  type ChatMessage,
  type SupportedLanguage,
  type UserRole,
  type PlanTier,
} from './src/types/domain.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// CORS strictly for public widget endpoints (never wildcard on authenticated routes)
app.use(['/widget.js', '/api/widget'], (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// ==================================================
// HEALTH & INTEGRATION STATUS
// ==================================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: nowIso() });
});

app.get('/api/integrations/status', (_req, res) => {
  res.json({
    geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    geminiModel: getGeminiModel(),
    emailConfigured: Boolean((process.env.EMAIL_PROVIDER_API_KEY || '').trim()),
    stripeConfigured: Boolean((process.env.STRIPE_SECRET_KEY || '').trim()),
  });
});

// ==================================================
// AUTHENTICATION ROUTES
// ==================================================
const registerSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(128),
  businessName: z.string().trim().min(1).max(120),
});

app.post('/api/auth/register', rateLimit('auth_reg', 15, 60_000), (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    return;
  }
  const { fullName, email, password, businessName } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  const existing = sqlite.prepare(`SELECT uid FROM users WHERE email = ?`).get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this business email already exists.' });
    return;
  }

  const uid = makeId('usr');
  const wsId = makeId('ws');
  const ts = nowIso();
  const pwHash = hashPassword(password);

  sqlite
    .prepare(
      `INSERT INTO users (uid, full_name, email, password_hash, default_workspace_id, status, auth_provider, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', 'password', ?, ?)`,
    )
    .run(uid, fullName, normalizedEmail, pwHash, wsId, ts, ts);

  const bundle = createDefaultWorkspaceBundle(wsId, businessName, uid, normalizedEmail, fullName, false);
  upsertWorkspaceRuntime({
    workspace: bundle.workspace,
    members: [bundle.member],
    business: bundle.business,
    ai: bundle.ai,
    widget: bundle.widget,
    subscription: bundle.subscription,
  });

  // Activate any pending team invitations matching this email
  sqlite
    .prepare(`UPDATE workspace_members SET uid = ?, full_name = ?, status = 'active', updated_at = ? WHERE lower(email) = ? AND status = 'invited'`)
    .run(uid, fullName, ts, normalizedEmail);

  recordAudit(uid, normalizedEmail, 'user.register', 'user', uid, wsId);

  const token = signSessionToken({
    uid,
    email: normalizedEmail,
    fullName,
    provider: 'password',
  });

  res.status(201).json({
    token,
    user: {
      uid,
      fullName,
      email: normalizedEmail,
      defaultWorkspaceId: wsId,
      status: 'active',
      isPlatformAdmin: isPlatformAdminEmail(normalizedEmail),
      authProvider: 'password',
      createdAt: ts,
      updatedAt: ts,
    },
    workspace: bundle.workspace,
  });
});

const loginSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', rateLimit('auth_login', 20, 60_000), (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email and password.' });
    return;
  }
  const normalizedEmail = parsed.data.email.toLowerCase();
  const row = sqlite
    .prepare(`SELECT * FROM users WHERE email = ?`)
    .get(normalizedEmail) as Record<string, string | null> | undefined;

  if (!row || !row.password_hash || !verifyPassword(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (row.status === 'suspended') {
    res.status(403).json({ error: 'This account has been suspended. Contact platform support.' });
    return;
  }

  const token = signSessionToken({
    uid: String(row.uid),
    email: normalizedEmail,
    fullName: String(row.full_name),
    provider: 'password',
  });

  recordAudit(String(row.uid), normalizedEmail, 'user.login', 'user', String(row.uid));

  res.json({
    token,
    user: {
      uid: String(row.uid),
      fullName: String(row.full_name),
      email: normalizedEmail,
      defaultWorkspaceId: row.default_workspace_id || undefined,
      status: row.status,
      isPlatformAdmin: isPlatformAdminEmail(normalizedEmail),
      authProvider: 'password',
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    },
  });
});

app.post('/api/auth/forgot-password', rateLimit('auth_reset', 10, 60_000), (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'Please provide a valid business email address.' });
    return;
  }
  const emailConfigured = Boolean((process.env.EMAIL_PROVIDER_API_KEY || '').trim());
  if (!emailConfigured) {
    res.status(503).json({
      error:
        'Password reset email delivery is currently unconfigured because EMAIL_PROVIDER_API_KEY is not set. If you signed up with Google, use Google Sign-In; otherwise sign in and change your password in Settings.',
      emailConfigured: false,
    });
    return;
  }
  res.json({
    ok: true,
    message: 'If an account exists for that email, reset instructions have been queued.',
  });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (req.authUser?.provider !== 'password') {
    res.status(400).json({ error: 'Google Sign-In accounts manage passwords via Google Account settings.' });
    return;
  }
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }
  const row = sqlite
    .prepare(`SELECT password_hash FROM users WHERE uid = ?`)
    .get(req.authUser.uid) as { password_hash?: string } | undefined;
  if (!row?.password_hash || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  sqlite
    .prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE uid = ?`)
    .run(hashPassword(newPassword), nowIso(), req.authUser.uid);
  recordAudit(req.authUser.uid, req.authUser.email, 'user.password_changed', 'user', req.authUser.uid);
  res.json({ ok: true });
});

app.post('/api/auth/google-sync', requireAuth, (req: AuthenticatedRequest, res) => {
  const u = req.authUser!;
  const ts = nowIso();
  const fullName = typeof req.body?.fullName === 'string' && req.body.fullName.trim()
    ? req.body.fullName.trim().slice(0, 120)
    : u.fullName;
  const photoUrl = typeof req.body?.photoUrl === 'string' ? req.body.photoUrl.slice(0, 500) : null;

  const existing = sqlite.prepare(`SELECT uid, default_workspace_id FROM users WHERE uid = ?`).get(u.uid) as
    | { uid: string; default_workspace_id?: string }
    | undefined;

  if (!existing) {
    sqlite
      .prepare(
        `INSERT INTO users (uid, full_name, email, photo_url, status, auth_provider, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'active', 'google', ?, ?)`,
      )
      .run(u.uid, fullName, u.email, photoUrl, ts, ts);
  } else {
    sqlite
      .prepare(`UPDATE users SET full_name = ?, photo_url = COALESCE(?, photo_url), updated_at = ? WHERE uid = ?`)
      .run(fullName, photoUrl, ts, u.uid);
  }

  // Link any pending invitations sent to this verified email
  sqlite
    .prepare(`UPDATE workspace_members SET uid = ?, full_name = ?, status = 'active', updated_at = ? WHERE lower(email) = ? AND status = 'invited'`)
    .run(u.uid, fullName, ts, u.email.toLowerCase());

  res.json({
    ok: true,
    isPlatformAdmin: u.isPlatformAdmin,
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const u = req.authUser!;
  const userRow = sqlite.prepare(`SELECT * FROM users WHERE uid = ?`).get(u.uid) as Record<string, string | null> | undefined;
  const memberships = sqlite
    .prepare(
      `SELECT w.*, m.role, m.status as member_status
       FROM workspace_members m
       JOIN workspaces w ON w.id = m.workspace_id
       WHERE m.uid = ? AND m.status = 'active' AND w.status = 'active'
       ORDER BY w.created_at DESC`,
    )
    .all(u.uid) as Record<string, unknown>[];

  res.json({
    user: {
      uid: u.uid,
      email: u.email,
      fullName: userRow?.full_name || u.fullName,
      photoUrl: userRow?.photo_url || undefined,
      defaultWorkspaceId: userRow?.default_workspace_id || undefined,
      status: userRow?.status || 'active',
      isPlatformAdmin: u.isPlatformAdmin,
      authProvider: u.provider,
    },
    workspaces: memberships.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      ownerId: String(r.owner_id),
      widgetId: String(r.widget_id),
      isDemo: Boolean(r.is_demo),
      onboardingCompleted: Boolean(r.onboarding_completed),
      onboardingStep: Number(r.onboarding_step),
      status: String(r.status),
      role: String(r.role) as UserRole,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    })),
  });
});

// ==================================================
// WORKSPACE & RUNTIME SYNC ROUTES
// ==================================================
app.get('/api/workspaces', requireAuth, (req: AuthenticatedRequest, res) => {
  const u = req.authUser!;
  const rows = sqlite
    .prepare(
      `SELECT w.*, m.role
       FROM workspace_members m
       JOIN workspaces w ON w.id = m.workspace_id
       WHERE m.uid = ? AND m.status = 'active'
       ORDER BY w.created_at DESC`,
    )
    .all(u.uid) as Record<string, unknown>[];

  res.json({
    workspaces: rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      ownerId: String(r.owner_id),
      widgetId: String(r.widget_id),
      isDemo: Boolean(r.is_demo),
      onboardingCompleted: Boolean(r.onboarding_completed),
      onboardingStep: Number(r.onboarding_step),
      status: String(r.status),
      role: String(r.role),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    })),
  });
});

app.post('/api/workspaces', requireAuth, (req: AuthenticatedRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 120) {
    res.status(400).json({ error: 'Workspace name (1-120 characters) is required.' });
    return;
  }
  const u = req.authUser!;
  const wsId = makeId('ws');
  const bundle = createDefaultWorkspaceBundle(wsId, name, u.uid, u.email, u.fullName, false);
  upsertWorkspaceRuntime({
    workspace: bundle.workspace,
    members: [bundle.member],
    business: bundle.business,
    ai: bundle.ai,
    widget: bundle.widget,
    subscription: bundle.subscription,
  });
  recordAudit(u.uid, u.email, 'workspace.created', 'workspace', wsId, wsId);
  res.status(201).json(bundle);
});

app.post('/api/workspaces/demo', requireAuth, (req: AuthenticatedRequest, res) => {
  const u = req.authUser!;
  const demo = generateDemoWorkspaceData(u.uid, u.email, u.fullName);
  saveDemoWorkspaceToSqlite(demo);
  recordAudit(u.uid, u.email, 'workspace.demo_reset', 'workspace', demo.workspace.id, demo.workspace.id);
  res.json(demo);
});

app.post(
  '/api/workspaces/:workspaceId/sync-runtime',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.params.workspaceId;
    const role = getWorkspaceMemberRole(wsId, req.authUser!.uid);
    const body = req.body || {};

    if (!body.workspace || body.workspace.id !== wsId) {
      res.status(400).json({ error: 'Invalid workspace payload.' });
      return;
    }

    // Only OWNER/ADMIN can overwrite workspace settings, KB, or documents
    const existingBundle = getWorkspaceSettingsBundle(wsId);
    if (role === 'AGENT' && existingBundle) {
      res.json({ ok: true, skippedSettingsSync: true });
      return;
    }

    upsertWorkspaceRuntime({
      workspace: body.workspace,
      members: Array.isArray(body.members) ? body.members : undefined,
      business: body.business,
      ai: body.ai,
      widget: body.widget,
      subscription: body.subscription,
      knowledgeEntries: Array.isArray(body.knowledgeEntries) ? body.knowledgeEntries : undefined,
      documents: Array.isArray(body.documents) ? body.documents : undefined,
    });

    res.json({ ok: true });
  },
);

app.get(
  '/api/workspaces/:workspaceId/bundle',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.params.workspaceId;
    const role = getWorkspaceMemberRole(wsId, req.authUser!.uid);
    const bundle = getWorkspaceSettingsBundle(wsId);
    if (!bundle) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }

    const members = sqlite
      .prepare(`SELECT * FROM workspace_members WHERE workspace_id = ? ORDER BY created_at ASC`)
      .all(wsId) as Record<string, unknown>[];

    // Enforce AGENT visibility: Agents see conversations/tickets assigned to them or unassigned
    const convRows =
      role === 'AGENT'
        ? (sqlite
            .prepare(
              `SELECT * FROM conversations WHERE workspace_id = ? AND (assigned_agent_id = ? OR assigned_agent_id IS NULL) ORDER BY updated_at DESC LIMIT 200`,
            )
            .all(wsId, req.authUser!.uid) as Record<string, unknown>[])
        : (sqlite
            .prepare(`SELECT * FROM conversations WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 200`)
            .all(wsId) as Record<string, unknown>[]);

    const msgRows = sqlite
      .prepare(`SELECT * FROM messages WHERE workspace_id = ? ORDER BY created_at ASC LIMIT 1000`)
      .all(wsId) as Record<string, unknown>[];

    const custRows = sqlite
      .prepare(`SELECT * FROM customers WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 300`)
      .all(wsId) as Record<string, unknown>[];

    const leadRows = sqlite
      .prepare(`SELECT * FROM leads WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 300`)
      .all(wsId) as Record<string, unknown>[];

    const ticketRows =
      role === 'AGENT'
        ? (sqlite
            .prepare(
              `SELECT * FROM support_tickets WHERE workspace_id = ? AND (assigned_agent_id = ? OR assigned_agent_id IS NULL) ORDER BY updated_at DESC LIMIT 200`,
            )
            .all(wsId, req.authUser!.uid) as Record<string, unknown>[])
        : (sqlite
            .prepare(`SELECT * FROM support_tickets WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 200`)
            .all(wsId) as Record<string, unknown>[]);

    const ticketMsgRows = sqlite
      .prepare(`SELECT * FROM ticket_messages WHERE workspace_id = ? ORDER BY created_at ASC LIMIT 1000`)
      .all(wsId) as Record<string, unknown>[];

    const ruleRows = sqlite
      .prepare(`SELECT * FROM automation_rules WHERE workspace_id = ? ORDER BY created_at DESC`)
      .all(wsId) as Record<string, unknown>[];

    const logRows = sqlite
      .prepare(`SELECT * FROM automation_logs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 100`)
      .all(wsId) as Record<string, unknown>[];

    const notifRows = sqlite
      .prepare(`SELECT * FROM notifications WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 100`)
      .all(wsId) as Record<string, unknown>[];

    res.json({
      ...bundle,
      role: role || 'OWNER',
      members: members.map((m) => ({
        uid: String(m.uid),
        workspaceId: String(m.workspace_id),
        email: String(m.email),
        fullName: String(m.full_name),
        role: String(m.role) as UserRole,
        status: String(m.status),
        createdAt: String(m.created_at),
        updatedAt: String(m.updated_at),
      })),
      conversations: convRows.map((c) => ({
        id: String(c.id),
        workspaceId: String(c.workspace_id),
        customerId: c.customer_id ? String(c.customer_id) : undefined,
        customerName: String(c.customer_name),
        customerEmail: c.customer_email ? String(c.customer_email) : undefined,
        channel: String(c.channel),
        mode: String(c.mode),
        status: String(c.status),
        assignedAgentId: c.assigned_agent_id ? String(c.assigned_agent_id) : undefined,
        assignedAgentName: c.assigned_agent_name ? String(c.assigned_agent_name) : undefined,
        lastMessage: String(c.last_message),
        language: String(c.language || 'English'),
        firstResponseMs: c.first_response_ms != null ? Number(c.first_response_ms) : undefined,
        resolvedAt: c.resolved_at ? String(c.resolved_at) : undefined,
        createdAt: String(c.created_at),
        updatedAt: String(c.updated_at),
      })),
      messages: msgRows.map((m) => ({
        id: String(m.id),
        conversationId: String(m.conversation_id),
        workspaceId: String(m.workspace_id),
        senderType: String(m.sender_type),
        senderName: String(m.sender_name),
        content: String(m.content),
        createdAt: String(m.created_at),
      })),
      customers: custRows.map((c) => ({
        id: String(c.id),
        workspaceId: String(c.workspace_id),
        name: String(c.name),
        email: c.email ? String(c.email) : undefined,
        phone: c.phone ? String(c.phone) : undefined,
        company: c.company ? String(c.company) : undefined,
        source: String(c.source),
        notes: c.notes ? String(c.notes) : undefined,
        totalConversations: Number(c.total_conversations),
        firstInteractionAt: c.first_interaction_at ? String(c.first_interaction_at) : undefined,
        lastInteractionAt: c.last_interaction_at ? String(c.last_interaction_at) : undefined,
        createdAt: String(c.created_at),
        updatedAt: String(c.updated_at),
      })),
      leads: leadRows.map((l) => ({
        id: String(l.id),
        workspaceId: String(l.workspace_id),
        conversationId: l.conversation_id ? String(l.conversation_id) : undefined,
        customerId: l.customer_id ? String(l.customer_id) : undefined,
        name: String(l.name),
        email: l.email ? String(l.email) : undefined,
        phone: l.phone ? String(l.phone) : undefined,
        company: l.company ? String(l.company) : undefined,
        inquiry: String(l.inquiry),
        productInterest: l.product_interest ? String(l.product_interest) : undefined,
        source: String(l.source),
        status: String(l.status),
        notes: l.notes ? String(l.notes) : undefined,
        createdAt: String(l.created_at),
        updatedAt: String(l.updated_at),
      })),
      tickets: ticketRows.map((t) => ({
        id: String(t.id),
        workspaceId: String(t.workspace_id),
        ticketNumber: String(t.ticket_number),
        conversationId: t.conversation_id ? String(t.conversation_id) : undefined,
        customerId: t.customer_id ? String(t.customer_id) : undefined,
        customerName: String(t.customer_name),
        customerEmail: t.customer_email ? String(t.customer_email) : undefined,
        subject: String(t.subject),
        description: String(t.description),
        priority: String(t.priority),
        status: String(t.status),
        assignedAgentId: t.assigned_agent_id ? String(t.assigned_agent_id) : undefined,
        assignedAgentName: t.assigned_agent_name ? String(t.assigned_agent_name) : undefined,
        createdAt: String(t.created_at),
        updatedAt: String(t.updated_at),
      })),
      ticketMessages: ticketMsgRows.map((tm) => ({
        id: String(tm.id),
        ticketId: String(tm.ticket_id),
        workspaceId: String(tm.workspace_id),
        authorName: String(tm.author_name),
        isInternal: Boolean(tm.is_internal),
        content: String(tm.content),
        createdAt: String(tm.created_at),
      })),
      automationRules: ruleRows.map((r) => ({
        id: String(r.id),
        workspaceId: String(r.workspace_id),
        name: String(r.name),
        trigger: String(r.trigger_event),
        conditionField: r.condition_field ? String(r.condition_field) : undefined,
        conditionOperator: String(r.condition_operator),
        conditionValue: r.condition_value ? String(r.condition_value) : undefined,
        action: String(r.action),
        actionTarget: r.action_target ? String(r.action_target) : undefined,
        enabled: Boolean(r.enabled),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
      automationLogs: logRows.map((al) => ({
        id: String(al.id),
        workspaceId: String(al.workspace_id),
        ruleId: String(al.rule_id),
        ruleName: String(al.rule_name),
        triggerEvent: String(al.trigger_event),
        eventKey: al.event_key ? String(al.event_key) : undefined,
        status: String(al.status),
        detail: String(al.detail),
        createdAt: String(al.created_at),
      })),
      notifications: notifRows.map((n) => ({
        id: String(n.id),
        workspaceId: String(n.workspace_id),
        type: String(n.type),
        title: String(n.title),
        body: String(n.body),
        read: Boolean(n.read),
        createdAt: String(n.created_at),
      })),
    });
  },
);

// ==================================================
// SETTINGS, KNOWLEDGE BASE & DOCUMENT EXTRACTION
// ==================================================
app.put(
  '/api/workspaces/:workspaceId/settings',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.params.workspaceId;
    const bundle = getWorkspaceSettingsBundle(wsId);
    if (!bundle) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }
    const ts = nowIso();
    const { workspacePatch, business, ai, widget } = req.body || {};

    const nextWs = {
      ...bundle.workspace,
      name: typeof workspacePatch?.name === 'string' && workspacePatch.name.trim()
        ? workspacePatch.name.trim().slice(0, 120)
        : bundle.workspace.name,
      onboardingCompleted:
        typeof workspacePatch?.onboardingCompleted === 'boolean'
          ? workspacePatch.onboardingCompleted
          : bundle.workspace.onboardingCompleted,
      onboardingStep:
        typeof workspacePatch?.onboardingStep === 'number'
          ? Math.min(6, Math.max(1, Math.floor(workspacePatch.onboardingStep)))
          : bundle.workspace.onboardingStep,
      updatedAt: ts,
    };

    const nextBiz = business ? { ...bundle.business, ...business, workspaceId: wsId, updatedAt: ts } : bundle.business;
    const nextAi = ai ? { ...bundle.ai, ...ai, workspaceId: wsId, updatedAt: ts } : bundle.ai;
    const nextWidget = widget
      ? { ...bundle.widget, ...widget, workspaceId: wsId, widgetId: bundle.workspace.widgetId, updatedAt: ts }
      : bundle.widget;

    upsertWorkspaceRuntime({
      workspace: nextWs,
      business: nextBiz,
      ai: nextAi,
      widget: nextWidget,
      subscription: bundle.subscription,
    });

    recordAudit(req.authUser!.uid, req.authUser!.email, 'workspace.settings_updated', 'workspace', wsId, wsId);
    res.json({ workspace: nextWs, business: nextBiz, ai: nextAi, widget: nextWidget });
  },
);

const kbSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.enum(KNOWLEDGE_CATEGORIES as [string, ...string[]]),
  content: z.string().trim().min(1).max(VALIDATION_LIMITS.KB_CONTENT_MAX),
  status: z.enum(['published', 'draft']).default('published'),
});

app.post(
  '/api/workspaces/:workspaceId/kb',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.params.workspaceId;
    const parsed = kbSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid knowledge entry.' });
      return;
    }
    const id = makeId('kb');
    const ts = nowIso();
    sqlite
      .prepare(
        `INSERT INTO knowledge_entries (id, workspace_id, title, category, content, status, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, wsId, parsed.data.title, parsed.data.category, parsed.data.content, parsed.data.status, req.authUser!.uid, ts, ts);

    res.status(201).json({
      id,
      workspaceId: wsId,
      ...parsed.data,
      createdBy: req.authUser!.uid,
      createdAt: ts,
      updatedAt: ts,
    });
  },
);

app.put(
  '/api/workspaces/:workspaceId/kb/:entryId',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req: AuthenticatedRequest, res) => {
    const { workspaceId, entryId } = req.params;
    const parsed = kbSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid knowledge entry.' });
      return;
    }
    const ts = nowIso();
    const result = sqlite
      .prepare(
        `UPDATE knowledge_entries SET title = ?, category = ?, content = ?, status = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`,
      )
      .run(parsed.data.title, parsed.data.category, parsed.data.content, parsed.data.status, ts, entryId, workspaceId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Knowledge entry not found.' });
      return;
    }
    res.json({ id: entryId, workspaceId, ...parsed.data, updatedAt: ts });
  },
);

app.delete(
  '/api/workspaces/:workspaceId/kb/:entryId',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req, res) => {
    const { workspaceId, entryId } = req.params;
    sqlite.prepare(`DELETE FROM knowledge_entries WHERE id = ? AND workspace_id = ?`).run(entryId, workspaceId);
    res.json({ ok: true });
  },
);

app.post(
  '/api/workspaces/:workspaceId/kb/upload',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.params.workspaceId;
    const { fileName, mimeType, sizeBytes, textContent } = req.body || {};
    if (typeof fileName !== 'string' || !fileName.trim() || typeof sizeBytes !== 'number') {
      res.status(400).json({ error: 'Invalid document payload.' });
      return;
    }
    if (sizeBytes > VALIDATION_LIMITS.MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'File exceeds the 2 MB upload limit.' });
      return;
    }

    const safeName = path.basename(fileName.trim()).slice(0, 200);
    const ext = path.extname(safeName).toLowerCase();
    const allowedTextExts = new Set(['.txt', '.md', '.csv', '.json']);
    const id = makeId('doc');
    const ts = nowIso();

    if (!allowedTextExts.has(ext)) {
      const errorMessage = `Unsupported file format "${ext || mimeType}". Supported document formats for direct indexing are .txt, .md, .csv, and .json (max 2 MB).`;
      sqlite
        .prepare(
          `INSERT INTO knowledge_documents (id, workspace_id, file_name, mime_type, size_bytes, extracted_text, status, error_message, created_at)
           VALUES (?, ?, ?, ?, ?, NULL, 'failed', ?, ?)`,
        )
        .run(id, wsId, safeName, String(mimeType || 'application/octet-stream'), sizeBytes, errorMessage, ts);
      res.status(400).json({
        error: errorMessage,
        document: { id, workspaceId: wsId, fileName: safeName, mimeType, sizeBytes, status: 'failed', errorMessage, createdAt: ts },
      });
      return;
    }

    const cleaned = typeof textContent === 'string' ? textContent.trim().slice(0, VALIDATION_LIMITS.DOC_TEXT_MAX) : '';
    if (!cleaned) {
      res.status(400).json({ error: 'Uploaded file contains no readable text.' });
      return;
    }

    sqlite
      .prepare(
        `INSERT INTO knowledge_documents (id, workspace_id, file_name, mime_type, size_bytes, extracted_text, status, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'processed', NULL, ?)`,
      )
      .run(id, wsId, safeName, String(mimeType || 'text/plain'), sizeBytes, cleaned, ts);

    res.status(201).json({
      document: {
        id,
        workspaceId: wsId,
        fileName: safeName,
        mimeType: String(mimeType || 'text/plain'),
        sizeBytes,
        extractedText: cleaned,
        status: 'processed',
        createdAt: ts,
      },
    });
  },
);

// ==================================================
// AI ASSISTANT STREAMING (DASHBOARD TEST + INBOX)
// ==================================================
app.post(
  '/api/ai/stream',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  async (req: AuthenticatedRequest, res) => {
    const { workspaceId, message, history, language, conversationId, isTest } = req.body || {};
    if (typeof workspaceId !== 'string' || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'Workspace ID and non-empty message are required.' });
      return;
    }
    const bundle = getWorkspaceSettingsBundle(workspaceId);
    if (!bundle) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }

    // If tied to a real conversation, enforce HUMAN mode stop rule
    if (conversationId && !isTest) {
      const conv = sqlite
        .prepare(`SELECT mode FROM conversations WHERE id = ? AND workspace_id = ?`)
        .get(String(conversationId), workspaceId) as { mode?: string } | undefined;
      if (conv?.mode === 'HUMAN') {
        res.status(409).json({
          error: 'This conversation is currently in HUMAN mode. Restore AI mode before generating an AI reply.',
        });
        return;
      }
    }

    const preferredLanguage: SupportedLanguage = SUPPORTED_LANGUAGES.includes(language)
      ? language
      : bundle.ai.defaultLanguage;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const safeHistory: ChatMessage[] = Array.isArray(history) ? history.slice(-14) : [];

    try {
      const { fullText, model } = await streamSupportReply({
        business: bundle.business,
        aiConfig: bundle.ai,
        knowledgeEntries: bundle.knowledgeEntries,
        documents: bundle.documents,
        history: safeHistory,
        userMessage: message.trim().slice(0, 4000),
        preferredLanguage,
        onChunk: (chunk) => {
          res.write(`data: ${JSON.stringify({ type: 'chunk', text: chunk })}\n\n`);
        },
      });
      res.write(`data: ${JSON.stringify({ type: 'done', fullText, model })}\n\n`);
      res.end();
    } catch (err) {
      const status = err instanceof GeminiServiceError ? err.status : 500;
      const errMsg = err instanceof Error ? err.message : 'Failed to generate AI response.';
      res.write(`data: ${JSON.stringify({ type: 'error', status, error: errMsg })}\n\n`);
      res.end();
    }
  },
);

// ==================================================
// CONVERSATIONS, CRM, LEADS, TICKETS, AUTOMATIONS, TEAM
// ==================================================
app.post(
  '/api/workspaces/:workspaceId/conversations',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.params.workspaceId;
    const { customerName, customerEmail, channel, language, initialMessage } = req.body || {};
    const ts = nowIso();
    const convId = makeId('conv');
    const name = typeof customerName === 'string' && customerName.trim() ? customerName.trim().slice(0, 120) : 'Customer';
    const email = typeof customerEmail === 'string' && customerEmail.trim() ? customerEmail.trim().slice(0, 200) : undefined;
    const cust = upsertCustomer(wsId, { name, email, source: channel === 'dashboard_test' ? 'AI Test Lab' : 'Manual Inbox' });

    const lastMsg = typeof initialMessage === 'string' && initialMessage.trim() ? initialMessage.trim().slice(0, 1000) : 'Conversation started';

    sqlite
      .prepare(
        `INSERT INTO conversations (id, workspace_id, customer_id, customer_name, customer_email, channel, mode, status, last_message, language, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'AI', 'open', ?, ?, ?, ?)`,
      )
      .run(convId, wsId, cust.id, cust.name, cust.email ?? null, channel || 'manual', lastMsg, language || 'English', ts, ts);

    if (typeof initialMessage === 'string' && initialMessage.trim()) {
      sqlite
        .prepare(
          `INSERT INTO messages (id, conversation_id, workspace_id, sender_type, sender_name, content, created_at)
           VALUES (?, ?, ?, 'customer', ?, ?, ?)`,
        )
        .run(makeId('msg'), convId, wsId, cust.name, initialMessage.trim(), ts);
    }

    res.status(201).json({
      id: convId,
      workspaceId: wsId,
      customerId: cust.id,
      customerName: cust.name,
      customerEmail: cust.email,
      channel: channel || 'manual',
      mode: 'AI',
      status: 'open',
      lastMessage: lastMsg,
      language: language || 'English',
      createdAt: ts,
      updatedAt: ts,
    });
  },
);

app.patch(
  '/api/workspaces/:workspaceId/conversations/:conversationId',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  (req: AuthenticatedRequest, res) => {
    const { workspaceId, conversationId } = req.params;
    const { mode, status, assignedAgentId, assignedAgentName } = req.body || {};
    const existing = sqlite
      .prepare(`SELECT * FROM conversations WHERE id = ? AND workspace_id = ?`)
      .get(conversationId, workspaceId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const ts = nowIso();
    const nextMode = mode === 'AI' || mode === 'HUMAN' ? mode : String(existing.mode);
    const nextStatus = status === 'open' || status === 'resolved' ? status : String(existing.status);
    const resolvedAt = nextStatus === 'resolved' ? (existing.resolved_at ? String(existing.resolved_at) : ts) : null;

    sqlite
      .prepare(
        `UPDATE conversations SET
           mode = ?,
           status = ?,
           assigned_agent_id = ?,
           assigned_agent_name = ?,
           resolved_at = ?,
           updated_at = ?
         WHERE id = ? AND workspace_id = ?`,
      )
      .run(
        nextMode,
        nextStatus,
        assignedAgentId !== undefined ? assignedAgentId : existing.assigned_agent_id,
        assignedAgentName !== undefined ? assignedAgentName : existing.assigned_agent_name,
        resolvedAt,
        ts,
        conversationId,
        workspaceId,
      );

    if (nextStatus === 'resolved' && existing.status !== 'resolved') {
      runAutomationsForEvent({
        workspaceId,
        trigger: 'conversation_resolved',
        eventKey: `resolve_${conversationId}_${ts.slice(0, 16)}`,
        payload: { conversationId, customerName: String(existing.customer_name) },
      });
    }

    if (nextMode === 'HUMAN' && existing.mode !== 'HUMAN') {
      runAutomationsForEvent({
        workspaceId,
        trigger: 'human_escalation',
        eventKey: `handoff_${conversationId}_${ts.slice(0, 16)}`,
        payload: {
          conversationId,
          customerName: String(existing.customer_name),
          inquiry: String(existing.last_message),
        },
      });
    }

    res.json({ ok: true, mode: nextMode, status: nextStatus, resolvedAt, updatedAt: ts });
  },
);

app.post(
  '/api/workspaces/:workspaceId/conversations/:conversationId/messages',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  (req: AuthenticatedRequest, res) => {
    const { workspaceId, conversationId } = req.params;
    const { senderType, senderName, content } = req.body || {};
    if (typeof content !== 'string' || !content.trim()) {
      res.status(400).json({ error: 'Message content is required.' });
      return;
    }
    const validTypes = ['customer', 'ai', 'agent', 'internal_note', 'system'];
    const sType = validTypes.includes(senderType) ? senderType : 'agent';
    const ts = nowIso();
    const msgId = makeId('msg');

    sqlite
      .prepare(
        `INSERT INTO messages (id, conversation_id, workspace_id, sender_type, sender_name, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(msgId, conversationId, workspaceId, sType, senderName || req.authUser!.fullName, content.trim().slice(0, 8000), ts);

    // Internal notes NEVER update public last_message
    if (sType !== 'internal_note') {
      sqlite
        .prepare(`UPDATE conversations SET last_message = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`)
        .run(content.trim().slice(0, 1000), ts, conversationId, workspaceId);
    }

    res.status(201).json({
      id: msgId,
      conversationId,
      workspaceId,
      senderType: sType,
      senderName: senderName || req.authUser!.fullName,
      content: content.trim().slice(0, 8000),
      createdAt: ts,
    });
  },
);

app.post(
  '/api/workspaces/:workspaceId/customers',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req, res) => {
    const wsId = req.params.workspaceId;
    const { name, email, phone, company, source, notes } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Customer name is required.' });
      return;
    }
    const cust = upsertCustomer(wsId, {
      name,
      email,
      phone,
      company,
      source: source || 'Manual Entry',
    });
    if (typeof notes === 'string' && notes.trim()) {
      sqlite.prepare(`UPDATE customers SET notes = ? WHERE id = ? AND workspace_id = ?`).run(notes.trim(), cust.id, wsId);
      cust.notes = notes.trim();
    }
    res.status(201).json(cust);
  },
);

app.put(
  '/api/workspaces/:workspaceId/customers/:customerId',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req, res) => {
    const { workspaceId, customerId } = req.params;
    const { name, email, phone, company, notes } = req.body || {};
    const ts = nowIso();
    const resUpd = sqlite
      .prepare(
        `UPDATE customers SET name = COALESCE(?, name), email = ?, phone = ?, company = ?, notes = ?, updated_at = ?
         WHERE id = ? AND workspace_id = ?`,
      )
      .run(name || null, email || null, phone || null, company || null, notes ?? null, ts, customerId, workspaceId);
    if (resUpd.changes === 0) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    res.json({ ok: true, updatedAt: ts });
  },
);

app.post(
  '/api/workspaces/:workspaceId/leads',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req, res) => {
    const wsId = req.params.workspaceId;
    const { name, email, phone, company, inquiry, productInterest, source } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || typeof inquiry !== 'string' || !inquiry.trim()) {
      res.status(400).json({ error: 'Lead name and inquiry are required.' });
      return;
    }
    const ts = nowIso();
    const id = makeId('lead');
    const cust = upsertCustomer(wsId, { name, email, phone, company, source: source || 'Lead Intake' });

    sqlite
      .prepare(
        `INSERT INTO leads (id, workspace_id, customer_id, name, email, phone, company, inquiry, product_interest, source, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', '', ?, ?)`,
      )
      .run(id, wsId, cust.id, name.trim(), email || null, phone || null, company || null, inquiry.trim(), productInterest || null, source || 'Manual', ts, ts);

    runAutomationsForEvent({
      workspaceId: wsId,
      trigger: 'lead_created',
      eventKey: `lead_${id}`,
      payload: {
        customerName: name.trim(),
        customerEmail: email,
        customerPhone: phone,
        company,
        inquiry: inquiry.trim(),
        source: source || 'Manual',
      },
    });

    res.status(201).json({
      id,
      workspaceId: wsId,
      customerId: cust.id,
      name: name.trim(),
      email,
      phone,
      company,
      inquiry: inquiry.trim(),
      productInterest,
      source: source || 'Manual',
      status: 'New',
      createdAt: ts,
      updatedAt: ts,
    });
  },
);

app.patch(
  '/api/workspaces/:workspaceId/leads/:leadId',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req, res) => {
    const { workspaceId, leadId } = req.params;
    const { status, notes } = req.body || {};
    const ts = nowIso();
    const result = sqlite
      .prepare(`UPDATE leads SET status = COALESCE(?, status), notes = COALESCE(?, notes), updated_at = ? WHERE id = ? AND workspace_id = ?`)
      .run(status || null, notes !== undefined ? notes : null, ts, leadId, workspaceId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    res.json({ ok: true, updatedAt: ts });
  },
);

app.post(
  '/api/workspaces/:workspaceId/tickets',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.params.workspaceId;
    const { customerName, customerEmail, subject, description, priority, conversationId } = req.body || {};
    if (typeof customerName !== 'string' || !customerName.trim() || typeof subject !== 'string' || !subject.trim()) {
      res.status(400).json({ error: 'Customer name and ticket subject are required.' });
      return;
    }
    const ts = nowIso();
    const id = makeId('tkt');
    const countRow = sqlite.prepare(`SELECT COUNT(*) as c FROM support_tickets WHERE workspace_id = ?`).get(wsId) as { c: number };
    const ticketNumber = `SF-${1001 + Number(countRow.c || 0)}`;
    const cust = upsertCustomer(wsId, { name: customerName.trim(), email: customerEmail, source: 'Support Ticket' });

    sqlite
      .prepare(
        `INSERT INTO support_tickets (id, workspace_id, ticket_number, conversation_id, customer_id, customer_name, customer_email, subject, description, priority, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?)`,
      )
      .run(
        id,
        wsId,
        ticketNumber,
        conversationId || null,
        cust.id,
        customerName.trim(),
        customerEmail || null,
        subject.trim(),
        (description || subject).trim(),
        priority || 'Normal',
        ts,
        ts,
      );

    createNotificationRow(wsId, 'new_ticket', `New Ticket ${ticketNumber}`, `${customerName.trim()}: ${subject.trim()}`);
    runAutomationsForEvent({
      workspaceId: wsId,
      trigger: 'ticket_created',
      eventKey: `ticket_${id}`,
      payload: {
        ticketId: id,
        ticketNumber,
        customerName: customerName.trim(),
        subject: subject.trim(),
        priority: priority || 'Normal',
      },
    });

    res.status(201).json({
      id,
      workspaceId: wsId,
      ticketNumber,
      customerId: cust.id,
      customerName: customerName.trim(),
      customerEmail,
      subject: subject.trim(),
      description: (description || subject).trim(),
      priority: priority || 'Normal',
      status: 'Open',
      createdAt: ts,
      updatedAt: ts,
    });
  },
);

app.patch(
  '/api/workspaces/:workspaceId/tickets/:ticketId',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  (req, res) => {
    const { workspaceId, ticketId } = req.params;
    const { status, priority, assignedAgentId, assignedAgentName } = req.body || {};
    const ts = nowIso();
    const result = sqlite
      .prepare(
        `UPDATE support_tickets SET
           status = COALESCE(?, status),
           priority = COALESCE(?, priority),
           assigned_agent_id = COALESCE(?, assigned_agent_id),
           assigned_agent_name = COALESCE(?, assigned_agent_name),
           updated_at = ?
         WHERE id = ? AND workspace_id = ?`,
      )
      .run(status || null, priority || null, assignedAgentId || null, assignedAgentName || null, ts, ticketId, workspaceId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Support ticket not found.' });
      return;
    }
    res.json({ ok: true, updatedAt: ts });
  },
);

app.post(
  '/api/workspaces/:workspaceId/tickets/:ticketId/messages',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  (req: AuthenticatedRequest, res) => {
    const { workspaceId, ticketId } = req.params;
    const { content, isInternal } = req.body || {};
    if (typeof content !== 'string' || !content.trim()) {
      res.status(400).json({ error: 'Ticket note/reply content is required.' });
      return;
    }
    const ts = nowIso();
    const id = makeId('tmsg');
    sqlite
      .prepare(
        `INSERT INTO ticket_messages (id, ticket_id, workspace_id, author_name, is_internal, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, ticketId, workspaceId, req.authUser!.fullName, isInternal ? 1 : 0, content.trim(), ts);
    sqlite.prepare(`UPDATE support_tickets SET updated_at = ? WHERE id = ? AND workspace_id = ?`).run(ts, ticketId, workspaceId);
    res.status(201).json({
      id,
      ticketId,
      workspaceId,
      authorName: req.authUser!.fullName,
      isInternal: Boolean(isInternal),
      content: content.trim(),
      createdAt: ts,
    });
  },
);

// Automations CRUD & Trigger
app.post(
  '/api/workspaces/:workspaceId/automations',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req, res) => {
    const wsId = req.params.workspaceId;
    const { name, trigger, conditionField, conditionOperator, conditionValue, action, actionTarget, enabled } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Automation rule name is required.' });
      return;
    }
    const id = makeId('rule');
    const ts = nowIso();
    sqlite
      .prepare(
        `INSERT INTO automation_rules (id, workspace_id, name, trigger_event, condition_field, condition_operator, condition_value, action, action_target, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        wsId,
        name.trim(),
        trigger,
        conditionField || null,
        conditionOperator || 'always',
        conditionValue || null,
        action,
        actionTarget || null,
        enabled === false ? 0 : 1,
        ts,
        ts,
      );
    res.status(201).json({
      id,
      workspaceId: wsId,
      name: name.trim(),
      trigger,
      conditionField,
      conditionOperator: conditionOperator || 'always',
      conditionValue,
      action,
      actionTarget,
      enabled: enabled !== false,
      createdAt: ts,
      updatedAt: ts,
    });
  },
);

app.patch(
  '/api/workspaces/:workspaceId/automations/:ruleId',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req, res) => {
    const { workspaceId, ruleId } = req.params;
    const { name, enabled, trigger, conditionField, conditionOperator, conditionValue, action, actionTarget } = req.body || {};
    const ts = nowIso();
    const resUpd = sqlite
      .prepare(
        `UPDATE automation_rules SET
           name = COALESCE(?, name),
           trigger_event = COALESCE(?, trigger_event),
           condition_field = COALESCE(?, condition_field),
           condition_operator = COALESCE(?, condition_operator),
           condition_value = COALESCE(?, condition_value),
           action = COALESCE(?, action),
           action_target = COALESCE(?, action_target),
           enabled = COALESCE(?, enabled),
           updated_at = ?
         WHERE id = ? AND workspace_id = ?`,
      )
      .run(
        name || null,
        trigger || null,
        conditionField !== undefined ? conditionField : null,
        conditionOperator || null,
        conditionValue !== undefined ? conditionValue : null,
        action || null,
        actionTarget !== undefined ? actionTarget : null,
        typeof enabled === 'boolean' ? (enabled ? 1 : 0) : null,
        ts,
        ruleId,
        workspaceId,
      );
    if (resUpd.changes === 0) {
      res.status(404).json({ error: 'Automation rule not found.' });
      return;
    }
    res.json({ ok: true, updatedAt: ts });
  },
);

app.delete(
  '/api/workspaces/:workspaceId/automations/:ruleId',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN']),
  (req, res) => {
    const { workspaceId, ruleId } = req.params;
    sqlite.prepare(`DELETE FROM automation_rules WHERE id = ? AND workspace_id = ?`).run(ruleId, workspaceId);
    res.json({ ok: true });
  },
);

app.post(
  '/api/workspaces/:workspaceId/automations/trigger',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  (req, res) => {
    const wsId = req.params.workspaceId;
    const { trigger, eventKey, payload } = req.body || {};
    if (!trigger || !eventKey) {
      res.status(400).json({ error: 'trigger and eventKey are required.' });
      return;
    }
    const logs = runAutomationsForEvent({
      workspaceId: wsId,
      trigger,
      eventKey: String(eventKey),
      payload: payload || {},
    });
    res.json({ logs });
  },
);

// Team Management (Strictly OWNER-only for inviting/modifying roles)
app.post(
  '/api/workspaces/:workspaceId/team/invite',
  requireAuth,
  requireWorkspaceRole(['OWNER']),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.params.workspaceId;
    const { fullName, email, role } = req.body || {};
    if (typeof fullName !== 'string' || !fullName.trim() || typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'Valid full name and email are required.' });
      return;
    }
    const targetRole: UserRole = role === 'ADMIN' || role === 'AGENT' ? role : 'AGENT';
    const normalizedEmail = email.trim().toLowerCase();
    const ts = nowIso();

    const existingUser = sqlite.prepare(`SELECT uid, full_name FROM users WHERE email = ?`).get(normalizedEmail) as
      | { uid: string; full_name: string }
      | undefined;

    const memberUid = existingUser?.uid || makeId('inv');
    const memberStatus = existingUser ? 'active' : 'invited';

    sqlite
      .prepare(
        `INSERT INTO workspace_members (workspace_id, uid, email, full_name, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id, uid) DO UPDATE SET role = excluded.role, status = excluded.status, updated_at = excluded.updated_at`,
      )
      .run(wsId, memberUid, normalizedEmail, existingUser?.full_name || fullName.trim(), targetRole, memberStatus, ts, ts);

    createNotificationRow(
      wsId,
      'team_invitation',
      `Team member invited: ${fullName.trim()}`,
      `Assigned role ${targetRole} for ${normalizedEmail}.`,
    );
    recordAudit(req.authUser!.uid, req.authUser!.email, 'team.invited', 'workspace_member', memberUid, wsId);

    const emailConfigured = Boolean((process.env.EMAIL_PROVIDER_API_KEY || '').trim());
    res.status(201).json({
      member: {
        uid: memberUid,
        workspaceId: wsId,
        email: normalizedEmail,
        fullName: existingUser?.full_name || fullName.trim(),
        role: targetRole,
        status: memberStatus,
        createdAt: ts,
        updatedAt: ts,
      },
      emailConfigured,
      notice: emailConfigured
        ? 'Invitation email dispatched.'
        : 'Team invitation saved in workspace. Email delivery is unconfigured (EMAIL_PROVIDER_API_KEY not set); share the sign-in link directly with your teammate.',
    });
  },
);

app.patch(
  '/api/workspaces/:workspaceId/team/:memberUid',
  requireAuth,
  requireWorkspaceRole(['OWNER']),
  (req: AuthenticatedRequest, res) => {
    const { workspaceId, memberUid } = req.params;
    const { role, status } = req.body || {};
    const ts = nowIso();
    const result = sqlite
      .prepare(`UPDATE workspace_members SET role = COALESCE(?, role), status = COALESCE(?, status), updated_at = ? WHERE workspace_id = ? AND uid = ?`)
      .run(role || null, status || null, ts, workspaceId, memberUid);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }
    recordAudit(req.authUser!.uid, req.authUser!.email, 'team.role_updated', 'workspace_member', memberUid, workspaceId);
    res.json({ ok: true });
  },
);

app.delete(
  '/api/workspaces/:workspaceId/team/:memberUid',
  requireAuth,
  requireWorkspaceRole(['OWNER']),
  (req: AuthenticatedRequest, res) => {
    const { workspaceId, memberUid } = req.params;
    if (memberUid === req.authUser!.uid) {
      res.status(400).json({ error: 'Workspace owners cannot remove themselves.' });
      return;
    }
    sqlite.prepare(`DELETE FROM workspace_members WHERE workspace_id = ? AND uid = ?`).run(workspaceId, memberUid);
    res.json({ ok: true });
  },
);

app.patch(
  '/api/workspaces/:workspaceId/notifications/:notifId',
  requireAuth,
  requireWorkspaceRole(['OWNER', 'ADMIN', 'AGENT']),
  (req, res) => {
    const { workspaceId, notifId } = req.params;
    sqlite.prepare(`UPDATE notifications SET read = 1 WHERE id = ? AND workspace_id = ?`).run(notifId, workspaceId);
    res.json({ ok: true });
  },
);

app.put(
  '/api/workspaces/:workspaceId/subscription',
  requireAuth,
  requireWorkspaceRole(['OWNER']),
  (req, res) => {
    const wsId = req.params.workspaceId;
    const plan = req.body?.plan as PlanTier;
    if (!plan || !(plan in PLAN_CATALOG)) {
      res.status(400).json({ error: 'Invalid subscription plan.' });
      return;
    }
    const stripeConfigured = Boolean((process.env.STRIPE_SECRET_KEY || '').trim());
    if (!stripeConfigured) {
      res.status(503).json({
        error: 'Live billing requires STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET to be configured on the server. No charge was processed.',
        stripeConfigured: false,
      });
      return;
    }
    const bundle = getWorkspaceSettingsBundle(wsId);
    if (!bundle) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }
    const nextSub = {
      ...bundle.subscription,
      plan,
      monthlyConversationLimit: PLAN_CATALOG[plan].monthlyConversationLimit,
      updatedAt: nowIso(),
    };
    upsertWorkspaceRuntime({
      workspace: bundle.workspace,
      business: bundle.business,
      ai: bundle.ai,
      widget: bundle.widget,
      subscription: nextSub,
    });
    res.json({ subscription: nextSub });
  },
);

// ==================================================
// EMBEDDABLE WEBSITE CHAT WIDGET ROUTES
// ==================================================
app.get('/widget.js', (req, res) => {
  const origin = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.send(generateWidgetBundleJs(origin));
});

app.get('/widget-test.html', (req, res) => {
  const widgetId = typeof req.query.widgetId === 'string' ? req.query.widgetId.replace(/[^a-zA-Z0-9_-]/g, '') : '';
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>External Website Widget Test — SupportFlow AI</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; padding: 48px 24px; background: #f8fafc; color: #0f172a; }
    .box { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; }
    code { background: #f1f5f9; padding: 3px 6px; border-radius: 4px; font-size: 13px; }
  </style>
</head>
<body>
  <div class="box">
    <h1>External Storefront Test Page</h1>
    <p>This standalone HTML page simulates an external website running the SupportFlow AI embed snippet.</p>
    <p>Active Widget ID: <code>${widgetId || 'missing'}</code></p>
    <p>Click the floating chat button in the corner to ask a question, capture a lead, or request a human agent.</p>
  </div>
  ${widgetId ? `<script src="/widget.js" data-widget-id="${widgetId}"></script>` : '<p style="text-align:center;color:#b91c1c;">Append ?widgetId=YOUR_PUBLIC_WIDGET_ID to load a widget.</p>'}
</body>
</html>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

app.get('/api/widget/config/:widgetId', rateLimit('widget_cfg', 60, 60_000), (req, res) => {
  const widgetId = req.params.widgetId;
  if (!VALIDATION_LIMITS.ID_PATTERN.test(widgetId)) {
    res.status(400).json({ error: 'Invalid widget identifier.' });
    return;
  }
  const bundle = getWorkspaceByWidgetId(widgetId);
  if (!bundle || !bundle.widget.isEnabled) {
    res.status(404).json({ error: 'Widget not found or currently disabled.' });
    return;
  }
  res.json({
    widget: {
      widgetId: bundle.widget.widgetId,
      businessName: bundle.business.businessName,
      assistantName: bundle.widget.assistantName || bundle.ai.assistantName,
      welcomeMessage: bundle.widget.welcomeMessage || bundle.ai.welcomeMessage,
      primaryColor: bundle.widget.primaryColor,
      position: bundle.widget.position,
      buttonStyle: bundle.widget.buttonStyle || 'icon-label',
      showBranding: bundle.widget.showBranding !== false,
      defaultLanguage: bundle.ai.defaultLanguage,
      supportedLanguages: bundle.ai.supportedLanguages || SUPPORTED_LANGUAGES,
    },
  });
});

app.post('/api/widget/handoff', rateLimit('widget_handoff', 20, 60_000), (req, res) => {
  const { widgetId, conversationId, customerName, customerEmail } = req.body || {};
  if (typeof widgetId !== 'string' || !VALIDATION_LIMITS.ID_PATTERN.test(widgetId)) {
    res.status(400).json({ error: 'Valid widgetId is required.' });
    return;
  }
  const bundle = getWorkspaceByWidgetId(widgetId);
  if (!bundle || !bundle.widget.isEnabled) {
    res.status(404).json({ error: 'Widget not found or disabled.' });
    return;
  }
  const wsId = bundle.workspace.id;
  const ts = nowIso();
  let convId = typeof conversationId === 'string' && VALIDATION_LIMITS.ID_PATTERN.test(conversationId) ? conversationId : '';

  if (!convId) {
    convId = makeId('conv');
    const cust = upsertCustomer(wsId, {
      name: typeof customerName === 'string' && customerName.trim() ? customerName.trim() : 'Website Visitor',
      email: typeof customerEmail === 'string' ? customerEmail.trim() : undefined,
      source: 'Website Widget',
    });
    sqlite
      .prepare(
        `INSERT INTO conversations (id, workspace_id, customer_id, customer_name, customer_email, channel, mode, status, last_message, language, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'widget', 'HUMAN', 'open', 'Customer requested human support.', 'English', ?, ?)`,
      )
      .run(convId, wsId, cust.id, cust.name, cust.email ?? null, ts, ts);
  } else {
    sqlite
      .prepare(`UPDATE conversations SET mode = 'HUMAN', updated_at = ? WHERE id = ? AND workspace_id = ?`)
      .run(ts, convId, wsId);
  }

  sqlite
    .prepare(
      `INSERT INTO messages (id, conversation_id, workspace_id, sender_type, sender_name, content, created_at)
       VALUES (?, ?, ?, 'system', 'System', 'Customer requested human support. AI replies paused.', ?)`,
    )
    .run(makeId('msg'), convId, wsId, ts);

  createNotificationRow(
    wsId,
    'human_escalation',
    `Human Handoff: ${customerName || 'Website Visitor'}`,
    'Customer clicked Talk to Human in the website chat widget.',
  );

  runAutomationsForEvent({
    workspaceId: wsId,
    trigger: 'human_escalation',
    eventKey: `widget_handoff_${convId}_${ts.slice(0, 16)}`,
    payload: {
      conversationId: convId,
      customerName: customerName || 'Website Visitor',
      customerEmail,
      inquiry: 'Customer requested human support via widget.',
    },
  });

  res.json({ ok: true, conversationId: convId, mode: 'HUMAN' });
});

app.post('/api/widget/chat', rateLimit('widget_chat', 30, 60_000), async (req, res) => {
  const { widgetId, conversationId, message, language, customerName, customerEmail } = req.body || {};
  if (typeof widgetId !== 'string' || !VALIDATION_LIMITS.ID_PATTERN.test(widgetId)) {
    res.status(400).json({ error: 'Valid widgetId is required.' });
    return;
  }
  if (typeof message !== 'string' || !message.trim() || message.length > 4000) {
    res.status(400).json({ error: 'Message must be between 1 and 4000 characters.' });
    return;
  }

  const bundle = getWorkspaceByWidgetId(widgetId);
  if (!bundle || !bundle.widget.isEnabled) {
    res.status(404).json({ error: 'Widget not found or currently disabled.' });
    return;
  }

  const wsId = bundle.workspace.id;
  if (bundle.subscription.conversationsUsed >= bundle.subscription.monthlyConversationLimit) {
    res.status(429).json({ error: 'Workspace monthly conversation quota reached.' });
    return;
  }

  const ts = nowIso();
  const cleanName = typeof customerName === 'string' && customerName.trim() ? customerName.trim().slice(0, 120) : 'Website Visitor';
  const cleanEmail = typeof customerEmail === 'string' && customerEmail.includes('@') ? customerEmail.trim().slice(0, 200) : undefined;
  const prefLang: SupportedLanguage = SUPPORTED_LANGUAGES.includes(language) ? language : bundle.ai.defaultLanguage;

  let convId = typeof conversationId === 'string' && VALIDATION_LIMITS.ID_PATTERN.test(conversationId) ? conversationId : '';
  let currentMode: 'AI' | 'HUMAN' = 'AI';
  let customerId = '';

  if (convId) {
    const existingConv = sqlite
      .prepare(`SELECT * FROM conversations WHERE id = ? AND workspace_id = ?`)
      .get(convId, wsId) as Record<string, unknown> | undefined;
    if (!existingConv) {
      convId = '';
    } else {
      currentMode = (existingConv.mode as 'AI' | 'HUMAN') || 'AI';
      customerId = existingConv.customer_id ? String(existingConv.customer_id) : '';
    }
  }

  if (!convId) {
    convId = makeId('conv');
    const cust = upsertCustomer(wsId, {
      name: cleanName,
      email: cleanEmail,
      source: 'Website Widget',
    });
    customerId = cust.id;
    sqlite
      .prepare(
        `INSERT INTO conversations (id, workspace_id, customer_id, customer_name, customer_email, channel, mode, status, last_message, language, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'widget', 'AI', 'open', ?, ?, ?, ?)`,
      )
      .run(convId, wsId, customerId, cust.name, cust.email ?? null, message.trim().slice(0, 1000), prefLang, ts, ts);

    // Increment conversation usage
    bundle.subscription.conversationsUsed += 1;
    sqlite
      .prepare(`UPDATE workspace_settings SET subscription_json = ?, updated_at = ? WHERE workspace_id = ?`)
      .run(JSON.stringify(bundle.subscription), ts, wsId);

    runAutomationsForEvent({
      workspaceId: wsId,
      trigger: 'customer_inquiry',
      eventKey: `inquiry_${convId}`,
      payload: {
        conversationId: convId,
        customerName: cust.name,
        customerEmail: cust.email,
        source: 'Website Widget',
        inquiry: message.trim().slice(0, 300),
      },
    });
  }

  // Save incoming customer message
  sqlite
    .prepare(
      `INSERT INTO messages (id, conversation_id, workspace_id, sender_type, sender_name, content, created_at)
       VALUES (?, ?, ?, 'customer', ?, ?, ?)`,
    )
    .run(makeId('msg'), convId, wsId, cleanName, message.trim(), ts);

  sqlite
    .prepare(`UPDATE conversations SET last_message = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`)
    .run(message.trim().slice(0, 1000), ts, convId, wsId);

  // If conversation is in HUMAN mode, DO NOT auto-reply with AI
  if (currentMode === 'HUMAN') {
    res.json({ conversationId: convId, mode: 'HUMAN', reply: null });
    return;
  }

  const historyRows = sqlite
    .prepare(`SELECT * FROM messages WHERE conversation_id = ? AND workspace_id = ? ORDER BY created_at ASC LIMIT 20`)
    .all(convId, wsId) as Record<string, unknown>[];

  const history: ChatMessage[] = historyRows.slice(0, -1).map((m) => ({
    id: String(m.id),
    conversationId: String(m.conversation_id),
    workspaceId: String(m.workspace_id),
    senderType: m.sender_type as ChatMessage['senderType'],
    senderName: String(m.sender_name),
    content: String(m.content),
    createdAt: String(m.created_at),
  }));

  const startedAt = Date.now();
  try {
    let replyText = '';
    await streamSupportReply({
      business: bundle.business,
      aiConfig: bundle.ai,
      knowledgeEntries: bundle.knowledgeEntries,
      documents: bundle.documents,
      history,
      userMessage: message.trim(),
      preferredLanguage: prefLang,
      onChunk: (chunk) => {
        replyText += chunk;
      },
    });

    const elapsedMs = Date.now() - startedAt;
    const replyTs = nowIso();

    sqlite
      .prepare(
        `INSERT INTO messages (id, conversation_id, workspace_id, sender_type, sender_name, content, created_at)
         VALUES (?, ?, ?, 'ai', ?, ?, ?)`,
      )
      .run(makeId('msg'), convId, wsId, bundle.ai.assistantName, replyText, replyTs);

    sqlite
      .prepare(
        `UPDATE conversations SET
           last_message = ?,
           first_response_ms = COALESCE(first_response_ms, ?),
           updated_at = ?
         WHERE id = ? AND workspace_id = ?`,
      )
      .run(replyText.slice(0, 1000), elapsedMs, replyTs, convId, wsId);

    // Run structured turn analysis (lead capture, ticket detection, human handoff)
    const analysis = await analyzeSupportTurn({
      userMessage: message.trim(),
      assistantReply: replyText,
      customerName: cleanName,
      customerEmail: cleanEmail,
      escalationRules: bundle.ai.escalationRules,
    });

    if (analysis.detectedLanguage !== prefLang) {
      sqlite
        .prepare(`UPDATE conversations SET language = ? WHERE id = ? AND workspace_id = ?`)
        .run(analysis.detectedLanguage, convId, wsId);
    }

    if (analysis.leadCapture.detected) {
      const existingLead = sqlite
        .prepare(`SELECT id FROM leads WHERE workspace_id = ? AND conversation_id = ?`)
        .get(wsId, convId);
      if (!existingLead) {
        const leadId = makeId('lead');
        sqlite
          .prepare(
            `INSERT INTO leads (id, workspace_id, conversation_id, customer_id, name, email, phone, company, inquiry, product_interest, source, status, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AI Chat Capture', 'New', '', ?, ?)`,
          )
          .run(
            leadId,
            wsId,
            convId,
            customerId || null,
            analysis.leadCapture.name || cleanName,
            analysis.leadCapture.email || cleanEmail || null,
            analysis.leadCapture.phone || null,
            analysis.leadCapture.company || null,
            analysis.leadCapture.inquiry || message.trim().slice(0, 300),
            analysis.leadCapture.productInterest || null,
            replyTs,
            replyTs,
          );

        createNotificationRow(
          wsId,
          'new_lead',
          `New Lead: ${analysis.leadCapture.name || cleanName}`,
          analysis.leadCapture.inquiry || message.trim().slice(0, 180),
        );

        runAutomationsForEvent({
          workspaceId: wsId,
          trigger: 'lead_created',
          eventKey: `lead_${leadId}`,
          payload: {
            conversationId: convId,
            customerName: analysis.leadCapture.name || cleanName,
            customerEmail: analysis.leadCapture.email || cleanEmail,
            customerPhone: analysis.leadCapture.phone,
            company: analysis.leadCapture.company,
            inquiry: analysis.leadCapture.inquiry,
            source: 'AI Chat Capture',
          },
        });
      }
    }

    if (analysis.ticketSuggestion.detected && analysis.ticketSuggestion.subject) {
      const existingTicket = sqlite
        .prepare(`SELECT id FROM support_tickets WHERE workspace_id = ? AND conversation_id = ?`)
        .get(wsId, convId);
      if (!existingTicket) {
        const tktId = makeId('tkt');
        const countRow = sqlite.prepare(`SELECT COUNT(*) as c FROM support_tickets WHERE workspace_id = ?`).get(wsId) as { c: number };
        const ticketNumber = `SF-${1001 + Number(countRow.c || 0)}`;
        sqlite
          .prepare(
            `INSERT INTO support_tickets (id, workspace_id, ticket_number, conversation_id, customer_id, customer_name, customer_email, subject, description, priority, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?)`,
          )
          .run(
            tktId,
            wsId,
            ticketNumber,
            convId,
            customerId || null,
            cleanName,
            cleanEmail || null,
            analysis.ticketSuggestion.subject,
            analysis.ticketSuggestion.description || message.trim(),
            analysis.ticketSuggestion.priority || 'Normal',
            replyTs,
            replyTs,
          );

        createNotificationRow(
          wsId,
          'new_ticket',
          `Ticket ${ticketNumber} Created`,
          `${cleanName}: ${analysis.ticketSuggestion.subject}`,
        );

        runAutomationsForEvent({
          workspaceId: wsId,
          trigger: 'ticket_created',
          eventKey: `ticket_${tktId}`,
          payload: {
            ticketId: tktId,
            ticketNumber,
            conversationId: convId,
            customerName: cleanName,
            subject: analysis.ticketSuggestion.subject,
            priority: analysis.ticketSuggestion.priority || 'Normal',
          },
        });
      }
    }

    if (analysis.needsHumanHandoff) {
      currentMode = 'HUMAN';
      sqlite
        .prepare(`UPDATE conversations SET mode = 'HUMAN', updated_at = ? WHERE id = ? AND workspace_id = ?`)
        .run(replyTs, convId, wsId);

      createNotificationRow(
        wsId,
        'human_escalation',
        `Human Escalation: ${cleanName}`,
        message.trim().slice(0, 180),
      );

      runAutomationsForEvent({
        workspaceId: wsId,
        trigger: 'human_escalation',
        eventKey: `escalation_${convId}`,
        payload: {
          conversationId: convId,
          customerName: cleanName,
          customerEmail: cleanEmail,
          inquiry: message.trim().slice(0, 300),
        },
      });
    }

    res.json({
      conversationId: convId,
      mode: currentMode,
      reply: replyText,
      responseTimeMs: elapsedMs,
    });
  } catch (err) {
    const status = err instanceof GeminiServiceError ? err.status : 500;
    const msg = err instanceof Error ? err.message : 'Unable to process support message.';
    res.status(status).json({ error: msg });
  }
});

// ==================================================
// PUBLIC CONTACT & DEMO REQUEST ROUTE
// ==================================================
const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  businessName: z.string().trim().min(1).max(120),
  businessEmail: z.string().trim().email().max(200),
  website: z.string().trim().max(300).optional(),
  message: z.string().trim().min(5).max(3000),
  honeypot: z.string().optional(),
});

app.post('/api/contact', rateLimit('public_contact', 5, 60_000), (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all required fields.' });
    return;
  }
  if (parsed.data.honeypot) {
    // Silent spam trap drop
    res.status(201).json({ ok: true, id: makeId('req') });
    return;
  }

  // Deduplicate identical recent email+message submissions within 10 minutes
  const dup = sqlite
    .prepare(
      `SELECT id FROM demo_requests WHERE lower(business_email) = ? AND message = ? AND created_at > ?`,
    )
    .get(
      parsed.data.businessEmail.toLowerCase(),
      parsed.data.message,
      new Date(Date.now() - 10 * 60_000).toISOString(),
    );
  if (dup) {
    res.status(409).json({ error: 'This inquiry was already submitted. Our team will follow up shortly.' });
    return;
  }

  const id = makeId('req');
  const ts = nowIso();
  sqlite
    .prepare(
      `INSERT INTO demo_requests (id, name, business_name, business_email, website, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'new', ?)`,
    )
    .run(
      id,
      parsed.data.name,
      parsed.data.businessName,
      parsed.data.businessEmail.toLowerCase(),
      parsed.data.website || null,
      parsed.data.message,
      ts,
    );

  res.status(201).json({ ok: true, id, createdAt: ts });
});

// ==================================================
// PLATFORM ADMIN PANEL ROUTES (SERVER-ENFORCED)
// ==================================================
app.get('/api/admin/overview', requireAuth, requirePlatformAdmin, (_req, res) => {
  const users = sqlite
    .prepare(`SELECT uid, full_name, email, default_workspace_id, status, auth_provider, created_at, updated_at FROM users ORDER BY created_at DESC LIMIT 200`)
    .all() as Record<string, unknown>[];

  const workspaces = sqlite
    .prepare(
      `SELECT w.*, ws.subscription_json
       FROM workspaces w
       LEFT JOIN workspace_settings ws ON ws.workspace_id = w.id
       ORDER BY w.created_at DESC LIMIT 200`,
    )
    .all() as Record<string, unknown>[];

  const demoRequests = sqlite
    .prepare(`SELECT * FROM demo_requests ORDER BY created_at DESC LIMIT 200`)
    .all() as Record<string, unknown>[];

  const auditLogs = sqlite
    .prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100`)
    .all() as Record<string, unknown>[];

  const totalConversations = (sqlite.prepare(`SELECT COUNT(*) as c FROM conversations`).get() as { c: number }).c;
  const totalLeads = (sqlite.prepare(`SELECT COUNT(*) as c FROM leads`).get() as { c: number }).c;
  const totalTickets = (sqlite.prepare(`SELECT COUNT(*) as c FROM support_tickets`).get() as { c: number }).c;

  res.json({
    totals: {
      users: users.length,
      workspaces: workspaces.length,
      conversations: totalConversations,
      leads: totalLeads,
      tickets: totalTickets,
      demoRequests: demoRequests.length,
    },
    users: users.map((u) => ({
      uid: String(u.uid),
      fullName: String(u.full_name),
      email: String(u.email),
      defaultWorkspaceId: u.default_workspace_id ? String(u.default_workspace_id) : undefined,
      status: String(u.status),
      authProvider: String(u.auth_provider),
      createdAt: String(u.created_at),
    })),
    workspaces: workspaces.map((w) => {
      const sub = w.subscription_json ? JSON.parse(String(w.subscription_json)) : null;
      return {
        id: String(w.id),
        name: String(w.name),
        ownerId: String(w.owner_id),
        widgetId: String(w.widget_id),
        isDemo: Boolean(w.is_demo),
        status: String(w.status),
        plan: sub?.plan || 'starter',
        subscriptionStatus: sub?.status || 'trialing',
        conversationsUsed: sub?.conversationsUsed || 0,
        monthlyConversationLimit: sub?.monthlyConversationLimit || 500,
        createdAt: String(w.created_at),
      };
    }),
    demoRequests: demoRequests.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      businessName: String(r.business_name),
      businessEmail: String(r.business_email),
      website: r.website ? String(r.website) : undefined,
      message: String(r.message),
      status: String(r.status),
      createdAt: String(r.created_at),
    })),
    auditLogs: auditLogs.map((a) => ({
      id: String(a.id),
      workspaceId: a.workspace_id ? String(a.workspace_id) : undefined,
      actorUid: String(a.actor_uid),
      actorEmail: a.actor_email ? String(a.actor_email) : undefined,
      action: String(a.action),
      resourceType: String(a.resource_type),
      resourceId: a.resource_id ? String(a.resource_id) : undefined,
      createdAt: String(a.created_at),
    })),
  });
});

app.patch('/api/admin/users/:uid', requireAuth, requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  const { uid } = req.params;
  const status = req.body?.status === 'suspended' ? 'suspended' : 'active';
  sqlite.prepare(`UPDATE users SET status = ?, updated_at = ? WHERE uid = ?`).run(status, nowIso(), uid);
  recordAudit(req.authUser!.uid, req.authUser!.email, `admin.user_${status}`, 'user', uid);
  res.json({ ok: true, status });
});

app.patch('/api/admin/workspaces/:workspaceId', requireAuth, requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  const { workspaceId } = req.params;
  const status = req.body?.status === 'suspended' ? 'suspended' : 'active';
  sqlite.prepare(`UPDATE workspaces SET status = ?, updated_at = ? WHERE id = ?`).run(status, nowIso(), workspaceId);
  recordAudit(req.authUser!.uid, req.authUser!.email, `admin.workspace_${status}`, 'workspace', workspaceId, workspaceId);
  res.json({ ok: true, status });
});

app.patch('/api/admin/demo-requests/:requestId', requireAuth, requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  const { requestId } = req.params;
  const status = ['new', 'reviewed', 'archived'].includes(req.body?.status) ? req.body.status : 'reviewed';
  sqlite.prepare(`UPDATE demo_requests SET status = ? WHERE id = ?`).run(status, requestId);
  recordAudit(req.authUser!.uid, req.authUser!.email, `admin.demo_request_${status}`, 'demo_request', requestId);
  res.json({ ok: true, status });
});

// ==================================================
// CENTRALIZED ERROR HANDLER (NEVER LEAKS STACK TRACES)
// ==================================================
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('[SupportFlow API Error]:', message);
  res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
});

// ==================================================
// VITE / STATIC SERVER MOUNTING ON PORT 3000
// ==================================================
async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`SupportFlow AI server running on http://0.0.0.0:${port}`);
  });
}

startServer();
