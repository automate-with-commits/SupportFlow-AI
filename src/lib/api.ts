import { auth } from './firebase';

// In-memory session token for Email/Password accounts (never stored in localStorage/sessionStorage)
let memorySessionToken: string | null = null;

export function setMemorySessionToken(token: string | null) {
  memorySessionToken = token;
}

export function getMemorySessionToken(): string | null {
  return memorySessionToken;
}

export async function getActiveBearerToken(): Promise<string | null> {
  if (memorySessionToken) return memorySessionToken;
  if (auth.currentUser) {
    return auth.currentUser.getIdToken();
  }
  return null;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await getActiveBearerToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function streamAiResponse(params: {
  workspaceId: string;
  message: string;
  history: Array<{ senderType: string; senderName: string; content: string; createdAt: string }>;
  language?: string;
  conversationId?: string;
  isTest?: boolean;
  onChunk: (chunk: string) => void;
}): Promise<{ fullText: string; model: string }> {
  const token = await getActiveBearerToken();
  const res = await fetch('/api/ai/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      workspaceId: params.workspaceId,
      message: params.message,
      history: params.history,
      language: params.language,
      conversationId: params.conversationId,
      isTest: params.isTest,
    }),
  });

  if (!res.ok || !res.body) {
    const errBody = await res.json().catch(() => ({ error: 'Streaming request failed.' }));
    throw new Error(errBody.error || 'Streaming request failed.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let model = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n\n');
    buffer = lines.pop() || '';

    for (const block of lines) {
      const dataLine = block
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!dataLine) continue;
      const jsonStr = dataLine.slice(6);
      const evt = JSON.parse(jsonStr) as {
        type: 'chunk' | 'done' | 'error';
        text?: string;
        fullText?: string;
        model?: string;
        error?: string;
      };
      if (evt.type === 'error') {
        throw new Error(evt.error || 'AI generation failed.');
      }
      if (evt.type === 'chunk' && evt.text) {
        fullText += evt.text;
        params.onChunk(evt.text);
      }
      if (evt.type === 'done') {
        fullText = evt.fullText || fullText;
        model = evt.model || '';
      }
    }
  }

  return { fullText, model };
}
