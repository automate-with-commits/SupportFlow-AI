import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { apiFetch, getMemorySessionToken, setMemorySessionToken } from '../lib/api';
import {
  createFirestoreWorkspace,
  ensureFirestoreUserProfile,
  listFirestoreWorkspacesForUser,
  loadFirestoreWorkspaceBundle,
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
  authBusy: boolean;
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
  startPublicDemoSession: () => Promise<Workspace>;
  refreshActiveWorkspace: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<WorkspaceBundle | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionEpochRef = useRef(0);

  const loadWorkspaceBundle = useCallback(
    async (wsId: string, currentUser: UserProfile, expectedEpoch?: number) => {
      setLoadingWorkspace(true);
      setError(null);
      try {
        const isStillCurrent = () =>
          expectedEpoch === undefined || sessionEpochRef.current === expectedEpoch;

        const canUseFirestore =
          currentUser.authProvider === 'google' &&
          Boolean(auth.currentUser) &&
          auth.currentUser?.uid === currentUser.uid &&
          !getMemorySessionToken() &&
          !wsId.startsWith('ws_demo_');

        if (canUseFirestore) {
          let serverBundle: WorkspaceBundle | null = null;
          let fsBundle: Awaited<ReturnType<typeof loadFirestoreWorkspaceBundle>> = null;
          let fsErr: unknown = null;

          try {
            serverBundle = await apiFetch<WorkspaceBundle>(`/api/workspaces/${wsId}/bundle`);
          } catch {
            // Server might not have runtime copy yet; Firestore remains authoritative for Google accounts
          }

          if (!isStillCurrent()) return;

          if (auth.currentUser?.uid === currentUser.uid) {
            try {
              fsBundle = await loadFirestoreWorkspaceBundle(wsId);
            } catch (err) {
              fsErr = err;
            }
          }

          if (!isStillCurrent()) return;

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
              members:
                serverBundle?.members && serverBundle.members.length > 0
                  ? serverBundle.members
                  : fsBundle.members,
              business: fsBundle.business,
              ai: fsBundle.ai,
              widget: fsBundle.widget,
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

            // Keep server runtime synced with latest Firestore KB / AI / Widget settings and operational data
            await apiFetch(`/api/workspaces/${wsId}/sync-runtime`, {
              method: 'POST',
              body: JSON.stringify({
                workspace: merged.workspace,
                members: merged.members,
                business: merged.business,
                ai: merged.ai,
                widget: merged.widget,
                knowledgeEntries: merged.knowledgeEntries,
                documents: merged.documents,
                customers: fsBundle.customers,
                leads: fsBundle.leads,
                conversations: fsBundle.conversations,
                messages: fsBundle.messages,
                tickets: fsBundle.tickets,
                ticketMessages: fsBundle.ticketMessages,
                automationRules: fsBundle.automationRules,
              }),
            }).catch(() => {});

            if (isStillCurrent()) {
              setBundle(merged);
            }
            return;
          }

          if (serverBundle) {
            if (isStillCurrent()) {
              setBundle(serverBundle);
            }
            return;
          }

          if (fsErr) {
            throw fsErr;
          }
        }

        // Password users, guest demo sessions, or fallback read from Express SQLite bundle
        const data = await apiFetch<WorkspaceBundle>(`/api/workspaces/${wsId}/bundle`);
        if (isStillCurrent()) {
          setBundle(data);
        }
      } catch (err) {
        if (expectedEpoch === undefined || sessionEpochRef.current === expectedEpoch) {
          setError(err instanceof Error ? err.message : 'Failed to load workspace.');
        }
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
      if (getMemorySessionToken()) {
        setAuthReady(true);
        return;
      }

      const epoch = ++sessionEpochRef.current;
      const isStale = () =>
        sessionEpochRef.current !== epoch ||
        auth.currentUser?.uid !== fbUser.uid ||
        Boolean(getMemorySessionToken());

      setAuthBusy(true);
      try {
        const email = fbUser.email || '';
        const fullName = fbUser.displayName || email.split('@')[0] || 'User';
        const syncRes = await apiFetch<{ isPlatformAdmin: boolean }>('/api/auth/google-sync', {
          method: 'POST',
          body: JSON.stringify({ fullName, photoUrl: fbUser.photoURL || undefined }),
        });
        if (isStale()) return;

        const profile = await ensureFirestoreUserProfile({
          uid: fbUser.uid,
          email,
          fullName,
          photoUrl: fbUser.photoURL || undefined,
        });
        if (isStale()) return;

        profile.isPlatformAdmin = syncRes.isPlatformAdmin;
        profile.authProvider = 'google';

        let wsList = await listFirestoreWorkspacesForUser(fbUser.uid);
        if (isStale()) return;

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
          if (isStale()) return;
          wsList = [created];
        }

        // Preserve any active SQLite demo workspace for this Google user in the switcher
        try {
          const serverWsRes = await apiFetch<{ workspaces: Workspace[] }>('/api/workspaces');
          const sqliteDemos = (serverWsRes.workspaces || []).filter(
            (w) => w.isDemo || w.id.startsWith('ws_demo_'),
          );
          if (sqliteDemos.length > 0) {
            const existingIds = new Set(wsList.map((w) => w.id));
            wsList = [...wsList, ...sqliteDemos.filter((d) => !existingIds.has(d.id))];
          }
        } catch {
          // Non-fatal if server workspace list is unavailable
        }
        if (isStale()) return;

        setUser(profile);
        setWorkspaces(wsList);
        const preferred =
          (profile.defaultWorkspaceId && wsList.find((w) => w.id === profile.defaultWorkspaceId)?.id) ||
          wsList.find((w) => !w.isDemo)?.id ||
          wsList[0]?.id ||
          null;
        setActiveWorkspaceId(preferred);
        if (preferred) {
          await loadWorkspaceBundle(preferred, profile, epoch);
        }
      } catch (err) {
        if (!isStale()) {
          setError(err instanceof Error ? err.message : 'Failed to initialize Google session.');
        }
      } finally {
        setAuthBusy(false);
        setAuthReady(true);
      }
    });
    return unsub;
  }, [loadWorkspaceBundle]);

  const loginWithGoogle = async () => {
    sessionEpochRef.current += 1;
    setError(null);
    setAuthBusy(true);
    setMemorySessionToken(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthBusy(false);
      throw err;
    }
  };

  const loginWithPassword = async (email: string, password: string) => {
    const epoch = ++sessionEpochRef.current;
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
      await loadWorkspaceBundle(firstId, me.user, epoch);
    }
  };

  const registerWithPassword = async (params: {
    fullName: string;
    email: string;
    password: string;
    businessName: string;
  }) => {
    const epoch = ++sessionEpochRef.current;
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
    await loadWorkspaceBundle(res.workspace.id, me.user, epoch);
  };

  const logout = async () => {
    sessionEpochRef.current += 1;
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
    const epoch = sessionEpochRef.current;
    setActiveWorkspaceId(workspaceId);
    await loadWorkspaceBundle(workspaceId, user, epoch);
  };

  const createWorkspace = async (name: string): Promise<Workspace> => {
    if (!user) throw new Error('Authentication required.');
    const epoch = sessionEpochRef.current;
    if (user.authProvider === 'google' && auth.currentUser?.uid === user.uid) {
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
      await loadWorkspaceBundle(created.id, user, epoch);
      return created;
    }

    const res = await apiFetch<{ workspace: Workspace }>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
    setWorkspaces((prev) => [res.workspace, ...prev]);
    setActiveWorkspaceId(res.workspace.id);
    await loadWorkspaceBundle(res.workspace.id, user, epoch);
    return res.workspace;
  };

  const launchDemoWorkspace = async (): Promise<Workspace> => {
    if (!user) throw new Error('Please sign in first to explore or reset the demo workspace.');
    const epoch = sessionEpochRef.current;
    const demo = await apiFetch<{
      workspace: Workspace;
      knowledgeEntries: KnowledgeEntry[];
    }>('/api/workspaces/demo', { method: 'POST' });

    setWorkspaces((prev) => {
      const filtered = prev.filter((w) => w.id !== demo.workspace.id);
      return [demo.workspace, ...filtered];
    });
    setActiveWorkspaceId(demo.workspace.id);
    await loadWorkspaceBundle(demo.workspace.id, user, epoch);
    return demo.workspace;
  };

  const startPublicDemoSession = async (): Promise<Workspace> => {
    const epoch = ++sessionEpochRef.current;
    setError(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
    const res = await apiFetch<{ token: string; user: UserProfile; workspace: Workspace }>(
      '/api/auth/demo-session',
      { method: 'POST' },
    );
    setMemorySessionToken(res.token);
    setUser(res.user);
    setWorkspaces([res.workspace]);
    setActiveWorkspaceId(res.workspace.id);
    await loadWorkspaceBundle(res.workspace.id, res.user, epoch);
    return res.workspace;
  };

  const refreshActiveWorkspace = async () => {
    if (!user || !activeWorkspaceId) return;
    await loadWorkspaceBundle(activeWorkspaceId, user, sessionEpochRef.current);
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        authBusy,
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
        startPublicDemoSession,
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
