import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { apiFetch, setMemorySessionToken } from '../lib/api';
import {
  createFirestoreWorkspace,
  ensureFirestoreUserProfile,
  listFirestoreWorkspacesForUser,
  loadFirestoreWorkspaceBundle,
  saveFirestoreKnowledgeEntry,
} from '../lib/firestoreWorkspace';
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
  SubscriptionRecord,
  SupportTicket,
  TicketMessage,
  UserProfile,
  UserRole,
  WidgetConfig,
  Workspace,
  WorkspaceMember,
} from '../types/domain';

export interface WorkspaceBundle {
  workspace: Workspace;
  role: UserRole;
  members: WorkspaceMember[];
  business: BusinessSettings;
  ai: AiAssistantConfig;
  widget: WidgetConfig;
  subscription: SubscriptionRecord;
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
}

interface AuthContextValue {
  authReady: boolean;
  user: UserProfile | null;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  bundle: WorkspaceBundle | null;
  loadingWorkspace: boolean;
  error: string | null;
  loginWithGoogle: () => Promise<void>;
  loginWithPassword: (email: string, password: string) => Promise<void>;
  registerWithPassword: (params: {
    fullName: string;
    email: string;
    password: string;
    businessName: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  selectWorkspace: (workspaceId: string) => Promise<void>;
  createWorkspace: (name: string) => Promise<Workspace>;
  launchDemoWorkspace: () => Promise<Workspace>;
  refreshActiveWorkspace: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<WorkspaceBundle | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWorkspaceBundle = useCallback(
    async (wsId: string, currentUser: UserProfile) => {
      setLoadingWorkspace(true);
      setError(null);
      try {
        if (currentUser.authProvider === 'google') {
          // Load from Firestore first, then merge any widget-captured server data via /api/workspaces/:id/bundle
          const fsBundle = await loadFirestoreWorkspaceBundle(wsId);
          let serverBundle: WorkspaceBundle | null = null;
          try {
            serverBundle = await apiFetch<WorkspaceBundle>(`/api/workspaces/${wsId}/bundle`);
          } catch {
            // If server doesn't have runtime copy yet, sync Firestore bundle up to Express runtime
          }

          if (fsBundle) {
            const myMember = fsBundle.members.find((m) => m.uid === currentUser.uid);
            const role: UserRole =
              fsBundle.workspace.ownerId === currentUser.uid
                ? 'OWNER'
                : myMember?.role || 'OWNER';

            // Merge server widget-originated conversations/customers/leads/tickets/logs/notifications
            const mergeById = <T extends { id: string }>(a: T[], b: T[] = []) => {
              const map = new Map<string, T>();
              for (const item of a) map.set(item.id, item);
              for (const item of b) map.set(item.id, item);
              return Array.from(map.values());
            };

            const merged: WorkspaceBundle = {
              workspace: fsBundle.workspace,
              role,
              members: fsBundle.members.length ? fsBundle.members : serverBundle?.members || [],
              business: fsBundle.business,
              ai: fsBundle.ai,
              widget: fsBundle.widget,
              subscription: serverBundle?.subscription || fsBundle.subscription,
              knowledgeEntries: fsBundle.knowledgeEntries.length
                ? fsBundle.knowledgeEntries
                : serverBundle?.knowledgeEntries || [],
              documents: fsBundle.documents.length ? fsBundle.documents : serverBundle?.documents || [],
              conversations: mergeById(fsBundle.conversations, serverBundle?.conversations),
              messages: mergeById(fsBundle.messages, serverBundle?.messages),
              customers: mergeById(fsBundle.customers, serverBundle?.customers),
              leads: mergeById(fsBundle.leads, serverBundle?.leads),
              tickets: mergeById(fsBundle.tickets, serverBundle?.tickets),
              ticketMessages: mergeById(fsBundle.ticketMessages, serverBundle?.ticketMessages),
              automationRules: mergeById(fsBundle.automationRules, serverBundle?.automationRules),
              automationLogs: mergeById(fsBundle.automationLogs, serverBundle?.automationLogs),
              notifications: mergeById(fsBundle.notifications, serverBundle?.notifications),
            };

            // Keep server runtime synced with latest Firestore KB / AI / Widget settings
            await apiFetch(`/api/workspaces/${wsId}/sync-runtime`, {
              method: 'POST',
              body: JSON.stringify({
                workspace: merged.workspace,
                members: merged.members,
                business: merged.business,
                ai: merged.ai,
                widget: merged.widget,
                subscription: merged.subscription,
                knowledgeEntries: merged.knowledgeEntries,
                documents: merged.documents,
              }),
            }).catch(() => {});

            setBundle(merged);
            return;
          }
        }

        // Password users or fallback read from Express SQLite bundle
        const data = await apiFetch<WorkspaceBundle>(`/api/workspaces/${wsId}/bundle`);
        setBundle(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load workspace.');
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [],
  );

  // Firebase Auth listener for Google Sign-In persistence
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAuthReady(true);
        return;
      }
      try {
        const email = fbUser.email || '';
        const fullName = fbUser.displayName || email.split('@')[0] || 'User';
        const syncRes = await apiFetch<{ isPlatformAdmin: boolean }>('/api/auth/google-sync', {
          method: 'POST',
          body: JSON.stringify({ fullName, photoUrl: fbUser.photoURL || undefined }),
        });

        const profile = await ensureFirestoreUserProfile({
          uid: fbUser.uid,
          email,
          fullName,
          photoUrl: fbUser.photoURL || undefined,
        });
        profile.isPlatformAdmin = syncRes.isPlatformAdmin;
        profile.authProvider = 'google';

        let wsList = await listFirestoreWorkspacesForUser(fbUser.uid);
        if (wsList.length === 0) {
          const newWsId = `ws_${fbUser.uid.slice(0, 12)}_${Date.now().toString(36)}`;
          const widgetId = `sf_${Math.random().toString(36).slice(2, 10)}`;
          const created = await createFirestoreWorkspace({
            workspaceId: newWsId,
            name: `${fullName.split(' ')[0]}'s Workspace`,
            widgetId,
            ownerId: fbUser.uid,
            ownerEmail: email,
            ownerName: fullName,
          });
          wsList = [created];
        }

        setUser(profile);
        setWorkspaces(wsList);
        const preferred =
          (profile.defaultWorkspaceId && wsList.find((w) => w.id === profile.defaultWorkspaceId)?.id) ||
          wsList[0]?.id ||
          null;
        setActiveWorkspaceId(preferred);
        if (preferred) {
          await loadWorkspaceBundle(preferred, profile);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to initialize Google session.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [loadWorkspaceBundle]);

  const loginWithGoogle = async () => {
    setError(null);
    setMemorySessionToken(null);
    await signInWithPopup(auth, googleProvider);
  };

  const loginWithPassword = async (email: string, password: string) => {
    setError(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
    const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setMemorySessionToken(res.token);
    const me = await apiFetch<{ user: UserProfile; workspaces: Workspace[] }>('/api/auth/me');
    setUser(me.user);
    setWorkspaces(me.workspaces);
    const firstId = me.workspaces[0]?.id || null;
    setActiveWorkspaceId(firstId);
    if (firstId) {
      await loadWorkspaceBundle(firstId, me.user);
    }
  };

  const registerWithPassword = async (params: {
    fullName: string;
    email: string;
    password: string;
    businessName: string;
  }) => {
    setError(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
    const res = await apiFetch<{ token: string; user: UserProfile; workspace: Workspace }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(params),
      },
    );
    setMemorySessionToken(res.token);
    const me = await apiFetch<{ user: UserProfile; workspaces: Workspace[] }>('/api/auth/me');
    setUser(me.user);
    setWorkspaces(me.workspaces);
    setActiveWorkspaceId(res.workspace.id);
    await loadWorkspaceBundle(res.workspace.id, me.user);
  };

  const logout = async () => {
    setMemorySessionToken(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspaceId(null);
    setBundle(null);
  };

  const selectWorkspace = async (workspaceId: string) => {
    if (!user) return;
    setActiveWorkspaceId(workspaceId);
    await loadWorkspaceBundle(workspaceId, user);
  };

  const createWorkspace = async (name: string): Promise<Workspace> => {
    if (!user) throw new Error('Authentication required.');
    if (user.authProvider === 'google') {
      const wsId = `ws_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const widgetId = `sf_${Math.random().toString(36).slice(2, 10)}`;
      const created = await createFirestoreWorkspace({
        workspaceId: wsId,
        name,
        widgetId,
        ownerId: user.uid,
        ownerEmail: user.email,
        ownerName: user.fullName,
      });
      setWorkspaces((prev) => [created, ...prev]);
      setActiveWorkspaceId(created.id);
      await loadWorkspaceBundle(created.id, user);
      return created;
    }

    const res = await apiFetch<{ workspace: Workspace }>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
    setWorkspaces((prev) => [res.workspace, ...prev]);
    setActiveWorkspaceId(res.workspace.id);
    await loadWorkspaceBundle(res.workspace.id, user);
    return res.workspace;
  };

  const launchDemoWorkspace = async (): Promise<Workspace> => {
    if (!user) throw new Error('Please sign in first to explore or reset the demo workspace.');
    const demo = await apiFetch<{
      workspace: Workspace;
      knowledgeEntries: KnowledgeEntry[];
    }>('/api/workspaces/demo', { method: 'POST' });

    if (user.authProvider === 'google') {
      const existing = workspaces.find((w) => w.id === demo.workspace.id);
      if (!existing) {
        await createFirestoreWorkspace({
          workspaceId: demo.workspace.id,
          name: demo.workspace.name,
          widgetId: demo.workspace.widgetId,
          ownerId: user.uid,
          ownerEmail: user.email,
          ownerName: user.fullName,
          isDemo: true,
        });
      }
      for (const kb of demo.knowledgeEntries) {
        await saveFirestoreKnowledgeEntry(kb, true).catch(() => {});
      }
    }

    setWorkspaces((prev) => {
      const filtered = prev.filter((w) => w.id !== demo.workspace.id);
      return [demo.workspace, ...filtered];
    });
    setActiveWorkspaceId(demo.workspace.id);
    await loadWorkspaceBundle(demo.workspace.id, user);
    return demo.workspace;
  };

  const refreshActiveWorkspace = async () => {
    if (!user || !activeWorkspaceId) return;
    await loadWorkspaceBundle(activeWorkspaceId, user);
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        workspaces,
        activeWorkspaceId,
        bundle,
        loadingWorkspace,
        error,
        loginWithGoogle,
        loginWithPassword,
        registerWithPassword,
        logout,
        selectWorkspace,
        createWorkspace,
        launchDemoWorkspace,
        refreshActiveWorkspace,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
