import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { AuthContext } from '../context/AuthContext';
import { useAuthenticatedApi } from './useAuthenticatedApi';

const base = '/micro-services/notification';

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  data?: Record<string, unknown> | null;
};

export const NotificationsContext = createContext<ReturnType<typeof useNotifications> | null>(null);

// Depend on the matching ID so badge and read-state changes do not reload pages.
export function useLatestNotificationId(matches: (item: NotificationItem) => boolean) {
  return useContext(NotificationsContext)?.items.find(matches)?.id;
}

type Feed = {
  owner: string;
  items: NotificationItem[];
  nextCursor: string | null;
  unreadCount: number;
};

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error('Notification request failed');
  return response.json();
}

export function useNotifications() {
  const session = useContext(AuthContext)?.session;
  const owner = session?.user.id;
  const token = session?.accessToken;
  const role = session?.user.role;
  const endpoint = role === 'CANDIDATE' || role === 'RECRUITER'
    ? '/notifications/' + role.toLowerCase()
    : null;
  const { request } = useAuthenticatedApi(base);
  const [feed, setFeed] = useState<Feed>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearFailed, setClearFailed] = useState(false);
  const version = useRef(0);

  const load = useCallback(async (cursor?: string) => {
    if (!owner || !endpoint) return;
    const current = ++version.current;
    setBusy(true);
    try {
      const query = cursor ? '?cursor=' + encodeURIComponent(cursor) : '';
      const [page, badge] = await Promise.all([
        request(endpoint + query).then(readJson<Pick<Feed, 'items' | 'nextCursor'>>),
        request(endpoint + '/unread-count').then(readJson<{ count: number }>),
      ]);
      if (current !== version.current) return;
      setFeed(previous => ({
        owner, nextCursor: page.nextCursor, unreadCount: badge.count,
        items: cursor && previous?.owner === owner ? [...previous.items, ...page.items] : page.items,
      }));
      setError('');
    } catch {
      if (current === version.current) setError('Could not load notifications.');
    } finally {
      if (current === version.current) setBusy(false);
    }
  }, [owner, endpoint, request]);

  useEffect(() => {
    if (!token || !endpoint) return;
    const requests = version;
    const socket = io({ path: base + '/socket.io', auth: { token }, autoConnect: false });
    const sync = () => { void load(); };
    // Fetch missed events after reconnect and reconcile read status across tabs.
    socket.on('connect', sync);
    socket.on('notification:new', sync);
    socket.connect();
    const initial = window.setTimeout(sync, 300);
    socket.once('connect', () => clearTimeout(initial));
    window.addEventListener('focus', sync);
    return () => {
      requests.current++;
      clearTimeout(initial);
      window.removeEventListener('focus', sync);
      socket.disconnect();
    };
  }, [load, token, endpoint]);

  async function clearAll() {
    if (!endpoint || !owner || clearing) return;
    setClearing(true);
    setClearFailed(false);
    try {
      const response = await request(endpoint + '/clear', { method: 'POST' });
      if (!response.ok) throw new Error();
      setFeed({ owner, items: [], unreadCount: 0, nextCursor: null });
      // Reconcile notifications received while the clear request was in flight.
      await load();
    } catch {
      setClearFailed(true);
    } finally {
      setClearing(false);
    }
  }

  async function markAsRead(id: string) {
    if (!endpoint) return;
    try {
      const response = await request(endpoint + '/' + encodeURIComponent(id) + '/read', { method: 'PATCH' });
      if (!response.ok) throw new Error();
      await load();
    } catch {
      setError('Could not mark notification as read.');
    }
  }

  const active = owner && feed?.owner === owner ? feed : undefined;
  return { role, clearAll, clearing, clearFailed, items: active?.items ?? [], unreadCount: active?.unreadCount ?? 0,
    nextCursor: active?.nextCursor, loading: !!endpoint && (busy || (!active && !error)), error, load, markAsRead };
}