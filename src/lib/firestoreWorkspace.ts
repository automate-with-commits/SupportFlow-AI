import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  AiAssistantConfig,
  AppNotification,
  AutomationLog,
  AutomationRule,
  BusinessSettings,
  ChatMessage,
  Conversation,
  Customer,
  KnowledgeDocument,
  KnowledgeEntry,
  Lead,
  SupportTicket,
  TicketMessage,
  UserProfile,
  WidgetConfig,
  Workspace,
  WorkspaceMember,
} from '../types/domain';
import { VALIDATION_LIMITS } from '../types/domain';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function cleanStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

export async function ensureFirestoreUserProfile(params: {
  uid: string;
  email: string;
  fullName: string;
  photoUrl?: string;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: String(data.uid),
        fullName: String(data.fullName),
        email: String(data.email),
        photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
        defaultWorkspaceId: data.defaultWorkspaceId ? String(data.defaultWorkspaceId) : undefined,
        status: (data.status as UserProfile['status']) || 'active',
        authProvider: 'google',
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    }

    const payload: Record<string, unknown> = {
      uid: params.uid,
      fullName: cleanStr(params.fullName, VALIDATION_LIMITS.NAME_MAX) || params.email.split('@')[0],
      email: cleanStr(params.email.toLowerCase(), VALIDATION_LIMITS.EMAIL_MAX),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.photoUrl) {
      payload.photoUrl = cleanStr(params.photoUrl, 500);
    }

    await setDoc(ref, payload);
    const now = new Date().toISOString();
    return {
      uid: params.uid,
      fullName: String(payload.fullName),
      email: String(payload.email),
      photoUrl: params.photoUrl,
      status: 'active',
      authProvider: 'google',
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listFirestoreWorkspacesForUser(uid: string): Promise<Workspace[]> {
  try {
    const ownedQ = query(collection(db, 'workspaces'), where('ownerId', '==', uid), limit(25));
    const ownedSnap = await getDocs(ownedQ);
    const map = new Map<string, Workspace>();

    for (const d of ownedSnap.docs) {
      const data = d.data();
      map.set(d.id, {
        id: d.id,
        name: String(data.name),
        ownerId: String(data.ownerId),
        widgetId: String(data.widgetId),
        isDemo: Boolean(data.isDemo),
        onboardingCompleted: Boolean(data.onboardingCompleted),
        onboardingStep: Number(data.onboardingStep || 1),
        status: (data.status as Workspace['status']) || 'active',
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      });
    }

    // Also find workspaces where user is an active invited member
    try {
      const memQ = query(collectionGroup(db, 'members'), where('uid', '==', uid), limit(25));
      const memSnap = await getDocs(memQ);
      for (const mDoc of memSnap.docs) {
        const wsId = String(mDoc.data().workspaceId || '');
        if (!wsId || map.has(wsId)) continue;
        const wsSnap = await getDoc(doc(db, 'workspaces', wsId));
        if (wsSnap.exists()) {
          const data = wsSnap.data();
          map.set(wsId, {
            id: wsId,
            name: String(data.name),
            ownerId: String(data.ownerId),
            widgetId: String(data.widgetId),
            isDemo: Boolean(data.isDemo),
            onboardingCompleted: Boolean(data.onboardingCompleted),
            onboardingStep: Number(data.onboardingStep || 1),
            status: (data.status as Workspace['status']) || 'active',
            createdAt: toIso(data.createdAt),
            updatedAt: toIso(data.updatedAt),
          });
        }
      }
    } catch {
      // Collection group index may still be building; owned workspaces still work
    }

    return Array.from(map.values())
      .filter((w) => !w.isDemo && !w.id.startsWith('ws_demo_'))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'workspaces');
  }
}

export async function createFirestoreWorkspace(params: {
  workspaceId: string;
  name: string;
  widgetId: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  isDemo?: boolean;
}): Promise<Workspace> {
  const path = `workspaces/${params.workspaceId}`;
  try {
    const batch = writeBatch(db);
    const wsRef = doc(db, 'workspaces', params.workspaceId);
    const cleanName = cleanStr(params.name, VALIDATION_LIMITS.NAME_MAX) || 'My Business';

    batch.set(wsRef, {
      id: params.workspaceId,
      name: cleanName,
      ownerId: params.ownerId,
      widgetId: params.widgetId,
      isDemo: Boolean(params.isDemo),
      onboardingCompleted: Boolean(params.isDemo),
      onboardingStep: params.isDemo ? 6 : 1,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Commit workspace first so get(workspacePath) in member rule succeeds
    await batch.commit();

    const subBatch = writeBatch(db);
    subBatch.set(doc(db, 'workspaces', params.workspaceId, 'members', params.ownerId), {
      uid: params.ownerId,
      workspaceId: params.workspaceId,
      email: cleanStr(params.ownerEmail.toLowerCase(), VALIDATION_LIMITS.EMAIL_MAX),
      fullName: cleanStr(params.ownerName, VALIDATION_LIMITS.NAME_MAX) || 'Workspace Owner',
      role: 'OWNER',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    subBatch.set(doc(db, 'workspaces', params.workspaceId, 'settings', 'business'), {
      workspaceId: params.workspaceId,
      businessName: cleanName,
      businessEmail: cleanStr(params.ownerEmail, VALIDATION_LIMITS.EMAIL_MAX),
      country: 'United States',
      updatedAt: serverTimestamp(),
    });

    subBatch.set(doc(db, 'workspaces', params.workspaceId, 'settings', 'ai'), {
      workspaceId: params.workspaceId,
      assistantName: `${cleanName} Assistant`,
      personality: 'Helpful, accurate, and professional customer support specialist.',
      tone: 'professional',
      welcomeMessage: `Hello! Welcome to ${cleanName}. How can I help you today?`,
      businessInstructions: 'Answer using approved business knowledge only. Never fabricate prices or policies.',
      defaultLanguage: 'English',
      supportedLanguages: ['English', 'Spanish', 'French', 'German'],
      escalationRules: 'Escalate to a human agent if requested or if information is unavailable.',
      responseLength: 'balanced',
      isPublished: true,
      updatedAt: serverTimestamp(),
    });

    subBatch.set(doc(db, 'workspaces', params.workspaceId, 'settings', 'widget'), {
      workspaceId: params.workspaceId,
      widgetId: params.widgetId,
      primaryColor: '#0F172A',
      position: 'bottom-right',
      assistantName: `${cleanName} Assistant`,
      welcomeMessage: `Hello! Welcome to ${cleanName}. How can I help you today?`,
      buttonStyle: 'icon-label',
      showBranding: true,
      isEnabled: true,
      updatedAt: serverTimestamp(),
    });

    await subBatch.commit();

    const now = new Date().toISOString();
    return {
      id: params.workspaceId,
      name: cleanName,
      ownerId: params.ownerId,
      widgetId: params.widgetId,
      isDemo: Boolean(params.isDemo),
      onboardingCompleted: Boolean(params.isDemo),
      onboardingStep: params.isDemo ? 6 : 1,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadFirestoreWorkspaceBundle(workspaceId: string): Promise<{
  workspace: Workspace;
  members: WorkspaceMember[];
  business: BusinessSettings;
  ai: AiAssistantConfig;
  widget: WidgetConfig;
  knowledgeEntries: KnowledgeEntry[];
  documents: KnowledgeDocument[];
  conversations: Conversation[];
  messages: ChatMessage[];
  customers: Customer[];
  leads: Lead[];
  tickets: SupportTicket[];
  ticketMessages: TicketMessage[];
  automationRules: AutomationRule[];
  automationLogs: AutomationLog[];
  notifications: AppNotification[];
} | null> {
  if (!auth.currentUser || workspaceId.startsWith('ws_demo_')) {
    return null;
  }
  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
    if (!wsSnap.exists()) return null;
    const wsData = wsSnap.data();

    const [
      bizSnap,
      aiSnap,
      wgtSnap,
      memSnap,
      kbSnap,
      docSnap,
      convSnap,
      custSnap,
      leadSnap,
      tktSnap,
      ruleSnap,
      alogSnap,
      notifSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'workspaces', workspaceId, 'settings', 'business')),
      getDoc(doc(db, 'workspaces', workspaceId, 'settings', 'ai')),
      getDoc(doc(db, 'workspaces', workspaceId, 'settings', 'widget')),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'members'), limit(50))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'knowledgeEntries'), orderBy('updatedAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'documents'), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'conversations'), orderBy('updatedAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'customers'), orderBy('updatedAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'leads'), orderBy('createdAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'tickets'), orderBy('updatedAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'automationRules'), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'automationLogs'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'notifications'), orderBy('createdAt', 'desc'), limit(100))),
    ]);

    const workspace: Workspace = {
      id: wsSnap.id,
      name: String(wsData.name),
      ownerId: String(wsData.ownerId),
      widgetId: String(wsData.widgetId),
      isDemo: Boolean(wsData.isDemo),
      onboardingCompleted: Boolean(wsData.onboardingCompleted),
      onboardingStep: Number(wsData.onboardingStep || 1),
      status: (wsData.status as Workspace['status']) || 'active',
      createdAt: toIso(wsData.createdAt),
      updatedAt: toIso(wsData.updatedAt),
    };

    const bizData = bizSnap.exists() ? bizSnap.data() : {};
    const business: BusinessSettings = {
      workspaceId,
      businessName: String(bizData.businessName || workspace.name),
      businessType: bizData.businessType ? String(bizData.businessType) : '',
      websiteUrl: bizData.websiteUrl ? String(bizData.websiteUrl) : '',
      description: bizData.description ? String(bizData.description) : '',
      industry: bizData.industry ? String(bizData.industry) : '',
      businessEmail: bizData.businessEmail ? String(bizData.businessEmail) : '',
      country: bizData.country ? String(bizData.country) : 'United States',
      supportTopics: bizData.supportTopics ? String(bizData.supportTopics) : '',
      productsServices: bizData.productsServices ? String(bizData.productsServices) : '',
      policies: bizData.policies ? String(bizData.policies) : '',
      workingHours: bizData.workingHours ? String(bizData.workingHours) : '',
      contactInfo: bizData.contactInfo ? String(bizData.contactInfo) : '',
      updatedAt: toIso(bizData.updatedAt),
    };

    const aiData = aiSnap.exists() ? aiSnap.data() : {};
    const ai: AiAssistantConfig = {
      workspaceId,
      assistantName: String(aiData.assistantName || `${workspace.name} Assistant`),
      personality: aiData.personality ? String(aiData.personality) : '',
      tone: (aiData.tone as AiAssistantConfig['tone']) || 'professional',
      welcomeMessage: aiData.welcomeMessage ? String(aiData.welcomeMessage) : '',
      businessInstructions: aiData.businessInstructions ? String(aiData.businessInstructions) : '',
      defaultLanguage: (aiData.defaultLanguage as AiAssistantConfig['defaultLanguage']) || 'English',
      supportedLanguages: Array.isArray(aiData.supportedLanguages)
        ? (aiData.supportedLanguages as AiAssistantConfig['supportedLanguages'])
        : ['English', 'Spanish', 'French', 'German'],
      escalationRules: aiData.escalationRules ? String(aiData.escalationRules) : '',
      responseLength: (aiData.responseLength as AiAssistantConfig['responseLength']) || 'balanced',
      isPublished: aiData.isPublished !== false,
      updatedAt: toIso(aiData.updatedAt),
    };

    const wgtData = wgtSnap.exists() ? wgtSnap.data() : {};
    const widget: WidgetConfig = {
      workspaceId,
      widgetId: String(wgtData.widgetId || workspace.widgetId),
      primaryColor: String(wgtData.primaryColor || '#0F172A'),
      position: (wgtData.position as WidgetConfig['position']) || 'bottom-right',
      assistantName: String(wgtData.assistantName || ai.assistantName),
      welcomeMessage: wgtData.welcomeMessage ? String(wgtData.welcomeMessage) : ai.welcomeMessage,
      buttonStyle: (wgtData.buttonStyle as WidgetConfig['buttonStyle']) || 'icon-label',
      showBranding: wgtData.showBranding !== false,
      logoUrl: wgtData.logoUrl ? String(wgtData.logoUrl) : '',
      isEnabled: wgtData.isEnabled !== false,
      updatedAt: toIso(wgtData.updatedAt),
    };

    const conversations: Conversation[] = convSnap.docs.map((d) => {
      const c = d.data();
      return {
        id: d.id,
        workspaceId,
        customerId: c.customerId ? String(c.customerId) : undefined,
        customerName: String(c.customerName),
        customerEmail: c.customerEmail ? String(c.customerEmail) : undefined,
        channel: c.channel as Conversation['channel'],
        mode: c.mode as Conversation['mode'],
        status: c.status as Conversation['status'],
        assignedAgentId: c.assignedAgentId ? String(c.assignedAgentId) : undefined,
        assignedAgentName: c.assignedAgentName ? String(c.assignedAgentName) : undefined,
        lastMessage: String(c.lastMessage),
        language: (c.language as Conversation['language']) || 'English',
        firstResponseMs: c.firstResponseMs != null ? Number(c.firstResponseMs) : undefined,
        resolvedAt: c.resolvedAt ? toIso(c.resolvedAt) : undefined,
        createdAt: toIso(c.createdAt),
        updatedAt: toIso(c.updatedAt),
      };
    });

    const msgArrays = await Promise.all(
      conversations.slice(0, 40).map(async (c) => {
        const ms = await getDocs(
          query(
            collection(db, 'workspaces', workspaceId, 'conversations', c.id, 'messages'),
            orderBy('createdAt', 'asc'),
            limit(100),
          ),
        );
        return ms.docs.map((md) => {
          const m = md.data();
          return {
            id: md.id,
            conversationId: c.id,
            workspaceId,
            senderType: m.senderType as ChatMessage['senderType'],
            senderName: String(m.senderName),
            content: String(m.content),
            createdAt: toIso(m.createdAt),
          };
        });
      }),
    );

    const tickets: SupportTicket[] = tktSnap.docs.map((d) => {
      const t = d.data();
      return {
        id: d.id,
        workspaceId,
        ticketNumber: String(t.ticketNumber),
        conversationId: t.conversationId ? String(t.conversationId) : undefined,
        customerId: t.customerId ? String(t.customerId) : undefined,
        customerName: String(t.customerName),
        customerEmail: t.customerEmail ? String(t.customerEmail) : undefined,
        subject: String(t.subject),
        description: String(t.description),
        priority: t.priority as SupportTicket['priority'],
        status: t.status as SupportTicket['status'],
        assignedAgentId: t.assignedAgentId ? String(t.assignedAgentId) : undefined,
        assignedAgentName: t.assignedAgentName ? String(t.assignedAgentName) : undefined,
        createdAt: toIso(t.createdAt),
        updatedAt: toIso(t.updatedAt),
      };
    });

    const tktMsgArrays = await Promise.all(
      tickets.slice(0, 40).map(async (t) => {
        const ms = await getDocs(
          query(
            collection(db, 'workspaces', workspaceId, 'tickets', t.id, 'messages'),
            orderBy('createdAt', 'asc'),
            limit(50),
          ),
        );
        return ms.docs.map((md) => {
          const m = md.data();
          return {
            id: md.id,
            ticketId: t.id,
            workspaceId,
            authorName: String(m.authorName),
            isInternal: Boolean(m.isInternal),
            content: String(m.content),
            createdAt: toIso(m.createdAt),
          };
        });
      }),
    );

    return {
      workspace,
      members: memSnap.docs.map((d) => {
        const m = d.data();
        return {
          uid: String(m.uid),
          workspaceId,
          email: String(m.email),
          fullName: String(m.fullName),
          role: m.role as WorkspaceMember['role'],
          status: m.status as WorkspaceMember['status'],
          createdAt: toIso(m.createdAt),
          updatedAt: toIso(m.updatedAt),
        };
      }),
      business,
      ai,
      widget,
      knowledgeEntries: kbSnap.docs.map((d) => {
        const k = d.data();
        return {
          id: d.id,
          workspaceId,
          title: String(k.title),
          category: k.category as KnowledgeEntry['category'],
          content: String(k.content),
          status: k.status as KnowledgeEntry['status'],
          createdBy: k.createdBy ? String(k.createdBy) : undefined,
          createdAt: toIso(k.createdAt),
          updatedAt: toIso(k.updatedAt),
        };
      }),
      documents: docSnap.docs.map((d) => {
        const docItem = d.data();
        return {
          id: d.id,
          workspaceId,
          fileName: String(docItem.fileName),
          mimeType: String(docItem.mimeType),
          sizeBytes: Number(docItem.sizeBytes),
          extractedText: docItem.extractedText ? String(docItem.extractedText) : undefined,
          status: docItem.status as KnowledgeDocument['status'],
          errorMessage: docItem.errorMessage ? String(docItem.errorMessage) : undefined,
          createdAt: toIso(docItem.createdAt),
        };
      }),
      conversations,
      messages: msgArrays.flat(),
      customers: custSnap.docs.map((d) => {
        const c = d.data();
        return {
          id: d.id,
          workspaceId,
          name: String(c.name),
          email: c.email ? String(c.email) : undefined,
          phone: c.phone ? String(c.phone) : undefined,
          company: c.company ? String(c.company) : undefined,
          source: String(c.source),
          notes: c.notes ? String(c.notes) : undefined,
          totalConversations: Number(c.totalConversations || 0),
          firstInteractionAt: c.firstInteractionAt ? toIso(c.firstInteractionAt) : undefined,
          lastInteractionAt: c.lastInteractionAt ? toIso(c.lastInteractionAt) : undefined,
          createdAt: toIso(c.createdAt),
          updatedAt: toIso(c.updatedAt),
        };
      }),
      leads: leadSnap.docs.map((d) => {
        const l = d.data();
        return {
          id: d.id,
          workspaceId,
          conversationId: l.conversationId ? String(l.conversationId) : undefined,
          customerId: l.customerId ? String(l.customerId) : undefined,
          name: String(l.name),
          email: l.email ? String(l.email) : undefined,
          phone: l.phone ? String(l.phone) : undefined,
          company: l.company ? String(l.company) : undefined,
          inquiry: String(l.inquiry),
          productInterest: l.productInterest ? String(l.productInterest) : undefined,
          source: String(l.source),
          status: l.status as Lead['status'],
          notes: l.notes ? String(l.notes) : undefined,
          createdAt: toIso(l.createdAt),
          updatedAt: toIso(l.updatedAt),
        };
      }),
      tickets,
      ticketMessages: tktMsgArrays.flat(),
      automationRules: ruleSnap.docs.map((d) => {
        const r = d.data();
        return {
          id: d.id,
          workspaceId,
          name: String(r.name),
          trigger: r.trigger as AutomationRule['trigger'],
          conditionField: r.conditionField ? String(r.conditionField) : undefined,
          conditionOperator: r.conditionOperator as AutomationRule['conditionOperator'],
          conditionValue: r.conditionValue ? String(r.conditionValue) : undefined,
          action: r.action as AutomationRule['action'],
          actionTarget: r.actionTarget ? String(r.actionTarget) : undefined,
          enabled: Boolean(r.enabled),
          createdAt: toIso(r.createdAt),
          updatedAt: toIso(r.updatedAt),
        };
      }),
      automationLogs: alogSnap.docs.map((d) => {
        const l = d.data();
        return {
          id: d.id,
          workspaceId,
          ruleId: String(l.ruleId),
          ruleName: String(l.ruleName),
          triggerEvent: String(l.triggerEvent),
          eventKey: l.eventKey ? String(l.eventKey) : undefined,
          status: l.status as AutomationLog['status'],
          detail: String(l.detail),
          createdAt: toIso(l.createdAt),
        };
      }),
      notifications: notifSnap.docs.map((d) => {
        const n = d.data();
        return {
          id: d.id,
          workspaceId,
          type: n.type as AppNotification['type'],
          title: String(n.title),
          body: String(n.body),
          read: Boolean(n.read),
          createdAt: toIso(n.createdAt),
        };
      }),
    };
  } catch (err) {
    if (workspaceId.startsWith('ws_demo_')) return null;
    handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}`);
  }
}

export async function saveFirestoreWorkspaceSettings(params: {
  workspaceId: string;
  workspacePatch?: Partial<Pick<Workspace, 'name' | 'onboardingCompleted' | 'onboardingStep'>>;
  business?: BusinessSettings;
  ai?: AiAssistantConfig;
  widget?: WidgetConfig;
}) {
  if (!auth.currentUser || params.workspaceId.startsWith('ws_demo_')) return;
  try {
    const batch = writeBatch(db);
    if (params.workspacePatch) {
      const wsUpdate: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (params.workspacePatch.name !== undefined) {
        wsUpdate.name = cleanStr(params.workspacePatch.name, VALIDATION_LIMITS.NAME_MAX) || 'My Business';
      }
      if (params.workspacePatch.onboardingCompleted !== undefined) {
        wsUpdate.onboardingCompleted = Boolean(params.workspacePatch.onboardingCompleted);
      }
      if (params.workspacePatch.onboardingStep !== undefined) {
        const step = Number(params.workspacePatch.onboardingStep);
        wsUpdate.onboardingStep = Number.isFinite(step) ? Math.min(6, Math.max(1, Math.round(step))) : 1;
      }
      batch.update(doc(db, 'workspaces', params.workspaceId), wsUpdate);
    }
    if (params.business) {
      const b = params.business;
      batch.set(doc(db, 'workspaces', params.workspaceId, 'settings', 'business'), {
        workspaceId: params.workspaceId,
        businessName: cleanStr(b.businessName, 120) || 'My Business',
        businessType: cleanStr(b.businessType, 80),
        websiteUrl: cleanStr(b.websiteUrl, 300),
        description: cleanStr(b.description, 2000),
        industry: cleanStr(b.industry, 80),
        businessEmail: cleanStr(b.businessEmail, 200),
        country: cleanStr(b.country, 80),
        supportTopics: cleanStr(b.supportTopics, 1500),
        productsServices: cleanStr(b.productsServices, 2000),
        policies: cleanStr(b.policies, 2000),
        workingHours: cleanStr(b.workingHours, 300),
        contactInfo: cleanStr(b.contactInfo, 500),
        updatedAt: serverTimestamp(),
      });
    }
    if (params.ai) {
      const a = params.ai;
      batch.set(doc(db, 'workspaces', params.workspaceId, 'settings', 'ai'), {
        workspaceId: params.workspaceId,
        assistantName: cleanStr(a.assistantName, 80) || 'Assistant',
        personality: cleanStr(a.personality, 500),
        tone: a.tone,
        welcomeMessage: cleanStr(a.welcomeMessage, 500),
        businessInstructions: cleanStr(a.businessInstructions, 4000),
        defaultLanguage: a.defaultLanguage,
        supportedLanguages: (a.supportedLanguages || ['English']).slice(0, 4),
        escalationRules: cleanStr(a.escalationRules, 2000),
        responseLength: a.responseLength,
        isPublished: Boolean(a.isPublished),
        updatedAt: serverTimestamp(),
      });
    }
    if (params.widget) {
      const w = params.widget;
      batch.set(doc(db, 'workspaces', params.workspaceId, 'settings', 'widget'), {
        workspaceId: params.workspaceId,
        widgetId: w.widgetId,
        primaryColor: cleanStr(w.primaryColor, 20) || '#0F172A',
        position: w.position,
        assistantName: cleanStr(w.assistantName, 80) || 'Support Assistant',
        welcomeMessage: cleanStr(w.welcomeMessage, 500),
        buttonStyle: w.buttonStyle || 'icon-label',
        showBranding: w.showBranding !== false,
        logoUrl: cleanStr(w.logoUrl, 500),
        isEnabled: Boolean(w.isEnabled),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    if (params.workspaceId.startsWith('ws_demo_')) return;
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${params.workspaceId}/settings`);
  }
}

export async function saveFirestoreKnowledgeEntry(entry: KnowledgeEntry, isNew: boolean) {
  if (!auth.currentUser || entry.workspaceId.startsWith('ws_demo_')) return;
  const path = `workspaces/${entry.workspaceId}/knowledgeEntries/${entry.id}`;
  try {
    const ref = doc(db, 'workspaces', entry.workspaceId, 'knowledgeEntries', entry.id);
    if (!isNew) {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        await updateDoc(ref, {
          title: cleanStr(entry.title, 200),
          category: entry.category,
          content: cleanStr(entry.content, 15000),
          status: entry.status,
          updatedAt: serverTimestamp(),
        });
        return;
      }
    }
    await setDoc(ref, {
      id: entry.id,
      workspaceId: entry.workspaceId,
      title: cleanStr(entry.title, 200),
      category: entry.category,
      content: cleanStr(entry.content, 15000),
      status: entry.status,
      createdBy: entry.createdBy || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (entry.workspaceId.startsWith('ws_demo_')) return;
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreKnowledgeEntry(workspaceId: string, entryId: string) {
  if (!auth.currentUser || workspaceId.startsWith('ws_demo_')) return;
  const path = `workspaces/${workspaceId}/knowledgeEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'knowledgeEntries', entryId));
  } catch (err) {
    if (workspaceId.startsWith('ws_demo_')) return;
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveFirestoreDocument(docItem: KnowledgeDocument) {
  if (!auth.currentUser || docItem.workspaceId.startsWith('ws_demo_')) return;
  const path = `workspaces/${docItem.workspaceId}/documents/${docItem.id}`;
  try {
    const payload: Record<string, unknown> = {
      id: docItem.id,
      workspaceId: docItem.workspaceId,
      fileName: cleanStr(docItem.fileName, 200),
      mimeType: cleanStr(docItem.mimeType, 100),
      sizeBytes: docItem.sizeBytes,
      status: docItem.status,
      createdAt: serverTimestamp(),
    };
    if (docItem.extractedText) payload.extractedText = cleanStr(docItem.extractedText, 30000);
    if (docItem.errorMessage) payload.errorMessage = cleanStr(docItem.errorMessage, 500);
    await setDoc(doc(db, 'workspaces', docItem.workspaceId, 'documents', docItem.id), payload);
  } catch (err) {
    if (docItem.workspaceId.startsWith('ws_demo_')) return;
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveFirestoreCustomer(customer: Customer) {
  if (!auth.currentUser || customer.workspaceId.startsWith('ws_demo_')) return;
  try {
    const ref = doc(db, 'workspaces', customer.workspaceId, 'customers', customer.id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload: Record<string, unknown> = {
        name: cleanStr(customer.name, 120) || 'Customer',
        totalConversations: Math.max(0, Math.floor(Number(customer.totalConversations || 0))),
        updatedAt: serverTimestamp(),
      };
      if (customer.email !== undefined) updatePayload.email = cleanStr(customer.email, 200);
      if (customer.phone !== undefined) updatePayload.phone = cleanStr(customer.phone, 50);
      if (customer.company !== undefined) updatePayload.company = cleanStr(customer.company, 120);
      if (customer.notes !== undefined) updatePayload.notes = cleanStr(customer.notes, 4000);
      await updateDoc(ref, updatePayload);
      return;
    }
    const createPayload: Record<string, unknown> = {
      id: customer.id,
      workspaceId: customer.workspaceId,
      name: cleanStr(customer.name, 120) || 'Customer',
      source: cleanStr(customer.source, 60) || 'Manual Entry',
      totalConversations: Math.max(0, Math.floor(Number(customer.totalConversations || 0))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (customer.email) createPayload.email = cleanStr(customer.email, 200);
    if (customer.phone) createPayload.phone = cleanStr(customer.phone, 50);
    if (customer.company) createPayload.company = cleanStr(customer.company, 120);
    if (customer.notes) createPayload.notes = cleanStr(customer.notes, 4000);
    await setDoc(ref, createPayload);
  } catch {
    // Non-fatal background sync
  }
}

export async function saveFirestoreLead(lead: Lead) {
  if (!auth.currentUser || lead.workspaceId.startsWith('ws_demo_')) return;
  try {
    const ref = doc(db, 'workspaces', lead.workspaceId, 'leads', lead.id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload: Record<string, unknown> = {
        name: cleanStr(lead.name, 120) || 'Lead',
        inquiry: cleanStr(lead.inquiry, 2000) || 'Inquiry',
        status: lead.status,
        updatedAt: serverTimestamp(),
      };
      if (lead.email !== undefined) updatePayload.email = cleanStr(lead.email, 200);
      if (lead.phone !== undefined) updatePayload.phone = cleanStr(lead.phone, 50);
      if (lead.company !== undefined) updatePayload.company = cleanStr(lead.company, 120);
      if (lead.productInterest !== undefined) updatePayload.productInterest = cleanStr(lead.productInterest, 200);
      if (lead.notes !== undefined) updatePayload.notes = cleanStr(lead.notes, 3000);
      await updateDoc(ref, updatePayload);
      return;
    }
    const createPayload: Record<string, unknown> = {
      id: lead.id,
      workspaceId: lead.workspaceId,
      name: cleanStr(lead.name, 120) || 'Lead',
      inquiry: cleanStr(lead.inquiry, 2000) || 'Inquiry',
      source: cleanStr(lead.source, 60) || 'Manual',
      status: lead.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (lead.conversationId) createPayload.conversationId = lead.conversationId;
    if (lead.customerId) createPayload.customerId = lead.customerId;
    if (lead.email) createPayload.email = cleanStr(lead.email, 200);
    if (lead.phone) createPayload.phone = cleanStr(lead.phone, 50);
    if (lead.company) createPayload.company = cleanStr(lead.company, 120);
    if (lead.productInterest) createPayload.productInterest = cleanStr(lead.productInterest, 200);
    if (lead.notes) createPayload.notes = cleanStr(lead.notes, 3000);
    await setDoc(ref, createPayload);
  } catch {
    // Non-fatal background sync
  }
}

export async function saveFirestoreTicket(ticket: SupportTicket) {
  if (!auth.currentUser || ticket.workspaceId.startsWith('ws_demo_')) return;
  try {
    const ref = doc(db, 'workspaces', ticket.workspaceId, 'tickets', ticket.id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload: Record<string, unknown> = {
        subject: cleanStr(ticket.subject, 200) || 'Support Ticket',
        description: cleanStr(ticket.description, 4000) || 'Support Ticket',
        priority: ticket.priority,
        status: ticket.status,
        assignedAgentId: cleanStr(ticket.assignedAgentId, 128),
        assignedAgentName: cleanStr(ticket.assignedAgentName, 120),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(ref, updatePayload);
      return;
    }
    const createPayload: Record<string, unknown> = {
      id: ticket.id,
      workspaceId: ticket.workspaceId,
      ticketNumber: cleanStr(ticket.ticketNumber, 30) || 'SF-1001',
      customerName: cleanStr(ticket.customerName, 120) || 'Customer',
      subject: cleanStr(ticket.subject, 200) || 'Support Ticket',
      description: cleanStr(ticket.description, 4000) || 'Support Ticket',
      priority: ticket.priority,
      status: ticket.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (ticket.conversationId) createPayload.conversationId = ticket.conversationId;
    if (ticket.customerId) createPayload.customerId = ticket.customerId;
    if (ticket.customerEmail) createPayload.customerEmail = cleanStr(ticket.customerEmail, 200);
    if (ticket.assignedAgentId) createPayload.assignedAgentId = ticket.assignedAgentId;
    if (ticket.assignedAgentName) createPayload.assignedAgentName = cleanStr(ticket.assignedAgentName, 120);
    await setDoc(ref, createPayload);
  } catch {
    // Non-fatal background sync
  }
}

export async function saveFirestoreTicketMessage(msg: TicketMessage) {
  if (!auth.currentUser || msg.workspaceId.startsWith('ws_demo_')) return;
  try {
    await setDoc(doc(db, 'workspaces', msg.workspaceId, 'tickets', msg.ticketId, 'messages', msg.id), {
      id: msg.id,
      ticketId: msg.ticketId,
      workspaceId: msg.workspaceId,
      authorName: cleanStr(msg.authorName, 120) || 'Agent',
      isInternal: Boolean(msg.isInternal),
      content: cleanStr(msg.content, 4000),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal background sync
  }
}

export async function saveFirestoreConversation(conv: Conversation) {
  if (!auth.currentUser || conv.workspaceId.startsWith('ws_demo_')) return;
  try {
    const ref = doc(db, 'workspaces', conv.workspaceId, 'conversations', conv.id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload: Record<string, unknown> = {
        mode: conv.mode,
        status: conv.status,
        lastMessage: cleanStr(conv.lastMessage, 1000),
        language: cleanStr(conv.language, 40) || 'English',
        assignedAgentId: cleanStr(conv.assignedAgentId, 128),
        assignedAgentName: cleanStr(conv.assignedAgentName, 120),
        updatedAt: serverTimestamp(),
      };
      if (conv.customerId) updatePayload.customerId = conv.customerId;
      await updateDoc(ref, updatePayload);
      return;
    }
    const createPayload: Record<string, unknown> = {
      id: conv.id,
      workspaceId: conv.workspaceId,
      customerName: cleanStr(conv.customerName, 120) || 'Customer',
      channel: conv.channel,
      mode: conv.mode,
      status: conv.status,
      lastMessage: cleanStr(conv.lastMessage, 1000),
      language: cleanStr(conv.language, 40) || 'English',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (conv.customerId) createPayload.customerId = conv.customerId;
    if (conv.customerEmail) createPayload.customerEmail = cleanStr(conv.customerEmail, 200);
    if (conv.assignedAgentId) createPayload.assignedAgentId = conv.assignedAgentId;
    if (conv.assignedAgentName) createPayload.assignedAgentName = cleanStr(conv.assignedAgentName, 120);
    await setDoc(ref, createPayload);
  } catch {
    // Non-fatal background sync
  }
}

export async function saveFirestoreChatMessage(msg: ChatMessage) {
  if (!auth.currentUser || msg.workspaceId.startsWith('ws_demo_')) return;
  try {
    await setDoc(doc(db, 'workspaces', msg.workspaceId, 'conversations', msg.conversationId, 'messages', msg.id), {
      id: msg.id,
      conversationId: msg.conversationId,
      workspaceId: msg.workspaceId,
      senderType: msg.senderType,
      senderName: cleanStr(msg.senderName, 120) || 'Participant',
      content: cleanStr(msg.content, 8000),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal background sync
  }
}

export async function saveFirestoreAutomationRule(rule: AutomationRule) {
  if (!auth.currentUser || rule.workspaceId.startsWith('ws_demo_')) return;
  try {
    const ref = doc(db, 'workspaces', rule.workspaceId, 'automationRules', rule.id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: cleanStr(rule.name, 120) || 'Automation Rule',
        trigger: rule.trigger,
        conditionField: cleanStr(rule.conditionField, 80),
        conditionOperator: rule.conditionOperator,
        conditionValue: cleanStr(rule.conditionValue, 200),
        action: rule.action,
        actionTarget: cleanStr(rule.actionTarget, 128),
        enabled: Boolean(rule.enabled),
        updatedAt: serverTimestamp(),
      });
      return;
    }
    const createPayload: Record<string, unknown> = {
      id: rule.id,
      workspaceId: rule.workspaceId,
      name: cleanStr(rule.name, 120) || 'Automation Rule',
      trigger: rule.trigger,
      conditionOperator: rule.conditionOperator,
      action: rule.action,
      enabled: Boolean(rule.enabled),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (rule.conditionField) createPayload.conditionField = cleanStr(rule.conditionField, 80);
    if (rule.conditionValue) createPayload.conditionValue = cleanStr(rule.conditionValue, 200);
    if (rule.actionTarget) createPayload.actionTarget = cleanStr(rule.actionTarget, 128);
    await setDoc(ref, createPayload);
  } catch {
    // Non-fatal background sync
  }
}

export async function deleteFirestoreAutomationRule(workspaceId: string, ruleId: string) {
  if (!auth.currentUser || workspaceId.startsWith('ws_demo_')) return;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'automationRules', ruleId));
  } catch {
    // Non-fatal background sync
  }
}
