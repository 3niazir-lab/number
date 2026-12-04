import type {
  ErrorLogLevel,
  ErrorLogRecord,
  ErrorLogSource,
} from '@/lib/domain/types';

const STORAGE_KEY = 'tg_optin_client_logs_v1';
const MAX_CLIENT_LOGS = 100;

type Listener = () => void;
const listeners = new Set<Listener>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeClientErrorLogs(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getClientErrorLogs(): ErrorLogRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ErrorLogRecord[]) : [];
  } catch {
    return [];
  }
}

export function addClientErrorLog(params: {
  source?: ErrorLogSource;
  level?: ErrorLogLevel;
  route?: string | null;
  statusCode?: number | null;
  message: string;
  details?: string | null;
}): ErrorLogRecord {
  const entry: ErrorLogRecord = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `client_${crypto.randomUUID()}`
        : `client_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    source: params.source ?? 'client',
    level: params.level ?? 'error',
    route: params.route ?? null,
    status_code: params.statusCode ?? null,
    message: params.message,
    details: params.details ? params.details.slice(0, 2000) : null,
    created_at: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      const existing = getClientErrorLogs();
      const updated = [entry, ...existing].slice(0, MAX_CLIENT_LOGS);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
    notifyListeners();
  }

  return entry;
}

export function clearClientErrorLogs(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  notifyListeners();
}

export function reportClientErrorToServer(
  token: string,
  entry: {
    source?: ErrorLogSource;
    level?: ErrorLogLevel;
    route?: string | null;
    statusCode?: number | null;
    message: string;
    details?: string | null;
  }
): void {
  if (!token || typeof window === 'undefined') return;
  if (entry.route?.includes('/api/logs')) return;

  void fetch('/api/logs', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(entry),
  }).catch(() => undefined);
}
